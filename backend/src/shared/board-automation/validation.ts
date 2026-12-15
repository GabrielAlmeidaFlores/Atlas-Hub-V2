import { z } from 'zod';
import {
  AUTOMATION_IDEMPOTENCY_SOURCES,
  AUTOMATION_MAPPING_SOURCES,
  BOARD_AUTOMATION_ACTIONS,
  type AutomationMappingRule,
} from './types.js';
import { ValidationError } from '../http/validators.js';

const mappingRuleSchema = z.object({
  target: z.string().trim().min(1).max(160),
  source: z.enum(AUTOMATION_MAPPING_SOURCES),
  path: z.string().trim().min(1).max(500).optional(),
  value: z.unknown().optional(),
  required: z.boolean().optional(),
  defaultValue: z.unknown().optional(),
}).strict().superRefine((rule, ctx) => {
  if (rule.source === 'body' && (rule.path === undefined || rule.path.length === 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['path'], message: 'Informe o caminho do payload' });
  }
  if (rule.source === 'fixed' && !Object.prototype.hasOwnProperty.call(rule, 'value')) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Informe o valor fixo' });
  }
  if (rule.source === 'now' && rule.path !== undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['path'], message: 'Origem now não aceita path' });
  }
});

const idempotencyConfigSchema = z.object({
  source: z.enum(AUTOMATION_IDEMPOTENCY_SOURCES),
  bodyPath: z.string().trim().min(1).max(500).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.source === 'body' && (value.bodyPath === undefined || value.bodyPath.length === 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['bodyPath'], message: 'Informe o campo da chave de idempotência' });
  }
});

const actionConfigSchema = z.record(z.string(), z.unknown());

export const boardAutomationCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  enabled: z.boolean().optional(),
  actionType: z.enum(BOARD_AUTOMATION_ACTIONS),
  actionConfig: actionConfigSchema.optional(),
  mapping: z.array(mappingRuleSchema).min(1).max(60),
  idempotencyConfig: idempotencyConfigSchema,
  rateLimitPerMinute: z.number().int().min(1).max(300).optional(),
}).strict();

export const boardAutomationUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  enabled: z.boolean().optional(),
  actionType: z.enum(BOARD_AUTOMATION_ACTIONS).optional(),
  actionConfig: actionConfigSchema.optional(),
  mapping: z.array(mappingRuleSchema).min(1).max(60).optional(),
  idempotencyConfig: idempotencyConfigSchema.optional(),
  rateLimitPerMinute: z.number().int().min(1).max(300).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'Informe ao menos um campo',
});

export const boardAutomationTestSchema = z.object({
  payload: z.record(z.string(), z.unknown()),
}).strict();

const TARGETS_BY_ACTION: Record<string, readonly string[]> = {
  'card.create': ['columnId', 'title', 'description', 'templateId', 'fieldValues.', 'labelIds', 'assigneeEmails'],
  'card.update': ['cardId', 'title', 'description', 'templateId', 'fieldValues.', 'labelIds', 'assigneeEmails', 'pinned'],
  'card.move': ['cardId', 'columnId', 'position'],
  'card.archive': ['cardId'],
  'card.upsert': ['cardId', 'columnId', 'title', 'description', 'templateId', 'fieldValues.', 'labelIds', 'assigneeEmails'],
};

const REQUIRED_BY_ACTION: Record<string, readonly string[]> = {
  'card.create': ['columnId', 'title'],
  'card.update': ['cardId'],
  'card.move': ['cardId', 'columnId'],
  'card.archive': ['cardId'],
  'card.upsert': ['columnId', 'title'],
};

function allowedTarget(actionType: string, target: string): boolean {
  const allowed = TARGETS_BY_ACTION[actionType] ?? [];
  return allowed.some((item) => (item.endsWith('.') ? target.startsWith(item) && target.length > item.length : item === target));
}

const ACTION_CONFIG_COLUMN_SCHEMA = z.string().uuid();

export function validateAutomationActionConfig(
  actionType: string,
  actionConfig: Readonly<Record<string, unknown>>,
): void {
  const hasFromColumnId = Object.prototype.hasOwnProperty.call(actionConfig, 'fromColumnId');
  const isFromColumnIdPresent = hasFromColumnId && actionConfig['fromColumnId'] !== undefined;
  if (!isFromColumnIdPresent) return;
  const errors: { field: string; message: string }[] = [];
  if (actionType !== 'card.move') {
    errors.push({
      field: 'actionConfig.fromColumnId',
      message: 'fromColumnId só é permitido para card.move',
    });
  } else {
    const parsed = ACTION_CONFIG_COLUMN_SCHEMA.safeParse(actionConfig['fromColumnId']);
    if (!parsed.success) {
      errors.push({ field: 'actionConfig.fromColumnId', message: 'Coluna de origem inválida' });
    }
  }
  if (errors.length > 0) throw new ValidationError(errors);
}

export function validateAutomationMapping(
  actionType: string,
  mapping: readonly AutomationMappingRule[],
): void {
  const errors: { field: string; message: string }[] = [];
  const seen = new Set<string>();
  for (const [index, rule] of mapping.entries()) {
    if (!allowedTarget(actionType, rule.target)) {
      errors.push({ field: `mapping.${String(index)}.target`, message: `Campo ${rule.target} não permitido para ${actionType}` });
    }
    if (seen.has(rule.target)) {
      errors.push({ field: `mapping.${String(index)}.target`, message: `Campo ${rule.target} duplicado` });
    }
    seen.add(rule.target);
  }
  for (const target of REQUIRED_BY_ACTION[actionType] ?? []) {
    if (!seen.has(target)) {
      errors.push({ field: 'mapping', message: `Campo obrigatório ausente: ${target}` });
    }
  }
  if (errors.length > 0) throw new ValidationError(errors);
}

export { boardAutomationTestSchema as automationTestSchema };
