import { api } from "./api";

export const BOARD_AUTOMATION_ACTIONS = [
  "card.create",
  "card.update",
  "card.move",
  "card.archive",
  "card.upsert",
] as const;

export type BoardAutomationAction = (typeof BOARD_AUTOMATION_ACTIONS)[number];
export type AutomationMappingSource = "body" | "fixed" | "now";
export type AutomationIdempotencySource = "header" | "body";

export interface AutomationMappingRule {
  readonly target: string;
  readonly source: AutomationMappingSource;
  readonly path?: string;
  readonly value?: unknown;
  readonly required?: boolean;
  readonly defaultValue?: unknown;
}

export interface AutomationIdempotencyConfig {
  readonly source: AutomationIdempotencySource;
  readonly bodyPath?: string;
}

export interface BoardAutomation {
  readonly automationId: string;
  readonly boardId: string;
  readonly name: string;
  readonly description?: string;
  readonly enabled: boolean;
  readonly actionType: BoardAutomationAction;
  readonly actionConfig: Readonly<Record<string, unknown>>;
  readonly mapping: readonly AutomationMappingRule[];
  readonly idempotencyConfig: AutomationIdempotencyConfig;
  readonly rateLimitPerMinute: number;
  readonly tokenPrefix: string;
  readonly tokenSet: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly updatedBy: string;
}

export interface BoardAutomationCreateInput {
  readonly name: string;
  readonly description?: string;
  readonly enabled?: boolean;
  readonly actionType: BoardAutomationAction;
  readonly actionConfig?: Readonly<Record<string, unknown>>;
  readonly mapping: readonly AutomationMappingRule[];
  readonly idempotencyConfig: AutomationIdempotencyConfig;
  readonly rateLimitPerMinute?: number;
}

export interface BoardAutomationUpdateInput {
  readonly name?: string;
  readonly description?: string | null;
  readonly enabled?: boolean;
  readonly actionType?: BoardAutomationAction;
  readonly actionConfig?: Readonly<Record<string, unknown>>;
  readonly mapping?: readonly AutomationMappingRule[];
  readonly idempotencyConfig?: AutomationIdempotencyConfig;
  readonly rateLimitPerMinute?: number;
}

export interface AutomationExecution {
  readonly executionId: string;
  readonly automationId?: string;
  readonly automationName?: string;
  readonly status: "success" | "failed";
  readonly httpStatus: number;
  readonly actionType: BoardAutomationAction;
  readonly operation?: string;
  readonly cardId?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly durationMs: number;
  readonly attemptId: string;
  readonly recovered: boolean;
  readonly createdAt: string;
}

export interface AutomationExecutionPage {
  readonly items: readonly AutomationExecution[];
  readonly nextCursor?: string;
}

export interface AutomationTestResult {
  readonly valid: boolean;
  readonly action: BoardAutomationAction;
  readonly cardId?: string;
  readonly columnId?: string;
  readonly skipped?: boolean;
  readonly reason?: string;
  readonly currentColumnId?: string;
  readonly expectedSourceColumnId?: string;
  readonly changesPreview: readonly string[];
}

function base(boardId: string): string {
  return `/admin/boards/${encodeURIComponent(boardId)}/automations`;
}

export const boardAutomationsApi = {
  list: async (boardId: string): Promise<readonly BoardAutomation[]> => {
    const response = await api.get<{ items: readonly BoardAutomation[] }>(
      base(boardId),
    );
    return response.items;
  },
  create: async (
    boardId: string,
    input: BoardAutomationCreateInput,
  ): Promise<{ automation: BoardAutomation; token?: string }> =>
    api.post<{ automation: BoardAutomation; token?: string }>(
      base(boardId),
      input,
    ),
  update: async (
    boardId: string,
    automationId: string,
    input: BoardAutomationUpdateInput,
  ): Promise<BoardAutomation> => {
    const response = await api.put<{ automation: BoardAutomation }>(
      `${base(boardId)}/${encodeURIComponent(automationId)}`,
      input,
    );
    return response.automation;
  },
  remove: async (boardId: string, automationId: string): Promise<void> => {
    await api.delete(`${base(boardId)}/${encodeURIComponent(automationId)}`);
  },
  rotateToken: async (
    boardId: string,
    automationId: string,
  ): Promise<{ automation: BoardAutomation; token?: string }> =>
    api.post<{ automation: BoardAutomation; token?: string }>(
      `${base(boardId)}/${encodeURIComponent(automationId)}/rotate-token`,
      {},
    ),
  test: async (
    boardId: string,
    automationId: string,
    payload: Record<string, unknown>,
  ): Promise<AutomationTestResult> =>
    api.post<AutomationTestResult>(
      `${base(boardId)}/${encodeURIComponent(automationId)}/test`,
      { payload },
    ),
  listExecutions: async (
    boardId: string,
    automationId: string,
    cursor?: string,
  ): Promise<AutomationExecutionPage> => {
    const query = new URLSearchParams({ limit: "20" });
    if (cursor !== undefined) query.set("cursor", cursor);
    return api.get<AutomationExecutionPage>(
      `${base(boardId)}/${encodeURIComponent(automationId)}/executions?${query.toString()}`,
    );
  },
  listCardExecutions: async (
    boardId: string,
    cardId: string,
  ): Promise<AutomationExecutionPage> => {
    const query = new URLSearchParams({ limit: "50" });
    return api.get<AutomationExecutionPage>(
      `/admin/boards/${encodeURIComponent(boardId)}/cards/${encodeURIComponent(cardId)}/automation-executions?${query.toString()}`,
    );
  },
};
