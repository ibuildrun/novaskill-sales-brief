const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);
const TRANSIENT_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
]);

export function isTransientError(error) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.response?.status ?? error?.code);
  if (TRANSIENT_STATUSES.has(status)) return true;
  if (TRANSIENT_CODES.has(error?.code)) return true;

  // undici заворачивает сетевые сбои в TypeError('fetch failed'), а код ошибки кладёт в cause.
  const cause = error?.cause;
  if (cause) {
    const causeStatus = Number(cause.status ?? cause.statusCode);
    if (TRANSIENT_STATUSES.has(causeStatus)) return true;
    if (TRANSIENT_CODES.has(cause.code)) return true;
  }
  return error?.name === 'TypeError' && /fetch failed/i.test(error?.message ?? '');
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Повтор только для временных сбоев (429/5xx/сеть), с экспоненциальной паузой.
export async function withRetry(run, options = {}) {
  const {
    attempts = 4,
    baseDelayMs = 300,
    sleep = defaultSleep,
    shouldRetry = isTransientError,
    onRetry,
  } = options;

  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      if (attempt === attempts || !shouldRetry(error)) throw error;
      const delayMs = baseDelayMs * 2 ** (attempt - 1);
      onRetry?.(error, attempt, delayMs);
      await sleep(delayMs);
    }
  }
  throw lastError;
}
