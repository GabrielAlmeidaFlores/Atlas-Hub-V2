import { randomBytes } from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { ValidationError } from '../http/validators.js';
import { buildDefaultDashboard, evaluateDashboard } from './metrics/engine.js';
import { validateDashboardReferences } from './metrics/validation.js';
import type { BoardMetricsDashboard, BoardMetricsQuery, BoardMetricsResponse } from './metrics/types.js';
import type { BoardIntegration, BoardIntegrationRecord } from './integration-types.js';
import { assertPublicWebhookUrl, WebhookResolutionError } from './webhook-url.js';
import { BoardConflictError, BoardForbiddenError, BoardNotFoundError } from './errors.js';
import { createLogger } from '../core/logger.js';
import type {
  BoardRepository,
  BoardCardMoveUpdate,
  BoardCardRecord,
  BoardColumnRecord,
  BoardItemRecord,
  BoardLabelRecord,
  BoardTemplateRecord,
} from './repository.js';
import type {
  Board,
  BoardAccessRole,
  BoardCard,
  BoardCardHistoryEntry,
  BoardColumn,
  BoardFieldValue,
  BoardFile,
  BoardLabel,
  BoardMember,
  BoardNotificationRule,
  BoardTemplate,
  BoardTemplateField,
  BoardView,
} from './types.js';
import type {
  BoardCreateInput,
  BoardUpdateInput,
  CardCreateInput,
  CardMoveBatchInput,
  CardMoveInput,
  CardReorderInput,
  CardUpdateInput,
  ColumnCreateInput,
  ColumnUpdateInput,
  LabelCreateInput,
  LabelUpdateInput,
  TemplateCreateInput,
  TemplateFieldInput,
  TemplateUpdateInput,
  BoardIntegrationCreateInput,
  BoardIntegrationUpdateInput,
} from './validation.js';

const DEFAULT_COLUMNS = [
  { name: 'Novo', color: 'blue' },
  { name: 'Em contato', color: 'amber' },
  { name: 'Reunião', color: 'violet' },
  { name: 'Projeto', color: 'teal' },
  { name: 'Ganho', color: 'green' },
  { name: 'Perdido', color: 'rose' },
] as const;
const DEFAULT_TEMPLATE_NAME = 'Lead';
const MAX_CARD_FIELD_BYTES = 180 * 1024;
const DEFAULT_TEMPLATE_FIELDS: readonly Omit<BoardTemplateField, 'fieldId'>[] = [
  { label: 'Empresa', type: 'text', required: false, position: 0 },
  { label: 'Telefone', type: 'phone', required: false, position: 1 },
  { label: 'E-mail', type: 'email', required: false, position: 2 },
  { label: 'Cidade', type: 'text', required: false, position: 3 },
  { label: 'Projeto/Terreno', type: 'text', required: false, position: 4 },
  { label: 'Valor de captação', type: 'number', required: false, position: 5 },
  { label: 'Prazo', type: 'date', required: false, position: 6 },
  { label: 'Observações', type: 'longText', required: false, position: 7 },
  { label: 'Site', type: 'url', required: false, position: 8 },
  { label: 'Etapa', type: 'select', required: false, options: ['Novo', 'Em andamento', 'Concluído'], position: 9 },
  { label: 'Aceite', type: 'checkbox', required: false, position: 10 },
  { label: 'Documento principal', type: 'file', required: false, position: 11 },
  { label: 'Documentos complementares', type: 'files', required: false, position: 12 },
];

export interface BoardActor {
  readonly userId: string;
  readonly email: string;
}

export interface BoardAutomationActor {
  readonly automationId: string;
  readonly automationName: string;
}

export interface BoardCardActionPreview {
  readonly valid: true;
  readonly action: 'create' | 'update' | 'move' | 'archive';
  readonly cardId?: string;
  readonly columnId?: string;
  readonly changes: readonly string[];
}

type BoardRequirement = 'view' | 'write' | 'manage' | 'owner';

const log = createLogger('boardService');

function now(): string {
  return new Date().toISOString();
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function columnKey(columnId: string): string {
  return `COLUMN#${columnId}`;
}

function labelKey(labelId: string): string {
  return `LABEL#${labelId}`;
}

function templateKey(templateId: string): string {
  return `TEMPLATE#${templateId}`;
}

function cardKey(cardId: string): string {
  return `CARD#${cardId}`;
}

function isColumn(item: BoardItemRecord): item is BoardColumnRecord {
  return item.itemKey.startsWith('COLUMN#');
}

function isLabel(item: BoardItemRecord): item is BoardLabelRecord {
  return item.itemKey.startsWith('LABEL#');
}

function isTemplate(item: BoardItemRecord): item is BoardTemplateRecord {
  return item.itemKey.startsWith('TEMPLATE#');
}

function isCard(item: BoardItemRecord): item is BoardCardRecord {
  return item.itemKey.startsWith('CARD#');
}

function isIntegration(item: BoardItemRecord): item is BoardIntegrationRecord {
  return item.itemKey.startsWith('INTEGRATION#');
}

function integrationKey(integrationId: string): string {
  return `INTEGRATION#${integrationId}`;
}

function compareCardsByPin(a: { readonly pinned?: boolean; readonly position: number }, b: { readonly pinned?: boolean; readonly position: number }): number {
  return (Number(b.pinned === true) - Number(a.pinned === true)) || (a.position - b.position);
}

async function assertIntegrationUrl(url: string): Promise<void> {
  try {
    await assertPublicWebhookUrl(url);
  } catch (err) {
    if (err instanceof WebhookResolutionError) {
      throw new ValidationError([{ field: 'url', message: err.message }]);
    }
    throw err;
  }
}

function sortByPosition<T extends { readonly position: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position);
}

function fieldError(field: string, message: string): ValidationError {
  return new ValidationError([{ field, message }]);
}

function historyEntry(
  action: BoardCardHistoryEntry['action'],
  description: string,
  userId: string,
  userEmail: string,
  createdAt: string,
  automation?: BoardAutomationActor,
): BoardCardHistoryEntry {
  return {
    historyId: uuidv4(),
    action,
    description,
    userId,
    ...(userEmail.trim().length > 0 ? { userEmail: normalizeEmail(userEmail) } : {}),
    ...(automation !== undefined ? {
      actorType: 'automation' as const,
      automationId: automation.automationId,
      automationName: automation.automationName,
    } : {}),
    createdAt,
  };
}

function withoutIntegrationKey(record: BoardIntegrationRecord): BoardIntegration {
  const { itemKey: _itemKey, ...integration } = record;
  return integration;
}

function withoutItemKey<T extends { readonly itemKey: string }>(record: T): Omit<T, 'itemKey'> {
  const next: Record<string, unknown> = { ...record };
  delete next['itemKey'];
  return next as Omit<T, 'itemKey'>;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isBoardFile(value: unknown): value is BoardFile {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value)
    && typeof (value as BoardFile).key === "string"
    && typeof (value as BoardFile).name === "string"
    && typeof (value as BoardFile).size === "number"
    && typeof (value as BoardFile).contentType === "string";
}

export class BoardService {
  constructor(private readonly repository: BoardRepository) {}

  async listBoards(actor?: BoardActor): Promise<readonly Board[]> {
    const boards = await this.repository.listBoards();
    return [...boards]
      .filter((board) => board.archivedAt === undefined)
      .filter((board) => actor === undefined || this.accessRole(board, actor) !== null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getBoard(boardId: string, actor?: BoardActor): Promise<BoardView> {
    const board = await this.requireBoard(boardId);
    if (actor !== undefined && this.accessRole(board, actor) === null) {
      throw new BoardForbiddenError();
    }
    const items = await this.repository.listItems(boardId);
    const role = actor === undefined ? undefined : this.accessRole(board, actor) ?? undefined;
    return this.toView(board, items, role);
  }

  async getBoardMetrics(boardId: string, actor: BoardActor, query: BoardMetricsQuery): Promise<BoardMetricsResponse> {
    const board = await this.requireBoard(boardId);
    if (this.accessRole(board, actor) === null) throw new BoardForbiddenError();
    const items = await this.repository.listItems(boardId);
    const view = this.toView(board, items, this.accessRole(board, actor) ?? undefined);
    const dashboard = board.metricsDashboard ?? buildDefaultDashboard(board, view);
    return evaluateDashboard(dashboard, view, items, query);
  }

  async createBoard(
    input: BoardCreateInput,
    userIdOrActor: string | BoardActor,
    email = '',
  ): Promise<BoardView> {
    const actor: BoardActor = typeof userIdOrActor === 'string'
      ? { userId: userIdOrActor, email }
      : userIdOrActor;
    const timestamp = now();
    const boardId = uuidv4();
    const board: Board = {
      boardId,
      name: input.name,
      icon: input.icon ?? 'layout-grid',
      ...(input.description !== undefined && input.description.length > 0 ? { description: input.description } : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actor.userId,
      ...(actor.email.trim().length > 0 ? { createdByEmail: normalizeEmail(actor.email) } : {}),
      members: [],
      notificationRulesVersion: 0,
    };
    const columns: BoardColumnRecord[] = DEFAULT_COLUMNS.map((column, position) => ({
      boardId,
      columnId: uuidv4(),
      name: column.name,
      color: column.color,
      position,
      createdAt: timestamp,
      updatedAt: timestamp,
      itemKey: '',
    })).map((column) => ({ ...column, itemKey: columnKey(column.columnId) }));

    const templateId = uuidv4();
    const template: BoardTemplateRecord = {
      boardId,
      templateId,
      name: DEFAULT_TEMPLATE_NAME,
      fields: DEFAULT_TEMPLATE_FIELDS.map((field, index) => ({
        ...field,
        fieldId: uuidv4(),
        position: index,
      })),
      createdAt: timestamp,
      updatedAt: timestamp,
      itemKey: templateKey(templateId),
    };

    await this.repository.putBoard(board);
    await Promise.all([
      ...columns.map((column) => this.repository.putItem(column)),
      this.repository.putItem(template),
    ]);
    return this.toView(board, [...columns, template], 'owner');
  }

  async updateBoard(boardId: string, input: BoardUpdateInput): Promise<Board> {
    const board = await this.requireBoard(boardId);
    if (input.notificationRules === undefined && input.expectedNotificationRulesVersion !== undefined) {
      throw fieldError('notificationRules', 'Informe as regras de notificação');
    }
    const needsItems = input.metricsDashboard !== undefined || input.notificationRules !== undefined;
    const items = needsItems ? await this.repository.listItems(boardId) : undefined;
    if (input.metricsDashboard !== undefined) {
      validateDashboardReferences(input.metricsDashboard as unknown as BoardMetricsDashboard, this.toView(board, items ?? []));
      if (Buffer.byteLength(JSON.stringify(input.metricsDashboard), 'utf8') > 64 * 1024) {
        throw new ValidationError([{ field: 'metricsDashboard', message: 'Dashboard excede o limite de 64 KB' }]);
      }
    }
    if (input.notificationRules !== undefined) {
      if (input.expectedNotificationRulesVersion === undefined) {
        throw fieldError('expectedNotificationRulesVersion', 'Informe a versão atual das regras');
      }
      const rules = this.validateNotificationRules(board, items ?? [], input.notificationRules);
      const updatedRules = await this.repository.updateBoardNotificationRules(
        boardId,
        rules,
        input.expectedNotificationRulesVersion,
        now(),
      );
      if (updatedRules === null) {
        throw new BoardConflictError('As regras de notificação foram alteradas por outro administrador. Recarregue o quadro e tente novamente.');
      }
      return updatedRules;
    }
    const patch: Partial<Board> = {
      updatedAt: now(),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description ?? '' } : {}),
      ...(input.labelDisplayMode !== undefined ? { labelDisplayMode: input.labelDisplayMode } : {}),
      ...(input.metricsDashboard !== undefined ? { metricsDashboard: input.metricsDashboard as unknown as BoardMetricsDashboard } : {}),
    };
    const updated = await this.repository.updateBoard(boardId, patch);
    if (updated === null) throw new BoardNotFoundError('Board não encontrado');
    return updated;
  }

  async archiveBoard(boardId: string): Promise<Board> {
    await this.requireBoard(boardId);
    const updated = await this.repository.updateBoard(boardId, {
      archivedAt: now(),
      updatedAt: now(),
    });
    if (updated === null) throw new BoardNotFoundError('Board não encontrado');
    return updated;
  }

  async createColumn(boardId: string, input: ColumnCreateInput): Promise<BoardColumn> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const columns = items.filter(isColumn).filter((column) => column.archivedAt === undefined);
    const timestamp = now();
    const column: BoardColumnRecord = {
      boardId,
      columnId: uuidv4(),
      name: input.name,
      color: input.color ?? 'slate',
      position: columns.reduce((max, column) => Math.max(max, column.position), -1) + 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      itemKey: '',
    };
    const record = { ...column, itemKey: columnKey(column.columnId) };
    await this.repository.putItem(record);
    await this.touchBoard(boardId, timestamp);
    return record;
  }

  async updateColumn(boardId: string, columnId: string, input: ColumnUpdateInput): Promise<BoardColumn> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const columns = sortByPosition(items.filter(isColumn).filter((column) => column.archivedAt === undefined));
    const current = columns.find((column) => column.columnId === columnId);
    if (current === undefined) throw new BoardNotFoundError('Coluna não encontrada');

    const timestamp = now();
    if (input.position !== undefined) {
      const next = columns.filter((column) => column.columnId !== columnId);
      const index = Math.max(0, Math.min(input.position, next.length));
      next.splice(index, 0, current);
      await Promise.all(next.map((column, position) => {
        const isCurrent = column.columnId === columnId;
        const nameChanged = isCurrent && input.name !== undefined && column.name !== input.name;
        const colorChanged = isCurrent && input.color !== undefined && column.color !== input.color;
        if (column.position === position && !nameChanged && !colorChanged) return Promise.resolve();
        return this.repository.updateItem(boardId, column.itemKey, {
          position,
          ...(isCurrent && input.name !== undefined ? { name: input.name } : {}),
          ...(isCurrent && input.color !== undefined ? { color: input.color } : {}),
          updatedAt: timestamp,
        });
      }));
    } else if (input.name !== undefined || input.color !== undefined) {
      await this.repository.updateItem(boardId, current.itemKey, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        updatedAt: timestamp,
      });
    }

    await this.touchBoard(boardId, timestamp);
    const records = await this.repository.listItems(boardId);
    const result = records.filter(isColumn).find((column) => column.columnId === columnId);
    if (result === undefined) throw new BoardNotFoundError('Coluna não encontrada');
    return result;
  }

  async deleteColumn(boardId: string, columnId: string): Promise<void> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const column = items.filter(isColumn).find((item) => item.columnId === columnId);
    if (column === undefined) throw new BoardNotFoundError('Coluna não encontrada');
    const cards = items.filter(isCard).filter((card) => card.columnId === columnId && card.archivedAt === undefined && card.removedAt === undefined);
    if (cards.length > 0) throw new BoardConflictError('Mova os cards antes de excluir esta coluna');
    await this.repository.deleteItem(boardId, column.itemKey);
    await this.replaceNotificationRules(boardId, (rules) => rules.filter((rule) => rule.columnId !== columnId));
    await this.touchBoard(boardId, now());
  }

  async archiveColumn(boardId: string, columnId: string): Promise<BoardColumn> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const column = items.filter(isColumn).find((item) => item.columnId === columnId && item.archivedAt === undefined);
    if (column === undefined) throw new BoardNotFoundError('Coluna não encontrada');
    const timestamp = now();
    const updated = await this.repository.updateItem(boardId, column.itemKey, {
      archivedAt: timestamp,
      updatedAt: timestamp,
    });
    if (updated === null) throw new BoardNotFoundError('Coluna não encontrada');
    await this.touchBoard(boardId, timestamp);
    return updated as BoardColumnRecord;
  }

  async unarchiveColumn(boardId: string, columnId: string): Promise<BoardColumn> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const column = items.filter(isColumn).find((item) => item.columnId === columnId && item.archivedAt !== undefined);
    if (column === undefined) throw new BoardNotFoundError('Coluna não encontrada');
    const restored = await this.repository.removeItemFields(boardId, column.itemKey, ['archivedAt']);
    if (restored === null) throw new BoardNotFoundError('Coluna não encontrada');
    const timestamp = now();
    const position = items.filter(isColumn)
      .filter((item) => item.archivedAt === undefined)
      .reduce((max, item) => Math.max(max, item.position), -1) + 1;
    const updated = await this.repository.updateItem(boardId, column.itemKey, { updatedAt: timestamp, position });
    if (updated === null) throw new BoardNotFoundError('Coluna não encontrada');
    await this.touchBoard(boardId, timestamp);
    return updated as BoardColumnRecord;
  }

  async createLabel(boardId: string, input: LabelCreateInput): Promise<BoardLabel> {
    await this.requireBoard(boardId);
    const timestamp = now();
    const label: BoardLabelRecord = {
      boardId,
      labelId: uuidv4(),
      name: input.name,
      color: input.color,
      createdAt: timestamp,
      updatedAt: timestamp,
      itemKey: '',
    };
    const record = { ...label, itemKey: labelKey(label.labelId) };
    await this.repository.putItem(record);
    await this.touchBoard(boardId, timestamp);
    return record;
  }

  async updateLabel(boardId: string, labelId: string, input: LabelUpdateInput): Promise<BoardLabel> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const label = items.filter(isLabel).find((item) => item.labelId === labelId);
    if (label === undefined) throw new BoardNotFoundError('Label não encontrada');
    const timestamp = now();
    const updated = await this.repository.updateItem(boardId, label.itemKey, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      updatedAt: timestamp,
    });
    if (updated === null) throw new BoardNotFoundError('Label não encontrada');
    await this.touchBoard(boardId, timestamp);
    return updated as BoardLabelRecord;
  }

  async deleteLabel(boardId: string, labelId: string): Promise<void> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const label = items.filter(isLabel).find((item) => item.labelId === labelId);
    if (label === undefined) throw new BoardNotFoundError('Label não encontrada');
    const timestamp = now();
    const cards = items.filter(isCard).filter((card) => card.removedAt === undefined && card.labelIds.includes(labelId));
    await Promise.all(cards.map((card) => this.repository.updateItem(boardId, card.itemKey, {
      labelIds: card.labelIds.filter((id) => id !== labelId),
      updatedAt: timestamp,
    })));
    await this.repository.deleteItem(boardId, label.itemKey);
    await this.touchBoard(boardId, timestamp);
  }

  async createTemplate(boardId: string, input: TemplateCreateInput): Promise<BoardTemplate> {
    await this.requireBoard(boardId);
    const timestamp = now();
    const templateId = uuidv4();
    const fields = this.normalizeFields(input.fields);
    const template: BoardTemplateRecord = {
      boardId,
      templateId,
      name: input.name,
      fields,
      createdAt: timestamp,
      updatedAt: timestamp,
      itemKey: '',
    };
    const record = { ...template, itemKey: templateKey(templateId) };
    await this.repository.putItem(record);
    await this.touchBoard(boardId, timestamp);
    return record;
  }

  async updateTemplate(boardId: string, templateId: string, input: TemplateUpdateInput): Promise<BoardTemplate> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const template = items.filter(isTemplate).find((item) => item.templateId === templateId);
    if (template === undefined) throw new BoardNotFoundError('Template não encontrado');
    const timestamp = now();
    const updated = await this.repository.updateItem(boardId, template.itemKey, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.fields !== undefined ? { fields: this.normalizeFields(input.fields) } : {}),
      updatedAt: timestamp,
    });
    if (updated === null) throw new BoardNotFoundError('Template não encontrado');
    await this.touchBoard(boardId, timestamp);
    return updated as BoardTemplateRecord;
  }

  async deleteTemplate(boardId: string, templateId: string): Promise<void> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const template = items.filter(isTemplate).find((item) => item.templateId === templateId);
    if (template === undefined) throw new BoardNotFoundError('Template não encontrado');
    const archivedColumnIds = new Set(items.filter(isColumn).filter((column) => column.archivedAt !== undefined).map((column) => column.columnId));
    const cards = items.filter(isCard);
    if (cards.some((card) => card.templateId === templateId && card.archivedAt === undefined && card.removedAt === undefined && !archivedColumnIds.has(card.columnId))) {
      throw new BoardConflictError('Template em uso por cards; edite-o ou remova o template dos cards');
    }
    const timestamp = now();
    await Promise.all(cards
      .filter((card) => card.templateId === templateId && archivedColumnIds.has(card.columnId))
      .map((card) => this.repository.updateItem(boardId, card.itemKey, {
        templateId: null,
        fieldValues: {},
        updatedAt: timestamp,
      })));
    await this.repository.deleteItem(boardId, template.itemKey);
    await this.touchBoard(boardId, timestamp);
  }

  private async resolveCardCreate(boardId: string, input: CardCreateInput): Promise<{
    readonly board: Board;
    readonly items: readonly BoardItemRecord[];
    readonly template: BoardTemplateRecord | undefined;
    readonly labels: readonly BoardLabelRecord[];
    readonly fieldValues: Readonly<Record<string, BoardFieldValue>>;
    readonly assigneeEmails: readonly string[];
  }> {
    const board = await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const column = items.filter(isColumn).find((item) => item.columnId === input.columnId && item.archivedAt === undefined);
    if (column === undefined) throw fieldError('columnId', 'Coluna inválida');
    const template = input.templateId === undefined
      ? undefined
      : items.filter(isTemplate).find((item) => item.templateId === input.templateId);
    if (input.templateId !== undefined && template === undefined) {
      throw fieldError('templateId', 'Template inválido');
    }
    const labels = this.validateLabels(items, input.labelIds ?? []);
    const fieldValues = this.validateFieldValues(template, input.fieldValues ?? {});
    const assigneeEmails = this.validateAssignees(board, input.assigneeEmails ?? []);
    return { board, items, template, labels, fieldValues, assigneeEmails };
  }

  async previewCardCreate(boardId: string, input: CardCreateInput): Promise<BoardCardActionPreview> {
    await this.resolveCardCreate(boardId, input);
    return { valid: true, action: 'create', columnId: input.columnId, changes: ['Card será criado'] };
  }

  async createCard(
    boardId: string,
    input: CardCreateInput,
    userId: string,
    userEmail = '',
    automation?: BoardAutomationActor,
    cardIdOverride?: string,
  ): Promise<BoardCard> {
    const resolved = await this.resolveCardCreate(boardId, input);
    const { items, template, labels, fieldValues, assigneeEmails } = resolved;
    const timestamp = now();
    const cardNumber = await this.repository.nextCardSequence(boardId);
    const cards = items.filter(isCard).filter((card) => card.columnId === input.columnId && card.archivedAt === undefined && card.removedAt === undefined);
    const card: BoardCardRecord = {
      boardId,
      cardId: cardIdOverride ?? uuidv4(),
      cardNumber,
      columnId: input.columnId,
      position: cards.reduce((max, card) => Math.max(max, card.position), -1) + 1,
      title: input.title,
      ...(input.description !== undefined && input.description.length > 0 ? { description: input.description } : {}),
      ...(template !== undefined ? { templateId: template.templateId } : {}),
      fieldValues,
      labelIds: labels.map((label) => label.labelId),
      assigneeEmails,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: userId,
      updatedBy: userId,
      history: [historyEntry('created', 'Card criado', userId, userEmail, timestamp, automation)],
      itemKey: '',
    };
    const record = { ...card, itemKey: cardKey(card.cardId) };
    await this.repository.putItem(record);
    await this.touchBoard(boardId, timestamp);
    return record;
  }

  private async resolveCardUpdate(boardId: string, cardId: string, input: CardUpdateInput): Promise<{
    readonly card: BoardCardRecord;
    readonly nextTemplateId: string | undefined;
    readonly template: BoardTemplateRecord | undefined;
    readonly labels: readonly BoardLabelRecord[];
    readonly fieldValues: Readonly<Record<string, BoardFieldValue>>;
    readonly assigneeEmails: readonly string[] | undefined;
    readonly changes: readonly string[];
  }> {
    const board = await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const card = items.filter(isCard).find((item) => item.cardId === cardId);
    if (card === undefined || card.archivedAt !== undefined || card.removedAt !== undefined) throw new BoardNotFoundError('Card não encontrado');

    const nextTemplateId = input.templateId !== undefined
      ? (input.templateId === null ? undefined : input.templateId)
      : (card.templateId ?? undefined);
    const template = nextTemplateId === undefined
      ? undefined
      : items.filter(isTemplate).find((item) => item.templateId === nextTemplateId);
    if (nextTemplateId !== undefined && template === undefined) {
      throw fieldError('templateId', 'Template inválido');
    }
    const labels = this.validateLabels(items, input.labelIds ?? card.labelIds);
    const fieldValues = this.validateFieldValues(
      template,
      input.fieldValues ?? (nextTemplateId === (card.templateId ?? undefined) ? card.fieldValues : {}),
    );
    const assigneeEmails = input.assigneeEmails === undefined
      ? undefined
      : this.validateAssignees(board, input.assigneeEmails);
    const changes: string[] = [];
    if (input.title !== undefined && input.title !== card.title) {
      changes.push(`Título alterado para “${input.title}”`);
    }
    if (input.description !== undefined && (input.description ?? '') !== (card.description ?? '')) {
      changes.push('Descrição atualizada');
    }
    if ((nextTemplateId ?? null) !== (card.templateId ?? null)) {
      changes.push('Template alterado');
    }
    const nextLabelIds = labels.map((label) => label.labelId);
    if ([...nextLabelIds].sort().join('|') !== [...card.labelIds].sort().join('|')) {
      changes.push('Labels atualizadas');
    }
    if (assigneeEmails !== undefined) {
      const previous = [...(card.assigneeEmails ?? [])].sort().join('|');
      if ([...assigneeEmails].sort().join('|') !== previous) {
        changes.push('Responsáveis atualizados');
      }
    }
    if (input.pinned !== undefined && input.pinned !== (card.pinned === true)) {
      changes.push(input.pinned ? 'Card fixado' : 'Card desafixado');
    }
    if (JSON.stringify(fieldValues) !== JSON.stringify(card.fieldValues)) {
      changes.push('Campos do template atualizados');
    }
    return { card, nextTemplateId, template, labels, fieldValues, assigneeEmails, changes };
  }

  async previewCardUpdate(boardId: string, cardId: string, input: CardUpdateInput): Promise<BoardCardActionPreview> {
    const resolved = await this.resolveCardUpdate(boardId, cardId, input);
    return { valid: true, action: 'update', cardId, changes: resolved.changes };
  }

  async updateCard(
    boardId: string,
    cardId: string,
    input: CardUpdateInput,
    userId: string,
    userEmail = '',
    automation?: BoardAutomationActor,
  ): Promise<BoardCard> {
    const resolved = await this.resolveCardUpdate(boardId, cardId, input);
    const { card, nextTemplateId, labels, fieldValues, assigneeEmails, changes } = resolved;
    const nextLabelIds = labels.map((label) => label.labelId);
    const timestamp = now();
    const history = changes.length === 0
      ? card.history
      : this.appendCardHistory(card, historyEntry('updated', changes.join('; '), userId, userEmail, timestamp, automation));
    const updated = await this.repository.updateItem(boardId, card.itemKey, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description ?? '' } : {}),
      templateId: nextTemplateId ?? null,
      fieldValues,
      labelIds: nextLabelIds,
      ...(assigneeEmails !== undefined ? { assigneeEmails } : {}),
      ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
      ...(history !== undefined ? { history } : {}),
      updatedAt: timestamp,
      updatedBy: userId,
    });
    if (updated === null) throw new BoardNotFoundError('Card não encontrado');
    await this.touchBoard(boardId, timestamp);
    return updated as BoardCardRecord;
  }

  private async resolveCardMove(boardId: string, cardId: string, input: CardMoveInput): Promise<{
    readonly card: BoardCardRecord;
    readonly column: BoardColumnRecord;
    readonly previousColumn: BoardColumnRecord | undefined;
    readonly target: readonly BoardCardRecord[];
    readonly index: number;
    readonly description: string;
  }> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const card = items.filter(isCard).find((item) => item.cardId === cardId);
    if (card === undefined || card.archivedAt !== undefined || card.removedAt !== undefined) throw new BoardNotFoundError('Card não encontrado');
    const column = items.filter(isColumn).find((item) => item.columnId === input.columnId && item.archivedAt === undefined);
    if (column === undefined) throw fieldError('columnId', 'Coluna inválida');
    const previousColumn = items.filter(isColumn).find((item) => item.columnId === card.columnId);
    const target = [...items.filter(isCard).filter((item) => item.columnId === input.columnId && item.cardId !== cardId && item.archivedAt === undefined && item.removedAt === undefined)]
      .sort(compareCardsByPin);
    const index = Math.max(0, Math.min(input.position, target.length));
    const changedColumn = card.columnId !== input.columnId;
    const changedPosition = card.position !== index;
    const description = changedColumn
      ? `Card movido de “${previousColumn?.name ?? 'coluna anterior'}” para “${column.name}”`
      : changedPosition
        ? `Card reordenado na coluna “${column.name}”`
        : '';
    return { card, column, previousColumn, target, index, description };
  }

  async previewCardMove(boardId: string, cardId: string, input: CardMoveInput): Promise<BoardCardActionPreview> {
    const resolved = await this.resolveCardMove(boardId, cardId, input);
    return {
      valid: true,
      action: 'move',
      cardId,
      columnId: input.columnId,
      changes: resolved.description.length > 0 ? [resolved.description] : ['Card permanece na mesma posição'],
    };
  }

  async moveCard(
    boardId: string,
    cardId: string,
    input: CardMoveInput,
    userId: string,
    userEmail = '',
    automation?: BoardAutomationActor,
    expectedColumnId?: string,
  ): Promise<BoardCard> {
    const resolved = await this.resolveCardMove(boardId, cardId, input);
    const { card, target, index, description } = resolved;
    const timestamp = now();
    const ordered = [...target];
    ordered.splice(index, 0, card);
    const history = description.length === 0
      ? card.history
      : this.appendCardHistory(card, historyEntry('moved', description, userId, userEmail, timestamp, automation));
    const updates: BoardCardMoveUpdate[] = [];
    ordered.forEach((item, position) => {
      const isMovedCard = item.cardId === cardId;
      const isSamePosition = item.position === position;
      if (!isMovedCard && isSamePosition) return;
      updates.push({
        itemKey: item.itemKey,
        columnId: input.columnId,
        position,
        ...(isMovedCard && history !== undefined ? { history } : {}),
        ...(isMovedCard && expectedColumnId !== undefined ? { expectedColumnId } : {}),
      });
    });
    await this.repository.transactMoveCards(boardId, updates, userId, timestamp);
    await this.touchBoard(boardId, timestamp);
    return {
      ...card,
      columnId: input.columnId,
      position: index,
      updatedAt: timestamp,
      updatedBy: userId,
      ...(history !== undefined ? { history } : {}),
    } as BoardCardRecord;
  }

  async moveCards(boardId: string, input: CardMoveBatchInput, userId: string, userEmail = ''): Promise<void> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const targetColumn = items.filter(isColumn).find((item) => item.columnId === input.columnId && item.archivedAt === undefined);
    if (targetColumn === undefined) throw fieldError('columnId', 'Coluna inválida');
    const unique = new Set(input.cardIds);
    if (unique.size !== input.cardIds.length) throw fieldError('cardIds', 'Lista de cards inválida');
    const cardsById = new Map(items.filter(isCard).map((card) => [card.cardId, card]));
    const selected = input.cardIds.map((cardId) => cardsById.get(cardId));
    if (selected.some((card) => card === undefined || card.archivedAt !== undefined || card.removedAt !== undefined)) {
      throw fieldError('cardIds', 'Lista de cards inválida');
    }
    const selectedCards = selected as BoardCardRecord[];
    const targetCards = items.filter(isCard).filter((card) => card.columnId === input.columnId && !unique.has(card.cardId) && card.archivedAt === undefined && card.removedAt === undefined);
    const startPosition = targetCards.reduce((max, card) => Math.max(max, card.position), -1) + 1;
    const timestamp = now();
    const ordered = [...selectedCards].sort(compareCardsByPin);
    const updates = ordered.map((card, index) => {
      const previousColumn = items.filter(isColumn).find((column) => column.columnId === card.columnId);
      const history = this.appendCardHistory(card, historyEntry(
        'moved',
        `Card movido de “${previousColumn?.name ?? 'coluna anterior'}” para “${targetColumn.name}”`,
        userId,
        userEmail,
        timestamp,
      ));
      return {
        itemKey: card.itemKey,
        columnId: input.columnId,
        position: startPosition + index,
        history,
      };
    });
    await this.repository.transactMoveCards(boardId, updates, userId, timestamp);
    await this.touchBoard(boardId, timestamp);
  }

  async reorderCards(boardId: string, input: CardReorderInput, userId: string): Promise<void> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const column = items.filter(isColumn).find((item) => item.columnId === input.columnId && item.archivedAt === undefined);
    if (column === undefined) throw fieldError('columnId', 'Coluna inválida');
    const cards = items.filter(isCard).filter((card) => card.columnId === input.columnId && card.archivedAt === undefined && card.removedAt === undefined);
    const unique = new Set(input.cardIds);
    if (unique.size !== input.cardIds.length || cards.length !== input.cardIds.length) {
      throw fieldError('cardIds', 'Lista de cards inválida');
    }
    const byId = new Map(cards.map((card) => [card.cardId, card]));
    if (input.cardIds.some((cardId) => !byId.has(cardId))) {
      throw fieldError('cardIds', 'Lista de cards inválida');
    }
    const timestamp = now();
    for (let offset = 0; offset < input.cardIds.length; offset += 25) {
      const batch = input.cardIds.slice(offset, offset + 25);
      await Promise.all(batch.map((cardId, index) => {
        const position = offset + index;
        const card = byId.get(cardId);
        if (card === undefined || card.position === position) return Promise.resolve();
        return this.repository.updateItem(boardId, card.itemKey, {
          position,
          updatedAt: timestamp,
          updatedBy: userId,
        });
      }));
    }
    await this.touchBoard(boardId, timestamp);
  }

  async deleteCardPermanent(boardId: string, cardId: string, userId: string, userEmail = ''): Promise<BoardCard> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const card = items.filter(isCard).find((item) => item.cardId === cardId && item.removedAt === undefined);
    if (card === undefined) throw new BoardNotFoundError('Card não encontrado');
    const timestamp = now();
    const updated = await this.repository.updateItem(boardId, card.itemKey, {
      removedAt: timestamp,
      history: this.appendCardHistory(card, historyEntry('removed', 'Card removido do quadro', userId, userEmail, timestamp)),
      updatedAt: timestamp,
      updatedBy: userId,
    });
    if (updated === null) throw new BoardNotFoundError('Card não encontrado');
    await this.touchBoard(boardId, timestamp);
    return updated as BoardCardRecord;
  }

  private async resolveCardArchive(boardId: string, cardId: string): Promise<BoardCardRecord> {
    await this.requireBoard(boardId);
    const items = await this.repository.listItems(boardId);
    const card = items.filter(isCard).find((item) => item.cardId === cardId);
    if (card === undefined || card.archivedAt !== undefined || card.removedAt !== undefined) throw new BoardNotFoundError('Card não encontrado');
    return card;
  }

  async previewCardArchive(boardId: string, cardId: string): Promise<BoardCardActionPreview> {
    await this.resolveCardArchive(boardId, cardId);
    return { valid: true, action: 'archive', cardId, changes: ['Card será arquivado'] };
  }

  async archiveCard(
    boardId: string,
    cardId: string,
    userId: string,
    userEmail = '',
    automation?: BoardAutomationActor,
  ): Promise<BoardCard> {
    const card = await this.resolveCardArchive(boardId, cardId);
    const timestamp = now();
    const updated = await this.repository.updateItem(boardId, card.itemKey, {
      archivedAt: timestamp,
      history: this.appendCardHistory(card, historyEntry('archived', 'Card arquivado', userId, userEmail, timestamp, automation)),
      updatedAt: timestamp,
      updatedBy: userId,
    });
    if (updated === null) throw new BoardNotFoundError('Card não encontrado');
    await this.touchBoard(boardId, timestamp);
    return updated as BoardCardRecord;
  }

  async listIntegrations(boardId: string, actor: BoardActor): Promise<readonly BoardIntegration[]> {
    await this.assertBoardAccess(boardId, actor, 'manage');
    return this.listIntegrationsInternal(boardId);
  }

  async listIntegrationsInternal(boardId: string): Promise<readonly BoardIntegration[]> {
    const items = await this.repository.listItems(boardId);
    return items.filter(isIntegration).map((item) => withoutIntegrationKey(item) as BoardIntegration);
  }

  async getIntegrationInternal(boardId: string, integrationId: string): Promise<BoardIntegration | null> {
    const items = await this.repository.listItems(boardId);
    const item = items.filter(isIntegration).find((entry) => entry.integrationId === integrationId);
    return item === undefined ? null : withoutIntegrationKey(item) as BoardIntegration;
  }

  async createIntegration(boardId: string, input: BoardIntegrationCreateInput, actor: BoardActor): Promise<BoardIntegration> {
    await this.assertBoardAccess(boardId, actor, 'manage');
    await assertIntegrationUrl(input.url);
    const items = await this.repository.listItems(boardId);
    const timestamp = now();
    const apiKey = input.apiKey ?? '';
    const integration: BoardIntegrationRecord = {
      boardId,
      integrationId: uuidv4(),
      name: input.name,
      type: 'webhook',
      enabled: input.enabled ?? true,
      url: input.url,
      secret: randomBytes(32).toString('hex'),
      ...(apiKey.length > 0 ? { apiKey } : {}),
      events: input.events,
      filters: {
        columnIds: input.filters?.columnIds ?? [],
        labelIds: input.filters?.labelIds ?? [],
      },
      include: {
        cardFields: input.include?.cardFields ?? false,
        fieldIds: input.include?.fieldIds ?? [],
        labels: input.include?.labels ?? false,
        assignees: input.include?.assignees ?? false,
        description: input.include?.description ?? false,
        changedFields: input.include?.changedFields ?? false,
        fileLinks: input.include?.fileLinks ?? false,
      },
      createdAt: timestamp,
      createdBy: normalizeEmail(actor.email),
      updatedAt: timestamp,
      itemKey: '',
    };
    const normalized = this.validateIntegration(integration, items);
    await this.repository.putItem({ ...normalized, itemKey: integrationKey(normalized.integrationId) });
    return withoutIntegrationKey(normalized as BoardIntegrationRecord) as BoardIntegration;
  }

  async updateIntegration(
    boardId: string,
    integrationId: string,
    input: BoardIntegrationUpdateInput,
    actor: BoardActor,
  ): Promise<BoardIntegration> {
    await this.assertBoardAccess(boardId, actor, 'manage');
    if (input.url !== undefined) await assertIntegrationUrl(input.url);
    const items = await this.repository.listItems(boardId);
    const current = items.filter(isIntegration).find((entry) => entry.integrationId === integrationId);
    if (current === undefined) throw new BoardNotFoundError('Integração não encontrada');
    const next: BoardIntegrationRecord = {
      ...current,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      ...(input.apiKey !== undefined ? { apiKey: input.apiKey } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.events !== undefined ? { events: input.events } : {}),
      ...(input.filters !== undefined ? {
        filters: {
          columnIds: input.filters.columnIds ?? current.filters.columnIds,
          labelIds: input.filters.labelIds ?? current.filters.labelIds,
        },
      } : {}),
      ...(input.include !== undefined ? {
        include: {
          cardFields: input.include.cardFields ?? current.include.cardFields,
          fieldIds: input.include.fieldIds ?? current.include.fieldIds,
          labels: input.include.labels ?? current.include.labels,
          assignees: input.include.assignees ?? current.include.assignees,
          description: input.include.description ?? current.include.description,
          changedFields: input.include.changedFields ?? current.include.changedFields,
          fileLinks: input.include.fileLinks ?? current.include.fileLinks,
        },
      } : {}),
      updatedAt: now(),
    };
    const normalized = this.validateIntegration(next, items);
    const isClearingApiKey = input.apiKey !== undefined && input.apiKey.length === 0;
    const updated = await this.repository.updateItem(
      boardId,
      current.itemKey,
      {
        name: normalized.name,
        url: normalized.url,
        ...(input.apiKey !== undefined && !isClearingApiKey ? { apiKey: normalized.apiKey } : {}),
        enabled: normalized.enabled,
        events: normalized.events,
        filters: normalized.filters,
        include: normalized.include,
        updatedAt: normalized.updatedAt,
      },
      isClearingApiKey ? ['apiKey'] : [],
    );
    if (updated === null) throw new BoardNotFoundError('Integração não encontrada');
    return withoutIntegrationKey(updated as BoardIntegrationRecord) as BoardIntegration;
  }

  async deleteIntegration(boardId: string, integrationId: string, actor: BoardActor): Promise<void> {
    await this.assertBoardAccess(boardId, actor, 'manage');
    const items = await this.repository.listItems(boardId);
    const current = items.filter(isIntegration).find((entry) => entry.integrationId === integrationId);
    if (current === undefined) throw new BoardNotFoundError('Integração não encontrada');
    await this.repository.deleteItem(boardId, current.itemKey);
  }

  async updateIntegrationLastDelivery(
    boardId: string,
    integrationId: string,
    lastDelivery: BoardIntegration['lastDelivery'],
  ): Promise<void> {
    const items = await this.repository.listItems(boardId);
    const current = items.filter(isIntegration).find((entry) => entry.integrationId === integrationId);
    if (current === undefined) return;
    await this.repository.updateItem(boardId, current.itemKey, {
      ...(lastDelivery !== undefined ? { lastDelivery } : {}),
      updatedAt: now(),
    });
  }

  async assertBoardAccess(
    boardId: string,
    actor: BoardActor,
    requirement: BoardRequirement,
  ): Promise<Board> {
    const board = await this.requireBoard(boardId);
    const role = this.accessRole(board, actor);
    const allowed = requirement === 'view'
      ? role !== null
      : requirement === 'write'
        ? role === 'owner' || role === 'admin' || role === 'write'
        : requirement === 'manage'
          ? role === 'owner' || role === 'admin'
          : role === 'owner';
    if (!allowed) throw new BoardForbiddenError();
    return board;
  }

  async addMember(boardId: string, member: BoardMember, actor: BoardActor): Promise<BoardMember> {
    const board = await this.assertBoardAccess(boardId, actor, 'manage');
    const email = normalizeEmail(member.email);
    const ownerEmail = board.createdByEmail === undefined ? '' : normalizeEmail(board.createdByEmail);
    if (email === ownerEmail) {
      throw new BoardConflictError('O criador do quadro já é administrador');
    }
    const current = (board.members ?? []).filter((item) => normalizeEmail(item.email) !== email);
    const next: BoardMember = { ...member, email };
    const updated = await this.repository.updateBoard(boardId, {
      members: [...current, next],
      updatedAt: now(),
    });
    if (updated === null) throw new BoardNotFoundError('Board não encontrado');
    return next;
  }

  async removeMember(boardId: string, email: string, actor: BoardActor): Promise<void> {
    const board = await this.assertBoardAccess(boardId, actor, 'manage');
    const normalized = normalizeEmail(email);
    const ownerEmail = board.createdByEmail === undefined ? '' : normalizeEmail(board.createdByEmail);
    if (normalized === ownerEmail) {
      throw new BoardConflictError('Não é possível remover o criador do quadro');
    }
    const current = board.members ?? [];
    if (!current.some((item) => normalizeEmail(item.email) === normalized)) {
      throw new BoardNotFoundError('Membro não encontrado');
    }
    const timestamp = now();
    await this.repository.updateBoard(boardId, {
      members: current.filter((item) => normalizeEmail(item.email) !== normalized),
      updatedAt: timestamp,
    });
    const items = await this.repository.listItems(boardId);
    await Promise.all(items.filter(isCard).filter((card) => card.removedAt === undefined).map((card) => {
      const assignees = card.assigneeEmails ?? [];
      if (!assignees.some((item) => normalizeEmail(item) === normalized)) return Promise.resolve();
      const nextAssignees = assignees.filter((item) => normalizeEmail(item) !== normalized);
      return this.repository.updateItem(boardId, card.itemKey, {
        assigneeEmails: nextAssignees,
        history: this.appendCardHistory(card, historyEntry(
          'updated',
          `Responsável ${normalized} removido do quadro`,
          actor.userId,
          actor.email,
          timestamp,
        )),
        updatedAt: timestamp,
        updatedBy: actor.userId,
      });
    }));
    await this.replaceNotificationRules(boardId, (rules) => rules
      .map((rule) => ({
        ...rule,
        recipientEmails: rule.recipientEmails.filter((recipient) => normalizeEmail(recipient) !== normalized),
      }))
      .filter((rule) => rule.recipientEmails.length > 0));
  }

  private validateIntegration(integration: BoardIntegration, items: readonly BoardItemRecord[]): BoardIntegration {
    const columns = new Set(items.filter(isColumn).map((column) => column.columnId));
    const labels = new Set(items.filter(isLabel).map((label) => label.labelId));
    const fields = new Map(items.filter(isTemplate).flatMap((template) => template.fields.map((field) => [field.fieldId, field] as const)));
    if (new Set(integration.events).size !== integration.events.length) {
      throw fieldError('events', 'Evento duplicado');
    }
    for (const columnId of integration.filters.columnIds) {
      if (!columns.has(columnId)) throw fieldError('filters.columnIds', 'Coluna inválida');
    }
    for (const labelId of integration.filters.labelIds) {
      if (!labels.has(labelId)) throw fieldError('filters.labelIds', 'Label inválida');
    }
    for (const fieldId of integration.include.fieldIds) {
      const field = fields.get(fieldId);
      if (field === undefined) throw fieldError('include.fieldIds', 'Campo inválido');
    }
    const hasFileField = integration.include.fieldIds.some((fieldId) => {
      const field = fields.get(fieldId);
      return field?.type === 'file' || field?.type === 'files';
    });
    if (integration.include.fileLinks && !hasFileField) {
      throw fieldError('include.fileLinks', 'Selecione ao menos um campo de arquivo');
    }
    return integration;
  }

  private validateNotificationRules(
    board: Board,
    items: readonly BoardItemRecord[],
    rules: readonly BoardNotificationRule[],
  ): BoardNotificationRule[] {
    const columns = new Set(items.filter(isColumn).map((column) => column.columnId));
    const allowed = new Set<string>();
    if (board.createdByEmail !== undefined && board.createdByEmail.trim().length > 0) {
      allowed.add(normalizeEmail(board.createdByEmail));
    }
    for (const member of board.members ?? []) allowed.add(normalizeEmail(member.email));
    const ids = new Set<string>();
    const movedColumns = new Set<string>();
    const eventRules = new Map<string, number>();
    const normalized = rules.map((rule, index) => {
      if (ids.has(rule.id)) throw fieldError('notificationRules', `Regra ${String(index + 1)} duplicada`);
      ids.add(rule.id);
      if (rule.event === 'CARD_MOVED_TO_COLUMN') {
        if (rule.columnId === undefined) throw fieldError('notificationRules', 'Informe a coluna da regra');
        if (!columns.has(rule.columnId)) throw fieldError('notificationRules', 'Coluna da regra inválida');
        if (movedColumns.has(rule.columnId)) throw fieldError('notificationRules', 'Existe mais de uma regra para esta coluna');
        movedColumns.add(rule.columnId);
      } else {
        if (rule.columnId !== undefined) throw fieldError('notificationRules', 'Somente regras de movimentação aceitam coluna');
        const count = (eventRules.get(rule.event) ?? 0) + 1;
        eventRules.set(rule.event, count);
        if (count > 1) throw fieldError('notificationRules', 'Existe mais de uma regra para este evento');
      }
      const recipientEmails = [...new Set(rule.recipientEmails.map(normalizeEmail))];
      if (recipientEmails.length === 0) throw fieldError('notificationRules', 'Informe ao menos um destinatário');
      if (recipientEmails.length > 20) throw fieldError('notificationRules', 'Limite de 20 destinatários por regra');
      for (const recipient of recipientEmails) {
        if (!allowed.has(recipient)) throw fieldError('notificationRules', 'Participante inválido');
      }
      return {
        id: rule.id,
        event: rule.event,
        ...(rule.columnId !== undefined ? { columnId: rule.columnId } : {}),
        recipientEmails,
        enabled: rule.enabled,
      };
    });
    if (Buffer.byteLength(JSON.stringify(normalized), 'utf8') > 64 * 1024) {
      throw fieldError('notificationRules', 'Regras excedem o limite de 64 KB');
    }
    return normalized;
  }

  private async replaceNotificationRules(
    boardId: string,
    transform: (rules: readonly BoardNotificationRule[]) => readonly BoardNotificationRule[],
  ): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const board = await this.repository.getBoard(boardId);
      if (board === null || board.archivedAt !== undefined) return;
      const current = board.notificationRules ?? [];
      const next = transform(current);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      const updated = await this.repository.updateBoardNotificationRules(
        boardId,
        next,
        board.notificationRulesVersion ?? 0,
        now(),
      );
      if (updated !== null) return;
    }
    log.warn('Não foi possível limpar regras de notificação', { boardId });
  }

  private accessRole(board: Board, actor: BoardActor): BoardAccessRole | null {
    const email = normalizeEmail(actor.email);
    if (
      board.createdBy === actor.userId
      || (email.length > 0 && board.createdByEmail !== undefined && normalizeEmail(board.createdByEmail) === email)
    ) {
      return 'owner';
    }
    const member = (board.members ?? []).find((item) => normalizeEmail(item.email) === email);
    return member?.role ?? null;
  }

  private appendCardHistory(card: BoardCardRecord, entry: BoardCardHistoryEntry): BoardCardHistoryEntry[] {
    const current = card.history ?? [];
    const next = current.length > 0
      ? [...current, entry]
      : [historyEntry('created', 'Card criado', card.createdBy, '', card.createdAt), entry];
    return next.slice(-100);
  }

  private async requireBoard(boardId: string): Promise<Board> {
    const board = await this.repository.getBoard(boardId);
    if (board === null || board.archivedAt !== undefined) throw new BoardNotFoundError('Board não encontrado');
    return board;
  }

  private async touchBoard(boardId: string, timestamp: string): Promise<void> {
    await this.repository.updateBoard(boardId, { updatedAt: timestamp });
  }

  private normalizeFields(fields: readonly TemplateFieldInput[]): BoardTemplateField[] {
    const seen = new Set<string>();
    return fields.map((field, index) => {
      const fieldId = field.fieldId ?? uuidv4();
      if (seen.has(fieldId)) throw fieldError('fields', 'Campo duplicado no template');
      seen.add(fieldId);
      if (field.type === 'select' && (field.options === undefined || field.options.length === 0)) {
        throw fieldError(field.label, 'Informe as opções do campo de seleção');
      }
      return {
        fieldId,
        label: field.label,
        type: field.type,
        required: field.required ?? false,
        ...(field.type === 'select' ? { options: field.options ?? [] } : {}),
        position: index,
      };
    });
  }

  private validateAssignees(board: Board, emails: readonly string[]): string[] {
    const allowed = new Set<string>();
    if (board.createdByEmail !== undefined && board.createdByEmail.trim().length > 0) {
      allowed.add(normalizeEmail(board.createdByEmail));
    }
    for (const member of board.members ?? []) allowed.add(normalizeEmail(member.email));
    const unique = [...new Set(emails.map(normalizeEmail))];
    for (const email of unique) {
      if (!allowed.has(email)) throw fieldError('assigneeEmails', 'Participante inválido');
    }
    return unique;
  }

  private validateLabels(items: readonly BoardItemRecord[], labelIds: readonly string[]): BoardLabelRecord[] {
    const labels = items.filter(isLabel);
    const unique = [...new Set(labelIds)];
    return unique.map((labelId) => {
      const label = labels.find((item) => item.labelId === labelId);
      if (label === undefined) throw fieldError('labelIds', 'Label inválida');
      return label;
    });
  }

  private validateFieldValues(
    template: BoardTemplateRecord | undefined,
    values: Readonly<Record<string, BoardFieldValue>>,
  ): Record<string, BoardFieldValue> {
    if (template === undefined) {
      return {};
    }
    const fields = sortByPosition(template.fields);
    const result: Record<string, BoardFieldValue> = {};
    for (const field of fields) {
      const value = values[field.fieldId];
      const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
      if (empty) {
        if (field.required) throw fieldError(field.label, 'Campo obrigatório');
        continue;
      }
      if (field.type === 'file') {
        if (!isBoardFile(value)) throw fieldError(field.label, 'Arquivo inválido');
        result[field.fieldId] = value;
        continue;
      }
      if (field.type === 'files') {
        if (!Array.isArray(value) || !value.every(isBoardFile)) throw fieldError(field.label, 'Arquivos inválidos');
        result[field.fieldId] = value;
        continue;
      }
      if (field.type === 'number' && typeof value !== 'number') {
        throw fieldError(field.label, 'Informe um número válido');
      }
      if (field.type === 'checkbox' && typeof value !== 'boolean') {
        throw fieldError(field.label, 'Informe verdadeiro ou falso');
      }
      if (field.type === 'select' && (typeof value !== 'string' || !(field.options ?? []).includes(value))) {
        throw fieldError(field.label, 'Selecione uma opção válida');
      }
      if (field.type === 'date' && (typeof value !== 'string' || !isValidIsoDate(value))) {
        throw fieldError(field.label, 'Informe uma data válida');
      }
      if (field.type === 'email' && (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
        throw fieldError(field.label, 'Informe um e-mail válido');
      }
      if (field.type === 'url') {
        if (typeof value !== 'string') throw fieldError(field.label, 'Informe uma URL válida');
        try {
          const parsed = new URL(value);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            throw new Error('Protocolo inválido');
          }
        } catch {
          throw fieldError(field.label, 'Informe uma URL válida');
        }
      }
      if (['text', 'longText', 'phone', 'email', 'url', 'date', 'select'].includes(field.type) && typeof value !== 'string') {
        throw fieldError(field.label, 'Informe um texto válido');
      }
      result[field.fieldId] = value;
    }
    if (Buffer.byteLength(JSON.stringify(result), 'utf8') > MAX_CARD_FIELD_BYTES) {
      throw fieldError('fieldValues', 'Campos do card excedem o limite de 180 KB');
    }
    return result;
  }

  private toView(
    board: Board,
    items: readonly BoardItemRecord[],
    accessRole?: BoardAccessRole,
  ): BoardView {
    const columns = sortByPosition(items.filter(isColumn).filter((column) => column.archivedAt === undefined)).map(withoutItemKey);
    const archivedColumns = sortByPosition(items.filter(isColumn).filter((column) => column.archivedAt !== undefined)).map(withoutItemKey);
    const activeColumnIds = new Set(columns.map((column) => column.columnId));
    const labels = [...items.filter(isLabel)].sort((a, b) => a.name.localeCompare(b.name)).map(withoutItemKey);
    const templates = [...items.filter(isTemplate)].sort((a, b) => a.name.localeCompare(b.name)).map(withoutItemKey);
    const cards = items.filter(isCard)
      .filter((card) => card.archivedAt === undefined && card.removedAt === undefined && activeColumnIds.has(card.columnId))
      .sort(compareCardsByPin)
      .map(withoutItemKey);
    return { board, columns, archivedColumns, labels, templates, cards, ...(accessRole !== undefined ? { accessRole } : {}) };
  }
}
