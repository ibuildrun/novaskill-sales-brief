import { fileURLToPath } from 'node:url';
import { Bot, InlineKeyboard, InputFile } from 'grammy';
import { KEYBOARDS, UNKNOWN_CALLBACK_ANSWER, isKnownCallback } from './ui.js';
import { createCallbackHandler, createMessageHandler } from './handler.js';
import { toIncomingMessage } from './telegram.js';

export const WELCOME_BANNER_PATH = fileURLToPath(new URL('../assets/welcome-banner.png', import.meta.url));

function makeKeyboard(name) {
  const rows = name ? KEYBOARDS[name] : null;
  if (!rows) return undefined;
  return new InlineKeyboard(rows.map((row) => row.map((button) => ({ ...button }))));
}

function isMessageNotModified(error) {
  return /message is not modified/i.test(String(error?.description ?? error?.message ?? ''));
}

// Собирает grammy-бота: сообщения — в обработчик, инлайн-кнопки — в колбэки.
export function createBotApp({ token, store, sheetName, logger = console, bannerPath = WELCOME_BANNER_PATH }) {
  const handleMessage = createMessageHandler({ store, sheetName, logger });
  const handleCallback = createCallbackHandler({ store, sheetName, logger });
  const bot = new Bot(token);

  const sendReply = async (ctx, reply) => {
    const reply_markup = makeKeyboard(reply.keyboard);
    const withPhoto = reply.kind === 'welcome' || reply.kind === 'help';

    if (withPhoto) {
      try {
        await ctx.replyWithPhoto(new InputFile(bannerPath), {
          caption: reply.text,
          parse_mode: 'HTML',
          reply_markup,
        });
        return;
      } catch (error) {
        logger.error?.('Не удалось отправить баннер — отправляю текст:', error);
      }
    }

    await ctx.reply(reply.text, { parse_mode: 'HTML', reply_markup });
  };

  bot.on(['message:text', 'message:caption'], async (ctx) => {
    const reply = await handleMessage(toIncomingMessage(ctx.message));
    await sendReply(ctx, reply);
  });

  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data;
    if (!isKnownCallback(data)) {
      await ctx.answerCallbackQuery({ text: UNKNOWN_CALLBACK_ANSWER });
      return;
    }

    await ctx.answerCallbackQuery();
    const result = await handleCallback(data);
    if (!result?.reply) return;

    const reply_markup = makeKeyboard(result.reply.keyboard);

    if (result.mode === 'edit') {
      try {
        await ctx.editMessageText(result.reply.text, { parse_mode: 'HTML', reply_markup });
        return;
      } catch (error) {
        if (isMessageNotModified(error)) return;
        logger.error?.('Не удалось обновить сообщение — отправляю новое:', error);
      }
    }

    await ctx.reply(result.reply.text, { parse_mode: 'HTML', reply_markup });
  });

  bot.on('callback_query', async (ctx) => {
    await ctx.answerCallbackQuery({ text: UNKNOWN_CALLBACK_ANSWER });
  });

  bot.catch((error) => {
    logger.error?.('Ошибка обработки обновления Telegram:', error.error ?? error);
  });

  return bot;
}
