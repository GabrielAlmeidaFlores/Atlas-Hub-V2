import type {
  AutomationExecution,
  AutomationExecutionPage,
  BoardAutomation,
  IdempotencyRecord,
} from './types.js';

export interface BoardAutomationRepository {
  listByBoard(boardId: string): Promise<readonly BoardAutomation[]>;
  getById(automationId: string): Promise<BoardAutomation | null>;
  put(automation: BoardAutomation): Promise<void>;
  update(automation: BoardAutomation): Promise<void>;
  delete(automationId: string): Promise<void>;
  getIdempotency(automationId: string, idempotencyKeyHash: string): Promise<IdempotencyRecord | null>;
  reserveIdempotency(record: IdempotencyRecord): Promise<boolean>;
  claimExpiredIdempotency(
    automationId: string,
    idempotencyKeyHash: string,
    attemptId: string,
    leaseExpiresAt: string,
    nowIso: string,
  ): Promise<boolean>;
  updateIdempotency(
    automationId: string,
    idempotencyKeyHash: string,
    patch: Partial<IdempotencyRecord>,
  ): Promise<void>;
  putExecution(execution: AutomationExecution): Promise<void>;
  listExecutions(automationId: string, limit: number, cursor?: string): Promise<AutomationExecutionPage>;
  listExecutionsByCard(cardId: string, boardId: string, limit: number): Promise<AutomationExecutionPage>;
  incrementRateLimit(
    automationId: string,
    epochMinute: number,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean>;
}
