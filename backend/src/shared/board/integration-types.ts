import type { BoardNotificationEvent } from './types.js';

export const BOARD_INTEGRATION_TYPES = ['webhook'] as const;
export type BoardIntegrationType = (typeof BOARD_INTEGRATION_TYPES)[number];

export interface BoardIntegrationFilters {
  readonly columnIds: readonly string[];
  readonly labelIds: readonly string[];
}

export interface BoardIntegrationInclude {
  readonly cardFields: boolean;
  readonly fieldIds: readonly string[];
  readonly labels: boolean;
  readonly assignees: boolean;
  readonly description: boolean;
  readonly changedFields: boolean;
  readonly fileLinks: boolean;
}

export interface BoardIntegrationLastDelivery {
  readonly deliveryId: string;
  readonly status: 'pending' | 'success' | 'failed' | 'dead_letter';
  readonly httpStatus?: number;
  readonly attemptedAt: string;
  readonly error?: string;
}

export interface BoardIntegration {
  readonly boardId: string;
  readonly integrationId: string;
  readonly name: string;
  readonly type: BoardIntegrationType;
  readonly enabled: boolean;
  readonly url: string;
  readonly secret: string;
  readonly apiKey?: string;
  readonly events: readonly BoardNotificationEvent[];
  readonly filters: BoardIntegrationFilters;
  readonly include: BoardIntegrationInclude;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly updatedAt: string;
  readonly lastDelivery?: BoardIntegrationLastDelivery;
}

export type BoardIntegrationRecord = BoardIntegration & { readonly itemKey: string };

export interface BoardIntegrationDelivery {
  readonly integrationId: string;
  readonly deliveryId: string;
  readonly boardId: string;
  readonly cardId: string;
  readonly event: BoardNotificationEvent | 'TEST';
  readonly status: 'pending' | 'success' | 'failed' | 'dead_letter';
  readonly httpStatus?: number;
  readonly attempts: number;
  readonly error?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: number;
}

export interface IntegrationWebhookEvent {
  readonly eventId: string;
  readonly event: BoardNotificationEvent;
  readonly boardId: string;
  readonly cardId: string;
  readonly cardTitle: string;
  readonly cardDescription?: string;
  readonly columnId: string;
  readonly fromColumnId?: string;
  readonly templateId?: string;
  readonly fieldValues?: Readonly<Record<string, unknown>>;
  readonly labelIds?: readonly string[];
  readonly assigneeEmails?: readonly string[];
  readonly changedFieldKeys?: readonly string[];
  readonly actorLabel?: string;
  readonly occurredAt?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export interface IntegrationDeliveryMessage {
  readonly schemaVersion: 1;
  readonly kind: 'event';
  readonly deliveryId: string;
  readonly integrationId: string;
  readonly boardId: string;
  readonly event: IntegrationWebhookEvent;
}
