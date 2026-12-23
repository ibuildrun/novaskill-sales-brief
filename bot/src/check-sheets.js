#!/usr/bin/env node
import { loadDotEnv } from './load-env.js';
import { loadConfig, assertBaseConfig, assertGoogleConfig } from './config.js';
import { createStore } from './store-factory.js';

loadDotEnv();

async function main() {
  const config = loadConfig();
  assertBaseConfig(config);
  if (config.store === 'local') {
    throw new Error('STORE=local: check:sheets проверяет только Google-хранилища (appsscript или google). Уберите STORE=local.');
  }
  assertGoogleConfig(config);

  const store = createStore(config);

  // inspect() только читает: лист и заголовок не создаются и не меняются.
  const info = await store.inspect();
  console.log(
    config.store === 'appsscript'
      ? 'Хранилище: Google Apps Script (веб-приложение)'
      : `Таблица: https://docs.google.com/spreadsheets/d/${config.spreadsheetId}`,
  );
  console.log(`Лист «${config.sheetName}»: ${info.sheetExists ? 'найден' : 'не найден'}`);

  if (!info.sheetExists) {
    console.log('Лист создастся при первом запуске бота (google) или при первой записи (appsscript).');
    process.exitCode = 1;
    return;
  }

  console.log(`Заголовок: ${info.headerOk ? 'совпадает со схемой' : 'не совпадает — исправится при первой записи'}`);
  console.log(`Записей: ${info.total}`);
  if (info.lastRows.length === 0) {
    console.log('Записей пока нет.');
    return;
  }
  console.log(`Последние ${info.lastRows.length}:`);
  for (const row of info.lastRows) {
    console.log(`  ${row.number}. ${row.dateTime} — ${row.email} — ${row.telegram}`);
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Проверка не удалась:', message);
  if (/invalid_grant|invalid_client/i.test(message)) {
    console.error('Проверьте ключ сервисного аккаунта и системное время.');
  } else if (/permission|403|PERMISSION_DENIED/i.test(message)) {
    console.error('Проверьте, что таблица открыта сервисному аккаунту с правами редактора.');
  } else if (/GOOGLE_APPS_SCRIPT|Apps Script/i.test(message)) {
    console.error('Проверьте GOOGLE_APPS_SCRIPT_URL и GOOGLE_APPS_SCRIPT_SECRET в bot/.env.');
  } else if (/fetch failed|ENOTFOUND|ECONNREFUSED/i.test(message)) {
    console.error('Нет связи с Google Apps Script — проверьте интернет и GOOGLE_APPS_SCRIPT_URL в bot/.env.');
  }
  process.exitCode = 1;
});
