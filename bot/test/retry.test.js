import test from 'node:test';
import assert from 'node:assert/strict';
import { isTransientError, withRetry } from '../src/retry.js';

function httpError(status) {
  const error = new Error(`HTTP ${status}`);
  error.status = status;
  return error;
}

test('isTransientError: 429, 5xx и сетевые коды — временные', () => {
  for (const status of [429, 500, 502, 503, 504]) assert.equal(isTransientError(httpError(status)), true, `status ${status}`);

  const reset = new Error('socket hang up');
  reset.code = 'ECONNRESET';
  assert.equal(isTransientError(reset), true);

  const timeout = new Error('timeout');
  timeout.code = 'ETIMEDOUT';
  assert.equal(isTransientError(timeout), true);

  const responseStatus = new Error('bad gateway');
  responseStatus.response = { status: 502 };
  assert.equal(isTransientError(responseStatus), true);
});

test('isTransientError: 4xx и обычные ошибки — не временные', () => {
  for (const status of [400, 401, 403, 404]) assert.equal(isTransientError(httpError(status)), false, `status ${status}`);
  assert.equal(isTransientError(new Error('boom')), false);
  assert.equal(isTransientError(null), false);
});

test('withRetry возвращает результат, если ошибок нет', async () => {
  const sleeps = [];
  const value = await withRetry(async () => 'ok', { sleep: async (ms) => sleeps.push(ms) });
  assert.equal(value, 'ok');
  assert.deepEqual(sleeps, []);
});

test('withRetry повторяет временную ошибку с экспоненциальной паузой', async () => {
  let attempts = 0;
  const sleeps = [];
  const retries = [];
  const result = await withRetry(
    async () => {
      attempts += 1;
      if (attempts < 4) throw httpError(503);
      return 'done';
    },
    {
      attempts: 4,
      baseDelayMs: 10,
      sleep: async (ms) => sleeps.push(ms),
      onRetry: (error, attempt, delayMs) => retries.push({ attempt, delayMs }),
    },
  );

  assert.equal(result, 'done');
  assert.equal(attempts, 4);
  assert.deepEqual(sleeps, [10, 20, 40]);
  assert.deepEqual(retries.map((item) => item.attempt), [1, 2, 3]);
});

test('withRetry не повторяет постоянную ошибку', async () => {
  let attempts = 0;
  const sleeps = [];
  await assert.rejects(
    withRetry(
      async () => {
        attempts += 1;
        throw httpError(403);
      },
      { attempts: 4, sleep: async (ms) => sleeps.push(ms) },
    ),
    /HTTP 403/,
  );
  assert.equal(attempts, 1);
  assert.deepEqual(sleeps, []);
});

test('withRetry прекращает попытки и отдаёт последнюю ошибку', async () => {
  let attempts = 0;
  const sleeps = [];
  await assert.rejects(
    withRetry(
      async () => {
        attempts += 1;
        throw httpError(429);
      },
      { attempts: 3, baseDelayMs: 5, sleep: async (ms) => sleeps.push(ms) },
    ),
    /HTTP 429/,
  );
  assert.equal(attempts, 3);
  assert.deepEqual(sleeps, [5, 10]);
});

test('withRetry: attempts=1 — один вызов без пауз', async () => {
  let attempts = 0;
  const sleeps = [];
  await assert.rejects(
    withRetry(
      async () => {
        attempts += 1;
        throw httpError(500);
      },
      { attempts: 1, sleep: async (ms) => sleeps.push(ms) },
    ),
  );
  assert.equal(attempts, 1);
  assert.deepEqual(sleeps, []);
});

test('isTransientError: сетевые ошибки fetch (cause.code и TypeError fetch failed)', () => {
  const resetError = new TypeError('fetch failed');
  resetError.cause = { code: 'ECONNRESET' };
  assert.equal(isTransientError(resetError), true);

  const dnsError = new TypeError('fetch failed');
  dnsError.cause = { code: 'ENOTFOUND' };
  assert.equal(isTransientError(dnsError), true);

  assert.equal(isTransientError(new TypeError('fetch failed')), true);
  assert.equal(isTransientError(new TypeError('Failed to parse URL from x')), false);
});
