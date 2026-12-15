export const BOARD_AUTOMATION_ACTIONS = [
  'card.create',
  'card.update',
  'card.move',
  'card.archive',
  'card.upsert',
] as const;

export type BoardAutomationAction = (typeof BOARD_AUTOMATION_ACTIONS)[number];

export const AUTOMATION_MAPPING_SOURCES = ['body', 'fixed', 'now'] as const;
export type AutomationMappingSource = (typeof AUTOMATION_MAPPING_SOURCES)[number];

export const AUTOMATION_IDEMPOTENCY_SOURCES = ['header', 'body'] as const;
export type AutomationIdempotencySource = (typeof AUTOMATION_IDEMPOTENCY_SOURCES)[number];

export interface AutomationMappingRule {
  readonly target: string;
  readonly source: AutomationMappingSource;
  readonly path?: string | undefined;
  readonly value?: unknown;
  readonly required?: boolean | undefined;
  readonly defaultValue?: unknown;
}

export interface AutomationIdempotencyConfig {
  readonly source: AutomationIdempotencySource;
  readonly bodyPath?: string | undefined;
}

export interface BoardAutomation {
  readonly automationId: string;
  readonly boardId: string;
  readonly name: string;
  readonly description?: string | undefined;
  readonly enabled: boolean;
  readonly actionType: BoardAutomationAction;
  readonly actionConfig: Readonly<Record<string, unknown>>;
  readonly mapping: readonly AutomationMappingRule[];
  readonly idempotencyConfig: AutomationIdempotencyConfig;
  readonly rateLimitPerMinute: number;
  readonly tokenHash: string;
  readonly tokenPrefix: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly updatedBy: string;
}

export interface BoardAutomationPublic extends Omit<BoardAutomation, 'tokenHash'> {
  readonly tokenSet: true;
}

export interface BoardAutomationCreateInput {
  readonly name: string;
  readonly description?: string | undefined;
  readonly enabled?: boolean | undefined;
  readonly actionType: BoardAutomationAction;
  readonly actionConfig?: Readonly<Record<string, unknown>> | undefined;
  readonly mapping: readonly AutomationMappingRule[];
  readonly idempotencyConfig: AutomationIdempotencyConfig;
  readonly rateLimitPerMinute?: number | undefined;
}

export interface BoardAutomationUpdateInput {
  readonly name?: string | undefined;
  readonly description?: string | null | undefined;
  readonly enabled?: boolean | undefined;
  readonly actionType?: BoardAutomationAction | undefined;
  readonly actionConfig?: Readonly<Record<string, unknown>> | undefined;
  readonly mapping?: readonly AutomationMappingRule[] | undefined;
  readonly idempotencyConfig?: AutomationIdempotencyConfig | undefined;
  readonly rateLimitPerMinute?: number | undefined;
}

export interface AutomationExecution {
  readonly automationId: string;
  readonly automationName?: string | undefined;
  readonly executionId: string;
  readonly boardId: string;
  readonly actionType: BoardAutomationAction;
  readonly status: 'success' | 'failed';
  readonly httpStatus: number;
  readonly cardId?: string;
  readonly operation?: 'created' | 'updated' | 'moved' | 'archived' | 'skipped' | 'failed';
  readonly requestId?: string;
  readonly idempotencyKeyHash: string;
  readonly requestPreview?: Readonly<Record<string, unknown>>;
  readonly previewTruncated?: boolean;
  readonly response?: Readonly<Record<string, unknown>>;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly durationMs: number;
  readonly attemptId: string;
  readonly recovered: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: number;
}

export interface IdempotencyRecord {
  readonly automationId: string;
  readonly idempotencyKeyHash: string;
  readonly requestHash: string;
  readonly status: 'in_progress' | 'completed' | 'failed';
  readonly attemptId: string;
  readonly leaseExpiresAt: string;
  readonly operationCardId?: string | undefined;
  readonly executionId?: string | undefined;
  readonly httpStatus?: number | undefined;
  readonly response?: Readonly<Record<string, unknown>> | undefined;
  readonly errorCode?: string | undefined;
  readonly errorMessage?: string | undefined;
  readonly fields?: readonly { readonly field: string; readonly message: string }[] | undefined;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: number;
}

export interface AutomationResult {
  readonly executionId: string;
  readonly status: 'success';
  readonly action: BoardAutomationAction;
  readonly operation: string;
  readonly cardId?: string;
  readonly result?: Readonly<Record<string, unknown>>;
}

export interface AutomationErrorBody {
  readonly error: string;
  readonly message: string;
  readonly fields?: readonly { readonly field: string; readonly message: string }[];
  readonly requestId?: string;
}

export interface AutomationExecutionPage {
  readonly items: readonly AutomationExecution[];
  readonly nextCursor?: string;
}
