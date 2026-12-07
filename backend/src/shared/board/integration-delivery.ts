import { randomUUID } from 'node:crypto';
import { QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { db } from '../db/index.js';
import { Tables } from '../core/tables.js';
import { ValidationError } from '../http/validators.js';
import type { BoardIntegrationDelivery } from './integration-types.js';

const TTL_SECONDS = 30 * 24 * 60 * 60;
const CARD_DELIVERIES_INDEX = 'cardId-createdAt-index';

function expiresAt(): number {
  return Math.floor(Date.now() / 1000) + TTL_SECONDS;
}

export function newDeliveryId(): string {
  return `${new Date().toISOString()}-${randomUUID()}`;
}

export async function beginDelivery(input: {
  readonly integrationId: string;
  readonly deliveryId: string;
  readonly boardId: string;
  readonly cardId: string;
  readonly event: BoardIntegrationDelivery['event'];
}): Promise<void> {
  const now = new Date().toISOString();
  await db.send(new UpdateCommand({
    TableName: Tables.BOARD_INTEGRATION_DELIVERIES,
    Key: { integrationId: input.integrationId, deliveryId: input.deliveryId },
    UpdateExpression: 'SET boardId = :boardId, cardId = :cardId, #event = :event, #status = :status, createdAt = if_not_exists(createdAt, :now), updatedAt = :now, expiresAt = :expiresAt ADD attempts :one',
    ExpressionAttributeNames: { '#event': 'event', '#status': 'status' },
    ExpressionAttributeValues: {
      ':boardId': input.boardId,
      ':cardId': input.cardId,
      ':event': input.event,
      ':status': 'pending',
      ':now': now,
      ':expiresAt': expiresAt(),
      ':one': 1,
    },
  }));
}

export async function finishDelivery(input: {
  readonly integrationId: string;
  readonly deliveryId: string;
  readonly status: BoardIntegrationDelivery['status'];
  readonly httpStatus?: number;
  readonly error?: string;
}): Promise<void> {
  const names: Record<string, string> = { '#status': 'status' };
  if (input.error !== undefined) names['#error'] = 'error';
  await db.send(new UpdateCommand({
    TableName: Tables.BOARD_INTEGRATION_DELIVERIES,
    Key: { integrationId: input.integrationId, deliveryId: input.deliveryId },
    UpdateExpression: 'SET #status = :status, updatedAt = :now, expiresAt = :expiresAt' +
      (input.httpStatus !== undefined ? ', httpStatus = :httpStatus' : '') +
      (input.error !== undefined ? ', #error = :error' : ''),
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: {
      ':status': input.status,
      ':now': new Date().toISOString(),
      ':expiresAt': expiresAt(),
      ...(input.httpStatus !== undefined ? { ':httpStatus': input.httpStatus } : {}),
      ...(input.error !== undefined ? { ':error': input.error } : {}),
    },
  }));
}

export interface DeliveryPage {
  readonly items: readonly BoardIntegrationDelivery[];
  readonly nextCursor?: string;
}

function parseCardCursor(cursor: string, cardId: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8')) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Cursor inválido');
    }
    const key = parsed as Record<string, unknown>;
    if (key['cardId'] !== cardId || typeof key['createdAt'] !== 'string') {
      throw new Error('Cursor inválido');
    }
    return key;
  } catch {
    throw new ValidationError([{ field: 'cursor', message: 'Cursor inválido' }]);
  }
}

function parseCursor(cursor: string, integrationId: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8')) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Cursor inválido');
    }
    const key = parsed as Record<string, unknown>;
    if (key['integrationId'] !== integrationId || typeof key['deliveryId'] !== 'string') {
      throw new Error('Cursor inválido');
    }
    return key;
  } catch {
    throw new ValidationError([{ field: 'cursor', message: 'Cursor inválido' }]);
  }
}

export async function listDeliveries(integrationId: string, limit = 20, cursor?: string): Promise<DeliveryPage> {
  const result = await db.send(new QueryCommand({
    TableName: Tables.BOARD_INTEGRATION_DELIVERIES,
    KeyConditionExpression: 'integrationId = :integrationId',
    ExpressionAttributeValues: { ':integrationId': integrationId },
    ScanIndexForward: false,
    Limit: Math.min(Math.max(limit, 1), 50),
    ...(cursor !== undefined && cursor !== '' ? { ExclusiveStartKey: parseCursor(cursor, integrationId) } : {}),
  }));
  return {
    items: (result.Items ?? []) as BoardIntegrationDelivery[],
    ...(result.LastEvaluatedKey !== undefined ? { nextCursor: Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64') } : {}),
  };
}

export async function listCardDeliveries(
  boardId: string,
  cardId: string,
  limit = 20,
  cursor?: string,
): Promise<DeliveryPage> {
  const result = await db.send(new QueryCommand({
    TableName: Tables.BOARD_INTEGRATION_DELIVERIES,
    IndexName: CARD_DELIVERIES_INDEX,
    KeyConditionExpression: 'cardId = :cardId',
    FilterExpression: 'boardId = :boardId',
    ExpressionAttributeValues: { ':cardId': cardId, ':boardId': boardId },
    ScanIndexForward: false,
    Limit: Math.min(Math.max(limit, 1), 50),
    ...(cursor !== undefined && cursor !== '' ? { ExclusiveStartKey: parseCardCursor(cursor, cardId) } : {}),
  }));
  return {
    items: (result.Items ?? []) as BoardIntegrationDelivery[],
    ...(result.LastEvaluatedKey !== undefined ? { nextCursor: Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64') } : {}),
  };
}
