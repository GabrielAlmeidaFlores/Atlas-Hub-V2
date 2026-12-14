import { createHash } from 'node:crypto';
import { ValidationError } from '../http/validators.js';
import type { AutomationMappingRule, BoardAutomation } from './types.js';

function readPath(source: unknown, path: string): unknown {
  const normalized = path.startsWith('body.') ? path.slice(5) : path;
  const parts = normalized.split('.').filter((part) => part.length > 0);
  let current = source;
  for (const part of parts) {
    if (current === null || typeof current !== 'object' || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function ruleValue(rule: AutomationMappingRule, payload: Record<string, unknown>, nowIso: string): unknown {
  if (rule.source === 'fixed') return rule.value;
  if (rule.source === 'now') return nowIso;
  return readPath(payload, rule.path ?? '');
}

export function resolveMapping(
  mapping: readonly AutomationMappingRule[],
  payload: Record<string, unknown>,
  nowIso: string,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};
  const fieldValues: Record<string, unknown> = {};
  const errors: { field: string; message: string }[] = [];
  for (const rule of mapping) {
    let value = ruleValue(rule, payload, nowIso);
    const isMissing = value === undefined || value === null;
    if (isMissing && rule.defaultValue !== undefined) value = rule.defaultValue;
    if ((value === undefined || value === null) && rule.required === true) {
      errors.push({ field: rule.target, message: 'Campo obrigatório ausente' });
      continue;
    }
    if (value === undefined || value === null) continue;
    if (rule.target.startsWith('fieldValues.')) {
      fieldValues[rule.target.slice('fieldValues.'.length)] = value;
    } else {
      resolved[rule.target] = value;
    }
  }
  if (errors.length > 0) throw new ValidationError(errors);
  if (Object.keys(fieldValues).length > 0) resolved['fieldValues'] = fieldValues;
  return resolved;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function normalizeIdempotencyKey(key: string): string {
  return key.trim();
}

export function buildRequestHash(
  automation: Pick<BoardAutomation, 'automationId' | 'actionType' | 'actionConfig' | 'mapping'>,
  rawPayload: unknown,
): string {
  const canonical = stableStringify({
    automationId: automation.automationId,
    actionType: automation.actionType,
    actionConfig: automation.actionConfig,
    mapping: automation.mapping,
    payload: rawPayload,
  });
  return sha256(canonical);
}

export function sanitizePreview(
  mapped: Record<string, unknown>,
  mapping: readonly AutomationMappingRule[],
): { readonly preview: Record<string, unknown>; readonly truncated: boolean } {
  const sensitiveTargets = new Set(
    mapping
      .filter((rule) => /token|secret|password/i.test(rule.target) || rule.target.startsWith('fieldValues.'))
      .map((rule) => rule.target),
  );
  const output: Record<string, unknown> = {};
  let serializedLength = 0;
  for (const [key, value] of Object.entries(mapped)) {
    if (sensitiveTargets.has(key)) continue;
    const serialized = JSON.stringify(value) ?? '';
    if (serializedLength + serialized.length > 4096) break;
    serializedLength += serialized.length;
    output[key] = value;
  }
  const full = JSON.stringify(mapped) ?? '';
  return { preview: output, truncated: full.length > 4096 || Object.keys(output).length < Object.keys(mapped).length };
}
