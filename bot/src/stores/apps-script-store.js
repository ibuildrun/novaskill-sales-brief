import { DEFAULT_TIMEZONE, LAST_ROWS_LIMIT } from '../constants.js';
import { formatDateTime } from '../datetime.js';
import { telegramLabel, valuesToRecord } from '../rows.js';
import { withRetry } from '../retry.js';

const DEFAULT_RETRY = { attempts: 4, baseDelayMs: 300 };
const MAX_STATE_LIMIT = 50;
const CONTENT_TYPE = 'text/plain;charset=utf-8';

// Ответ веб-приложения с ok:false — ошибка протокола, а не сети: повторять её вслепую нельзя.
export class AppsScriptError extends Error {
  constructor(code) {
    super(describeErrorCode(code));
    this.name = 'AppsScriptError';
    this.code = code;
  }
}

function describeErrorCode(code) {
  if (code === 'forbidden') {
    return 'Apps Script отклонил запрос: неверный GOOGLE_APPS_SCRIPT_SECRET (forbidden).';
  }
  if (code === 'busy') {
    return 'Сервер Google Таблицы сейчас занят (busy). Попробуйте отправить сообщение ещё раз через несколько секунд.';
  }
  if (code === 'unknown_action') {
    return 'Apps Script не знает действие unknown_action — проверьте развёртывание веб-приложения.';
  }
  return `Apps Script вернул ошибку: ${code}`;
}

function rowToRecord(row) {
  return valuesToRecord([
    row?.number,
    row?.dateTime,
    row?.email,
    row?.telegram,
    row?.chatId,
    row?.messageId,
    row?.text,
  ]);
}

// Хранилище через Google Apps Script Web App: один POST на действие, ответ — JSON.
// Секрет уходит только в теле запроса и никогда не попадает в логи/текст ошибок.
export class AppsScriptStore {
  #queue = Promise.resolve();
  #secret;

  constructor({ url, secret, timezone = DEFAULT_TIMEZONE, fetchImpl = globalThis.fetch, retry = {} }) {
    if (!url) throw new TypeError('AppsScriptStore: нужен url веб-приложения');
    if (!secret) throw new TypeError('AppsScriptStore: нужен secret');
    if (typeof fetchImpl !== 'function') throw new TypeError('AppsScriptStore: нужна функция fetch');

    this.url = url;
    this.timezone = timezone;
    this.fetchImpl = fetchImpl;
    this.retry = { ...DEFAULT_RETRY, ...retry };
    this.#secret = secret;
  }

  #enqueue(task) {
    const result = this.#queue.then(task);
    this.#queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async #requestOnce(payload) {
    // fetch сам идёт по 302 на script.googleusercontent.com (POST превращается в GET —
    // тело ответа лежит уже на цели редиректа), поэтому redirect: 'follow'.
    const response = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: { 'content-type': CONTENT_TYPE },
      body: JSON.stringify({ secret: this.#secret, ...payload }),
      redirect: 'follow',
    });

    if (!response.ok) {
      const error = new Error(`Apps Script ответил HTTP ${response.status}. Попробуйте ещё раз через минуту.`);
      error.status = response.status;
      throw error;
    }

    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(
        'Apps Script вернул не JSON. Проверьте, что веб-приложение открыто «Все, у кого есть ссылка», а GOOGLE_APPS_SCRIPT_URL заканчивается на /exec.',
      );
    }

    if (data?.ok !== true) {
      const code = typeof data?.error === 'string' && data.error ? data.error : 'unknown';
      throw new AppsScriptError(code);
    }
    return data;
  }

  #request(payload) {
    return withRetry(() => this.#requestOnce(payload), this.retry);
  }

  async #state(limit) {
    const data = await this.#request({ action: 'state', limit });
    if (
      typeof data.sheetExists !== 'boolean' ||
      typeof data.headerOk !== 'boolean' ||
      typeof data.total !== 'number' ||
      !Array.isArray(data.lastRows)
    ) {
      throw new Error('Apps Script вернул неожиданный ответ state — проверьте версию веб-приложения.');
    }
    return {
      sheetExists: data.sheetExists,
      headerOk: data.headerOk,
      total: data.total,
      lastRows: data.lastRows.map(rowToRecord),
    };
  }

  async init() {
    const info = await this.inspect();
    return { total: info.total };
  }

  async appendEmails(emails, context) {
    if (!Array.isArray(emails) || emails.length === 0) {
      return { total: await this.count(), numbers: [] };
    }

    return this.#enqueue(async () => {
      const dateTime = formatDateTime(context.date, this.timezone);
      const telegram = telegramLabel(context);
      const entries = emails.map((email) => ({
        dateTime,
        email,
        telegram,
        chatId: Number(context.chatId),
        messageId: Number(context.messageId),
        text: context.text,
      }));

      // № считает сам Apps Script (LockService) — в записи его не передаём.
      const data = await this.#request({ action: 'append', entries });
      if (typeof data.total !== 'number' || !Array.isArray(data.numbers)) {
        throw new Error('Apps Script вернул неожиданный ответ на append — проверьте версию веб-приложения.');
      }
      return { total: data.total, numbers: data.numbers.map(Number) };
    });
  }

  async count() {
    const info = await this.#state(0);
    return info.total;
  }

  async lastRows(limit = LAST_ROWS_LIMIT) {
    const safeLimit = Math.min(Math.max(Number(limit) || 0, 0), MAX_STATE_LIMIT);
    if (safeLimit === 0) return [];
    const info = await this.#state(safeLimit);
    return info.lastRows;
  }

  async inspect() {
    return this.#state(LAST_ROWS_LIMIT);
  }
}
