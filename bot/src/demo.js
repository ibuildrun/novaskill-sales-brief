#!/usr/bin/env node
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { loadDotEnv } from './load-env.js';
import { loadConfig, BOT_DIR } from './config.js';
import { XlsxStore } from './stores/xlsx-store.js';
import { createMessageHandler } from './handler.js';
import { HEADER } from './constants.js';

const DEFAULT_MESSAGES = ['мария@example.com', 'второй@example.com, третий@example.com'];
const DEMO_SENDER = { chatId: 100001, userId: 100001, username: 'demo_user' };

function plain(html) {
  return html
    .replace(/<[^>]+>/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

function displayPath(filePath) {
  const relative = path.relative(path.join(BOT_DIR, '..'), filePath);
  return relative && !relative.startsWith('..') ? relative : filePath;
}

// Прогон боевого обработчика с XlsxStore: без Telegram и Google.
export async function runDemo({ messages, filePath, sheetName, timezone, log = console.log }) {
  await rm(filePath, { force: true });

  const store = new XlsxStore({ filePath, sheetName, timezone });
  await store.init();
  const handleMessage = createMessageHandler({ store, sheetName });

  const baseTime = Date.now();
  for (let index = 0; index < messages.length; index += 1) {
    const text = messages[index];
    const reply = await handleMessage({
      ...DEMO_SENDER,
      text,
      messageId: 100 + index,
      date: new Date(baseTime + index * 1000),
    });
    log('');
    log(`Сообщение ${index + 1}: ${text}`);
    log(`Бот: ${plain(reply.text)}`);
  }

  // Контрольное чтение файла напрямую через exceljs — уже без XlsxStore.
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.getWorksheet(sheetName);
  if (!worksheet) throw new Error(`В файле нет листа «${sheetName}»`);

  const header = HEADER.map((_, index) => worksheet.getRow(1).getCell(index + 1).value);
  if (!HEADER.every((title, index) => header[index] === title)) {
    throw new Error(`Заголовок не совпал со схемой: ${JSON.stringify(header)}`);
  }

  const rows = [];
  for (let rowIndex = 2; rowIndex <= worksheet.rowCount; rowIndex += 1) {
    const row = worksheet.getRow(rowIndex);
    const number = row.getCell(1).value;
    if (number === null || number === undefined || number === '') continue;
    rows.push({
      number,
      dateTime: row.getCell(2).value,
      email: row.getCell(3).value,
      telegram: row.getCell(4).value,
    });
  }

  log('');
  log(`Файл: ${displayPath(filePath)}`);
  log(`Лист: «${worksheet.name}»`);
  log(`Заголовок: ${header.join(' | ')}`);
  log(`Записей: ${rows.length}`);
  for (const row of rows) {
    log(`  ${row.number}. ${row.email} — ${row.telegram} — ${row.dateTime}`);
  }

  return { filePath, total: rows.length, rows, header };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  loadDotEnv();
  const config = loadConfig();
  const args = process.argv.slice(2);
  const messages = args.length > 0 ? args : DEFAULT_MESSAGES;

  try {
    await runDemo({
      messages,
      filePath: config.localXlsxPath,
      sheetName: config.sheetName,
      timezone: config.timezone,
    });
  } catch (error) {
    console.error('Демо не удалось:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
