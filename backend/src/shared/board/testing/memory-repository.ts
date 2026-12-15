import type { Board, BoardNotificationRule } from '../types.js';
import { BoardConflictError } from '../errors.js';
import type {
  BoardCardMoveUpdate,
  BoardItemRecord,
  BoardRepository,
} from '../repository.js';

export class MemoryBoardRepository implements BoardRepository {
  readonly boards = new Map<string, Board>();
  readonly items = new Map<string, Map<string, BoardItemRecord>>();

  async listBoards(): Promise<readonly Board[]> {
    return [...this.boards.values()];
  }

  async getBoard(boardId: string): Promise<Board | null> {
    return this.boards.get(boardId) ?? null;
  }

  async putBoard(board: Board): Promise<void> {
    this.boards.set(board.boardId, board);
  }

  async updateBoard(boardId: string, patch: Partial<Board>): Promise<Board | null> {
    const current = this.boards.get(boardId);
    if (current === undefined) return null;
    const next = { ...current, ...patch };
    this.boards.set(boardId, next);
    return next;
  }

  async updateBoardNotificationRules(
    boardId: string,
    rules: readonly BoardNotificationRule[],
    expectedVersion: number,
    updatedAt: string,
  ): Promise<Board | null> {
    const current = this.boards.get(boardId);
    if (current === undefined) return null;
    if ((current.notificationRulesVersion ?? 0) !== expectedVersion) return null;
    const next = {
      ...current,
      notificationRules: rules,
      notificationRulesVersion: expectedVersion + 1,
      updatedAt,
    };
    this.boards.set(boardId, next);
    return next;
  }

  async nextCardSequence(boardId: string): Promise<number> {
    const board = this.boards.get(boardId);
    if (board === undefined) return 0;
    const next = (board.cardSequence ?? 0) + 1;
    this.boards.set(boardId, { ...board, cardSequence: next });
    return next;
  }

  async listItems(boardId: string): Promise<readonly BoardItemRecord[]> {
    return [...(this.items.get(boardId)?.values() ?? [])];
  }

  async putItem(item: BoardItemRecord): Promise<void> {
    const board = this.items.get(item.boardId) ?? new Map<string, BoardItemRecord>();
    board.set(item.itemKey, item);
    this.items.set(item.boardId, board);
  }

  async updateItem(
    boardId: string,
    itemKey: string,
    patch: Readonly<Record<string, unknown>>,
    removeFields: readonly string[] = [],
  ): Promise<BoardItemRecord | null> {
    const board = this.items.get(boardId);
    const current = board?.get(itemKey);
    if (current === undefined) return null;
    const next = { ...current, ...patch } as Record<string, unknown>;
    for (const field of removeFields) {
      delete next[field];
    }
    const record = next as unknown as BoardItemRecord;
    board?.set(itemKey, record);
    return record;
  }

  async removeItemFields(
    boardId: string,
    itemKey: string,
    fields: readonly string[],
  ): Promise<BoardItemRecord | null> {
    const board = this.items.get(boardId);
    const current = board?.get(itemKey);
    if (current === undefined) return null;
    const next = { ...current } as Record<string, unknown>;
    for (const field of fields) delete next[field];
    const record = next as unknown as BoardItemRecord;
    board?.set(itemKey, record);
    return record;
  }

  async transactMoveCards(
    boardId: string,
    updates: readonly BoardCardMoveUpdate[],
    userId: string,
    updatedAt: string,
  ): Promise<void> {
    const board = this.items.get(boardId);
    if (board === undefined) throw new Error('Board não encontrado');
    for (const update of updates) {
      const current = board.get(update.itemKey);
      if (current === undefined) throw new Error('Card não encontrado');
      if (update.expectedColumnId !== undefined) {
        const record = current as unknown as Record<string, unknown>;
        const isExpectedColumn = record['columnId'] === update.expectedColumnId;
        const isNotArchived = record['archivedAt'] === undefined;
        const isNotRemoved = record['removedAt'] === undefined;
        const canMove = isExpectedColumn && isNotArchived && isNotRemoved;
        if (!canMove) throw new BoardConflictError('Card alterado durante o movimento');
      }
    }
    for (const update of updates) {
      const current = board.get(update.itemKey);
      if (current === undefined) continue;
      board.set(update.itemKey, {
        ...current,
        columnId: update.columnId,
        position: update.position,
        updatedAt,
        updatedBy: userId,
        ...(update.history !== undefined ? { history: update.history } : {}),
      });
    }
  }

  async deleteItem(boardId: string, itemKey: string): Promise<void> {
    this.items.get(boardId)?.delete(itemKey);
  }
}
