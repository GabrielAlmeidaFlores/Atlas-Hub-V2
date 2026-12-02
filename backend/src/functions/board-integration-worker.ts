import type { SQSEvent } from 'aws-lambda';
import { BoardService } from '../shared/board/service.js';
import { DynamoBoardRepository } from '../shared/board/dynamo-repository.js';
import { boardIntegrationMessageSchema } from '../shared/board/integration-message.js';
import { buildIntegrationPayload, postIntegrationWebhook } from '../shared/board/integration-payload.js';
import { beginDelivery, finishDelivery } from '../shared/board/integration-delivery.js';
import { createLogger } from '../shared/core/logger.js';
import type { IntegrationWebhookEvent } from '../shared/board/integration-types.js';

const service = new BoardService(new DynamoBoardRepository());

export const handler = async (event: SQSEvent): Promise<void> => {
  const log = createLogger('boardIntegrationWorker');
  for (const record of event.Records) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(record.body);
    } catch {
      log.warn('Mensagem de integração inválida', { messageId: record.messageId });
      continue;
    }
    const message = boardIntegrationMessageSchema.safeParse(parsed);
    if (!message.success) {
      log.warn('Payload de integração inválido', { messageId: record.messageId });
      continue;
    }
    const data = message.data;
    const integration = await service.getIntegrationInternal(data.boardId, data.integrationId);
    if (integration === null) {
      log.warn('Integração não encontrada', { integrationId: data.integrationId, messageId: record.messageId });
      continue;
    }
    if (!integration.enabled) {
      log.info('Integração desativada; entrega ignorada', { integrationId: data.integrationId });
      continue;
    }
    const board = await service.getBoard(data.boardId);
    await beginDelivery({
      integrationId: data.integrationId,
      deliveryId: data.deliveryId,
      boardId: data.boardId,
      cardId: data.event.cardId,
      event: data.event.event,
    });
    const payload = await buildIntegrationPayload(integration, data.event as unknown as IntegrationWebhookEvent, board, data.deliveryId);
    const result = await postIntegrationWebhook(integration, payload, data.deliveryId);
    const receiveCount = Number(record.attributes.ApproximateReceiveCount ?? '1');
    const deadLetter = !result.ok && !result.permanent && receiveCount >= 5;
    const status = result.ok ? 'success' : deadLetter ? 'dead_letter' : 'failed';
    await finishDelivery({
      integrationId: data.integrationId,
      deliveryId: data.deliveryId,
      status,
      ...(result.httpStatus !== undefined ? { httpStatus: result.httpStatus } : {}),
      ...(result.error !== undefined ? { error: result.error } : {}),
    });
    await service.updateIntegrationLastDelivery(data.boardId, data.integrationId, {
      deliveryId: data.deliveryId,
      status,
      ...(result.httpStatus !== undefined ? { httpStatus: result.httpStatus } : {}),
      attemptedAt: new Date().toISOString(),
      ...(result.error !== undefined ? { error: result.error } : {}),
    });
    if (!result.ok && !result.permanent) {
      throw new Error(result.error ?? 'Falha retentável no webhook');
    }
  }
};
