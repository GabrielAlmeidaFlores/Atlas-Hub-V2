import { createHash, timingSafeEqual } from 'node:crypto';
import type { APIGatewayAuthorizerResult, APIGatewayRequestAuthorizerEvent } from 'aws-lambda';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { DynamoApiTokenRepository } from '../shared/api-token/dynamo-repository.js';
import { ApiTokenService } from '../shared/api-token/service.js';
import { Tables } from '../shared/core/tables.js';
import { db, getAdmin, getAdminByEmail } from '../shared/db/index.js';
import { COGNITO_CLIENT_ID, COGNITO_USER_POOL_ID } from '../shared/core/env.js';
import { createLogger } from '../shared/core/logger.js';
import type { Perfil } from '../shared/core/types/index.js';

const service = new ApiTokenService(new DynamoApiTokenRepository());
const verifier = COGNITO_USER_POOL_ID.length > 0 && COGNITO_CLIENT_ID.length > 0
  ? CognitoJwtVerifier.create({
      userPoolId: COGNITO_USER_POOL_ID,
      tokenUse: 'id',
      clientId: COGNITO_CLIENT_ID,
    })
  : null;

function header(event: APIGatewayRequestAuthorizerEvent, name: string): string {
  const direct = event.headers?.[name] ?? event.headers?.[name.toLowerCase()] ?? event.headers?.[name.toUpperCase()];
  return direct ?? '';
}

function methodAndPath(event: APIGatewayRequestAuthorizerEvent): { readonly method: string; readonly path: string } {
  const parts = (event.methodArn.split(':').pop() ?? '').split('/');
  return { method: parts[2] ?? '', path: parts.slice(3).join('/') };
}

function policy(
  principalId: string,
  effect: 'Allow' | 'Deny',
  methodArn: string,
  context: Record<string, string>,
): APIGatewayAuthorizerResult {
  return {
    principalId,
    policyDocument: {
      Version: '2012-10-17',
      Statement: [{ Action: 'execute-api:Invoke', Effect: effect, Resource: methodArn }],
    },
    context,
  };
}

function deny(principalId = 'unauthorized'): APIGatewayAuthorizerResult {
  return policy(principalId, 'Deny', '*', {});
}

const AUTOMATION_PATH_PREFIX = 'automations/';
const AUTOMATION_TOKEN_PREFIX = 'autm_';

export function automationIdFromPath(path: string, method: string): string | undefined {
  if (method !== 'POST') return undefined;
  if (!path.startsWith(AUTOMATION_PATH_PREFIX)) return undefined;
  const rest = path.slice(AUTOMATION_PATH_PREFIX.length).split('/').filter((part) => part.length > 0);
  return rest.length === 1 ? rest[0] : undefined;
}

function sameHash(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function buildAutomationPolicy(
  token: string,
  automationId: string,
  boardId: string,
  tokenHash: string,
  methodArn: string,
): APIGatewayAuthorizerResult {
  const receivedHash = createHash('sha256').update(token).digest('hex');
  if (!sameHash(receivedHash, tokenHash)) return deny();
  return policy(automationId, 'Allow', methodArn, {
    authType: 'automation',
    automationId,
    boardId,
  });
}

async function authorizeAutomationToken(
  token: string,
  automationId: string,
  methodArn: string,
): Promise<APIGatewayAuthorizerResult> {
  const result = await db.send(new GetCommand({
    TableName: Tables.BOARD_AUTOMATIONS,
    Key: { automationId },
  }));
  const item = result.Item;
  if (item === undefined) return deny();
  const tokenHash = typeof item['tokenHash'] === 'string' ? item['tokenHash'] : '';
  const boardId = typeof item['boardId'] === 'string' ? item['boardId'] : '';
  return buildAutomationPolicy(token, automationId, boardId, tokenHash, methodArn);
}

function perfilFromGroups(groups: readonly string[]): Perfil | null {
  if (groups.includes('ADMIN_MASTER')) return 'ADMIN_MASTER';
  if (groups.includes('MARKETING')) return 'MARKETING';
  if (groups.includes('ANALISTA')) return 'ANALISTA';
  if (groups.includes('INCORPORADORA')) return 'INCORPORADORA';
  if (groups.includes('INVESTIDOR')) return 'INVESTIDOR';
  return null;
}

export const handler = async (event: APIGatewayRequestAuthorizerEvent): Promise<APIGatewayAuthorizerResult> => {
  const log = createLogger('apiAuthorizer');
  try {
    const authorization = header(event, 'Authorization');
    const token = authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : '';
    if (token.length === 0) return deny();
    const request = methodAndPath(event);
    const isAutomationPath = request.path.startsWith(AUTOMATION_PATH_PREFIX);

    if (token.startsWith(AUTOMATION_TOKEN_PREFIX)) {
      const automationId = automationIdFromPath(request.path, request.method);
      if (automationId === undefined) return deny();
      return await authorizeAutomationToken(token, automationId, event.methodArn);
    }

    if (token.startsWith('atl_')) {
      if (isAutomationPath) return deny();
      const record = await service.validate(token);
      if (record === null) return deny();
      const owner = await getAdmin(record.ownerId);
      if (owner === null || !owner.ativo) return deny();
      if (request.path.startsWith('analytics/')) return deny(record.tokenId);
      const readAllowed = request.method === 'GET'
        || request.method === 'HEAD'
        || (request.method === 'POST' && (request.path === 'admin/boards/files/download-url' || request.path === 'documentos/download-url'));
      if (record.permission === 'read' && !readAllowed) return deny(record.tokenId);
      await service.markUsed(record).catch((err: unknown) => {
        log.warn('Token usage update failed', { tokenId: record.tokenId, err: err instanceof Error ? err.message : String(err) });
      });
      return policy(record.tokenId, 'Allow', event.methodArn, {
        authType: 'token',
        tokenId: record.tokenId,
        userId: record.ownerId,
        email: record.ownerEmail,
        perfil: owner.perfil,
        permission: record.permission,
      });
    }

    if (verifier === null) return deny();
    const payload = await verifier.verify(token);
    if (isAutomationPath) return deny(String(payload.sub));
    const groups = Array.isArray(payload['cognito:groups']) ? payload['cognito:groups'].map(String) : [];
    const perfil = perfilFromGroups(groups);
    if (perfil === null) return deny();
    if (perfil === 'ADMIN_MASTER' || perfil === 'ANALISTA' || perfil === 'MARKETING') {
      const email = typeof payload['email'] === 'string' ? payload['email'] : '';
      const admin = await getAdmin(String(payload.sub)) ?? (email.length > 0 ? await getAdminByEmail(email) : null);
      if (admin === null || !admin.ativo) return deny();
    }
    if (perfil === 'INVESTIDOR') {
      const request = methodAndPath(event);
      if (!request.path.startsWith('investidor/')) return deny(String(payload.sub));
    }
    return policy(String(payload.sub), 'Allow', event.methodArn, {
      authType: 'cognito',
      userId: String(payload.sub),
      email: typeof payload['email'] === 'string' ? payload['email'] : '',
      name: typeof payload['name'] === 'string' ? payload['name'] : '',
      groups: groups.join(','),
      perfil,
    });
  } catch (err) {
    log.warn('Authorization failed', { err: err instanceof Error ? err.message : String(err) });
    return deny();
  }
};
