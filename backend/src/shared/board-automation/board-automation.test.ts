import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoardConflictError } from '../board/errors.js';
import { BoardService } from '../board/service.js';
import { MemoryBoardRepository } from '../board/testing/memory-repository.js';
import { ValidationError } from '../http/validators.js';
import { MemoryBoardAutomationRepository } from './testing/memory-repository.js';
import { BoardAutomationService } from './service.js';
import { AutomationError } from './errors.js';
import type { BoardAutomationCreateInput } from './types.js';

const NOW = Date.parse('2026-12-14T12:00:00.000Z');

async function setup(): Promise<{
  readonly boardService: BoardService;
  readonly service: BoardAutomationService;
  readonly repository: MemoryBoardAutomationRepository;
  readonly boardRepository: MemoryBoardRepository;
  readonly boardId: string;
  readonly columnId: string;
}> {
  const boardRepository = new MemoryBoardRepository();
  const boardService = new BoardService(boardRepository);
  const view = await boardService.createBoard({ name: 'Leads' }, 'admin-1');
  const columnId = view.columns[0]?.columnId;
  assert.ok(columnId !== undefined);
  const repository = new MemoryBoardAutomationRepository();
  const service = new BoardAutomationService(repository, boardService, { now: () => NOW });
  return { boardService, service, repository, boardRepository, boardId: view.board.boardId, columnId };
}

function createInput(columnId: string, overrides: Partial<BoardAutomationCreateInput> = {}): BoardAutomationCreateInput {
  return {
    name: 'Criar card',
    actionType: 'card.create',
    mapping: [
      { target: 'columnId', source: 'fixed', value: columnId },
      { target: 'title', source: 'body', path: 'nome', required: true },
    ],
    idempotencyConfig: { source: 'header' },
    rateLimitPerMinute: 10,
    ...overrides,
  };
}

test('creates automation, validates dry-run without mutation and executes card.create', async () => {
  const { boardService, service, boardId, columnId } = await setup();
  const created = await service.create(boardId, createInput(columnId), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  assert.ok(created.token?.startsWith('autm_'));
  assert.equal(JSON.stringify(created.automation).includes('tokenHash'), false);

  const dryRun = await service.testDryRun(boardId, created.automation.automationId, { nome: 'Lead Teste' });
  assert.equal(dryRun['valid'], true);
  const before = await boardService.getBoard(boardId);
  assert.equal(before.cards.length, 0);

  const result = await service.execute({
    automationId: created.automation.automationId,
    payload: { nome: 'Lead Teste' },
    idempotencyKey: 'key-1',
  });
  assert.equal(result.status, 'success');
  assert.equal(result.operation, 'created');
  assert.ok(result.cardId !== undefined);
  const after = await boardService.getBoard(boardId);
  assert.equal(after.cards.length, 1);
  assert.equal(after.cards[0]?.cardId, result.cardId);

  const replay = await service.execute({
    automationId: created.automation.automationId,
    payload: { nome: 'Lead Teste' },
    idempotencyKey: 'key-1',
  });
  assert.equal(replay.cardId, result.cardId);
  assert.equal((await boardService.getBoard(boardId)).cards.length, 1);

  await assert.rejects(
    service.execute({
      automationId: created.automation.automationId,
      payload: { nome: 'Outro payload' },
      idempotencyKey: 'key-1',
    }),
    (error: unknown) => error instanceof AutomationError && error.code === 'IDEMPOTENCY_KEY_REUSED' && error.statusCode === 409,
  );
  assert.equal((await boardService.getBoard(boardId)).cards.length, 1);
});

test('requires idempotency key and rejects invalid payload without consuming it', async () => {
  const { service, boardId, columnId } = await setup();
  const created = await service.create(boardId, createInput(columnId), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  await assert.rejects(
    service.execute({ automationId: created.automation.automationId, payload: { nome: 'Lead' }, idempotencyKey: undefined }),
    (error: unknown) => error instanceof Error && error.name === 'ValidationError',
  );
  await assert.rejects(
    service.execute({ automationId: created.automation.automationId, payload: {}, idempotencyKey: 'key-invalid' }),
    (error: unknown) => error instanceof AutomationError && error.statusCode === 400,
  );
  const result = await service.execute({
    automationId: created.automation.automationId,
    payload: { nome: 'Lead' },
    idempotencyKey: 'key-invalid',
  });
  assert.equal(result.operation, 'created');
});

test('card.upsert updates existing cardId and creates when cardId is absent', async () => {
  const { boardService, service, boardId, columnId } = await setup();
  const created = await service.create(boardId, createInput(columnId, {
    name: 'Upsert',
    actionType: 'card.upsert',
    mapping: [
      { target: 'cardId', source: 'body', path: 'cardId' },
      { target: 'columnId', source: 'fixed', value: columnId },
      { target: 'title', source: 'body', path: 'nome', required: true },
    ],
  }), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  const existing = await boardService.createCard(boardId, { columnId, title: 'Antigo' }, 'admin-1');
  const updated = await service.execute({
    automationId: created.automation.automationId,
    payload: { cardId: existing.cardId, nome: 'Atualizado' },
    idempotencyKey: 'upsert-1',
  });
  assert.equal(updated.operation, 'updated');
  assert.equal(updated.cardId, existing.cardId);
  const createdCard = await service.execute({
    automationId: created.automation.automationId,
    payload: { nome: 'Novo' },
    idempotencyKey: 'upsert-2',
  });
  assert.equal(createdCard.operation, 'created');
  assert.notEqual(createdCard.cardId, existing.cardId);
});

test('card.move uses columnId and cardId mappings', async () => {
  const { boardService, service, boardId, columnId } = await setup();
  const view = await boardService.getBoard(boardId);
  const targetColumnId = view.columns[1]?.columnId;
  assert.ok(targetColumnId !== undefined);
  const card = await boardService.createCard(boardId, { columnId, title: 'Mover' }, 'admin-1');
  const created = await service.create(boardId, createInput(columnId, {
    name: 'Mover',
    actionType: 'card.move',
    mapping: [
      { target: 'cardId', source: 'body', path: 'cardId' },
      { target: 'columnId', source: 'body', path: 'destino' },
    ],
  }), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  const result = await service.execute({
    automationId: created.automation.automationId,
    payload: { cardId: card.cardId, destino: targetColumnId },
    idempotencyKey: 'move-1',
  });
  assert.equal(result.operation, 'moved');
  const board = await boardService.getBoard(boardId);
  assert.equal(board.cards.find((item) => item.cardId === card.cardId)?.columnId, targetColumnId);
});

test('card.move with fromColumnId moves only cards in source column and returns skipped otherwise', async () => {
  const { boardService, service, boardId, columnId } = await setup();
  const view = await boardService.getBoard(boardId);
  const targetColumnId = view.columns[1]?.columnId;
  assert.ok(targetColumnId !== undefined);
  const created = await service.create(boardId, createInput(columnId, {
    name: 'Mover de qualificação',
    actionType: 'card.move',
    actionConfig: { fromColumnId: columnId },
    mapping: [
      { target: 'cardId', source: 'body', path: 'cardId' },
      { target: 'columnId', source: 'fixed', value: targetColumnId },
    ],
  }), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  const inSource = await boardService.createCard(boardId, { columnId, title: 'Na origem' }, 'admin-1');
  const inTarget = await boardService.createCard(boardId, { columnId: targetColumnId, title: 'Fora da origem' }, 'admin-1');
  const moved = await service.execute({
    automationId: created.automation.automationId,
    payload: { cardId: inSource.cardId },
    idempotencyKey: 'move-source-1',
  });
  assert.equal(moved.operation, 'moved');
  const skipped = await service.execute({
    automationId: created.automation.automationId,
    payload: { cardId: inTarget.cardId },
    idempotencyKey: 'move-source-2',
  });
  assert.equal(skipped.operation, 'skipped');
  assert.equal(skipped.result?.['reason'], 'SOURCE_COLUMN_MISMATCH');
  const board = await boardService.getBoard(boardId);
  assert.equal(board.cards.find((item) => item.cardId === inSource.cardId)?.columnId, targetColumnId);
  assert.equal(board.cards.find((item) => item.cardId === inTarget.cardId)?.columnId, targetColumnId);
  const dryRun = await service.testDryRun(boardId, created.automation.automationId, { cardId: inTarget.cardId });
  assert.equal(dryRun['skipped'], true);
  assert.equal(dryRun['reason'], 'SOURCE_COLUMN_MISMATCH');
});

test('card.move rejects invalid source config and action changes with residual fromColumnId', async () => {
  const { boardService, service, boardId, columnId } = await setup();
  const view = await boardService.getBoard(boardId);
  const targetColumnId = view.columns[1]?.columnId;
  assert.ok(targetColumnId !== undefined);
  await assert.rejects(
    service.create(boardId, createInput(columnId, {
      actionType: 'card.move',
      actionConfig: { fromColumnId: '00000000-0000-4000-8000-000000000000' },
      mapping: [
        { target: 'cardId', source: 'body', path: 'cardId' },
        { target: 'columnId', source: 'fixed', value: targetColumnId },
      ],
    }), { userId: 'admin-1', email: 'admin1@atlashub.com' }),
    (error: unknown) => error instanceof ValidationError && error.fields.some((field) => field.field === 'actionConfig.fromColumnId'),
  );
  await assert.rejects(
    service.create(boardId, createInput(columnId, {
      actionType: 'card.create',
      actionConfig: { fromColumnId: columnId },
    }), { userId: 'admin-1', email: 'admin1@atlashub.com' }),
    (error: unknown) => error instanceof ValidationError,
  );
  const automation = await service.create(boardId, createInput(columnId, {
    actionType: 'card.move',
    actionConfig: { fromColumnId: columnId },
    mapping: [
      { target: 'cardId', source: 'body', path: 'cardId' },
      { target: 'columnId', source: 'fixed', value: targetColumnId },
    ],
  }), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  await assert.rejects(
    service.update(boardId, automation.automation.automationId, { actionType: 'card.create' }, { userId: 'admin-1', email: 'admin1@atlashub.com' }),
    (error: unknown) => error instanceof ValidationError,
  );
  const updated = await service.update(boardId, automation.automation.automationId, {
    actionType: 'card.create',
    actionConfig: {},
    mapping: [
      { target: 'columnId', source: 'fixed', value: columnId },
      { target: 'title', source: 'body', path: 'title', required: true },
    ],
  }, { userId: 'admin-1', email: 'admin1@atlashub.com' });
  assert.equal(updated.actionConfig['fromColumnId'], undefined);
});

test('card.move expectedColumnId condition rejects concurrent column change atomically', async () => {
  const { boardService, boardId, columnId } = await setup();
  const view = await boardService.getBoard(boardId);
  const targetColumnId = view.columns[1]?.columnId;
  assert.ok(targetColumnId !== undefined);
  const card = await boardService.createCard(boardId, { columnId: targetColumnId, title: 'Movida antes' }, 'admin-1');
  await assert.rejects(
    boardService.moveCard(boardId, card.cardId, { columnId: targetColumnId, position: 0 }, 'admin-1', '', undefined, columnId),
    (error: unknown) => error instanceof BoardConflictError,
  );
  const after = await boardService.getBoard(boardId);
  assert.equal(after.cards.find((item) => item.cardId === card.cardId)?.columnId, targetColumnId);
});

test('listCardExecutions returns only executions for the requested card with automation name', async () => {
  const { service, boardId, columnId } = await setup();
  const created = await service.create(boardId, createInput(columnId, { name: 'Criar card CRM' }), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  const first = await service.execute({
    automationId: created.automation.automationId,
    payload: { nome: 'Primeiro' },
    idempotencyKey: 'card-history-1',
  });
  const second = await service.execute({
    automationId: created.automation.automationId,
    payload: { nome: 'Segundo' },
    idempotencyKey: 'card-history-2',
  });
  assert.ok(first.cardId !== undefined && second.cardId !== undefined);
  const page = await service.listCardExecutions(boardId, first.cardId);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]?.cardId, first.cardId);
  assert.equal(page.items[0]?.automationName, 'Criar card CRM');
  assert.equal(page.items.some((item) => item.cardId === second.cardId), false);
});

test('listCardExecutions includes failed executions for an existing card', async () => {
  const { boardService, service, boardId, columnId } = await setup();
  const card = await boardService.createCard(boardId, { columnId, title: 'Card com histórico' }, 'admin-1');
  const created = await service.create(boardId, createInput(columnId, {
    name: 'Mover pelo CRM',
    actionType: 'card.move',
    mapping: [
      { target: 'cardId', source: 'fixed', value: card.cardId, required: true },
      { target: 'columnId', source: 'fixed', value: columnId, required: true },
    ],
  }), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  boardService.moveCard = async () => {
    throw new ValidationError([{ field: 'columnId', message: 'Coluna inválida' }]);
  };
  await assert.rejects(
    () => service.execute({
      automationId: created.automation.automationId,
      payload: {},
      idempotencyKey: 'card-failed-1',
    }),
    (error: unknown) => error instanceof AutomationError && error.code === 'VALIDATION_ERROR',
  );
  const page = await service.listCardExecutions(boardId, card.cardId);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]?.cardId, card.cardId);
  assert.equal(page.items[0]?.status, 'failed');
  assert.equal(page.items[0]?.automationName, 'Mover pelo CRM');
});

test('update clears description when null is sent', async () => {
  const { service, boardId, columnId } = await setup();
  const created = await service.create(boardId, createInput(columnId, { description: 'Descrição inicial' }), { userId: 'admin-1', email: 'admin1@atlashub.com' });
  assert.equal(created.automation.description, 'Descrição inicial');
  const updated = await service.update(boardId, created.automation.automationId, { description: null }, { userId: 'admin-1', email: 'admin1@atlashub.com' });
  assert.equal(updated.description, undefined);
});

test('notification actor resolves automation label', async () => {
  const { actorFromImage } = await import('../board/notification-event.js');
  const label = actorFromImage?.({
    history: [{
      action: 'moved',
      userId: 'automation:auto-1',
      actorType: 'automation',
      automationId: 'auto-1',
      automationName: 'Mover CRM',
    }],
  });
  assert.equal(label, 'Automação "Mover CRM"');
});
