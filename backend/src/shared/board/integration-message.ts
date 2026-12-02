import { createHash } from 'node:crypto';
import { z } from 'zod';
import { BOARD_NOTIFICATION_EVENTS } from './types.js';
import type { CardStreamEvent } from './notification-event.js';
import type { BoardIntegration } from './integration-types.js';

export const boardIntegrationMessageSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('event'),
  deliveryId: z.string().min(1).max(256),
  integrationId: z.string().uuid(),
  boardId: z.string().uuid(),
  event: z.object({
    eventId: z.string().min(1),
    event: z.enum(BOARD_NOTIFICATION_EVENTS),
    boardId: z.string().uuid(),
    cardId: z.string().min(1),
    cardTitle: z.string().min(1).max(160),
    cardDescription: z.string().max(2000).optional(),
    columnId: z.string().min(1),
    fromColumnId: z.string().min(1).optional(),
    templateId: z.string().optional(),
    fieldValues: z.record(z.unknown()).optional(),
    labelIds: z.array(z.string()).max(100).optional(),
    assigneeEmails: z.array(z.string()).max(100).optional(),
    changedFieldKeys: z.array(z.string()).max(100).optional(),
    actorLabel: z.string().optional(),
    occurredAt: z.string().optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
  }),
}).strict();

export type BoardIntegrationMessage = z.infer<typeof boardIntegrationMessageSchema>;

export function integrationDeliveryId(eventId: string, integrationId: string, occurredAt?: string): string {
  const timestamp = occurredAt ?? new Date().toISOString();
  const hash = createHash('sha256').update(`${eventId}|${integrationId}`).digest('hex');
  return `${timestamp}-${hash}`;
}

export function matchesIntegration(
  integration: BoardIntegration,
  event: CardStreamEvent,
): boolean {
  if (!integration.enabled || !integration.events.includes(event.event)) return false;
  if (integration.filters.columnIds.length > 0 && !integration.filters.columnIds.includes(event.columnId)) return false;
  if (integration.filters.labelIds.length > 0) {
    const labels = event.labelIds ?? [];
    if (!integration.filters.labelIds.some((labelId) => labels.includes(labelId))) return false;
  }
  return true;
}

export function buildBoardIntegrationMessage(
  integration: BoardIntegration,
  event: CardStreamEvent,
): BoardIntegrationMessage {
  return {
    schemaVersion: 1,
    kind: 'event',
    deliveryId: integrationDeliveryId(event.eventId, integration.integrationId, event.occurredAt ?? event.createdAt ?? event.updatedAt),
    integrationId: integration.integrationId,
    boardId: event.boardId,
    event: event as unknown as BoardIntegrationMessage['event'],
  };
}
