import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SHEET_NAME, DEFAULT_TIMEZONE } from './constants.js';
import { isValidTimeZone } from './datetime.js';

export const BOT_DIR = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const DEFAULT_LOCAL_XLSX = path.join(BOT_DIR, 'data', 'task2-demo.xlsx');

// Относительные пути в .env считаются от каталога bot/, а не от текущей папки запуска.
const fromBotDir = (value) => (value ? path.resolve(BOT_DIR, value.trim()) : '');

// Выбор хранилища: STORE=local — xlsx; иначе при URL Apps Script — appsscript; иначе — сервисный аккаунт.
export function selectStore(env = process.env) {
  const requested = (env.STORE ?? '').trim().toLowerCase();
  if (requested === 'local') return 'local';
  if (requested === 'appsscript') return 'appsscript';
  if ((env.GOOGLE_APPS_SCRIPT_URL ?? '').trim()) return 'appsscript';
  return 'google';
}

export function loadConfig(env = process.env) {
  return {
    store: selectStore(env),
    telegramBotToken: (env.TELEGRAM_BOT_TOKEN ?? '').trim(),
    spreadsheetId: (env.GOOGLE_SPREADSHEET_ID ?? '').trim(),
    serviceAccountFile: fromBotDir(env.GOOGLE_SERVICE_ACCOUNT_FILE ?? ''),
    serviceAccountJson: (env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '').trim(),
    appsScriptUrl: (env.GOOGLE_APPS_SCRIPT_URL ?? '').trim(),
    appsScriptSecret: (env.GOOGLE_APPS_SCRIPT_SECRET ?? '').trim(),
    sheetName: (env.GOOGLE_SHEET_NAME ?? '').trim() || DEFAULT_SHEET_NAME,
    timezone: (env.TIMEZONE ?? '').trim() || DEFAULT_TIMEZONE,
    localXlsxPath: env.LOCAL_XLSX_FILE ? fromBotDir(env.LOCAL_XLSX_FILE) : DEFAULT_LOCAL_XLSX,
  };
}

export function assertBaseConfig(config) {
  if (!isValidTimeZone(config.timezone)) {
    throw new Error(`Неизвестный часовой пояс TIMEZONE="${config.timezone}". Пример: Asia/Yekaterinburg.`);
  }
  if (!config.sheetName) throw new Error('GOOGLE_SHEET_NAME не может быть пустым.');
}

export function assertTelegramConfig(config) {
  if (!config.telegramBotToken) {
    throw new Error(
      'Не задан TELEGRAM_BOT_TOKEN. Возьмите токен у @BotFather и положите в bot/.env (см. bot/.env.example).',
    );
  }
}

export function assertAppsScriptConfig(config) {
  const url = config.appsScriptUrl ?? '';
  if (!url) {
    throw new Error('Не задан GOOGLE_APPS_SCRIPT_URL — адрес веб-приложения Google Apps Script (…/exec).');
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      'GOOGLE_APPS_SCRIPT_URL — некорректный URL. Нужен адрес веб-приложения вида https://script.google.com/macros/s/…/exec.',
    );
  }
  if (parsed.protocol !== 'https:') throw new Error('GOOGLE_APPS_SCRIPT_URL должен начинаться с https://');
  if (!config.appsScriptSecret) {
    throw new Error('Не задан GOOGLE_APPS_SCRIPT_SECRET — общий секрет из кода веб-приложения.');
  }
}

export function assertGoogleConfig(config) {
  if (config.store === 'local') return;
  if (config.store === 'appsscript') {
    assertAppsScriptConfig(config);
    return;
  }

  if (!config.spreadsheetId) {
    throw new Error(
      'Не задан GOOGLE_SPREADSHEET_ID — ID таблицы из ссылки https://docs.google.com/spreadsheets/d/<ID>/edit.',
    );
  }
  if (!config.serviceAccountFile && !config.serviceAccountJson) {
    throw new Error('Нужен GOOGLE_SERVICE_ACCOUNT_FILE (путь к JSON-ключу) или GOOGLE_SERVICE_ACCOUNT_JSON (JSON строкой).');
  }
}
