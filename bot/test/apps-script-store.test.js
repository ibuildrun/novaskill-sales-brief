import test from 'node:test';
import assert from 'node:assert/strict';
import { AppsScriptError, AppsScriptStore } from '../src/stores/apps-script-store.js';

const SECRET = 'test-secret';
const URL = 'https://script.google.com/macros/s/FAKE_DEPLOYMENT_ID/exec';
const ISO = '2026-12-24T00:15:30+05:00';

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// Фейковый Apps Script Web App: тот же протокол (secret, append/state), что у задеплоенного скрипта.
class FakeAppsScriptServer {
  constructor({ secret = SECRET, rows = [], sheetExists = true, headerOk = true, delayMs = 0 } = {}) {
    this.secret = secret;
    this.rows = rows.map((row) => ({ ...row }));
    this.sheetExists = sheetExists;
    this.headerOk = headerOk;
    this.delayMs = delayMs;
    this.calls = [];
    this.overrides = [];
    this.busy = false;
    this.forceError = null;
    this.fetch = this.fetch.bind(this);
  }

  async fetch(url, options = {}) {
    const body = options.body ? JSON.parse(options.body) : null;
    this.calls.push({
      url,
      method: options.method,
      headers: options.headers,
      redirect: options.redirect,
      body,
    });
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));

    const override = this.overrides.shift();
    if (override instanceof Error) throw override;
    if (override) {
      const status = override.status ?? 200;
      if (typeof override.body === 'string') return new Response(override.body, { status });
      return jsonResponse(override.body ?? {}, status);
    }

    if (body?.secret !== this.secret) return jsonResponse({ ok: false, error: 'forbidden' });
    if (this.busy) return jsonResponse({ ok: false, error: 'busy' });
    if (this.forceError) return jsonResponse({ ok: false, error: this.forceError });

    if (body.action === 'state') return this.#state(body);
    if (body.action === 'append') return this.#append(body);
    return jsonResponse({ ok: false, error: 'unknown_action' });
  }

  #state(body) {
    if (!this.sheetExists) return jsonResponse({ ok: true, sheetExists: false, headerOk: false, total: 0, lastRows: [] });
    const limit = Number(body.limit) || 0;
    const lastRows = limit > 0 ? this.rows.slice(-limit).map((row) => ({ ...row })) : [];
    return jsonResponse({
      ok: true,
      sheetExists: true,
      headerOk: this.headerOk,
      total: this.rows.length,
      lastRows,
    });
  }

  #append(body) {
    const entries = body.entries ?? [];
    const numbers = [];
    for (const entry of entries) {
      const number = this.rows.length + 1;
      this.rows.push({ ...entry, number });
      numbers.push(number);
    }
    return jsonResponse({ ok: true, total: this.rows.length, numbers });
  }
}

function context(overrides = {}) {
  return {
    text: 'Почта: a@b.ru, c@d.com',
    chatId: 555,
    messageId: 77,
    userId: 888,
    username: 'ivan',
    date: new Date('2026-12-23T19:15:30Z'),
    ...overrides,
  };
}

function seedRows() {
  return [
    { number: 1, dateTime: ISO, email: 'old1@x.ru', telegram: '@old', chatId: 1, messageId: 10, text: 'старое 1' },
    { number: 2, dateTime: ISO, email: 'old2@x.ru', telegram: '@old', chatId: 1, messageId: 11, text: 'старое 2' },
    { number: 3, dateTime: ISO, email: 'old3@x.ru', telegram: '@old', chatId: 1, messageId: 12, text: 'старое 3' },
  ];
}

function makeStore(server, overrides = {}) {
  return new AppsScriptStore({
    url: URL,
    secret: SECRET,
    timezone: 'Asia/Yekaterinburg',
    fetchImpl: server.fetch,
    retry: { attempts: 3, baseDelayMs: 1, sleep: async () => {} },
    ...overrides,
  });
}

test('appendEmails: один адрес — POST по протоколу, без №, ответ сервера возвращается', async () => {
  const server = new FakeAppsScriptServer();
  const store = makeStore(server);

  const result = await store.appendEmails(['a@b.ru'], context());
  assert.deepEqual(result, { total: 1, numbers: [1] });

  assert.equal(server.calls.length, 1);
  const [call] = server.calls;
  assert.equal(call.url, URL);
  assert.equal(call.method, 'POST');
  assert.equal(call.headers['content-type'], 'text/plain;charset=utf-8');
  assert.equal(call.redirect, 'follow');
  assert.equal(call.body.secret, SECRET);
  assert.equal(call.body.action, 'append');
  assert.deepEqual(call.body.entries, [
    {
      dateTime: ISO,
      email: 'a@b.ru',
      telegram: '@ivan',
      chatId: 555,
      messageId: 77,
      text: 'Почта: a@b.ru, c@d.com',
    },
  ]);
  assert.deepEqual(Object.keys(call.body.entries[0]).sort(), [
    'chatId',
    'dateTime',
    'email',
    'messageId',
    'telegram',
    'text',
  ]);
});

test('appendEmails: несколько адресов — отдельная запись на каждый, нумерацию считает сервер', async () => {
  const server = new FakeAppsScriptServer();
  const store = makeStore(server);

  const result = await store.appendEmails(['a@b.ru', 'c@d.com'], context());
  assert.deepEqual(result, { total: 2, numbers: [1, 2] });

  const { entries } = server.calls[0].body;
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((entry) => entry.email), ['a@b.ru', 'c@d.com']);
  assert.equal(entries[0].dateTime, ISO);
  assert.equal(entries[1].dateTime, ISO);
  assert.equal(entries[0].text, 'Почта: a@b.ru, c@d.com');
  assert.equal(entries.every((entry) => entry.number === undefined), true);
});

test('appendEmails: без username — id:<user_id>, часовой пояс из настройки', async () => {
  const server = new FakeAppsScriptServer();
  const store = makeStore(server, { timezone: 'UTC' });

  await store.appendEmails(['a@b.ru'], context({ username: '', userId: 888 }));
  const entry = server.calls[0].body.entries[0];
  assert.equal(entry.telegram, 'id:888');
  assert.equal(entry.dateTime, '2026-12-23T19:15:30+00:00');
  assert.equal(typeof entry.chatId, 'number');
  assert.equal(typeof entry.messageId, 'number');
});

test('init читает state и возвращает total', async () => {
  const server = new FakeAppsScriptServer({ rows: seedRows() });
  const store = makeStore(server);

  assert.deepEqual(await store.init(), { total: 3 });
  assert.equal(server.calls.length, 1);
  assert.equal(server.calls[0].body.action, 'state');
  assert.equal(server.calls[0].body.limit, 5);
});

test('inspect: состояние листа и последние строки', async () => {
  const server = new FakeAppsScriptServer({ rows: seedRows() });
  const store = makeStore(server);

  const info = await store.inspect();
  assert.deepEqual(Object.keys(info).sort(), ['headerOk', 'lastRows', 'sheetExists', 'total']);
  assert.equal(info.sheetExists, true);
  assert.equal(info.headerOk, true);
  assert.equal(info.total, 3);
  assert.equal(info.lastRows.length, 3);
  assert.deepEqual(info.lastRows[0], {
    number: 1,
    dateTime: ISO,
    email: 'old1@x.ru',
    telegram: '@old',
    chatId: 1,
    messageId: 10,
    text: 'старое 1',
  });
  assert.equal(server.calls[0].body.action, 'state');
  assert.equal(server.calls[0].body.limit, 5);
});

test('inspect: лист ещё не создан', async () => {
  const server = new FakeAppsScriptServer({ sheetExists: false });
  const store = makeStore(server);

  assert.deepEqual(await store.inspect(), { sheetExists: false, headerOk: false, total: 0, lastRows: [] });
});

test('inspect: заголовок не совпадает со схемой — headerOk:false', async () => {
  const server = new FakeAppsScriptServer({ rows: seedRows(), headerOk: false });
  const store = makeStore(server);
  const info = await store.inspect();
  assert.equal(info.headerOk, false);
  assert.equal(info.total, 3);
});

test('lastRows(2) отдаёт последние две строки и передаёт limit', async () => {
  const server = new FakeAppsScriptServer({ rows: seedRows() });
  const store = makeStore(server);

  const rows = await store.lastRows(2);
  assert.deepEqual(rows.map((row) => row.number), [2, 3]);
  assert.deepEqual(rows.map((row) => row.email), ['old2@x.ru', 'old3@x.ru']);
  assert.equal(server.calls[0].body.limit, 2);
});

test('lastRows(100) ограничивается серверным максимумом 50', async () => {
  const server = new FakeAppsScriptServer({ rows: seedRows() });
  const store = makeStore(server);
  await store.lastRows(100);
  assert.equal(server.calls[0].body.limit, 50);
});

test('count читает state с limit 0', async () => {
  const server = new FakeAppsScriptServer({ rows: seedRows() });
  const store = makeStore(server);

  assert.equal(await store.count(), 3);
  assert.equal(server.calls[0].body.action, 'state');
  assert.equal(server.calls[0].body.limit, 0);
});

test('forbidden: понятная ошибка, один вызов, секрет не утекает в текст', async () => {
  const server = new FakeAppsScriptServer({ secret: 'другой-секрет' });
  const store = makeStore(server);

  await assert.rejects(store.appendEmails(['a@b.ru'], context()), (error) => {
    assert.ok(error instanceof AppsScriptError);
    assert.equal(error.code, 'forbidden');
    assert.match(error.message, /forbidden|GOOGLE_APPS_SCRIPT_SECRET/i);
    assert.equal(error.message.includes(SECRET), false);
    return true;
  });
  assert.equal(server.calls.length, 1);
});

test('busy: ошибка про занятость, повторно не долбим', async () => {
  const server = new FakeAppsScriptServer();
  const store = makeStore(server);
  server.busy = true;

  await assert.rejects(store.appendEmails(['a@b.ru'], context()), (error) => {
    assert.ok(error instanceof AppsScriptError);
    assert.equal(error.code, 'busy');
    assert.match(error.message, /занят/i);
    return true;
  });
  assert.equal(server.calls.length, 1);
});

test('прочая ошибка из ответа ({ok:false,error}) пробрасывается с текстом', async () => {
  const server = new FakeAppsScriptServer();
  const store = makeStore(server);
  server.forceError = 'boom';

  await assert.rejects(store.inspect(), /boom/);
  assert.equal(server.calls.length, 1);
});

test('сетевой сбой (fetch failed / ECONNRESET) повторяется и затем проходит', async () => {
  const server = new FakeAppsScriptServer();
  const networkError = new TypeError('fetch failed');
  networkError.cause = { code: 'ECONNRESET' };
  server.overrides.push(networkError);

  const store = makeStore(server);
  const result = await store.appendEmails(['a@b.ru'], context());

  assert.deepEqual(result, { total: 1, numbers: [1] });
  assert.equal(server.calls.length, 2);
});

test('HTTP 503 повторяется', async () => {
  const server = new FakeAppsScriptServer();
  server.overrides.push({ status: 503, body: 'Service Unavailable' });

  const store = makeStore(server);
  const result = await store.appendEmails(['a@b.ru'], context());

  assert.deepEqual(result, { total: 1, numbers: [1] });
  assert.equal(server.calls.length, 2);
});

test('HTTP 403 не повторяется', async () => {
  const server = new FakeAppsScriptServer();
  server.overrides.push({ status: 403, body: 'Forbidden' });

  const store = makeStore(server);
  await assert.rejects(store.appendEmails(['a@b.ru'], context()), /HTTP 403/);
  assert.equal(server.calls.length, 1);
});

test('исчерпанные повторы сетевой ошибки пробрасывают последнюю ошибку', async () => {
  const server = new FakeAppsScriptServer();
  for (let i = 0; i < 3; i += 1) {
    const error = new TypeError('fetch failed');
    error.cause = { code: 'ECONNREFUSED' };
    server.overrides.push(error);
  }

  const store = makeStore(server);
  await assert.rejects(store.appendEmails(['a@b.ru'], context()), /fetch failed/);
  assert.equal(server.calls.length, 3);
});

test('параллельные appendEmails сериализуются очередью: порядок и нумерация', async () => {
  const server = new FakeAppsScriptServer({ delayMs: 10 });
  const store = makeStore(server);

  const results = await Promise.all([
    store.appendEmails(['first@x.ru'], context({ messageId: 1 })),
    store.appendEmails(['second@x.ru'], context({ messageId: 2 })),
    store.appendEmails(['third@x.ru'], context({ messageId: 3 })),
  ]);

  assert.deepEqual(results.map((result) => result.numbers), [[1], [2], [3]]);
  assert.deepEqual(results.map((result) => result.total), [1, 2, 3]);

  const appends = server.calls.filter((call) => call.body.action === 'append');
  assert.equal(appends.length, 3);
  assert.deepEqual(appends.map((call) => call.body.entries.map((entry) => entry.email)), [
    ['first@x.ru'],
    ['second@x.ru'],
    ['third@x.ru'],
  ]);
  assert.deepEqual(server.rows.map((row) => row.email), ['first@x.ru', 'second@x.ru', 'third@x.ru']);
  assert.deepEqual(server.rows.map((row) => row.number), [1, 2, 3]);
});

test('очередь продолжает работать после ошибки', async () => {
  const server = new FakeAppsScriptServer();
  const store = makeStore(server);

  server.forceError = 'boom';
  await assert.rejects(store.appendEmails(['a@b.ru'], context()), /boom/);

  server.forceError = null;
  const result = await store.appendEmails(['c@d.com'], context());
  assert.deepEqual(result, { total: 1, numbers: [1] });
});

test('ответ не JSON (например, HTML логина) — понятная ошибка без повторов', async () => {
  const server = new FakeAppsScriptServer();
  server.overrides.push({ status: 200, body: '<html>login</html>' });

  const store = makeStore(server);
  await assert.rejects(store.inspect(), /не JSON/);
  assert.equal(server.calls.length, 1);
});

test('неожиданный ответ append — ошибка, без повторов', async () => {
  const server = new FakeAppsScriptServer();
  server.overrides.push({ status: 200, body: { ok: true, numbers: [1] } });

  const store = makeStore(server);
  await assert.rejects(store.appendEmails(['a@b.ru'], context()), /неожиданный ответ/);
  assert.equal(server.calls.length, 1);
});

test('неожиданный ответ state — ошибка, без повторов', async () => {
  const server = new FakeAppsScriptServer();
  server.overrides.push({ status: 200, body: { ok: true } });

  const store = makeStore(server);
  await assert.rejects(store.inspect(), /неожиданный ответ/);
  assert.equal(server.calls.length, 1);
});

test('appendEmails([]) ничего не добавляет и отдаёт count из state', async () => {
  const server = new FakeAppsScriptServer({ rows: seedRows() });
  const store = makeStore(server);

  const result = await store.appendEmails([], context());
  assert.deepEqual(result, { total: 3, numbers: [] });
  assert.equal(server.calls.filter((call) => call.body.action === 'append').length, 0);
  assert.equal(server.calls[0].body.action, 'state');
});
