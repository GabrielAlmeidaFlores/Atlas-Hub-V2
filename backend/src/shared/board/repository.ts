import type { BoardIntegrationRecord } from './integration-types.js';
import type {
  Board,
  BoardCard,
  BoardCardHistoryEntry,
  BoardColumn,
  BoardLabel,
  BoardNotificationRule,
  BoardTemplate,
} from './types.js';

export type BoardColumnRecord = BoardColumn & { readonly itemKey: string };
export type BoardLabelRecord = BoardLabel & { readonly itemKey: string };
export type BoardTemplateRecord = BoardTemplate & { readonly itemKey: string };
export type BoardCardRecord = BoardCard & { readonly itemKey: string };

export interface BoardCardMoveUpdate {
  readonly itemKey: string;
  readonly columnId: string;
  readonly position: number;
  readonly history?: readonly BoardCardHistoryEntry[];
  readonly expectedColumnId?: string;
}

export type BoardItemRecord =
  | BoardColumnRecord
  | BoardLabelRecord
  | BoardTemplateRecord
  | BoardCardRecord
  | BoardIntegrationRecord;

export interface BoardRepository {
  listBoards(): Promise<readonly Board[]>;
  getBoard(boardId: string): Promise<Board | null>;
  putBoard(board: Board): Promise<void>;
  updateBoard(boardId: string, patch: Partial<Board>): Promise<Board | null>;
  updateBoardNotificationRules(
    boardId: string,
    rules: readonly BoardNotificationRule[],
    expectedVersion: number,
    updatedAt: string,
  ): Promise<Board | null>;
  nextCardSequence(boardId: string): Promise<number>;
  listItems(boardId: string): Promise<readonly BoardItemRecord[]>;
  putItem(item: BoardItemRecord): Promise<void>;
  updateItem(
    boardId: string,
    itemKey: string,
    patch: Readonly<Record<string, unknown>>,
    removeFields?: readonly string[],
  ): Promise<BoardItemRecord | null>;
  removeItemFields(
    boardId: string,
    itemKey: string,
    fields: readonly string[],
  ): Promise<BoardItemRecord | null>;
  transactMoveCards(
    boardId: string,
    updates: readonly BoardCardMoveUpdate[],
    userId: string,
    updatedAt: string,
  ): Promise<void>;
  deleteItem(boardId: string, itemKey: string): Promise<void>;
}
