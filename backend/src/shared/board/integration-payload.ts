import { createHmac } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { presignBoardFileDownload } from './files.js';
import { resolvePublicWebhookUrl } from './webhook-url.js';
import { ValidationError } from '../http/validators.js';
import type { BoardFile, BoardView } from './types.js';
import type { BoardIntegration, IntegrationWebhookEvent } from './integration-types.js';

export interface IntegrationWebhookResult {
  readonly ok: boolean;
  readonly permanent: boolean;
  readonly httpStatus?: number;
  readonly error?: string;
}

function isFile(value: unknown): value is BoardFile {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof (value as BoardFile).key === 'string'
    && typeof (value as BoardFile).name === 'string'
    && typeof (value as BoardFile).size === 'number'
    && typeof (value as BoardFile).contentType === 'string';
}

async function fileValue(value: unknown, links: boolean, boardId: string): Promise<unknown> {
  if (Array.isArray(value)) {
    return Promise.all(value.filter(isFile).map((file) => fileValue(file, links, boardId)));
  }
  if (!isFile(value)) return value ?? null;
  const base = { name: value.name, size: value.size, contentType: value.contentType };
  if (!links) return base;
  if (!value.key.startsWith(`boards/${boardId}/`)) {
    return { ...base, url: null, expiresAt: null };
  }
  try {
    const url = await presignBoardFileDownload(value.key, 3600);
    return { ...base, url, expiresAt: new Date(Date.now() + 3600 * 1000).toISOString() };
  } catch {
    return { ...base, url: null, expiresAt: null };
  }
}

export async function buildIntegrationPayload(
  integration: BoardIntegration,
  event: IntegrationWebhookEvent,
  board: BoardView,
  deliveryId: string,
): Promise<Record<string, unknown>> {
  const selectedFields: Record<string, unknown> = {};
  if (integration.include.cardFields) {
    for (const fieldId of integration.include.fieldIds) {
      const field = board.templates.flatMap((template) => template.fields).find((item) => item.fieldId === fieldId);
      if (field === undefined) continue;
      const raw = event.fieldValues?.[fieldId];
      const value = field.type === 'file' || field.type === 'files'
        ? await fileValue(raw, integration.include.fileLinks, board.board.boardId)
        : raw ?? null;
      selectedFields[fieldId] = { label: field.label, type: field.type, value };
    }
  }
  const column = board.columns.find((item) => item.columnId === event.columnId);
  const card: Record<string, unknown> = {
    id: event.cardId,
    title: event.cardTitle,
    columnId: event.columnId,
    columnName: column?.name ?? '',
    ...(integration.include.description && event.cardDescription !== undefined ? { description: event.cardDescription } : {}),
    ...(integration.include.changedFields && event.changedFieldKeys !== undefined ? { changedFields: event.changedFieldKeys } : {}),
    ...(integration.include.labels && event.labelIds !== undefined ? {
      labels: event.labelIds.map((labelId) => ({
        id: labelId,
        name: board.labels.find((label) => label.labelId === labelId)?.name ?? '',
      })),
    } : {}),
    ...(integration.include.assignees && event.assigneeEmails !== undefined ? { assignees: event.assigneeEmails } : {}),
    ...(integration.include.cardFields ? { fields: selectedFields } : {}),
  };
  return {
    schemaVersion: 1,
    event: event.event,
    deliveryId,
    integrationId: integration.integrationId,
    occurredAt: event.occurredAt ?? new Date().toISOString(),
    board: { id: board.board.boardId, name: board.board.name },
    card,
    metadata: { cardId: event.cardId },
    ...(event.actorLabel !== undefined ? { actor: { label: event.actorLabel } } : {}),
  };
}

export function buildIntegrationRequest(
  integration: BoardIntegration,
  body: Record<string, unknown>,
  deliveryId: string,
  timestamp: string,
): { readonly rawBody: string; readonly headers: Record<string, string | number> } {
  const rawBody = JSON.stringify(body);
  const signature = createHmac('sha256', integration.secret).update(rawBody).digest('hex');
  const apiKey = integration.apiKey ?? '';
  const hasApiKey = apiKey.length > 0;
  return {
    rawBody,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(rawBody),
      'X-Atlas-Event': String(body['event'] ?? ''),
      'X-Atlas-Delivery': deliveryId,
      'X-Atlas-Timestamp': timestamp,
      'X-Atlas-Signature': `sha256=${signature}`,
      ...(hasApiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
  };
}

export async function postIntegrationWebhook(
  integration: BoardIntegration,
  body: Record<string, unknown>,
  deliveryId: string,
): Promise<IntegrationWebhookResult> {
  let resolved: Awaited<ReturnType<typeof resolvePublicWebhookUrl>>;
  try {
    resolved = await resolvePublicWebhookUrl(integration.url);
  } catch (err) {
    return {
      ok: false,
      permanent: err instanceof ValidationError,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  const timestamp = new Date().toISOString();
  const request = buildIntegrationRequest(integration, body, deliveryId, timestamp);
  const { rawBody, headers } = request;
  let lastError: unknown;
  for (const target of resolved.addresses.slice(0, 3)) {
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const request = httpsRequest(resolved.url, {
          method: 'POST',
          headers,
          lookup: (_hostname, options, callback) => {
            if (options.all === true) {
              callback(null, [{ address: target.address, family: target.family }]);
              return;
            }
            callback(null, target.address, target.family);
          },
          timeout: 10_000,
        }, (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        });
        request.on('timeout', () => request.destroy(new Error('Timeout')));
        request.on('error', reject);
        request.end(rawBody);
      });
      if (status >= 200 && status < 300) return { ok: true, permanent: false, httpStatus: status };
      if (status >= 300 && status < 400) return { ok: false, permanent: true, httpStatus: status, error: `HTTP ${String(status)} redirecionamento não permitido` };
      if (status >= 400 && status < 500 && status !== 408 && status !== 425 && status !== 429) {
        return { ok: false, permanent: true, httpStatus: status, error: `HTTP ${String(status)}` };
      }
      return { ok: false, permanent: false, httpStatus: status, error: `HTTP ${String(status)}` };
    } catch (err) {
      lastError = err;
    }
  }
  return { ok: false, permanent: false, error: lastError instanceof Error ? lastError.message : String(lastError) };
}
