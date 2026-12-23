import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { HEADER } from '../src/constants.js';
import { runDemo } from '../src/demo.js';

async function tempDemoFile(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'novaskill-demo-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return path.join(dir, 'task2-demo.xlsx');
}

test('runDemo: два сообщения, три email — ответы бота и файл', async (t) => {
  const filePath = await tempDemoFile(t);
  const logs = [];
  const result = await runDemo({
    messages: ['мария@example.com', 'второй@example.com, третий@example.com'],
    filePath,
    sheetName: 'Задача 2',
    timezone: 'Asia/Yekaterinburg',
    log: (line = '') => logs.push(String(line)),
  });

  assert.equal(result.total, 3);
  assert.deepEqual(result.rows.map((row) => row.email), ['мария@example.com', 'второй@example.com', 'третий@example.com']);
  assert.deepEqual(result.header, HEADER);
  assert.equal(existsSync(filePath), true);

  const text = logs.join('\n');
  assert.match(text, /Бот: Записал: мария@example\.com\nСтрока № 1\.\n\nВ листе «Задача 2» теперь 1 запись\./);
  assert.match(
    text,
    /Бот: Записал 2 адреса\nвторой@example\.com — № 2\nтретий@example\.com — № 3\n\nВ листе «Задача 2» теперь 3 записи\./,
  );
  assert.match(text, /Записей: 3/);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.getWorksheet('Задача 2');
  assert.ok(worksheet);
  assert.deepEqual(HEADER.map((_, index) => worksheet.getRow(1).getCell(index + 1).value), HEADER);
  assert.equal(worksheet.rowCount, 4);

  for (let rowIndex = 2; rowIndex <= 4; rowIndex += 1) {
    const row = worksheet.getRow(rowIndex);
    assert.equal(row.getCell(1).value, rowIndex - 1);
    assert.match(String(row.getCell(2).value), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:00$/);
    assert.equal(row.getCell(4).value, '@demo_user');
    assert.equal(row.getCell(5).value, 100001);
  }
  assert.equal(worksheet.getRow(2).getCell(6).value, 100);
  assert.equal(worksheet.getRow(2).getCell(7).value, 'мария@example.com');
  assert.equal(worksheet.getRow(3).getCell(7).value, 'второй@example.com, третий@example.com');
});

test('runDemo: повторный запуск перезаписывает демо-файл с нуля', async (t) => {
  const filePath = await tempDemoFile(t);
  const log = () => {};
  await runDemo({ messages: ['a@b.ru', 'c@d.com'], filePath, sheetName: 'Задача 2', timezone: 'Asia/Yekaterinburg', log });
  const second = await runDemo({
    messages: ['новый@example.com'],
    filePath,
    sheetName: 'Задача 2',
    timezone: 'Asia/Yekaterinburg',
    log,
  });

  assert.equal(second.total, 1);
  assert.equal(second.rows[0].number, 1);
  assert.equal(second.rows[0].email, 'новый@example.com');

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.getWorksheet('Задача 2');
  assert.equal(worksheet.rowCount, 2);
});
