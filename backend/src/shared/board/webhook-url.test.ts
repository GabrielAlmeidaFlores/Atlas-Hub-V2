import assert from 'node:assert/strict';
import test from 'node:test';
import { ValidationError } from '../http/validators.js';
import { assertPublicWebhookUrl } from './webhook-url.js';

test('rejects private and local webhook destinations', async () => {
  for (const url of [
    'https://127.0.0.1/hook',
    'https://10.0.0.5/hook',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/hook',
    'https://[fd00::1]/hook',
    'https://[fe80::1]/hook',
    'http://example.com/hook',
  ]) {
    await assert.rejects(() => assertPublicWebhookUrl(url), ValidationError);
  }
});

test('accepts a public webhook destination', async () => {
  await assert.doesNotReject(() => assertPublicWebhookUrl('https://8.8.8.8/hook'));
});
