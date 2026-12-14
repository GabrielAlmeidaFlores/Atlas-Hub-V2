import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { APIGatewayRequestAuthorizerEvent } from 'aws-lambda';
import { automationIdFromPath, buildAutomationPolicy, handler } from './api-authorizer.js';

const METHOD_ARN = 'arn:aws:execute-api:sa-east-1:123:api/dev/POST/automations/auto-1';

test('automation token path only accepts POST /automations/{automationId}', () => {
  assert.equal(automationIdFromPath('automations/auto-1', 'POST'), 'auto-1');
  assert.equal(automationIdFromPath('automations/auto-1', 'GET'), undefined);
  assert.equal(automationIdFromPath('automations/auto-1/executions', 'POST'), undefined);
  assert.equal(automationIdFromPath('admin/boards/board-1/automations', 'POST'), undefined);
  assert.equal(automationIdFromPath('automations/', 'POST'), undefined);
});

test('buildAutomationPolicy allows matching token and denies mismatched hash', () => {
  const token = 'autm_secret';
  const hash = createHash('sha256').update(token).digest('hex');
  const allowed = buildAutomationPolicy(token, 'auto-1', 'board-1', hash, METHOD_ARN);
  assert.equal(allowed.policyDocument.Statement[0]?.Effect, 'Allow');
  assert.equal(allowed.context?.['authType'], 'automation');
  assert.equal(allowed.context?.['automationId'], 'auto-1');
  assert.equal(allowed.context?.['boardId'], 'board-1');

  const denied = buildAutomationPolicy('autm_other', 'auto-1', 'board-1', hash, METHOD_ARN);
  assert.equal(denied.policyDocument.Statement[0]?.Effect, 'Deny');
});

function authorizerEvent(authorization: string): APIGatewayRequestAuthorizerEvent {
  return {
    type: 'REQUEST',
    methodArn: METHOD_ARN,
    resource: '/automations/{automationId}',
    path: '/automations/auto-1',
    httpMethod: 'POST',
    headers: { Authorization: authorization },
    queryStringParameters: {},
    pathParameters: {},
    stageVariables: {},
    requestContext: {},
  } as unknown as APIGatewayRequestAuthorizerEvent;
}

test('authorizer denies atl_ token on automations path', async () => {
  const result = await handler(authorizerEvent('Bearer atl_some_token'));
  assert.equal(result.policyDocument.Statement[0]?.Effect, 'Deny');
});

test('authorizer denies Cognito token on automations path', async () => {
  const result = await handler(authorizerEvent('Bearer fake.cognito.token'));
  assert.equal(result.policyDocument.Statement[0]?.Effect, 'Deny');
});
