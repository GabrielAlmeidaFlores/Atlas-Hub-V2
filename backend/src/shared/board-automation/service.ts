import { randomBytes, timingSafeEqual } from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { BoardService } from '../board/service.js';
import type { BoardCard } from '../board/types.js';
import { BoardConflictError, BoardForbiddenError, BoardNotFoundError } from '../board/errors.js';
import { cardCreateSchema, cardMoveSchema, cardUpdateSchema } from '../board/validation.js';
import { createLogger } from '../core/logger.js';
import { ValidationError, validate } from '../http/validators.js';
import { AutomationError, AutomationNotFoundError } from './errors.js';
import { validateAutomationActionConfig, validateAutomationMapping } from './validation.js';
import {
  buildRequestHash,
  normalizeIdempotencyKey,
  resolveMapping,
  sanitizePreview,
  sha256,
} from './mapping.js';
import type { BoardAutomationRepository } from './repository.js';
import type {
  AutomationExecution,
  AutomationExecutionPage,
  AutomationResult,
  BoardAutomation,
  BoardAutomationCreateInput,
  BoardAutomationPublic,
  BoardAutomationUpdateInput,
  IdempotencyRecord,
} from './types.js';

const TOKEN_PREFIX = 'autm_';
const DEFAULT_RATE_LIMIT = 60;
const DEFAULT_LEASE_SECONDS = 60;
const TTL_SECONDS = 30 * 24 * 60 * 60;
const RATE_TTL_SECONDS = 120;
const AUTOMATION_USER_PREFIX = 'automation:';
const CARD_ID_SCHEMA = z.string().uuid();
const FROM_COLUMN_FIELD = 'fromColumnId';
const log = createLogger('boardAutomation');

interface MoveSourceState {
  readonly skipped: boolean;
  readonly reason?: 'SOURCE_COLUMN_MISMATCH' | 'SOURCE_COLUMN_UNAVAILABLE';
  readonly currentColumnId?: string;
  readonly expectedSourceColumnId?: string;
  readonly message?: string;
}

function readFromColumnId(actionConfig: Readonly<Record<string, unknown>>): string | undefined {
  const value = actionConfig[FROM_COLUMN_FIELD];
  const isString = typeof value === 'string' && value.length > 0;
  return isString ? value : undefined;
}

function sourceColumnError(): ValidationError {
  return new ValidationError([
    { field: `actionConfig.${FROM_COLUMN_FIELD}`, message: 'Coluna de origem inválida' },
  ]);
}

function clearDescription(automation: BoardAutomation): BoardAutomation {
  const record: Record<string, unknown> = { ...automation };
  delete record['description'];
  return record as unknown as BoardAutomation;
}

export interface BoardAutomationServiceOptions {
  readonly now?: () => number;
  readonly executionEnabled?: boolean;
}

export interface AutomationMutationResult {
  readonly automation: BoardAutomationPublic;
  readonly token?: string;
}

function publicAutomation(automation: BoardAutomation): BoardAutomationPublic {
  const { tokenHash: _tokenHash, ...rest } = automation;
  return { ...rest, tokenSet: true };
}

function generateToken(): { readonly token: string; readonly tokenHash: string; readonly tokenPrefix: string } {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  return { token, tokenHash: sha256(token), tokenPrefix: token.slice(0, 12) };
}

function expiresAtIso(nowMs: number, offsetSeconds: number): string {
  return new Date(nowMs + offsetSeconds * 1000).toISOString();
}

function ttlEpoch(nowMs: number): number {
  return Math.floor(nowMs / 1000) + TTL_SECONDS;
}

function isActiveCard(card: BoardCard): boolean {
  return card.archivedAt === undefined && card.removedAt === undefined;
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function pickUpdateInput(mapped: Record<string, unknown>): Record<string, unknown> {
  const allowed = ['title', 'description', 'templateId', 'fieldValues', 'labelIds', 'assigneeEmails', 'pinned'];
  const result: Record<string, unknown> = {};
  for (const key of allowed) {
    if (hasOwn(mapped, key)) result[key] = mapped[key];
  }
  return result;
}

function pickCreateInput(mapped: Record<string, unknown>): Record<string, unknown> {
  const allowed = ['columnId', 'title', 'description', 'templateId', 'fieldValues', 'labelIds', 'assigneeEmails'];
  const result: Record<string, unknown> = {};
  for (const key of allowed) {
    if (hasOwn(mapped, key)) result[key] = mapped[key];
  }
  return result;
}

function readKeyFromBody(payload: Record<string, unknown>, path: string): string | undefined {
  const normalized = path.startsWith('body.') ? path.slice(5) : path;
  let current: unknown = payload;
  for (const part of normalized.split('.').filter((item) => item.length > 0)) {
    if (current === null || typeof current !== 'object' || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' && current.trim().length > 0 ? current.trim() : undefined;
}

export class BoardAutomationService {
  private readonly now: () => number;
  private readonly executionEnabled: boolean;

  constructor(
    private readonly repository: BoardAutomationRepository,
    private readonly boards: BoardService,
    options: BoardAutomationServiceOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.executionEnabled = options.executionEnabled ?? true;
  }

  async getById(automationId: string): Promise<BoardAutomation | null> {
    return this.repository.getById(automationId);
  }

  async listByBoard(boardId: string): Promise<readonly BoardAutomationPublic[]> {
    const items = await this.repository.listByBoard(boardId);
    return items.map(publicAutomation);
  }

  async getByBoard(boardId: string, automationId: string): Promise<BoardAutomationPublic> {
    const automation = await this.getForBoard(boardId, automationId);
    return publicAutomation(automation);
  }

  private async getForBoard(boardId: string, automationId: string): Promise<BoardAutomation> {
    const automation = await this.repository.getById(automationId);
    if (automation === null || automation.boardId !== boardId) throw new AutomationNotFoundError();
    return automation;
  }

  private async validateActionConfigForBoard(
    boardId: string,
    actionType: string,
    actionConfig: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    validateAutomationActionConfig(actionType, actionConfig);
    const fromColumnId = readFromColumnId(actionConfig);
    const hasFromColumnId = fromColumnId !== undefined;
    if (!hasFromColumnId) return;
    const view = await this.boards.getBoard(boardId);
    const column = view.columns.find((item) => item.columnId === fromColumnId && item.archivedAt === undefined);
    const isColumnMissing = column === undefined;
    if (isColumnMissing) throw sourceColumnError();
  }

  async create(
    boardId: string,
    input: BoardAutomationCreateInput,
    actor: { readonly userId: string; readonly email: string },
  ): Promise<AutomationMutationResult> {
    validateAutomationMapping(input.actionType, input.mapping);
    const actionConfig = input.actionConfig ?? {};
    await this.validateActionConfigForBoard(boardId, input.actionType, actionConfig);
    const timestamp = new Date(this.now()).toISOString();
    const token = generateToken();
    const automation: BoardAutomation = {
      automationId: uuidv4(),
      boardId,
      name: input.name,
      ...(input.description !== undefined && input.description.length > 0 ? { description: input.description } : {}),
      enabled: input.enabled ?? true,
      actionType: input.actionType,
      actionConfig,
      mapping: input.mapping,
      idempotencyConfig: input.idempotencyConfig,
      rateLimitPerMinute: input.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT,
      tokenHash: token.tokenHash,
      tokenPrefix: token.tokenPrefix,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actor.userId,
      updatedBy: actor.userId,
    };
    await this.repository.put(automation);
    return { automation: publicAutomation(automation), token: token.token };
  }

  async update(
    boardId: string,
    automationId: string,
    input: BoardAutomationUpdateInput,
    actor: { readonly userId: string; readonly email: string },
  ): Promise<BoardAutomationPublic> {
    const current = await this.getForBoard(boardId, automationId);
    const nextAction = input.actionType ?? current.actionType;
    const nextMapping = input.mapping ?? current.mapping;
    const nextActionConfig = input.actionConfig ?? current.actionConfig;
    validateAutomationMapping(nextAction, nextMapping);
    await this.validateActionConfigForBoard(boardId, nextAction, nextActionConfig);
    const timestamp = new Date(this.now()).toISOString();
    const isDescriptionCleared = input.description === null || input.description === '';
    const base = isDescriptionCleared ? clearDescription(current) : current;
    const next: BoardAutomation = {
      ...base,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined && input.description !== null && input.description.length > 0 ? { description: input.description } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.actionType !== undefined ? { actionType: input.actionType } : {}),
      ...(input.actionConfig !== undefined ? { actionConfig: input.actionConfig } : {}),
      ...(input.mapping !== undefined ? { mapping: input.mapping } : {}),
      ...(input.idempotencyConfig !== undefined ? { idempotencyConfig: input.idempotencyConfig } : {}),
      ...(input.rateLimitPerMinute !== undefined ? { rateLimitPerMinute: input.rateLimitPerMinute } : {}),
      updatedAt: timestamp,
      updatedBy: actor.userId,
    };
    await this.repository.update(next);
    return publicAutomation(next);
  }

  async remove(boardId: string, automationId: string): Promise<void> {
    await this.getForBoard(boardId, automationId);
    await this.repository.delete(automationId);
  }

  async rotateToken(boardId: string, automationId: string, actor: { readonly userId: string }): Promise<AutomationMutationResult> {
    const current = await this.getForBoard(boardId, automationId);
    const token = generateToken();
    const timestamp = new Date(this.now()).toISOString();
    const next: BoardAutomation = {
      ...current,
      tokenHash: token.tokenHash,
      tokenPrefix: token.tokenPrefix,
      updatedAt: timestamp,
      updatedBy: actor.userId,
    };
    await this.repository.update(next);
    return { automation: publicAutomation(next), token: token.token };
  }

  async listExecutions(
    boardId: string,
    automationId: string,
    limit: number,
    cursor?: string,
  ): Promise<AutomationExecutionPage> {
    await this.getForBoard(boardId, automationId);
    return this.repository.listExecutions(automationId, Math.min(Math.max(limit, 1), 50), cursor);
  }

  async listCardExecutions(
    boardId: string,
    cardId: string,
    limit = 50,
  ): Promise<AutomationExecutionPage> {
    const [page, automations] = await Promise.all([
      this.repository.listExecutionsByCard(cardId, boardId, limit),
      this.repository.listByBoard(boardId),
    ]);
    const names = new Map(automations.map((automation) => [automation.automationId, automation.name]));
    const items = page.items.map((execution) => ({
      ...execution,
      automationName: names.get(execution.automationId) ?? execution.automationId,
    }));
    return { items };
  }

  async testDryRun(
    boardId: string,
    automationId: string,
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const automation = await this.getForBoard(boardId, automationId);
    const nowIso = new Date(this.now()).toISOString();
    const mapped = resolveMapping(automation.mapping, payload, nowIso);
    const preview = await this.previewAction(automation, mapped, undefined);
    return {
      valid: true,
      action: automation.actionType,
      ...(preview.cardId !== undefined ? { cardId: preview.cardId } : {}),
      ...(preview.columnId !== undefined ? { columnId: preview.columnId } : {}),
      ...(preview.skipped === true ? { skipped: true, reason: preview.reason } : {}),
      ...(preview.currentColumnId !== undefined ? { currentColumnId: preview.currentColumnId } : {}),
      ...(preview.expectedSourceColumnId !== undefined ? { expectedSourceColumnId: preview.expectedSourceColumnId } : {}),
      changesPreview: preview.changes,
    };
  }

  private async resolveMoveSourceState(
    automation: BoardAutomation,
    cardId: string,
  ): Promise<MoveSourceState> {
    const fromColumnId = readFromColumnId(automation.actionConfig);
    const hasFromColumnId = fromColumnId !== undefined;
    if (!hasFromColumnId) return { skipped: false };
    const view = await this.boards.getBoard(automation.boardId);
    const card = view.cards.find((item) => item.cardId === cardId && item.archivedAt === undefined && item.removedAt === undefined);
    const isCardMissing = card === undefined;
    if (isCardMissing) return { skipped: false };
    const expectedColumn = view.columns.find((item) => item.columnId === fromColumnId && item.archivedAt === undefined);
    const isExpectedColumnMissing = expectedColumn === undefined;
    if (isExpectedColumnMissing) {
      return {
        skipped: true,
        reason: 'SOURCE_COLUMN_UNAVAILABLE',
        currentColumnId: card.columnId,
        expectedSourceColumnId: fromColumnId,
        message: 'Movimento ignorado: coluna de origem não está disponível',
      };
    }
    const isDifferentColumn = card.columnId !== fromColumnId;
    if (isDifferentColumn) {
      const currentName = view.columns.find((item) => item.columnId === card.columnId)?.name ?? card.columnId;
      return {
        skipped: true,
        reason: 'SOURCE_COLUMN_MISMATCH',
        currentColumnId: card.columnId,
        expectedSourceColumnId: fromColumnId,
        message: `Movimento ignorado: card está em “${currentName}”, não em “${expectedColumn.name}”`,
      };
    }
    return { skipped: false };
  }

  private async previewAction(
    automation: BoardAutomation,
    mapped: Record<string, unknown>,
    operationCardId: string | undefined,
  ): Promise<{ readonly action: 'create' | 'update' | 'move' | 'archive'; readonly cardId?: string; readonly columnId?: string; readonly changes: readonly string[]; readonly skipped?: boolean | undefined; readonly reason?: string | undefined; readonly currentColumnId?: string | undefined; readonly expectedSourceColumnId?: string | undefined }> {
    if (automation.actionType === 'card.create') {
      const input = validate(cardCreateSchema, pickCreateInput(mapped));
      return this.boards.previewCardCreate(automation.boardId, input);
    }
    if (automation.actionType === 'card.update') {
      const cardId = validate(CARD_ID_SCHEMA, mapped['cardId']);
      const input = validate(cardUpdateSchema, pickUpdateInput(mapped));
      return this.boards.previewCardUpdate(automation.boardId, cardId, input);
    }
    if (automation.actionType === 'card.move') {
      const cardId = validate(CARD_ID_SCHEMA, mapped['cardId']);
      const position = await this.resolveMovePosition(automation.boardId, cardId, mapped);
      const input = validate(cardMoveSchema, { columnId: mapped['columnId'], position });
      const preview = await this.boards.previewCardMove(automation.boardId, cardId, input);
      const sourceState = await this.resolveMoveSourceState(automation, cardId);
      if (sourceState.skipped) {
        return {
          ...preview,
          skipped: true,
          reason: sourceState.reason,
          currentColumnId: sourceState.currentColumnId,
          expectedSourceColumnId: sourceState.expectedSourceColumnId,
          changes: [sourceState.message ?? 'Movimento ignorado'],
        };
      }
      return preview;
    }
    if (automation.actionType === 'card.archive') {
      const cardId = validate(CARD_ID_SCHEMA, mapped['cardId']);
      return this.boards.previewCardArchive(automation.boardId, cardId);
    }
    const upsert = await this.resolveUpsert(automation.boardId, mapped, operationCardId);
    if (upsert.existing === true) {
      const input = validate(cardUpdateSchema, pickUpdateInput(mapped));
      return this.boards.previewCardUpdate(automation.boardId, upsert.cardId, input);
    }
    const input = validate(cardCreateSchema, pickCreateInput(mapped));
    const preview = await this.boards.previewCardCreate(automation.boardId, input);
    return { ...preview, ...(operationCardId !== undefined ? { cardId: operationCardId } : {}) };
  }

  private async resolveMovePosition(boardId: string, cardId: string, mapped: Record<string, unknown>): Promise<number> {
    if (typeof mapped['position'] === 'number') return mapped['position'];
    const view = await this.boards.getBoard(boardId);
    const columnId = mapped['columnId'];
    if (typeof columnId !== 'string') throw new ValidationError([{ field: 'columnId', message: 'Campo obrigatório' }]);
    return view.cards.filter((card) => card.columnId === columnId && card.cardId !== cardId && isActiveCard(card)).length;
  }

  private async resolveUpsert(
    boardId: string,
    mapped: Record<string, unknown>,
    operationCardId: string | undefined,
  ): Promise<{ readonly existing: false } | { readonly existing: true; readonly cardId: string }> {
    const rawCardId = mapped['cardId'];
    if (rawCardId === undefined || rawCardId === null) return { existing: false };
    const cardId = validate(CARD_ID_SCHEMA, rawCardId);
    if (operationCardId !== undefined && operationCardId === cardId) return { existing: true, cardId };
    const view = await this.boards.getBoard(boardId);
    const card = view.cards.find((item) => item.cardId === cardId && isActiveCard(item));
    return card === undefined ? { existing: false } : { existing: true, cardId };
  }

  private async executeAction(
    automation: BoardAutomation,
    mapped: Record<string, unknown>,
    operationCardId: string | undefined,
    recoveryCard: BoardCard | undefined,
  ): Promise<{ readonly operation: string; readonly cardId?: string; readonly result?: Record<string, unknown> }> {
    const actor = { automationId: automation.automationId, automationName: automation.name };
    const userId = `${AUTOMATION_USER_PREFIX}${automation.automationId}`;
    if (recoveryCard !== undefined) {
      return { operation: 'created', cardId: recoveryCard.cardId, result: { recovered: true, cardNumber: recoveryCard.cardNumber } };
    }
    if (automation.actionType === 'card.create') {
      const input = validate(cardCreateSchema, pickCreateInput(mapped));
      const card = await this.boards.createCard(automation.boardId, input, userId, '', actor, operationCardId);
      return { operation: 'created', cardId: card.cardId, result: { cardNumber: card.cardNumber, columnId: card.columnId } };
    }
    if (automation.actionType === 'card.update') {
      const cardId = validate(CARD_ID_SCHEMA, mapped['cardId']);
      const input = validate(cardUpdateSchema, pickUpdateInput(mapped));
      const card = await this.boards.updateCard(automation.boardId, cardId, input, userId, '', actor);
      return { operation: 'updated', cardId: card.cardId };
    }
    if (automation.actionType === 'card.move') {
      const cardId = validate(CARD_ID_SCHEMA, mapped['cardId']);
      const sourceState = await this.resolveMoveSourceState(automation, cardId);
      if (sourceState.skipped) {
        return {
          operation: 'skipped',
          cardId,
          result: {
            skipped: true,
            reason: sourceState.reason,
            currentColumnId: sourceState.currentColumnId,
            expectedSourceColumnId: sourceState.expectedSourceColumnId,
          },
        };
      }
      const position = await this.resolveMovePosition(automation.boardId, cardId, mapped);
      const input = validate(cardMoveSchema, { columnId: mapped['columnId'], position });
      const expectedColumnId = readFromColumnId(automation.actionConfig);
      try {
        const card = await this.boards.moveCard(automation.boardId, cardId, input, userId, '', actor, expectedColumnId);
        return { operation: 'moved', cardId: card.cardId, result: { columnId: card.columnId, position: card.position } };
      } catch (error) {
        const isConflict = error instanceof BoardConflictError && expectedColumnId !== undefined;
        if (!isConflict) throw error;
        const retryState = await this.resolveMoveSourceState(automation, cardId);
        if (!retryState.skipped) throw error;
        return {
          operation: 'skipped',
          cardId,
          result: {
            skipped: true,
            reason: retryState.reason,
            currentColumnId: retryState.currentColumnId,
            expectedSourceColumnId: retryState.expectedSourceColumnId,
          },
        };
      }
    }
    if (automation.actionType === 'card.archive') {
      const cardId = validate(CARD_ID_SCHEMA, mapped['cardId']);
      const card = await this.boards.archiveCard(automation.boardId, cardId, userId, '', actor);
      return { operation: 'archived', cardId: card.cardId };
    }
    const upsert = await this.resolveUpsert(automation.boardId, mapped, operationCardId);
    if (upsert.existing === true) {
      const input = validate(cardUpdateSchema, pickUpdateInput(mapped));
      const card = await this.boards.updateCard(automation.boardId, upsert.cardId, input, userId, '', actor);
      return { operation: 'updated', cardId: card.cardId };
    }
    const input = validate(cardCreateSchema, pickCreateInput(mapped));
    const card = await this.boards.createCard(automation.boardId, input, userId, '', actor, operationCardId);
    return { operation: 'created', cardId: card.cardId, result: { cardNumber: card.cardNumber, columnId: card.columnId } };
  }

  async execute(input: {
    readonly automationId: string;
    readonly payload: Record<string, unknown>;
    readonly idempotencyKey: string | undefined;
    readonly requestId?: string;
  }): Promise<AutomationResult> {
    const startedAt = this.now();
    if (!this.executionEnabled) throw new AutomationError(503, 'AUTOMATIONS_DISABLED', 'Automações desabilitadas');
    const automation = await this.repository.getById(input.automationId);
    if (automation === null) throw new AutomationNotFoundError();
    if (!automation.enabled) throw new AutomationError(403, 'AUTOMATION_DISABLED', 'Automação desativada');
    const key = input.idempotencyKey === undefined ? '' : normalizeIdempotencyKey(input.idempotencyKey);
    if (key.length === 0) throw new ValidationError([{ field: 'Idempotency-Key', message: 'Chave de idempotência obrigatória' }]);
    const idempotencyKeyHash = sha256(key);
    const requestHash = buildRequestHash(automation, input.payload);
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    let existing = await this.repository.getIdempotency(automation.automationId, idempotencyKeyHash);
    let recovered = false;
    let operationCardId = existing?.operationCardId;
    let attemptId = uuidv4();
    let leaseExpiresAt = expiresAtIso(nowMs, DEFAULT_LEASE_SECONDS);

    if (existing !== null) {
      if (existing.requestHash !== requestHash) throw new AutomationError(409, 'IDEMPOTENCY_KEY_REUSED', 'Chave de idempotência reutilizada com payload diferente');
      if (existing.status === 'completed') return this.resultFromRecord(existing);
      if (existing.status === 'failed') throw this.errorFromRecord(existing);
      if (existing.leaseExpiresAt > nowIso) {
        throw new AutomationError(409, 'IDEMPOTENCY_IN_PROGRESS', 'Requisição com esta chave em execução', { retryAfterSeconds: 5 });
      }
      recovered = true;
    }

    const minute = Math.floor(nowMs / 60000);
    const rateAllowed = await this.repository.incrementRateLimit(automation.automationId, minute, automation.rateLimitPerMinute, RATE_TTL_SECONDS);
    if (!rateAllowed) throw new AutomationError(429, 'RATE_LIMITED', 'Limite de requisições excedido', { retryAfterSeconds: 60 });

    let mapped: Record<string, unknown>;
    let executionCardId = operationCardId;
    try {
      const view = await this.boards.getBoard(automation.boardId);
      mapped = resolveMapping(automation.mapping, input.payload, nowIso);
      const mappedCardId = mapped['cardId'];
      if (typeof mappedCardId === 'string' && mappedCardId.length > 0) executionCardId = mappedCardId;
      const needsCreate = automation.actionType === 'card.create'
        || (automation.actionType === 'card.upsert' && (await this.resolveUpsert(automation.boardId, mapped, operationCardId)).existing === false);
      if (needsCreate && operationCardId === undefined) operationCardId = uuidv4();
      if (operationCardId !== undefined) executionCardId = operationCardId;
      const recoveryCard = recovered && operationCardId !== undefined
        ? view.cards.find((card) => card.cardId === operationCardId)
        : undefined;
      await this.previewAction(automation, mapped, operationCardId);
      if (existing === null) {
        const record: IdempotencyRecord = {
          automationId: automation.automationId,
          idempotencyKeyHash,
          requestHash,
          status: 'in_progress',
          attemptId,
          leaseExpiresAt,
          ...(operationCardId !== undefined ? { operationCardId } : {}),
          createdAt: nowIso,
          updatedAt: nowIso,
          expiresAt: ttlEpoch(nowMs),
        };
        const reserved = await this.repository.reserveIdempotency(record);
        if (!reserved) {
          const current = await this.repository.getIdempotency(automation.automationId, idempotencyKeyHash);
          if (current?.status === 'completed') return this.resultFromRecord(current);
          if (current?.status === 'failed') throw this.errorFromRecord(current);
          throw new AutomationError(409, 'IDEMPOTENCY_IN_PROGRESS', 'Requisição com esta chave em execução', { retryAfterSeconds: 5 });
        }
        existing = record;
      } else if (recovered) {
        const claimed = await this.repository.claimExpiredIdempotency(automation.automationId, idempotencyKeyHash, attemptId, leaseExpiresAt, nowIso);
        if (!claimed) throw new AutomationError(409, 'IDEMPOTENCY_IN_PROGRESS', 'Requisição com esta chave em execução', { retryAfterSeconds: 5 });
      }
      const outcome = await this.executeAction(automation, mapped, operationCardId, recoveryCard);
      const executionId = uuidv4();
      const durationMs = Math.max(0, this.now() - startedAt);
      const result: AutomationResult = {
        executionId,
        status: 'success',
        action: automation.actionType,
        operation: outcome.operation,
        ...(outcome.cardId !== undefined ? { cardId: outcome.cardId } : {}),
        ...(outcome.result !== undefined ? { result: outcome.result } : {}),
      };
      const response: Record<string, unknown> = {
        executionId: result.executionId,
        status: result.status,
        action: result.action,
        operation: result.operation,
        ...(result.cardId !== undefined ? { cardId: result.cardId } : {}),
        ...(result.result !== undefined ? { result: result.result } : {}),
      };
      const sanitized = sanitizePreview(mapped, automation.mapping);
      const execution: AutomationExecution = {
        automationId: automation.automationId,
        executionId,
        boardId: automation.boardId,
        actionType: automation.actionType,
        status: 'success',
        httpStatus: 200,
        ...(outcome.cardId !== undefined ? { cardId: outcome.cardId } : {}),
        operation: outcome.operation as NonNullable<AutomationExecution['operation']>,
        ...(input.requestId !== undefined ? { requestId: input.requestId } : {}),
        idempotencyKeyHash,
        requestPreview: sanitized.preview,
        previewTruncated: sanitized.truncated,
        response,
        durationMs,
        attemptId,
        recovered,
        createdAt: nowIso,
        updatedAt: new Date(this.now()).toISOString(),
        expiresAt: ttlEpoch(nowMs),
      };
      await this.repository.putExecution(execution);
      await this.repository.updateIdempotency(automation.automationId, idempotencyKeyHash, {
        status: 'completed',
        executionId,
        httpStatus: 200,
        response,
        updatedAt: execution.updatedAt,
      });
      return result;
    } catch (error) {
      const automationError = this.toAutomationError(error);
      const failedAt = new Date(this.now()).toISOString();
      const errorBody = {
        error: automationError.code,
        message: automationError.message,
        ...(automationError.fields !== undefined ? { fields: automationError.fields } : {}),
      };
      if (existing !== null) {
        await this.repository.updateIdempotency(automation.automationId, idempotencyKeyHash, {
          status: 'failed',
          httpStatus: automationError.statusCode,
          errorCode: automationError.code,
          errorMessage: automationError.message,
          ...(automationError.fields !== undefined ? { fields: automationError.fields } : {}),
          response: errorBody,
          updatedAt: failedAt,
        });
        const execution: AutomationExecution = {
          automationId: automation.automationId,
          executionId: uuidv4(),
          boardId: automation.boardId,
          actionType: automation.actionType,
          status: 'failed',
          httpStatus: automationError.statusCode,
          operation: 'failed',
          ...(executionCardId !== undefined ? { cardId: executionCardId } : {}),
          ...(input.requestId !== undefined ? { requestId: input.requestId } : {}),
          idempotencyKeyHash,
          errorCode: automationError.code,
          errorMessage: automationError.message,
          durationMs: Math.max(0, this.now() - startedAt),
          attemptId,
          recovered,
          createdAt: nowIso,
          updatedAt: failedAt,
          expiresAt: ttlEpoch(nowMs),
        };
        try {
          await this.repository.putExecution(execution);
        } catch (logError) {
          log.warn('Falha ao registrar execução com falha', {
            automationId: automation.automationId,
            error: logError instanceof Error ? logError.message : String(logError),
          });
        }
      }
      throw automationError;
    }
  }

  private resultFromRecord(record: IdempotencyRecord): AutomationResult {
    if (record.status === 'failed') throw this.errorFromRecord(record);
    const response = record.response ?? {};
    return {
      executionId: record.executionId ?? '',
      status: 'success',
      action: (response['action'] as AutomationResult['action'] | undefined) ?? 'card.create',
      operation: typeof response['operation'] === 'string' ? response['operation'] : 'updated',
      ...(typeof response['cardId'] === 'string' ? { cardId: response['cardId'] } : {}),
      ...(response['result'] !== null && typeof response['result'] === 'object' && !Array.isArray(response['result'])
        ? { result: response['result'] as Record<string, unknown> }
        : {}),
    };
  }

  private errorFromRecord(record: IdempotencyRecord): AutomationError {
    return new AutomationError(
      record.httpStatus ?? 500,
      record.errorCode ?? 'INTERNAL_ERROR',
      record.errorMessage ?? 'Erro ao executar automação',
      record.fields !== undefined ? { fields: record.fields } : undefined,
    );
  }

  private toAutomationError(error: unknown): AutomationError {
    if (error instanceof AutomationError) return error;
    if (error instanceof ValidationError) {
      return new AutomationError(400, 'VALIDATION_ERROR', error.message, { fields: error.fields });
    }
    if (error instanceof BoardForbiddenError) return new AutomationError(403, 'FORBIDDEN', error.message);
    if (error instanceof BoardConflictError) return new AutomationError(409, 'CONFLICT', error.message);
    if (error instanceof BoardNotFoundError) {
      const isCard = error.message.toLowerCase().includes('card');
      const isBoard = error.message.toLowerCase().includes('board') || error.message.toLowerCase().includes('quadro');
      if (isBoard) return new AutomationError(403, 'BOARD_ARCHIVED', 'Board não encontrado ou arquivado');
      return new AutomationError(404, isCard ? 'CARD_NOT_FOUND' : 'NOT_FOUND', error.message);
    }
    return new AutomationError(500, 'INTERNAL_ERROR', error instanceof Error ? error.message : 'Erro interno');
  }

  verifyToken(token: string, tokenHash: string): boolean {
    const received = Buffer.from(sha256(token), 'hex');
    const expected = Buffer.from(tokenHash, 'hex');
    if (received.length !== expected.length) return false;
    return timingSafeEqual(received, expected);
  }

  extractIdempotencyKey(automation: BoardAutomation, headerValue: string | undefined, payload: Record<string, unknown>): string {
    if (automation.idempotencyConfig.source === 'header') return headerValue?.trim() ?? '';
    const path = automation.idempotencyConfig.bodyPath ?? '';
    return readKeyFromBody(payload, path) ?? '';
  }
}
