import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoardService } from '../board/service.js';
import { MemoryBoardRepository } from '../board/testing/memory-repository.js';
import { MemoryBoardAutomationRepository } from './testing/memory-repository.js';
import { BoardAutomationService } from './service.js';
import { AutomationError } from './errors.js';
import type { BoardAutomationCreateInput } from './types.js';

const NOW = Date.parse('2026-12-14T12:00:00.000Z');

async function setup(): Promise<{
  readonly boardService: BoardService;
  readonly service: BoardAutomationService;
  readonly repository: MemoryBoardAutomationRepository;
  readonly boardId: string;
  readonly columnId: string;
}> {
  const boardService = new BoardService(new MemoryBoardRepository());
  const view = await boardService.createBoard({ name: 'Leads' }, 'admin-1');
  const columnId = view.columns[0]?.columnId;
  assert.ok(columnId !== undefined);
  const repository = new MemoryBoardAutomationRepository();
  const service = new BoardAutomationService(repository, boardService, { now: () => NOW });
  return { boardService, service, repository, boardId: view.board.boardId, columnId };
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
