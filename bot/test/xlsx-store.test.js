import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { HEADER } from '../src/constants.js';
import { XlsxStore } from '../src/stores/xlsx-store.js';

const silentLogger = { info() {}, error() {} };

async function makeStore(t, overrides = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'novaskill-bot-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const filePath = path.join(dir, 'task2-demo.xlsx');
  const store = new XlsxStore({
    filePath,
    sheetName: 'Задача 2',
    timezone: 'Asia/Yekaterinburg',
    logger: silentLogger,
    ...overrides,
  });
  return { store, filePath };
}

function context(overrides = {}) {
  return {
    text: 'Почта: a@b.ru, c@d.com',
    chatId: 123456789,
    messageId: 42,
    userId: 777,
    username: 'vasya',
    date: new Date('2026-12-23T19:15:30Z'),
    ...overrides,
  };
}

async function readSheet(filePath, sheetName = 'Задача 2') {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  return workbook.getWorksheet(sheetName);
}

function rowValues(worksheet, rowIndex) {
  const row = worksheet.getRow(rowIndex);
  return HEADER.map((_, index) => row.getCell(index + 1).value);
}

test('init создаёт файл, лист «Задача 2» и точный заголовок', async (t) => {
  const { store, filePath } = await makeStore(t);
  const result = await store.init();
  assert.deepEqual(result, { total: 0 });
  assert.equal(existsSync(filePath), true);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  assert.equal(workbook.worksheets.length, 1);
  const worksheet = workbook.getWorksheet('Задача 2');
  assert.ok(worksheet);
  assert.deepEqual(rowValues(worksheet, 1), HEADER);
  assert.equal(worksheet.rowCount, 1);
});

test('appendEmails: две строки, все колонки A..G, типы чисел и формат даты', async (t) => {
  const { store, filePath } = await makeStore(t);
  const result = await store.appendEmails(['a@b.ru', 'c@d.com'], context());
  assert.deepEqual(result, { total: 2, numbers: [1, 2] });

  const worksheet = await readSheet(filePath);
  assert.deepEqual(rowValues(worksheet, 1), HEADER);
  assert.equal(worksheet.rowCount, 3);

  assert.deepEqual(rowValues(worksheet, 2), [
    1,
    '2026-12-24T00:15:30+05:00',
    'a@b.ru',
    '@vasya',
    123456789,
    42,
    'Почта: a@b.ru, c@d.com',
  ]);
  assert.deepEqual(rowValues(worksheet, 3), [
    2,
    '2026-12-24T00:15:30+05:00',
    'c@d.com',
    '@vasya',
    123456789,
    42,
    'Почта: a@b.ru, c@d.com',
  ]);

  const row2 = worksheet.getRow(2);
  assert.equal(typeof row2.getCell(1).value, 'number');
  assert.equal(typeof row2.getCell(5).value, 'number');
  assert.equal(typeof row2.getCell(6).value, 'number');
  assert.equal(typeof row2.getCell(2).value, 'string');
});

test('Telegram: @username, а без username — id:<user_id>', async (t) => {
  const { store, filePath } = await makeStore(t);
  await store.appendEmails(['a@b.ru'], context({ username: 'vasya' }));
  await store.appendEmails(['c@d.com'], context({ username: '', userId: 777 }));

  const worksheet = await readSheet(filePath);
  assert.equal(worksheet.getRow(2).getCell(4).value, '@vasya');
  assert.equal(worksheet.getRow(3).getCell(4).value, 'id:777');
});

test('нумерация продолжается от максимума в колонке A', async (t) => {
  const { store, filePath } = await makeStore(t);
  assert.deepEqual(await store.appendEmails(['a@b.ru', 'c@d.com'], context()), { total: 2, numbers: [1, 2] });
  assert.deepEqual(await store.appendEmails(['e@f.io'], context()), { total: 3, numbers: [3] });
  assert.equal(await store.count(), 3);

  const worksheet = await readSheet(filePath);
  assert.deepEqual(
    [2, 3, 4].map((rowIndex) => worksheet.getRow(rowIndex).getCell(1).value),
    [1, 2, 3],
  );
});

test('параллельные вызовы не получают одинаковый номер', async (t) => {
  const { store, filePath } = await makeStore(t);
  const results = await Promise.all([
    store.appendEmails(['a@b.ru'], context()),
    store.appendEmails(['c@d.com'], context()),
    store.appendEmails(['e@f.io'], context()),
  ]);

  const numbers = results.flatMap((result) => result.numbers);
  assert.deepEqual(numbers, [1, 2, 3]);
  assert.equal(new Set(numbers).size, 3);

  const worksheet = await readSheet(filePath);
  assert.deepEqual(
    [2, 3, 4].map((rowIndex) => worksheet.getRow(rowIndex).getCell(1).value),
    [1, 2, 3],
  );
  assert.equal(await store.count(), 3);
});

test('новый экземпляр XlsxStore продолжает нумерацию с файла', async (t) => {
  const { store, filePath } = await makeStore(t);
  await store.appendEmails(['a@b.ru'], context());

  const reopened = new XlsxStore({ filePath, logger: silentLogger });
  const result = await reopened.appendEmails(['c@d.com'], context());
  assert.deepEqual(result, { total: 2, numbers: [2] });
  assert.deepEqual((await reopened.lastRows(2)).map((row) => row.number), [1, 2]);
});

test('неверный заголовок перезаписывается схемой, данные сохраняются', async (t) => {
  const { store, filePath } = await makeStore(t);
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Задача 2');
  worksheet.addRow(['старый', 'заголовок']);
  worksheet.addRow([1, '2026-01-01T00:00:00+05:00', 'old@x.ru', '@old', 1, 1, 'старое']);
  await workbook.xlsx.writeFile(filePath);

  const result = await store.appendEmails(['new@x.ru'], context());
  assert.deepEqual(result, { total: 2, numbers: [2] });

  const repaired = await readSheet(filePath);
  assert.deepEqual(rowValues(repaired, 1), HEADER);
  assert.equal(repaired.getRow(2).getCell(3).value, 'old@x.ru');
  assert.equal(repaired.getRow(3).getCell(1).value, 2);
  assert.equal(repaired.getRow(3).getCell(3).value, 'new@x.ru');
});

test('count и lastRows у отсутствующего файла: 0 и пусто, файл не создаётся', async (t) => {
  const { store, filePath } = await makeStore(t);
  assert.equal(await store.count(), 0);
  assert.deepEqual(await store.lastRows(5), []);
  assert.equal(existsSync(filePath), false);
});

test('lastRows возвращает последние записи в виде объектов', async (t) => {
  const { store } = await makeStore(t);
  await store.appendEmails(['a@b.ru'], context({ messageId: 1 }));
  await store.appendEmails(['c@d.com'], context({ messageId: 2 }));
  await store.appendEmails(['e@f.io'], context({ messageId: 3 }));

  const rows = await store.lastRows(2);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => row.number), [2, 3]);
  assert.deepEqual(rows.map((row) => row.email), ['c@d.com', 'e@f.io']);
  assert.equal(rows[1].dateTime, '2026-12-24T00:15:30+05:00');
  assert.equal(rows[1].telegram, '@vasya');
  assert.equal(rows[1].chatId, 123456789);
  assert.equal(rows[1].messageId, 3);
  assert.equal(rows[1].text, 'Почта: a@b.ru, c@d.com');
});

test('повторный init не плодит листы и не дублирует заголовок', async (t) => {
  const { store, filePath } = await makeStore(t);
  await store.init();
  await store.init();
  await store.appendEmails(['a@b.ru'], context());
  await store.init();

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  assert.equal(workbook.worksheets.length, 1);
  const worksheet = workbook.getWorksheet('Задача 2');
  assert.equal(worksheet.rowCount, 2);
  assert.deepEqual(rowValues(worksheet, 1), HEADER);
  assert.equal(worksheet.getRow(2).getCell(3).value, 'a@b.ru');
});

test('пустой список адресов ничего не пишет', async (t) => {
  const { store, filePath } = await makeStore(t);
  const result = await store.appendEmails([], context());
  assert.deepEqual(result, { total: 0, numbers: [] });
  assert.equal(existsSync(filePath), false);
});
