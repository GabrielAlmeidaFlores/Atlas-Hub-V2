import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesIntegration, integrationDeliveryId } from './integration-message.js';
import { buildIntegrationRequest } from './integration-payload.js';
import type { BoardIntegration } from './integration-types.js';
import type { CardStreamEvent } from './notification-event.js';

const integration: BoardIntegration = {
  boardId: '00000000-0000-4000-8000-000000000001',
  integrationId: '00000000-0000-4000-8000-000000000002',
  name: 'Teste',
  type: 'webhook',
  enabled: true,
  url: 'https://example.com/hook',
  secret: 'secret',
  events: ['CARD_UPDATED'],
  filters: { columnIds: ['00000000-0000-4000-8000-000000000003'], labelIds: ['00000000-0000-4000-8000-000000000004'] },
  include: { cardFields: false, fieldIds: [], labels: false, assignees: false, description: false, changedFields: false, fileLinks: false },
  createdAt: '2026-12-02T00:00:00.000Z',
  createdBy: 'owner@example.com',
  updatedAt: '2026-12-02T00:00:00.000Z',
};

const event: CardStreamEvent = {
  eventId: 'event-1',
  event: 'CARD_UPDATED',
  boardId: integration.boardId,
  cardId: 'card-1',
  cardTitle: 'Lead',
  columnId: integration.filters.columnIds[0]!,
  labelIds: [integration.filters.labelIds[0]!],
};

test('matches integration by event, column and label', () => {
  assert.equal(matchesIntegration(integration, event), true);
  assert.equal(matchesIntegration(integration, { ...event, event: 'CARD_CREATED' }), false);
  assert.equal(matchesIntegration(integration, { ...event, columnId: 'other-column' }), false);
  assert.equal(matchesIntegration(integration, { ...event, labelIds: [] }), false);
  assert.equal(matchesIntegration({ ...integration, enabled: false }, event), false);
});

test('creates sortable and stable delivery ids', () => {
  const first = integrationDeliveryId('event-1', integration.integrationId, '2026-12-02T12:00:00.000Z');
  const second = integrationDeliveryId('event-1', integration.integrationId, '2026-12-02T12:05:00.000Z');
  assert.equal(first, integrationDeliveryId('event-1', integration.integrationId, '2026-12-02T12:00:00.000Z'));
  assert.ok(first < second);
});

test('adds bearer authorization when an api key is configured', () => {
  const request = buildIntegrationRequest(
    { ...integration, apiKey: 'wpp_test_key' },
    { event: 'CARD_UPDATED' },
    'delivery-1',
    '2026-12-02T12:00:00.000Z',
  );
  assert.equal(request.headers['Authorization'], 'Bearer wpp_test_key');
  assert.equal(request.headers['X-Atlas-Delivery'], 'delivery-1');
  assert.equal(typeof request.headers['X-Atlas-Signature'], 'string');
});

test('omits authorization when the api key is empty or missing', () => {
  const withoutKey = buildIntegrationRequest(
    integration,
    { event: 'CARD_UPDATED' },
    'delivery-1',
    '2026-12-02T12:00:00.000Z',
  );
  const withEmptyKey = buildIntegrationRequest(
    { ...integration, apiKey: '' },
    { event: 'CARD_UPDATED' },
    'delivery-1',
    '2026-12-02T12:00:00.000Z',
  );
  assert.equal('Authorization' in withoutKey.headers, false);
  assert.equal('Authorization' in withEmptyKey.headers, false);
});
