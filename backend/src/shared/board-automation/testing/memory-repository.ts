import type { BoardAutomationRepository } from '../repository.js';
import type {
  AutomationExecution,
  AutomationExecutionPage,
  BoardAutomation,
  IdempotencyRecord,
} from '../types.js';

export class MemoryBoardAutomationRepository implements BoardAutomationRepository {
  private readonly automations = new Map<string, BoardAutomation>();
  private readonly idempotency = new Map<string, IdempotencyRecord>();
  private readonly executions = new Map<string, AutomationExecution[]>();
  private readonly rate = new Map<string, number>();

  async listByBoard(boardId: string): Promise<readonly BoardAutomation[]> {
    return [...this.automations.values()]
      .filter((item) => item.boardId === boardId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getById(automationId: string): Promise<BoardAutomation | null> {
    return this.automations.get(automationId) ?? null;
  }

  async put(automation: BoardAutomation): Promise<void> {
    this.automations.set(automation.automationId, automation);
  }

  async update(automation: BoardAutomation): Promise<void> {
    this.automations.set(automation.automationId, automation);
  }

  async delete(automationId: string): Promise<void> {
    this.automations.delete(automationId);
  }

  private idempotencyKey(automationId: string, keyHash: string): string {
    return `${automationId}:${keyHash}`;
  }

  async getIdempotency(automationId: string, idempotencyKeyHash: string): Promise<IdempotencyRecord | null> {
    return this.idempotency.get(this.idempotencyKey(automationId, idempotencyKeyHash)) ?? null;
  }

  async reserveIdempotency(record: IdempotencyRecord): Promise<boolean> {
    const key = this.idempotencyKey(record.automationId, record.idempotencyKeyHash);
    if (this.idempotency.has(key)) return false;
    this.idempotency.set(key, record);
    return true;
  }

  async claimExpiredIdempotency(
    automationId: string,
    idempotencyKeyHash: string,
    attemptId: string,
    leaseExpiresAt: string,
    nowIso: string,
  ): Promise<boolean> {
    const key = this.idempotencyKey(automationId, idempotencyKeyHash);
    const current = this.idempotency.get(key);
    if (current === undefined || current.status !== 'in_progress' || current.leaseExpiresAt > nowIso) return false;
    this.idempotency.set(key, { ...current, attemptId, leaseExpiresAt, updatedAt: nowIso });
    return true;
  }

  async updateIdempotency(
    automationId: string,
    idempotencyKeyHash: string,
    patch: Partial<IdempotencyRecord>,
  ): Promise<void> {
    const key = this.idempotencyKey(automationId, idempotencyKeyHash);
    const current = this.idempotency.get(key);
    if (current === undefined) return;
    this.idempotency.set(key, { ...current, ...patch });
  }

  async putExecution(execution: AutomationExecution): Promise<void> {
    const list = this.executions.get(execution.automationId) ?? [];
    list.push(execution);
    this.executions.set(execution.automationId, list);
  }

  async listExecutions(automationId: string, limit: number, cursor?: string): Promise<AutomationExecutionPage> {
    const list = [...(this.executions.get(automationId) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const start = cursor !== undefined ? Number(cursor) : 0;
    const items = list.slice(start, start + limit);
    const next = start + limit < list.length ? String(start + limit) : undefined;
    return { items, ...(next !== undefined ? { nextCursor: next } : {}) };
  }

  async listExecutionsByCard(
    cardId: string,
    boardId: string,
    limit: number,
  ): Promise<AutomationExecutionPage> {
    const items = [...this.executions.values()]
      .flat()
      .filter((execution) => execution.cardId === cardId && execution.boardId === boardId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.min(Math.max(limit, 1), 50));
    return { items };
  }

  async incrementRateLimit(automationId: string, epochMinute: number, limit: number, _ttlSeconds: number): Promise<boolean> {
    const key = `${automationId}:${String(epochMinute)}`;
    const current = this.rate.get(key) ?? 0;
    if (current >= limit) return false;
    this.rate.set(key, current + 1);
    return true;
  }
}
