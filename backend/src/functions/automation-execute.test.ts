import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import { createAutomationExecuteHandler } from './automation-execute.js';
import { ValidationError } from '../shared/http/validators.js';
import type { BoardAutomationService } from '../shared/board-automation/service.js';

function event(body: unknown): APIGatewayProxyEvent {
  return {
    httpMethod: 'POST',
    resource: '/automations/{automationId}',
    path: '/automations/auto-1',
    headers: {},
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    pathParameters: { automationId: 'auto-1' },
    stageVariables: null,
    body: JSON.stringify(body),
    isBase64Encoded: false,
    requestContext: {
      requestId: 'req-1',
      authorizer: { authType: 'automation', automationId: 'auto-1' },
    } as unknown as APIGatewayProxyEvent['requestContext'],
  } as APIGatewayProxyEvent;
}

test('public handler rejects context without authType automation', async () => {
  const fakeService = {
    getById: async () => null,
    extractIdempotencyKey: () => 'key-1',
    execute: async () => {
      throw new Error('não deve executar');
    },
  } as unknown as BoardAutomationService;
  const handler = createAutomationExecuteHandler(fakeService);
  const invalid = event({});
  invalid.requestContext.authorizer = { authType: 'token', automationId: 'auto-1' } as never;
  const response = await handler(invalid);
  assert.equal(response.statusCode, 401);
});

test('public handler returns 400 for ValidationError from service', async () => {
  const automation = {
    automationId: 'auto-1',
    boardId: 'board-1',
    idempotencyConfig: { source: 'header' },
  };
  const fakeService = {
    getById: async () => automation,
    extractIdempotencyKey: () => 'key-1',
    execute: async () => {
      throw new ValidationError([{ field: 'Idempotency-Key', message: 'Chave de idempotência obrigatória' }]);
    },
  } as unknown as BoardAutomationService;
  const handler = createAutomationExecuteHandler(fakeService);
  const response = await handler(event({}));
  assert.equal(response.statusCode, 400);
  const body = JSON.parse(response.body) as { error: string; fields: unknown[] };
  assert.equal(body.error, 'VALIDATION_ERROR');
  assert.equal(body.fields.length, 1);
});
