import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { ConditionalCheckFailedException, db } from '../db/index.js';
import { Tables } from '../core/tables.js';
import { BoardConflictError } from './errors.js';
import type { Board, BoardNotificationRule } from './types.js';
import type {
  BoardCardMoveUpdate,
  BoardItemRecord,
  BoardRepository,
} from './repository.js';

function updateExpression(
  patch: Readonly<Record<string, unknown>>,
  removeFields: readonly string[] = [],
): {
  readonly expression: string;
  readonly names: Record<string, string>;
  readonly values: Record<string, unknown>;
} | null {
  const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
  if (entries.length === 0 && removeFields.length === 0) return null;
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  const sets = entries.map(([key, value], index) => {
    names[`#f${String(index)}`] = key;
    values[`:v${String(index)}`] = value;
    return `#f${String(index)} = :v${String(index)}`;
  });
  const removes = removeFields.map((field, index) => {
    names[`#r${String(index)}`] = field;
    return `#r${String(index)}`;
  });
  return {
    expression: [
      ...(sets.length === 0 ? [] : [`SET ${sets.join(', ')}`]),
      ...(removes.length === 0 ? [] : [`REMOVE ${removes.join(', ')}`]),
    ].join(' '),
    names,
    values,
  };
}

export class DynamoBoardRepository implements BoardRepository {
  async listBoards(): Promise<readonly Board[]> {
    const boards: Board[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const result = await db.send(new ScanCommand({
        TableName: Tables.BOARDS,
        FilterExpression: 'attribute_not_exists(archivedAt)',
        ExclusiveStartKey: startKey,
      }));
      boards.push(...((result.Items as Board[] | undefined) ?? []));
      startKey = result.LastEvaluatedKey;
    } while (startKey !== undefined);
    return boards;
  }

  async getBoard(boardId: string): Promise<Board | null> {
    const result = await db.send(new GetCommand({
      TableName: Tables.BOARDS,
      Key: { boardId },
    }));
    return (result.Item as Board | undefined) ?? null;
  }

  async putBoard(board: Board): Promise<void> {
    await db.send(new PutCommand({ TableName: Tables.BOARDS, Item: board }));
  }

  async updateBoard(boardId: string, patch: Partial<Board>): Promise<Board | null> {
    const update = updateExpression(patch as Record<string, unknown>);
    if (update === null) return this.getBoard(boardId);
    const result = await db.send(new UpdateCommand({
      TableName: Tables.BOARDS,
      Key: { boardId },
      UpdateExpression: update.expression,
      ExpressionAttributeNames: update.names,
      ExpressionAttributeValues: update.values,
      ConditionExpression: 'attribute_exists(boardId)',
      ReturnValues: 'ALL_NEW',
    }));
    return (result.Attributes as Board | undefined) ?? null;
  }

  async updateBoardNotificationRules(
    boardId: string,
    rules: readonly BoardNotificationRule[],
    expectedVersion: number,
    updatedAt: string,
  ): Promise<Board | null> {
    const condition = expectedVersion === 0
      ? 'attribute_exists(boardId) AND (attribute_not_exists(notificationRulesVersion) OR notificationRulesVersion = :expectedVersion)'
      : 'attribute_exists(boardId) AND notificationRulesVersion = :expectedVersion';
    try {
      const result = await db.send(new UpdateCommand({
        TableName: Tables.BOARDS,
        Key: { boardId },
        UpdateExpression: 'SET notificationRules = :rules, notificationRulesVersion = :nextVersion, updatedAt = :updatedAt',
        ConditionExpression: condition,
        ExpressionAttributeValues: {
          ':rules': rules,
          ':expectedVersion': expectedVersion,
          ':nextVersion': expectedVersion + 1,
          ':updatedAt': updatedAt,
        },
        ReturnValues: 'ALL_NEW',
      }));
      return (result.Attributes as Board | undefined) ?? null;
    } catch (err) {
      if (err instanceof Error && err.name === 'ConditionalCheckFailedException') return null;
      throw err;
    }
  }

  async nextCardSequence(boardId: string): Promise<number> {
    const result = await db.send(new UpdateCommand({
      TableName: Tables.BOARDS,
      Key: { boardId },
      UpdateExpression: 'ADD cardSequence :one',
      ExpressionAttributeValues: { ':one': 1 },
      ConditionExpression: 'attribute_exists(boardId)',
      ReturnValues: 'UPDATED_NEW',
    }));
    const value = result.Attributes?.['cardSequence'];
    if (typeof value !== 'number') throw new Error('Não foi possível gerar o número do card');
    return value;
  }

  async listItems(boardId: string): Promise<readonly BoardItemRecord[]> {
    const items: BoardItemRecord[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const result = await db.send(new QueryCommand({
        TableName: Tables.BOARD_ITEMS,
        KeyConditionExpression: 'boardId = :boardId',
        ExpressionAttributeValues: { ':boardId': boardId },
        ExclusiveStartKey: startKey,
      }));
      items.push(...((result.Items as BoardItemRecord[] | undefined) ?? []));
      startKey = result.LastEvaluatedKey;
    } while (startKey !== undefined);
    return items;
  }

  async putItem(item: BoardItemRecord): Promise<void> {
    await db.send(new PutCommand({ TableName: Tables.BOARD_ITEMS, Item: item }));
  }

  async updateItem(
    boardId: string,
    itemKey: string,
    patch: Readonly<Record<string, unknown>>,
    removeFields: readonly string[] = [],
  ): Promise<BoardItemRecord | null> {
    const update = updateExpression(patch, removeFields);
    if (update === null) return null;
    const result = await db.send(new UpdateCommand({
      TableName: Tables.BOARD_ITEMS,
      Key: { boardId, itemKey },
      UpdateExpression: update.expression,
      ExpressionAttributeNames: update.names,
      ExpressionAttributeValues: update.values,
      ConditionExpression: 'attribute_exists(itemKey)',
      ReturnValues: 'ALL_NEW',
    }));
    return (result.Attributes as BoardItemRecord | undefined) ?? null;
  }

  async removeItemFields(
    boardId: string,
    itemKey: string,
    fields: readonly string[],
  ): Promise<BoardItemRecord | null> {
    if (fields.length === 0) return null;
    const names: Record<string, string> = {};
    const removes = fields.map((field, index) => {
      names[`#r${String(index)}`] = field;
      return `#r${String(index)}`;
    });
    const result = await db.send(new UpdateCommand({
      TableName: Tables.BOARD_ITEMS,
      Key: { boardId, itemKey },
      UpdateExpression: `REMOVE ${removes.join(', ')}`,
      ExpressionAttributeNames: names,
      ConditionExpression: 'attribute_exists(itemKey)',
      ReturnValues: 'ALL_NEW',
    }));
    return (result.Attributes as BoardItemRecord | undefined) ?? null;
  }

  async transactMoveCards(
    boardId: string,
    updates: readonly BoardCardMoveUpdate[],
    userId: string,
    updatedAt: string,
  ): Promise<void> {
    if (updates.length === 0) return;
    try {
      await db.send(new TransactWriteCommand({
        TransactItems: updates.map((update) => {
          const hasExpected = update.expectedColumnId !== undefined;
          return {
            Update: {
              TableName: Tables.BOARD_ITEMS,
              Key: { boardId, itemKey: update.itemKey },
              UpdateExpression: 'SET columnId = :columnId, #position = :position, updatedAt = :updatedAt, updatedBy = :updatedBy' +
                (update.history !== undefined ? ', #history = :history' : ''),
              ExpressionAttributeNames: {
                '#position': 'position',
                ...(update.history !== undefined ? { '#history': 'history' } : {}),
              },
              ExpressionAttributeValues: {
                ':columnId': update.columnId,
                ':position': update.position,
                ':updatedAt': updatedAt,
                ':updatedBy': userId,
                ...(update.history !== undefined ? { ':history': update.history } : {}),
                ...(hasExpected ? { ':expectedColumnId': update.expectedColumnId } : {}),
              },
              ConditionExpression: hasExpected
                ? 'attribute_exists(itemKey) AND columnId = :expectedColumnId AND attribute_not_exists(archivedAt) AND attribute_not_exists(removedAt)'
                : 'attribute_exists(itemKey)',
            },
          };
        }),
      }));
    } catch (error) {
      const isConflict = error instanceof ConditionalCheckFailedException || error instanceof TransactionCanceledException;
      if (isConflict) throw new BoardConflictError('Card alterado durante o movimento');
      throw error;
    }
  }

  async deleteItem(boardId: string, itemKey: string): Promise<void> {
    await db.send(new DeleteCommand({
      TableName: Tables.BOARD_ITEMS,
      Key: { boardId, itemKey },
    }));
  }
}
