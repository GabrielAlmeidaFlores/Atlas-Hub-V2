import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import { createAdminBoardsHandler } from './admin-boards.js';
import { BoardService } from '../shared/board/service.js';
import { MemoryBoardRepository } from '../shared/board/testing/memory-repository.js';
import { BoardAutomationService } from '../shared/board-automation/service.js';
import { MemoryBoardAutomationRepository } from '../shared/board-automation/testing/memory-repository.js';

const ADMINS = [
  { id: 'admin-1', nome: 'Admin', email: 'admin1@atlashub.com', perfil: 'ADMIN_MASTER', ativo: true, criadoPor: 'seed', criadoEm: '2026-01-01T00:00:00.000Z' },
] as const;

function event(method: string, path: string, body?: unknown, params?: Record<string, string>): APIGatewayProxyEvent {
  return {
    httpMethod: method,
    resource: path,
    path,
    headers: {},
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    pathParameters: params ?? null,
    stageVariables: null,
    body: body === undefined ? null : JSON.stringify(body),
    isBase64Encoded: false,
    requestContext: {
      authorizer: {
        claims: {
          sub: 'admin-1',
          email: 'admin1@atlashub.com',
          'cognito:groups': 'ADMIN_MASTER',
        },
      },
    } as unknown as APIGatewayProxyEvent['requestContext'],
  } as APIGatewayProxyEvent;
}

test('admin automation routes create, list and dry-run automation', async () => {
  const boardService = new BoardService(new MemoryBoardRepository());
  const automationService = new BoardAutomationService(new MemoryBoardAutomationRepository(), boardService);
  const handler = createAdminBoardsHandler(boardService, async () => [...ADMINS], automationService);
  const createdBoard = await handler(event('POST', '/admin/boards', { name: 'Leads' }));
  const boardBody = JSON.parse(createdBoard.body) as { board: { board: { boardId: string }; columns: { columnId: string }[] } };
  const boardId = boardBody.board.board.boardId;
  const columnId = boardBody.board.columns[0]?.columnId;
  assert.ok(columnId !== undefined);

  const created = await handler(event('POST', `/admin/boards/${boardId}/automations`, {
    name: 'Criar card',
    actionType: 'card.create',
    mapping: [
      { target: 'columnId', source: 'fixed', value: columnId },
      { target: 'title', source: 'body', path: 'title', required: true },
    ],
    idempotencyConfig: { source: 'header' },
  }));
  assert.equal(created.statusCode, 201);
  const createdBody = JSON.parse(created.body) as { automation: { automationId: string }; token: string };
  assert.ok(createdBody.token.startsWith('autm_'));
  assert.equal(JSON.stringify(createdBody.automation).includes('tokenHash'), false);

  const list = await handler(event('GET', `/admin/boards/${boardId}/automations`));
  assert.equal(list.statusCode, 200);
  assert.equal((JSON.parse(list.body) as { items: unknown[] }).items.length, 1);

  const testResponse = await handler(event(
    'POST',
    `/admin/boards/${boardId}/automations/${createdBody.automation.automationId}/test`,
    { payload: { title: 'Teste' } },
  ));
  assert.equal(testResponse.statusCode, 200);
  assert.equal((JSON.parse(testResponse.body) as { valid: boolean }).valid, true);
  assert.equal((await boardService.getBoard(boardId)).cards.length, 0);
});
