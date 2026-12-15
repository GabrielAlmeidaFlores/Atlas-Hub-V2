import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ConditionalCheckFailedException, db } from '../db/index.js';
import { Tables } from '../core/tables.js';
import type { BoardAutomationRepository } from './repository.js';
import type {
  AutomationExecution,
  AutomationExecutionPage,
  BoardAutomation,
  IdempotencyRecord,
} from './types.js';

const IDEMPOTENCY_PREFIX = 'IDEMP#';
const EXECUTION_PREFIX = 'EXEC#';
const RATE_PREFIX = 'RATE#';

function idempotencySk(keyHash: string): string {
  return `${IDEMPOTENCY_PREFIX}${keyHash}`;
}

function executionSk(createdAt: string, executionId: string): string {
  return `${EXECUTION_PREFIX}${createdAt}#${executionId}`;
}

function rateSk(epochMinute: number): string {
  return `${RATE_PREFIX}${String(epochMinute)}`;
}

function encodeCursor(key: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(key)).toString('base64');
}

function decodeCursor(cursor: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(cursor, 'base64').toString('utf8')) as Record<string, unknown>;
}

function toAutomation(item: Record<string, unknown>): BoardAutomation {
  return item as unknown as BoardAutomation;
}

function toIdempotency(item: Record<string, unknown>): IdempotencyRecord {
  const record = { ...item };
  delete record['sk'];
  return record as unknown as IdempotencyRecord;
}

function toExecution(item: Record<string, unknown>): AutomationExecution {
  const record = { ...item };
  delete record['sk'];
  return record as unknown as AutomationExecution;
}

export class DynamoBoardAutomationRepository implements BoardAutomationRepository {
  async listByBoard(boardId: string): Promise<readonly BoardAutomation[]> {
    const result = await db.send(new QueryCommand({
      TableName: Tables.BOARD_AUTOMATIONS,
      IndexName: 'boardId-createdAt-index',
      KeyConditionExpression: 'boardId = :boardId',
      ExpressionAttributeValues: { ':boardId': boardId },
      ScanIndexForward: false,
    }));
    return (result.Items ?? []).map((item) => toAutomation(item as Record<string, unknown>));
  }

  async getById(automationId: string): Promise<BoardAutomation | null> {
    const result = await db.send(new GetCommand({
      TableName: Tables.BOARD_AUTOMATIONS,
      Key: { automationId },
    }));
    return result.Item === undefined ? null : toAutomation(result.Item as Record<string, unknown>);
  }

  async put(automation: BoardAutomation): Promise<void> {
    await db.send(new PutCommand({
      TableName: Tables.BOARD_AUTOMATIONS,
      Item: automation,
      ConditionExpression: 'attribute_not_exists(automationId)',
    }));
  }

  async update(automation: BoardAutomation): Promise<void> {
    await db.send(new PutCommand({
      TableName: Tables.BOARD_AUTOMATIONS,
      Item: automation,
      ConditionExpression: 'attribute_exists(automationId)',
    }));
  }

  async delete(automationId: string): Promise<void> {
    await db.send(new DeleteCommand({
      TableName: Tables.BOARD_AUTOMATIONS,
      Key: { automationId },
    }));
  }

  async getIdempotency(automationId: string, idempotencyKeyHash: string): Promise<IdempotencyRecord | null> {
    const result = await db.send(new GetCommand({
      TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
      Key: { automationId, sk: idempotencySk(idempotencyKeyHash) },
    }));
    return result.Item === undefined ? null : toIdempotency(result.Item as Record<string, unknown>);
  }

  async reserveIdempotency(record: IdempotencyRecord): Promise<boolean> {
    try {
      await db.send(new PutCommand({
        TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
        Item: { ...record, sk: idempotencySk(record.idempotencyKeyHash) },
        ConditionExpression: 'attribute_not_exists(sk)',
      }));
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  async claimExpiredIdempotency(
    automationId: string,
    idempotencyKeyHash: string,
    attemptId: string,
    leaseExpiresAt: string,
    nowIso: string,
  ): Promise<boolean> {
    try {
      await db.send(new UpdateCommand({
        TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
        Key: { automationId, sk: idempotencySk(idempotencyKeyHash) },
        UpdateExpression: 'SET #status = :inProgress, attemptId = :attemptId, leaseExpiresAt = :lease, updatedAt = :now',
        ConditionExpression: '#status = :inProgress AND leaseExpiresAt <= :now',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':inProgress': 'in_progress',
          ':attemptId': attemptId,
          ':lease': leaseExpiresAt,
          ':now': nowIso,
        },
      }));
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  async updateIdempotency(
    automationId: string,
    idempotencyKeyHash: string,
    patch: Partial<IdempotencyRecord>,
  ): Promise<void> {
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
    if (entries.length === 0) return;
    const sets: string[] = [];
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    entries.forEach(([key, value], index) => {
      names[`#f${String(index)}`] = key;
      values[`:v${String(index)}`] = value;
      sets.push(`#f${String(index)} = :v${String(index)}`);
    });
    await db.send(new UpdateCommand({
      TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
      Key: { automationId, sk: idempotencySk(idempotencyKeyHash) },
      UpdateExpression: `SET ${sets.join(', ')}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
    }));
  }

  async putExecution(execution: AutomationExecution): Promise<void> {
    await db.send(new PutCommand({
      TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
      Item: { ...execution, sk: executionSk(execution.createdAt, execution.executionId) },
    }));
  }

  async listExecutions(automationId: string, limit: number, cursor?: string): Promise<AutomationExecutionPage> {
    const result = await db.send(new QueryCommand({
      TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
      KeyConditionExpression: 'automationId = :automationId AND begins_with(sk, :prefix)',
      ExpressionAttributeValues: { ':automationId': automationId, ':prefix': EXECUTION_PREFIX },
      ScanIndexForward: false,
      Limit: limit,
      ...(cursor !== undefined && cursor.length > 0 ? { ExclusiveStartKey: decodeCursor(cursor) } : {}),
    }));
    const items = (result.Items ?? []).map((item) => toExecution(item as Record<string, unknown>));
    const nextCursor = result.LastEvaluatedKey === undefined ? undefined : encodeCursor(result.LastEvaluatedKey as Record<string, unknown>);
    return { items, ...(nextCursor !== undefined ? { nextCursor } : {}) };
  }

  async listExecutionsByCard(
    cardId: string,
    boardId: string,
    limit: number,
  ): Promise<AutomationExecutionPage> {
    const result = await db.send(new QueryCommand({
      TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
      IndexName: 'cardId-createdAt-index',
      KeyConditionExpression: 'cardId = :cardId',
      FilterExpression: 'boardId = :boardId',
      ExpressionAttributeValues: { ':cardId': cardId, ':boardId': boardId },
      ScanIndexForward: false,
      Limit: Math.min(Math.max(limit, 1), 50),
    }));
    return {
      items: (result.Items ?? []).map((item) => toExecution(item as Record<string, unknown>)),
    };
  }

  async incrementRateLimit(
    automationId: string,
    epochMinute: number,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    try {
      await db.send(new UpdateCommand({
        TableName: Tables.BOARD_AUTOMATION_EXECUTIONS,
        Key: { automationId, sk: rateSk(epochMinute) },
        UpdateExpression: 'ADD #count :one SET expiresAt = :expiresAt',
        ConditionExpression: 'attribute_not_exists(#count) OR #count < :limit',
        ExpressionAttributeNames: { '#count': 'count' },
        ExpressionAttributeValues: {
          ':one': 1,
          ':limit': limit,
          ':expiresAt': nowSeconds + ttlSeconds,
        },
      }));
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }
}
