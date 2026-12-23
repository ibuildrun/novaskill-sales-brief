#!/usr/bin/env node
import { Bot } from 'grammy';
import { loadDotEnv } from './load-env.js';
import { loadConfig, assertBaseConfig, assertGoogleConfig, assertTelegramConfig } from './config.js';
import { createStore } from './store-factory.js';
import { createMessageHandler } from './handler.js';
import { toIncomingMessage } from './telegram.js';

loadDotEnv();

async function main() {
  const config = loadConfig();
  assertBaseConfig(config);
  assertTelegramConfig(config);
  if (config.store !== 'local') assertGoogleConfig(config);

  const store = createStore(config);
  const { total } = await store.init();
  const handleMessage = createMessageHandler({ store, sheetName: config.sheetName });

  const bot = new Bot(config.telegramBotToken);
  // Текст сообщения и подпись к медиа — оба могут содержать email.
  bot.on(['message:text', 'message:caption'], async (ctx) => {
    const reply = await handleMessage(toIncomingMessage(ctx.message));
    await ctx.reply(reply);
  });
  bot.catch((error) => {
    console.error('Ошибка обработки обновления Telegram:', error.error ?? error);
  });

  if (config.store === 'local') {
    console.log(`Хранилище: локальный файл ${config.localXlsxPath}`);
  } else if (config.store === 'appsscript') {
    console.log(`Хранилище: Google Apps Script (веб-приложение), лист «${config.sheetName}»`);
  } else {
    console.log(`Хранилище: Google Таблица ${config.spreadsheetId}, лист «${config.sheetName}»`);
  }
  console.log(`Записей в листе: ${total}`);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    try {
      await bot.stop();
    } catch (error) {
      console.error('Не удалось остановить бота:', error);
    }
  };
  process.once('SIGINT', () => void stop());
  process.once('SIGTERM', () => void stop());

  await bot.start({
    onStart: (me) => console.log(`Бот @${me.username} запущен (long polling). Ctrl+C — остановить.`),
  });
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Не удалось запустить бота:', message);
  if (/Unauthorized|401/i.test(message)) {
    console.error('Проверьте TELEGRAM_BOT_TOKEN в bot/.env — он выдаётся @BotFather.');
  } else if (/invalid_grant|invalid_client/i.test(message)) {
    console.error('Проверьте ключ сервисного аккаунта и системное время.');
  } else if (/permission|403|PERMISSION_DENIED/i.test(message)) {
    console.error('Проверьте, что таблица открыта сервисному аккаунту с правами редактора.');
  } else if (/ENOENT/i.test(message) && /service|json|credentials/i.test(message)) {
    console.error('Проверьте путь GOOGLE_SERVICE_ACCOUNT_FILE в bot/.env.');
  } else if (/fetch failed|ENOTFOUND|ECONNREFUSED/i.test(message)) {
    console.error('Нет связи с Google Apps Script — проверьте интернет и GOOGLE_APPS_SCRIPT_URL в bot/.env.');
  }
  process.exitCode = 1;
});
