import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  BOT_DIR,
  DEFAULT_LOCAL_XLSX,
  assertBaseConfig,
  assertGoogleConfig,
  assertTelegramConfig,
  loadConfig,
  selectStore,
} from '../src/config.js';
import { loadDotEnv, parseEnv } from '../src/load-env.js';

test('parseEnv: комментарии, кавычки, инлайн-комментарий и «=» в значении', () => {
  const parsed = parseEnv(
    [
      '# комментарий',
      '',
      'TELEGRAM_BOT_TOKEN=123:ABC',
      'GOOGLE_SHEET_NAME="Задача 2"',
      "TIMEZONE='Asia/Yekaterinburg'",
      'GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account","private_key":"a=b"}',
      'TIMEZONE_2=UTC # инлайн-комментарий',
      'EMPTY=',
      'без равно',
    ].join('\n'),
  );

  assert.deepEqual(parsed, {
    TELEGRAM_BOT_TOKEN: '123:ABC',
    GOOGLE_SHEET_NAME: 'Задача 2',
    TIMEZONE: 'Asia/Yekaterinburg',
    GOOGLE_SERVICE_ACCOUNT_JSON: '{"type":"service_account","private_key":"a=b"}',
    TIMEZONE_2: 'UTC',
    EMPTY: '',
  });
});

test('loadDotEnv читает файл, но не перезаписывает уже заданные переменные', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'novaskill-env-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const filePath = path.join(dir, '.env');
  await writeFile(filePath, 'A=из-файла\nB=из-файла\n', 'utf8');

  const env = { A: 'из-окружения' };
  assert.equal(loadDotEnv(filePath, env), true);
  assert.deepEqual(env, { A: 'из-окружения', B: 'из-файла' });
});

test('loadDotEnv без файла возвращает false', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'novaskill-env-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = {};
  assert.equal(loadDotEnv(path.join(dir, 'нет-такого.env'), env), false);
  assert.deepEqual(env, {});
});

test('loadConfig: значения по умолчанию', () => {
  const config = loadConfig({});
  assert.equal(config.store, 'google');
  assert.equal(config.sheetName, 'Задача 2');
  assert.equal(config.timezone, 'Asia/Yekaterinburg');
  assert.equal(config.localXlsxPath, DEFAULT_LOCAL_XLSX);
  assert.equal(config.telegramBotToken, '');
  assert.equal(config.spreadsheetId, '');
  assert.equal(config.serviceAccountFile, '');
  assert.equal(config.serviceAccountJson, '');
  assert.equal(config.appsScriptUrl, '');
  assert.equal(config.appsScriptSecret, '');
  assert.equal(config.localXlsxPath.endsWith(path.join('bot', 'data', 'task2-demo.xlsx')), true);
});

test('loadConfig: переменные окружения переопределяют настройки', () => {
  const config = loadConfig({
    STORE: 'local',
    TELEGRAM_BOT_TOKEN: ' 123:token ',
    GOOGLE_SPREADSHEET_ID: 'sheet-id',
    GOOGLE_SERVICE_ACCOUNT_JSON: '{"k":"v"}',
    GOOGLE_SERVICE_ACCOUNT_FILE: './secrets/key.json',
    GOOGLE_SHEET_NAME: 'Своя вкладка',
    TIMEZONE: 'UTC',
    LOCAL_XLSX_FILE: 'data/local.xlsx',
    GOOGLE_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/ABC/exec',
    GOOGLE_APPS_SCRIPT_SECRET: ' s3cret ',
  });

  assert.equal(config.store, 'local');
  assert.equal(config.telegramBotToken, '123:token');
  assert.equal(config.spreadsheetId, 'sheet-id');
  assert.equal(config.serviceAccountJson, '{"k":"v"}');
  assert.equal(config.serviceAccountFile, path.resolve(BOT_DIR, 'secrets/key.json'));
  assert.equal(config.sheetName, 'Своя вкладка');
  assert.equal(config.timezone, 'UTC');
  assert.equal(config.localXlsxPath, path.resolve(BOT_DIR, 'data/local.xlsx'));
  assert.equal(config.appsScriptUrl, 'https://script.google.com/macros/s/ABC/exec');
  assert.equal(config.appsScriptSecret, 's3cret');
});

test('assertBaseConfig: часовой пояс проверяется', () => {
  assert.doesNotThrow(() => assertBaseConfig(loadConfig({})));
  assert.throws(() => assertBaseConfig(loadConfig({ TIMEZONE: 'Mars/Olympus' })), /часовой пояс/);
});

test('assertTelegramConfig требует токен', () => {
  assert.throws(() => assertTelegramConfig(loadConfig({})), /TELEGRAM_BOT_TOKEN/);
  assert.doesNotThrow(() => assertTelegramConfig(loadConfig({ TELEGRAM_BOT_TOKEN: '123:ABC' })));
});

test('assertGoogleConfig требует ID таблицы и ключ сервисного аккаунта', () => {
  assert.throws(() => assertGoogleConfig(loadConfig({})), /GOOGLE_SPREADSHEET_ID/);
  assert.throws(
    () => assertGoogleConfig(loadConfig({ GOOGLE_SPREADSHEET_ID: 'sheet-id' })),
    /GOOGLE_SERVICE_ACCOUNT_FILE/,
  );
  assert.doesNotThrow(() =>
    assertGoogleConfig(loadConfig({ GOOGLE_SPREADSHEET_ID: 'sheet-id', GOOGLE_SERVICE_ACCOUNT_FILE: '/tmp/key.json' })),
  );
  assert.doesNotThrow(() =>
    assertGoogleConfig(loadConfig({ GOOGLE_SPREADSHEET_ID: 'sheet-id', GOOGLE_SERVICE_ACCOUNT_JSON: '{}' })),
  );
});

test('selectStore: local — xlsx; URL Apps Script — appsscript; иначе — google', () => {
  const url = 'https://script.google.com/macros/s/ABC/exec';
  assert.equal(selectStore({}), 'google');
  assert.equal(selectStore({ STORE: 'local', GOOGLE_APPS_SCRIPT_URL: url }), 'local');
  assert.equal(selectStore({ GOOGLE_APPS_SCRIPT_URL: url }), 'appsscript');
  assert.equal(selectStore({ STORE: 'appsscript' }), 'appsscript');
  assert.equal(selectStore({ STORE: 'google', GOOGLE_APPS_SCRIPT_URL: url }), 'appsscript');
  assert.equal(selectStore({ STORE: 'google' }), 'google');
});

test('loadConfig: GOOGLE_APPS_SCRIPT_URL включает режим appsscript', () => {
  const config = loadConfig({
    GOOGLE_APPS_SCRIPT_URL: ' https://script.google.com/macros/s/ABC/exec ',
    GOOGLE_APPS_SCRIPT_SECRET: ' s3cret ',
  });
  assert.equal(config.store, 'appsscript');
  assert.equal(config.appsScriptUrl, 'https://script.google.com/macros/s/ABC/exec');
  assert.equal(config.appsScriptSecret, 's3cret');
});

test('assertGoogleConfig в режиме appsscript требует URL и секрет, а не сервисный аккаунт', () => {
  const url = 'https://script.google.com/macros/s/ABC/exec';
  assert.throws(() => assertGoogleConfig(loadConfig({ STORE: 'appsscript' })), /GOOGLE_APPS_SCRIPT_URL/);
  assert.throws(
    () => assertGoogleConfig(loadConfig({ GOOGLE_APPS_SCRIPT_URL: 'not-a-url', GOOGLE_APPS_SCRIPT_SECRET: 's' })),
    /GOOGLE_APPS_SCRIPT_URL/,
  );
  assert.throws(
    () => assertGoogleConfig(loadConfig({ GOOGLE_APPS_SCRIPT_URL: 'http://script.google.com/macros/s/ABC/exec', GOOGLE_APPS_SCRIPT_SECRET: 's' })),
    /https/,
  );
  assert.throws(
    () => assertGoogleConfig(loadConfig({ GOOGLE_APPS_SCRIPT_URL: url })),
    /GOOGLE_APPS_SCRIPT_SECRET/,
  );
  assert.doesNotThrow(() => assertGoogleConfig(loadConfig({ GOOGLE_APPS_SCRIPT_URL: url, GOOGLE_APPS_SCRIPT_SECRET: 's' })));
});
