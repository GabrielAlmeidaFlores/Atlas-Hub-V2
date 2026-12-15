import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { BoardService } from '../shared/board/service.js';
import { DynamoBoardRepository } from '../shared/board/dynamo-repository.js';
import { BoardAutomationService } from '../shared/board-automation/service.js';
import { DynamoBoardAutomationRepository } from '../shared/board-automation/dynamo-repository.js';
import { AutomationError } from '../shared/board-automation/errors.js';
import {
  boardAutomationCreateSchema,
  boardAutomationTestSchema,
  boardAutomationUpdateSchema,
} from '../shared/board-automation/validation.js';
import { presignBoardFileDownload, presignBoardFileUpload } from '../shared/board/files.js';
import { funnelCsv, leadsCsv } from '../shared/board/csv.js';
import { BoardConflictError, BoardForbiddenError, BoardNotFoundError } from '../shared/board/errors.js';
import {
  boardCreateSchema,
  boardMemberAddSchema,
  boardUpdateSchema,
  cardCreateSchema,
  cardMoveBatchSchema,
  cardMoveSchema,
  cardReorderSchema,
  cardUpdateSchema,
  columnCreateSchema,
  fileDownloadSchema,
  filePresignSchema,
  columnUpdateSchema,
  labelCreateSchema,
  labelUpdateSchema,
  templateCreateSchema,
  templateUpdateSchema,
  boardIntegrationCreateSchema,
  boardIntegrationUpdateSchema,
} from '../shared/board/validation.js';
import {
  AuthError,
  ForbiddenError,
  getUserEmail,
  getUserId,
  getUserPerfil,
  requireAdminOrMarketing,
  requireAdminMaster,
} from '../shared/http/auth.js';
import { listAdmins } from '../shared/db/index.js';
import { beginDelivery, finishDelivery, listCardDeliveries, listDeliveries, newDeliveryId } from '../shared/board/integration-delivery.js';
import { buildIntegrationPayload, postIntegrationWebhook } from '../shared/board/integration-payload.js';
import type { BoardIntegration, IntegrationWebhookEvent } from '../shared/board/integration-types.js';
import type { Admin } from '../shared/core/types/index.js';
import {
  badRequest,
  conflict,
  created,
  forbidden,
  notFound,
  ok,
  serverError,
  unauthorized,
  getCorsHeaders,
} from '../shared/http/response.js';
import { validate, ValidationError } from '../shared/http/validators.js';
import { createLogger } from '../shared/core/logger.js';

function parseBody(event: APIGatewayProxyEvent): unknown {
  if (event.body === null || event.body === undefined || event.body === '') return {};
  return JSON.parse(event.body) as unknown;
}

function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function pathParam(event: APIGatewayProxyEvent, key: string): string | undefined {
  const parts = event.path.split('/').filter(Boolean);
  if (parts[0] !== 'admin' || parts[1] !== 'boards') return undefined;
  const boardId = parts[2];
  const rest = parts.slice(3);
  if (key === 'boardId') {
    return boardId !== undefined && boardId !== 'files' ? decodeParam(boardId) : undefined;
  }
  if (key === 'columnId' && rest[0] === 'columns' && rest[1] !== undefined) return decodeParam(rest[1]);
  if (key === 'labelId' && rest[0] === 'labels' && rest[1] !== undefined) return decodeParam(rest[1]);
  if (key === 'templateId' && rest[0] === 'templates' && rest[1] !== undefined) return decodeParam(rest[1]);
  if (key === 'cardId' && rest[0] === 'cards' && rest[1] !== undefined) return decodeParam(rest[1]);
  if (key === 'integrationId' && rest[0] === 'integrations' && rest[1] !== undefined) return decodeParam(rest[1]);
  if (key === 'automationId' && rest[0] === 'automations' && rest[1] !== undefined) return decodeParam(rest[1]);
  if (key === 'email' && rest[0] === 'members' && rest[1] !== undefined && rest[1] !== 'candidates') {
    return decodeParam(rest[1]);
  }
  return undefined;
}

function optionalParam(event: APIGatewayProxyEvent, key: string): string | undefined {
  const direct = event.pathParameters?.[key];
  if (direct !== undefined && direct !== '') return direct;
  return pathParam(event, key);
}

function param(event: APIGatewayProxyEvent, key: string): string {
  const value = optionalParam(event, key);
  if (value === undefined || value === '') throw new ValidationError([{ field: key, message: 'Parâmetro obrigatório' }]);
  return value;
}

function routeKey(event: APIGatewayProxyEvent): string {
  const method = event.httpMethod;
  const path = event.path;
  if (path === '/admin/boards') return `${method} /admin/boards`;
  if (path === '/admin/boards/files/download-url') return `${method} /admin/boards/files/download-url`;
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'admin' || parts[1] !== 'boards' || parts[2] === undefined) {
    return `${method} ${event.resource ?? path}`;
  }
  const rest = parts.slice(3);
  const base = '/admin/boards/{boardId}';
  if (rest.length === 0) return `${method} ${base}`;
  if (rest[0] === 'export') return `${method} ${base}/export`;
  if (rest[0] === 'columns') {
    if (rest[2] === 'archive') return `${method} ${base}/columns/{columnId}/archive`;
    if (rest[2] === 'unarchive') return `${method} ${base}/columns/{columnId}/unarchive`;
    return rest[1] === undefined ? `${method} ${base}/columns` : `${method} ${base}/columns/{columnId}`;
  }
  if (rest[0] === 'labels') {
    return rest[1] === undefined ? `${method} ${base}/labels` : `${method} ${base}/labels/{labelId}`;
  }
  if (rest[0] === 'templates') {
    return rest[1] === undefined ? `${method} ${base}/templates` : `${method} ${base}/templates/{templateId}`;
  }
  if (rest[0] === 'files' && rest[1] === 'presign') return `${method} ${base}/files/presign`;
  if (rest[0] === 'cards') {
    if (rest[1] === undefined) return `${method} ${base}/cards`;
    if (rest[1] === 'reorder') return `${method} ${base}/cards/reorder`;
    if (rest[1] === 'move-batch') return `${method} ${base}/cards/move-batch`;
    if (rest[2] === 'move') return `${method} ${base}/cards/{cardId}/move`;
    if (rest[2] === 'automation-executions') return `${method} ${base}/cards/{cardId}/automation-executions`;
    if (rest[2] === 'permanent') return `${method} ${base}/cards/{cardId}/permanent`;
    if (rest[2] === 'integration-deliveries') return `${method} ${base}/cards/{cardId}/integration-deliveries`;
    return `${method} ${base}/cards/{cardId}`;
  }
  if (rest[0] === 'automations') {
    if (rest[1] === undefined) return `${method} ${base}/automations`;
    if (rest[2] === 'rotate-token') return `${method} ${base}/automations/{automationId}/rotate-token`;
    if (rest[2] === 'test') return `${method} ${base}/automations/{automationId}/test`;
    if (rest[2] === 'executions') return `${method} ${base}/automations/{automationId}/executions`;
    return `${method} ${base}/automations/{automationId}`;
  }
  if (rest[0] === 'integrations') {
    if (rest[1] === undefined) return `${method} ${base}/integrations`;
    if (rest[2] === 'deliveries') return `${method} ${base}/integrations/{integrationId}/deliveries`;
    if (rest[2] === 'test') return `${method} ${base}/integrations/{integrationId}/test`;
    return `${method} ${base}/integrations/{integrationId}`;
  }
  if (rest[0] === 'members') {
    if (rest[1] === undefined) return `${method} ${base}/members`;
    return rest[1] === 'candidates' ? `${method} ${base}/members/candidates` : `${method} ${base}/members/{email}`;
  }
  return `${method} ${event.resource ?? path}`;
}

function boardRequirement(event: APIGatewayProxyEvent): 'view' | 'write' | 'manage' | 'owner' {
  const resource = event.path;
  if (resource.includes('/members') || resource.includes('/integrations')) return 'manage';
  if (resource.includes('/automations')) return event.httpMethod === 'GET' ? 'view' : 'manage';
  if (resource.endsWith('/permanent')) return 'manage';
  if (event.httpMethod === 'GET') return 'view';
  if (resource.includes('/cards') || resource.endsWith('/files/presign')) return 'write';
  return 'manage';
}

type UserDirectory = () => Promise<readonly Admin[]>;

function publicIntegration(integration: BoardIntegration): Record<string, unknown> {
  const { secret: _secret, apiKey, ...rest } = integration;
  const apiKeySet = apiKey !== undefined && apiKey.length > 0;
  return { ...rest, secretSet: true, apiKeySet };
}


export function createAdminBoardsHandler(
  service: BoardService,
  userDirectory: UserDirectory = listAdmins,
  automations?: BoardAutomationService,
) {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const log = createLogger('adminBoards');
    try {
      const userId = getUserId(event);
      const email = getUserEmail(event).trim().toLowerCase();
      requireAdminOrMarketing(event);
      const actor = { userId, email };
      const automationService = (): BoardAutomationService => {
        if (automations === undefined) throw new Error('BoardAutomationService não configurado');
        return automations;
      };
      if (getUserPerfil(event) === 'MARKETING' && event.httpMethod === 'POST' && event.path === '/admin/boards/files/download-url') {
        return forbidden(event);
      }
      const boardId = optionalParam(event, 'boardId');
      if (boardId !== undefined) {
        await service.assertBoardAccess(boardId, actor, boardRequirement(event));
      }

      switch (routeKey(event)) {
        case 'GET /admin/boards': {
          const boards = await service.listBoards(actor);
          return ok(event, { boards });
        }
        case 'POST /admin/boards': {
          requireAdminMaster(event);
          const body = validate(boardCreateSchema, parseBody(event));
          const board = await service.createBoard(body, actor);
          log.info('Board created', { boardId: board.board.boardId });
          return created(event, { board });
        }
        case 'GET /admin/boards/{boardId}': {
          const boardId = param(event, 'boardId');
          if (event.queryStringParameters?.['view'] === 'metrics') {
            let variableValues: Record<string, readonly string[]> = {};
            const rawVariables = event.queryStringParameters['variables'];
            if (rawVariables !== undefined && rawVariables !== '') {
              try {
                const parsed = JSON.parse(rawVariables) as unknown;
                if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  variableValues = Object.fromEntries(
                    Object.entries(parsed as Record<string, unknown>).map(([key, value]) => [
                      key,
                      Array.isArray(value) ? value.map(String) : [String(value)],
                    ]),
                  );
                }
              } catch {
                return badRequest(event, 'Parâmetro variables inválido');
              }
            }
            const from = event.queryStringParameters['from'];
            const to = event.queryStringParameters['to'];
            const isDateOnly = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
            if (from !== undefined && from !== '' && !isDateOnly(from)) return badRequest(event, 'Parâmetro from deve usar YYYY-MM-DD');
            if (to !== undefined && to !== '' && !isDateOnly(to)) return badRequest(event, 'Parâmetro to deve usar YYYY-MM-DD');
            if (from !== undefined && to !== undefined && from !== '' && to !== '' && from > to) return badRequest(event, 'from não pode ser posterior a to');
            const metrics = await service.getBoardMetrics(boardId, actor, {
              ...(from !== undefined && from !== '' ? { from } : {}),
              ...(to !== undefined && to !== '' ? { to } : {}),
              variableValues,
            });
            return ok(event, metrics);
          }
          const board = await service.getBoard(boardId, actor);
          return ok(event, { board });
        }
        case 'GET /admin/boards/{boardId}/export': {
          const boardId = param(event, 'boardId');
          const board = await service.getBoard(boardId, actor);
          const type = event.queryStringParameters?.['type'] ?? 'leads';
          const csv = type === 'funnel' ? funnelCsv(board) : leadsCsv(board);
          return {
            statusCode: 200,
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="${type === 'funnel' ? 'funil' : 'leads'}-${boardId}.csv"`,
              ...getCorsHeaders(event),
            },
            body: csv,
            isBase64Encoded: false,
          };
        }
        case 'GET /admin/boards/{boardId}/members/candidates': {
          const users = await userDirectory();
          return ok(event, {
            users: users
              .filter((user) => user.ativo)
              .map(({ id, email: userEmail, nome, perfil }) => ({ id, email: userEmail, nome, perfil })),
          });
        }
        case 'POST /admin/boards/{boardId}/members': {
          const body = validate(boardMemberAddSchema, parseBody(event));
          const users = await userDirectory();
          const target = users.find((user) => user.ativo && user.email.trim().toLowerCase() === body.email);
          if (target === undefined) {
            throw new ValidationError([{ field: 'email', message: 'Usuário não encontrado ou inativo' }]);
          }
          const member = await service.addMember(param(event, 'boardId'), {
            email: target.email,
            name: target.nome,
            role: body.role,
            addedAt: new Date().toISOString(),
            addedBy: email.length > 0 ? email : userId,
          }, actor);
          return created(event, { member });
        }
        case 'DELETE /admin/boards/{boardId}/members/{email}': {
          await service.removeMember(param(event, 'boardId'), param(event, 'email'), actor);
          return ok(event, { ok: true });
        }
        case 'PUT /admin/boards/{boardId}': {
          const body = validate(boardUpdateSchema, parseBody(event));
          const board = await service.updateBoard(param(event, 'boardId'), body);
          return ok(event, { board });
        }
        case 'DELETE /admin/boards/{boardId}': {
          const board = await service.archiveBoard(param(event, 'boardId'));
          return ok(event, { board });
        }
        case 'POST /admin/boards/{boardId}/columns': {
          const body = validate(columnCreateSchema, parseBody(event));
          const column = await service.createColumn(param(event, 'boardId'), body);
          return created(event, { column });
        }
        case 'PUT /admin/boards/{boardId}/columns/{columnId}': {
          const body = validate(columnUpdateSchema, parseBody(event));
          const column = await service.updateColumn(
            param(event, 'boardId'),
            param(event, 'columnId'),
            body,
          );
          return ok(event, { column });
        }
        case 'DELETE /admin/boards/{boardId}/columns/{columnId}': {
          await service.deleteColumn(param(event, 'boardId'), param(event, 'columnId'));
          return ok(event, { ok: true });
        }
        case 'POST /admin/boards/{boardId}/columns/{columnId}/archive': {
          const column = await service.archiveColumn(param(event, 'boardId'), param(event, 'columnId'));
          return ok(event, { column });
        }
        case 'POST /admin/boards/{boardId}/columns/{columnId}/unarchive': {
          const column = await service.unarchiveColumn(param(event, 'boardId'), param(event, 'columnId'));
          return ok(event, { column });
        }
        case 'POST /admin/boards/{boardId}/labels': {
          const body = validate(labelCreateSchema, parseBody(event));
          const label = await service.createLabel(param(event, 'boardId'), body);
          return created(event, { label });
        }
        case 'PUT /admin/boards/{boardId}/labels/{labelId}': {
          const body = validate(labelUpdateSchema, parseBody(event));
          const label = await service.updateLabel(
            param(event, 'boardId'),
            param(event, 'labelId'),
            body,
          );
          return ok(event, { label });
        }
        case 'DELETE /admin/boards/{boardId}/labels/{labelId}': {
          await service.deleteLabel(param(event, 'boardId'), param(event, 'labelId'));
          return ok(event, { ok: true });
        }
        case 'POST /admin/boards/{boardId}/templates': {
          const body = validate(templateCreateSchema, parseBody(event));
          const template = await service.createTemplate(param(event, 'boardId'), body);
          return created(event, { template });
        }
        case 'PUT /admin/boards/{boardId}/templates/{templateId}': {
          const body = validate(templateUpdateSchema, parseBody(event));
          const template = await service.updateTemplate(
            param(event, 'boardId'),
            param(event, 'templateId'),
            body,
          );
          return ok(event, { template });
        }
        case 'DELETE /admin/boards/{boardId}/templates/{templateId}': {
          await service.deleteTemplate(param(event, 'boardId'), param(event, 'templateId'));
          return ok(event, { ok: true });
        }
        case 'GET /admin/boards/{boardId}/automations': {
          const items = await automationService().listByBoard(param(event, 'boardId'));
          return ok(event, { items });
        }
        case 'POST /admin/boards/{boardId}/automations': {
          const body = validate(boardAutomationCreateSchema, parseBody(event));
          const result = await automationService().create(param(event, 'boardId'), body, actor);
          return created(event, { automation: result.automation, token: result.token });
        }
        case 'GET /admin/boards/{boardId}/automations/{automationId}': {
          const automation = await automationService().getByBoard(param(event, 'boardId'), param(event, 'automationId'));
          return ok(event, { automation });
        }
        case 'PUT /admin/boards/{boardId}/automations/{automationId}': {
          const body = validate(boardAutomationUpdateSchema, parseBody(event));
          const automation = await automationService().update(param(event, 'boardId'), param(event, 'automationId'), body, actor);
          return ok(event, { automation });
        }
        case 'DELETE /admin/boards/{boardId}/automations/{automationId}': {
          await automationService().remove(param(event, 'boardId'), param(event, 'automationId'));
          return ok(event, { ok: true });
        }
        case 'POST /admin/boards/{boardId}/automations/{automationId}/rotate-token': {
          const result = await automationService().rotateToken(param(event, 'boardId'), param(event, 'automationId'), actor);
          return ok(event, { automation: result.automation, token: result.token });
        }
        case 'POST /admin/boards/{boardId}/automations/{automationId}/test': {
          const body = validate(boardAutomationTestSchema, parseBody(event));
          const result = await automationService().testDryRun(param(event, 'boardId'), param(event, 'automationId'), body.payload);
          return ok(event, result);
        }
        case 'GET /admin/boards/{boardId}/automations/{automationId}/executions': {
          const rawLimit = Number(event.queryStringParameters?.['limit'] ?? '20');
          const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 50) : 20;
          const page = await automationService().listExecutions(
            param(event, 'boardId'),
            param(event, 'automationId'),
            limit,
            event.queryStringParameters?.['cursor'],
          );
          return ok(event, page);
        }
        case 'GET /admin/boards/{boardId}/integrations': {
          const integrations = await service.listIntegrations(param(event, 'boardId'), actor);
          return ok(event, { integrations: integrations.map(publicIntegration) });
        }
        case 'POST /admin/boards/{boardId}/integrations': {
          const body = validate(boardIntegrationCreateSchema, parseBody(event));
          const integration = await service.createIntegration(param(event, 'boardId'), body, actor);
          return created(event, { integration: { ...publicIntegration(integration), secret: integration.secret } });
        }
        case 'PUT /admin/boards/{boardId}/integrations/{integrationId}': {
          const body = validate(boardIntegrationUpdateSchema, parseBody(event));
          const integration = await service.updateIntegration(param(event, 'boardId'), param(event, 'integrationId'), body, actor);
          return ok(event, { integration: publicIntegration(integration) });
        }
        case 'DELETE /admin/boards/{boardId}/integrations/{integrationId}': {
          await service.deleteIntegration(param(event, 'boardId'), param(event, 'integrationId'), actor);
          return ok(event, { ok: true });
        }
        case 'GET /admin/boards/{boardId}/integrations/{integrationId}/deliveries': {
          const boardId = param(event, 'boardId');
          const integrationId = param(event, 'integrationId');
          const integration = await service.getIntegrationInternal(boardId, integrationId);
          if (integration === null) return notFound(event, 'Integração não encontrada');
          const page = await listDeliveries(integrationId, Number(event.queryStringParameters?.['limit'] ?? '20') || 20, event.queryStringParameters?.['cursor']);
          return ok(event, page);
        }
        case 'POST /admin/boards/{boardId}/integrations/{integrationId}/test': {
          const boardId = param(event, 'boardId');
          const integrationId = param(event, 'integrationId');
          const board = await service.getBoard(boardId, actor);
          const integration = await service.getIntegrationInternal(boardId, integrationId);
          if (integration === null) return notFound(event, 'Integração não encontrada');
          const deliveryId = newDeliveryId();
          const column = board.columns[0];
          const eventPayload: IntegrationWebhookEvent = {
            eventId: deliveryId,
            event: 'CARD_UPDATED',
            boardId,
            cardId: 'test',
            cardTitle: 'Teste de integração',
            columnId: column?.columnId ?? '',
            fieldValues: {},
            labelIds: [],
            assigneeEmails: [],
            occurredAt: new Date().toISOString(),
          };
          await beginDelivery({ integrationId, deliveryId, boardId, cardId: 'test', event: 'TEST' });
          const payload = await buildIntegrationPayload(integration, eventPayload, board, deliveryId);
          payload['test'] = true;
          const result = await postIntegrationWebhook(integration, payload, deliveryId);
          const status = result.ok ? 'success' : 'failed';
          await finishDelivery({ integrationId, deliveryId, status, ...(result.httpStatus !== undefined ? { httpStatus: result.httpStatus } : {}), ...(result.error !== undefined ? { error: result.error } : {}) });
          await service.updateIntegrationLastDelivery(boardId, integrationId, {
            deliveryId,
            status,
            ...(result.httpStatus !== undefined ? { httpStatus: result.httpStatus } : {}),
            attemptedAt: new Date().toISOString(),
            ...(result.error !== undefined ? { error: result.error } : {}),
          });
          return ok(event, { deliveryId, status, httpStatus: result.httpStatus ?? null, error: result.error ?? null });
        }
        case 'POST /admin/boards/{boardId}/files/presign': {
          const boardId = param(event, 'boardId');
          await service.getBoard(boardId, actor);
          const body = validate(filePresignSchema, parseBody(event));
          const result = await presignBoardFileUpload(boardId, userId, body);
          return created(event, result);
        }
        case 'POST /admin/boards/files/download-url': {
          const body = validate(fileDownloadSchema, parseBody(event));
          const match = /^boards\/([^/]+)\//.exec(body.key);
          if (match === null) throw new ValidationError([{ field: 'key', message: 'Arquivo inválido' }]);
          await service.assertBoardAccess(match[1] as string, actor, 'view');
          const url = await presignBoardFileDownload(body.key);
          return ok(event, { url });
        }
        case 'POST /admin/boards/{boardId}/cards': {
          const body = validate(cardCreateSchema, parseBody(event));
          const card = await service.createCard(param(event, 'boardId'), body, userId, email);
          return created(event, { card });
        }
        case 'PUT /admin/boards/{boardId}/cards/reorder': {
          const body = validate(cardReorderSchema, parseBody(event));
          await service.reorderCards(param(event, 'boardId'), body, userId);
          return ok(event, { ok: true });
        }
        case 'POST /admin/boards/{boardId}/cards/move-batch': {
          const body = validate(cardMoveBatchSchema, parseBody(event));
          await service.moveCards(param(event, 'boardId'), body, userId, email);
          return ok(event, { ok: true });
        }
        case 'GET /admin/boards/{boardId}/cards/{cardId}/integration-deliveries': {
          const boardId = param(event, 'boardId');
          const cardId = param(event, 'cardId');
          const page = await listCardDeliveries(
            boardId,
            cardId,
            Number(event.queryStringParameters?.['limit'] ?? '20') || 20,
            event.queryStringParameters?.['cursor'],
          );
          const integrations = await service.listIntegrationsInternal(boardId);
          const names = new Map(integrations.map((integration) => [integration.integrationId, integration.name]));
          return ok(event, {
            items: page.items.map((delivery) => ({
              ...delivery,
              integrationName: names.get(delivery.integrationId) ?? 'Integração',
            })),
            ...(page.nextCursor !== undefined ? { nextCursor: page.nextCursor } : {}),
          });
        }
        case 'PUT /admin/boards/{boardId}/cards/{cardId}': {
          const body = validate(cardUpdateSchema, parseBody(event));
          const card = await service.updateCard(
            param(event, 'boardId'),
            param(event, 'cardId'),
            body,
            userId,
            email,
          );
          return ok(event, { card });
        }
        case 'PUT /admin/boards/{boardId}/cards/{cardId}/move': {
          const body = validate(cardMoveSchema, parseBody(event));
          const card = await service.moveCard(
            param(event, 'boardId'),
            param(event, 'cardId'),
            body,
            userId,
            email,
          );
          return ok(event, { card });
        }
        case 'GET /admin/boards/{boardId}/cards/{cardId}/automation-executions': {
          const page = await automationService().listCardExecutions(
            param(event, 'boardId'),
            param(event, 'cardId'),
          );
          return ok(event, page);
        }
        case 'DELETE /admin/boards/{boardId}/cards/{cardId}/permanent': {
          const card = await service.deleteCardPermanent(param(event, 'boardId'), param(event, 'cardId'), userId, email);
          return ok(event, { card });
        }
        case 'DELETE /admin/boards/{boardId}/cards/{cardId}': {
          const card = await service.archiveCard(
            param(event, 'boardId'),
            param(event, 'cardId'),
            userId,
            email,
          );
          return ok(event, { card });
        }
        default:
          return badRequest(event, 'Rota não encontrada');
      }
    } catch (err) {
      if (err instanceof AuthError) return unauthorized(event);
      if (err instanceof ForbiddenError) return forbidden(event);
      if (err instanceof ValidationError) return badRequest(event, err.message, 'VALIDATION_ERROR', err.fields);
      if (err instanceof BoardNotFoundError) return notFound(event, err.message);
      if (err instanceof BoardForbiddenError) return forbidden(event);
      if (err instanceof BoardConflictError) return conflict(event, err.message);
      if (err instanceof AutomationError) {
        if (err.statusCode === 400) return badRequest(event, err.message, 'VALIDATION_ERROR', err.fields);
        if (err.statusCode === 403) return forbidden(event);
        if (err.statusCode === 404) return notFound(event, err.message);
        if (err.statusCode === 409) return conflict(event, err.message);
        return serverError(event, err);
      }
      if (err instanceof SyntaxError) return badRequest(event, 'JSON inválido');
      log.error('Unexpected error', err);
      return serverError(event, err);
    }
  };
}

export const handler = (() => {
  const boardService = new BoardService(new DynamoBoardRepository());
  return createAdminBoardsHandler(
    boardService,
    listAdmins,
    new BoardAutomationService(new DynamoBoardAutomationRepository(), boardService),
  );
})();
