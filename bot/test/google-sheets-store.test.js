import test from 'node:test';
import assert from 'node:assert/strict';
import { HEADER } from '../src/constants.js';
import { GoogleSheetsStore, quoteSheetName } from '../src/stores/google-sheets-store.js';

const silentLogger = { info() {}, error() {} };
const ISO = '2026-12-24T00:15:30+05:00';

function columnToIndex(letters) {
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index;
}

function parseRange(range) {
  const bang = range.lastIndexOf('!');
  if (bang <= 0) throw new Error(`FakeSheetsApi: range без листа: ${range}`);
  const rawTitle = range.slice(0, bang);
  const title =
    rawTitle.startsWith("'") && rawTitle.endsWith("'")
      ? rawTitle.slice(1, -1).replace(/''/g, "'")
      : rawTitle;
  const match = /^([A-Z]+)(\d*):([A-Z]+)(\d*)$/.exec(range.slice(bang + 1));
  if (!match) throw new Error(`FakeSheetsApi: не разобрал range: ${range}`);
  return {
    title,
    startCol: columnToIndex(match[1]),
    startRow: match[2] ? Number(match[2]) : 1,
    endCol: columnToIndex(match[3]),
    endRow: match[4] ? Number(match[4]) : Infinity,
  };
}

// Минимальный фейк Google Sheets API: хранит значения в памяти и повторяет форму ответов v4.
class FakeSheetsApi {
  constructor({ titles = [], rows = {}, delayMs = 0 } = {}) {
    this.titles = [...titles];
    this.grid = new Map(this.titles.map((title) => [title, (rows[title] ?? []).map((row) => [...row])]));
    this.calls = [];
    this.delayMs = delayMs;

    this.spreadsheets = {
      get: (params) => this.#getSpreadsheet(params),
      batchUpdate: (params) => this.#batchUpdate(params),
      values: {
        get: (params) => this.#valuesGet(params),
        update: (params) => this.#valuesUpdate(params),
        append: (params) => this.#valuesAppend(params),
      },
    };
  }

  async #enter(method, params) {
    this.calls.push({ method, params });
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
  }

  #gridFor(title) {
    const grid = this.grid.get(title);
    if (!grid) {
      const error = new Error(`Unable to parse range: ${title}`);
      error.status = 400;
      throw error;
    }
    return grid;
  }

  async #getSpreadsheet(params) {
    await this.#enter('spreadsheets.get', params);
    return {
      data: {
        sheets: this.titles.map((title, index) => ({ properties: { title, sheetId: index + 1 } })),
      },
    };
  }

  async #batchUpdate(params) {
    await this.#enter('spreadsheets.batchUpdate', params);
    for (const request of params.requestBody?.requests ?? []) {
      const title = request.addSheet?.properties?.title;
      if (title === undefined) continue;
      if (this.titles.includes(title)) {
        const error = new Error(`A sheet with the name "${title}" already exists.`);
        error.status = 400;
        throw error;
      }
      this.titles.push(title);
      this.grid.set(title, []);
    }
    return { data: { replies: [{}] } };
  }

  async #valuesGet(params) {
    await this.#enter('values.get', params);
    const { title, startCol, startRow, endCol, endRow } = parseRange(params.range);
    const grid = this.#gridFor(title);
    const lastRow = Math.min(grid.length, endRow);
    const values = [];
    for (let rowIndex = startRow; rowIndex <= lastRow; rowIndex += 1) {
      const row = grid[rowIndex - 1] ?? [];
      const slice = [];
      for (let col = startCol; col <= endCol; col += 1) slice.push(row[col - 1] ?? '');
      while (slice.length > 0 && (slice[slice.length - 1] === '' || slice[slice.length - 1] === undefined)) slice.pop();
      values.push(slice);
    }
    return { data: values.length > 0 ? { values } : {} };
  }

  async #valuesUpdate(params) {
    await this.#enter('values.update', params);
    const { title, startCol, startRow } = parseRange(params.range);
    const grid = this.#gridFor(title);
    const values = params.requestBody?.values ?? [];
    values.forEach((row, rowOffset) => {
      const rowIndex = startRow - 1 + rowOffset;
      if (!grid[rowIndex]) grid[rowIndex] = [];
      row.forEach((value, colOffset) => {
        grid[rowIndex][startCol - 1 + colOffset] = value;
      });
    });
    return { data: { updatedRange: params.range, updatedRows: values.length } };
  }

  async #valuesAppend(params) {
    await this.#enter('values.append', params);
    const { title } = parseRange(params.range);
    const grid = this.#gridFor(title);
    let last = grid.length;
    while (last > 0 && !(grid[last - 1] ?? []).some((cell) => cell !== '' && cell !== undefined && cell !== null)) last -= 1;
    grid.length = last;
    const values = params.requestBody?.values ?? [];
    for (const row of values) grid.push([...row]);
    return { data: { updates: { updatedRows: values.length } } };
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

function makeStore(api, overrides = {}) {
  return new GoogleSheetsStore({
    sheetsApi: api,
    spreadsheetId: 'spreadsheet-1',
    sheetName: 'Задача 2',
    timezone: 'Asia/Yekaterinburg',
    logger: silentLogger,
    retry: { attempts: 3, baseDelayMs: 1, sleep: async () => {} },
    ...overrides,
  });
}

function countCalls(api, method) {
  return api.calls.filter((call) => call.method === method).length;
}

test('создаёт отсутствующий лист «Задача 2» и пишет заголовок с первой строкой', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 1'] });
  const store = makeStore(api);

  const result = await store.appendEmails(['a@b.ru'], context());
  assert.deepEqual(result, { total: 1, numbers: [1] });
  assert.ok(api.titles.includes('Задача 2'));

  const batch = api.calls.find((call) => call.method === 'spreadsheets.batchUpdate');
  assert.equal(batch.params.requestBody.requests[0].addSheet.properties.title, 'Задача 2');
  assert.equal(countCalls(api, 'values.update'), 1);

  const grid = api.grid.get('Задача 2');
  assert.deepEqual(grid[0], HEADER);
  assert.deepEqual(grid[1], [1, ISO, 'a@b.ru', '@ivan', 555, 77, 'Почта: a@b.ru, c@d.com']);
  assert.equal(typeof grid[1][0], 'number');
  assert.equal(typeof grid[1][4], 'number');
  assert.equal(typeof grid[1][5], 'number');
});

test('параметры append: RAW, INSERT_ROWS и диапазон A:G', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const store = makeStore(api);
  await store.appendEmails(['a@b.ru', 'c@d.com'], context());

  const append = api.calls.find((call) => call.method === 'values.append').params;
  assert.equal(append.spreadsheetId, 'spreadsheet-1');
  assert.equal(append.range, "'Задача 2'!A:G");
  assert.equal(append.valueInputOption, 'RAW');
  assert.equal(append.insertDataOption, 'INSERT_ROWS');
  assert.deepEqual(append.requestBody.values, [
    [1, ISO, 'a@b.ru', '@ivan', 555, 77, 'Почта: a@b.ru, c@d.com'],
    [2, ISO, 'c@d.com', '@ivan', 555, 77, 'Почта: a@b.ru, c@d.com'],
  ]);

  const update = api.calls.find((call) => call.method === 'values.update').params;
  assert.equal(update.range, "'Задача 2'!A1:G1");
  assert.deepEqual(update.requestBody.values, [HEADER]);
});

test('существующий лист не пересоздаётся, корректный заголовок не перезаписывается', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'], rows: { 'Задача 2': [HEADER] } });
  const store = makeStore(api);

  await store.appendEmails(['a@b.ru'], context());
  await store.appendEmails(['c@d.com'], context());

  assert.equal(countCalls(api, 'spreadsheets.batchUpdate'), 0);
  assert.equal(countCalls(api, 'values.update'), 0);
  assert.equal(api.grid.get('Задача 2').length, 3);
});

test('пустой или неверный заголовок перезаписывается схемой', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'], rows: { 'Задача 2': [['не тот', 'заголовок'], [1, ISO, 'old@x.ru', '@old', 1, 1, 'старое']] } });
  const store = makeStore(api);
  const result = await store.appendEmails(['new@x.ru'], context());

  assert.deepEqual(result, { total: 2, numbers: [2] });
  assert.deepEqual(api.grid.get('Задача 2')[0], HEADER);
  assert.equal(api.grid.get('Задача 2')[2][2], 'new@x.ru');
});

test('нумерация продолжает существующие строки и растёт между вызовами', async () => {
  const rows = [
    HEADER,
    [1, ISO, 'x@y.ru', '@old', 1, 10, 'старое'],
    [2, ISO, 'z@w.ru', '@old', 1, 11, 'старое'],
  ];
  const api = new FakeSheetsApi({ titles: ['Задача 2'], rows: { 'Задача 2': rows } });
  const store = makeStore(api);

  assert.deepEqual(await store.appendEmails(['a@b.ru', 'c@d.com'], context()), { total: 4, numbers: [3, 4] });
  assert.deepEqual(await store.appendEmails(['e@f.io'], context()), { total: 5, numbers: [5] });

  assert.deepEqual(
    api.grid.get('Задача 2').slice(1).map((row) => row[0]),
    [1, 2, 3, 4, 5],
  );
  assert.equal(await store.count(), 5);
});

test('параллельные вызовы сериализуются очередью и не повторяют номер', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'], delayMs: 10 });
  const store = makeStore(api);

  const results = await Promise.all([
    store.appendEmails(['a@b.ru'], context()),
    store.appendEmails(['c@d.com'], context()),
    store.appendEmails(['e@f.io'], context()),
  ]);

  const numbers = results.flatMap((result) => result.numbers);
  assert.deepEqual(numbers, [1, 2, 3]);
  assert.equal(new Set(numbers).size, 3);

  const data = api.grid.get('Задача 2').slice(1);
  assert.deepEqual(data.map((row) => row[0]), [1, 2, 3]);
  assert.deepEqual(data.map((row) => row[2]), ['a@b.ru', 'c@d.com', 'e@f.io']);
});

test('временная ошибка 503 повторяется, строка не дублируется', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const originalAppend = api.spreadsheets.values.append;
  let attempts = 0;
  api.spreadsheets.values.append = async (params) => {
    attempts += 1;
    if (attempts === 1) {
      const error = new Error('The service is currently unavailable.');
      error.status = 503;
      throw error;
    }
    return originalAppend(params);
  };

  const store = makeStore(api);
  const result = await store.appendEmails(['a@b.ru'], context());

  assert.deepEqual(result, { total: 1, numbers: [1] });
  assert.equal(attempts, 2);
  assert.equal(api.grid.get('Задача 2').length, 2);
});

test('исчерпанные повторы 503 пробрасывают ошибку', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  let attempts = 0;
  api.spreadsheets.values.append = async () => {
    attempts += 1;
    const error = new Error('The service is currently unavailable.');
    error.status = 503;
    throw error;
  };

  const store = makeStore(api);
  await assert.rejects(store.appendEmails(['a@b.ru'], context()), /unavailable/);
  assert.equal(attempts, 3);
  assert.equal(api.grid.get('Задача 2').length, 1); // только заголовок
});

test('постоянная ошибка 403 не повторяется, очередь продолжает работать', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const originalAppend = api.spreadsheets.values.append;
  let attempts = 0;
  api.spreadsheets.values.append = async (params) => {
    attempts += 1;
    const error = new Error('The caller does not have permission');
    error.status = 403;
    throw error;
  };

  const store = makeStore(api);
  await assert.rejects(store.appendEmails(['a@b.ru'], context()), /permission/);
  assert.equal(attempts, 1);

  api.spreadsheets.values.append = originalAppend;
  const result = await store.appendEmails(['b@c.ru'], context());
  assert.deepEqual(result, { total: 1, numbers: [1] });
});

test('Telegram: @username или id:<user_id>', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const store = makeStore(api);
  await store.appendEmails(['a@b.ru'], context({ username: 'ivan' }));
  await store.appendEmails(['c@d.com'], context({ username: '', userId: 888 }));

  const data = api.grid.get('Задача 2').slice(1);
  assert.equal(data[0][3], '@ivan');
  assert.equal(data[1][3], 'id:888');
});

test('часовой пояс из настройки влияет на дату', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const store = makeStore(api, { timezone: 'UTC' });
  await store.appendEmails(['a@b.ru'], context());
  assert.equal(api.grid.get('Задача 2')[1][1], '2026-12-23T19:15:30+00:00');
});

test('lastRows и count читают данные и ничего не пишут', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const store = makeStore(api);
  for (const email of ['a@b.ru', 'c@d.com', 'e@f.io', 'g@h.io', 'i@j.io']) {
    await store.appendEmails([email], context({ messageId: 100 }));
  }

  const writesBefore = ['spreadsheets.batchUpdate', 'values.update', 'values.append'].map((method) => countCalls(api, method));
  const rows = await store.lastRows(3);
  assert.deepEqual(rows.map((row) => row.number), [3, 4, 5]);
  assert.deepEqual(rows.map((row) => row.email), ['e@f.io', 'g@h.io', 'i@j.io']);
  assert.equal(rows[2].telegram, '@ivan');
  assert.equal(rows[2].chatId, 555);
  assert.equal(rows[2].messageId, 100);
  assert.equal(await store.count(), 5);

  const writesAfter = ['spreadsheets.batchUpdate', 'values.update', 'values.append'].map((method) => countCalls(api, method));
  assert.deepEqual(writesAfter, writesBefore);
});

test('inspect: лист отсутствует — только чтение и понятный результат', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 1'] });
  const store = makeStore(api);
  const info = await store.inspect();

  assert.deepEqual(info, { sheetExists: false, headerOk: false, total: 0, lastRows: [] });
  assert.equal(countCalls(api, 'values.append'), 0);
  assert.equal(countCalls(api, 'values.update'), 0);
  assert.equal(countCalls(api, 'spreadsheets.batchUpdate'), 0);
});

test('inspect: лист есть, заголовок верный, отдаёт итог и последние строки', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const store = makeStore(api);
  await store.appendEmails(['a@b.ru', 'c@d.com'], context());

  const info = await store.inspect();
  assert.equal(info.sheetExists, true);
  assert.equal(info.headerOk, true);
  assert.equal(info.total, 2);
  assert.deepEqual(info.lastRows.map((row) => row.email), ['a@b.ru', 'c@d.com']);
});

test('inspect: неверный заголовок отмечается, данные считаются', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'], rows: { 'Задача 2': [['кривой'], [1, ISO, 'a@b.ru', '@x', 1, 1, 'т']] } });
  const store = makeStore(api);
  const info = await store.inspect();
  assert.equal(info.headerOk, false);
  assert.equal(info.total, 1);
});

test('имя листа с апострофом экранируется в A1-диапазоне', async () => {
  assert.equal(quoteSheetName('Задача 2'), "'Задача 2'");
  assert.equal(quoteSheetName("O'Brien"), "'O''Brien'");

  const api = new FakeSheetsApi({ titles: [] });
  const store = makeStore(api, { sheetName: "Тест '2'" });
  const result = await store.appendEmails(['a@b.ru'], context());
  assert.deepEqual(result, { total: 1, numbers: [1] });
  assert.ok(api.titles.includes("Тест '2'"));
  assert.equal(api.grid.get("Тест '2'")[1][2], 'a@b.ru');
});

test('spreadsheetId передаётся во все запросы', async () => {
  const api = new FakeSheetsApi({ titles: ['Задача 2'] });
  const store = makeStore(api);
  await store.appendEmails(['a@b.ru'], context());
  await store.lastRows(5);
  await store.inspect();
  assert.ok(api.calls.length > 0);
  assert.ok(api.calls.every((call) => call.params.spreadsheetId === 'spreadsheet-1'));
});
