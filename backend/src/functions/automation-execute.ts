import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { BoardAutomationService } from '../shared/board-automation/service.js';
import { DynamoBoardAutomationRepository } from '../shared/board-automation/dynamo-repository.js';
import { AutomationError } from '../shared/board-automation/errors.js';
import { DynamoBoardRepository } from '../shared/board/dynamo-repository.js';
import { BoardService } from '../shared/board/service.js';
import { ValidationError } from '../shared/http/validators.js';
import { BOARD_AUTOMATION_EXECUTION_ENABLED } from '../shared/core/env.js';
import { createLogger } from '../shared/core/logger.js';

const log = createLogger('automationExecute');
const JSON_HEADERS = { 'Content-Type': 'application/json' };

interface AuthorizerContext {
  readonly authType?: string;
  readonly automationId?: string;
}

function json(statusCode: number, body: unknown, headers: Record<string, string> = {}): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, ...headers },
    body: JSON.stringify(body),
  };
}

function authorizerContext(event: APIGatewayProxyEvent): AuthorizerContext {
  return (event.requestContext.authorizer ?? {}) as unknown as AuthorizerContext;
}

function header(event: APIGatewayProxyEvent, name: string): string | undefined {
  const target = name.toLowerCase();
  if (event.headers === undefined) return undefined;
  for (const [key, value] of Object.entries(event.headers)) {
    if (key.toLowerCase() === target && value !== undefined) return value;
  }
  return undefined;
}

function automationIdFromEvent(event: APIGatewayProxyEvent): string | undefined {
  const direct = event.pathParameters?.['automationId'];
  if (direct !== undefined && direct.length > 0) return direct;
  const parts = event.path.split('/').filter((part) => part.length > 0);
  return parts.length === 2 && parts[0] === 'automations' ? parts[1] : undefined;
}

function parseBody(raw: string | null): Record<string, unknown> | undefined {
  if (raw === null || raw.trim().length === 0) return {};
  const parsed: unknown = JSON.parse(raw);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
  return parsed as Record<string, unknown>;
}

export function createAutomationExecuteHandler(
  service: BoardAutomationService,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const auth = authorizerContext(event);
      const automationId = automationIdFromEvent(event);
      if (auth.authType !== 'automation' || automationId === undefined || auth.automationId !== automationId) {
        return json(401, { error: 'UNAUTHORIZED', message: 'Token inválido ou ausente' });
      }
      const headerKey = header(event, 'Idempotency-Key');
      let payload: Record<string, unknown> | undefined;
      try {
        payload = parseBody(event.body);
      } catch (error) {
        if (error instanceof SyntaxError) return json(400, { error: 'VALIDATION_ERROR', message: 'JSON inválido' });
        throw error;
      }
      if (payload === undefined) return json(400, { error: 'VALIDATION_ERROR', message: 'Payload deve ser um objeto JSON' });
      const automation = await service.getById(automationId);
      if (automation === null) return json(404, { error: 'AUTOMATION_NOT_FOUND', message: 'Automação não encontrada' });
      const idempotencyKey = service.extractIdempotencyKey(automation, headerKey, payload);
      const result = await service.execute({
        automationId,
        payload,
        idempotencyKey,
        requestId: event.requestContext.requestId,
      });
      return json(200, result);
    } catch (error) {
      if (error instanceof ValidationError) {
        return json(400, {
          error: 'VALIDATION_ERROR',
          message: error.message,
          fields: error.fields,
          requestId: event.requestContext.requestId,
        });
      }
      if (error instanceof AutomationError) {
        return json(
          error.statusCode,
          {
            error: error.code,
            message: error.message,
            ...(error.fields !== undefined ? { fields: error.fields } : {}),
            requestId: event.requestContext.requestId,
          },
          error.retryAfterSeconds !== undefined ? { 'Retry-After': String(error.retryAfterSeconds) } : {},
        );
      }
      if (error instanceof SyntaxError) return json(400, { error: 'VALIDATION_ERROR', message: 'JSON inválido' });
      log.error('Erro inesperado ao executar automação', error);
      return json(500, { error: 'INTERNAL_ERROR', message: 'Erro interno', requestId: event.requestContext.requestId });
    }
  };
}

export const handler = (() => {
  const boardService = new BoardService(new DynamoBoardRepository());
  const service = new BoardAutomationService(
    new DynamoBoardAutomationRepository(),
    boardService,
    { executionEnabled: BOARD_AUTOMATION_EXECUTION_ENABLED },
  );
  return createAutomationExecuteHandler(service);
})();
