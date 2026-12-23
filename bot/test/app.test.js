import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { InputFile } from 'grammy';
import { createBotApp, WELCOME_BANNER_PATH } from '../src/app.js';
import {
  KEYBOARDS,
  UNKNOWN_CALLBACK_ANSWER,
  howItWorksText,
  noEmailText,
  storeErrorText,
  welcomeText,
} from '../src/ui.js';

const BOT_INFO = {
  id: 1,
  is_bot: true,
  first_name: 'Test Bot',
  username: 'test_bot',
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
};

const CHAT = { id: 900001, type: 'private', first_name: 'Иван' };
const FROM = { id: 900001, is_bot: false, first_name: 'Иван', username: 'ivan' };

class TestStore {
  constructor(initial = 0) {
    this.rows = Array.from({ length: initial }, (_, index) => ({
      number: index + 1,
      dateTime: '2026-12-24T00:15:30+05:00',
      email: `old${index + 1}@x.ru`,
      telegram: '@old',
      chatId: 1,
      messageId: index + 1,
      text: '',
    }));
    this.failAppend = false;
    this.failLast = false;
  }

  async appendEmails(emails, context) {
    if (this.failAppend) throw new Error('store is down');
    const numbers = [];
    for (const email of emails) {
      numbers.push(this.rows.length + 1);
      this.rows.push({
        number: this.rows.length + 1,
        dateTime: '2026-12-24T00:15:30+05:00',
        email,
        telegram: context.username ? `@${context.username}` : `id:${context.userId}`,
        chatId: context.chatId,
        messageId: context.messageId,
        text: context.text,
      });
    }
    return { total: this.rows.length, numbers };
  }

  async count() {
    if (this.failLast) throw new Error('read is down');
    return this.rows.length;
  }

  async lastRows(limit) {
    if (this.failLast) throw new Error('read is down');
    return this.rows.slice(-limit);
  }
}

function fakeResult(method) {
  if (method === 'answerCallbackQuery') return true;
  return { message_id: 999, date: 0, chat: { id: CHAT.id, type: 'private' } };
}

function makeApp({ initial = 0 } = {}) {
  const store = new TestStore(initial);
  const calls = [];
  const logs = [];
  const failures = [];
  const bot = createBotApp({
    token: '42:TEST',
    store,
    sheetName: 'Задача 2',
    logger: { error: (...args) => logs.push(args), info() {} },
  });
  bot.botInfo = BOT_INFO;

  bot.api.config.use(async (prev, method, payload) => {
    calls.push({ method, payload });
    const index = failures.findIndex((failure) => failure.method === method);
    if (index !== -1) throw failures.splice(index, 1)[0].error;
    return { ok: true, result: fakeResult(method) };
  });

  let updateId = 1;
  return {
    bot,
    store,
    calls,
    logs,
    failOnce(method, error = new Error('telegram is down')) {
      failures.push({ method, error });
    },
    async send(text, { messageId = 1 } = {}) {
      await bot.handleUpdate({
        update_id: updateId++,
        message: { message_id: messageId, date: 1766526930, chat: CHAT, from: FROM, text },
      });
    },
    async sendCaption(caption, { messageId = 2 } = {}) {
      await bot.handleUpdate({
        update_id: updateId++,
        message: {
          message_id: messageId,
          date: 1766526930,
          chat: CHAT,
          from: FROM,
          caption,
          photo: [{ file_id: 'f', file_unique_id: 'u', width: 10, height: 10 }],
        },
      });
    },
    async click(data, { messageId = 100, chat = CHAT } = {}) {
      const callbackId = `cb-${updateId}`;
      await bot.handleUpdate({
        update_id: updateId++,
        callback_query: {
          id: callbackId,
          from: FROM,
          chat_instance: 'ci',
          data,
          message: { message_id: messageId, date: 1766526930, chat, text: 'предыдущее сообщение' },
        },
      });
    },
  };
}

function buttonLabels(payload) {
  return payload.reply_markup.inline_keyboard.map((row) => row.map((button) => button.text));
}

test('баннер существует и is a 1280×720 PNG', async () => {
  assert.equal(existsSync(WELCOME_BANNER_PATH), true);
  const { readFile } = await import('node:fs/promises');
  const png = await readFile(WELCOME_BANNER_PATH);
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1280);
  assert.equal(png.readUInt32BE(20), 720);
});

test('/start: sendPhoto с баннером, HTML-подписью и клавиатурой welcome', async () => {
  const app = makeApp();
  await app.send('/start');

  assert.equal(app.calls.length, 1);
  const call = app.calls[0];
  assert.equal(call.method, 'sendPhoto');
  assert.equal(call.payload.chat_id, CHAT.id);
  assert.equal(call.payload.parse_mode, 'HTML');
  assert.equal(call.payload.caption, welcomeText());
  assert.ok(call.payload.photo instanceof InputFile);
  assert.equal(call.payload.photo.fileData, WELCOME_BANNER_PATH);
  assert.ok(call.payload.caption.length <= 1024);
  assert.deepEqual(call.payload.reply_markup.inline_keyboard, KEYBOARDS.welcome);
  assert.equal(call.payload.reply_markup.inline_keyboard[0][0].callback_data, 'how');
  assert.equal(
    call.payload.reply_markup.inline_keyboard[1][0].url,
    'https://docs.google.com/spreadsheets/d/1ANsBMw6eBpSw-4CU2Puqb_T38Us7estESXGGpm_yFHg/edit',
  );
  assert.equal(call.payload.reply_markup.inline_keyboard[1][1].url, 'https://iloyou.ibuildrun.ru');
});

test('/help: тот же баннер, подпись «Как это работает» и кнопки', async () => {
  const app = makeApp();
  await app.send('/help');

  assert.equal(app.calls.length, 1);
  assert.equal(app.calls[0].method, 'sendPhoto');
  assert.equal(app.calls[0].payload.caption, howItWorksText());
  assert.ok(app.calls[0].payload.caption.length <= 1024);
  assert.deepEqual(app.calls[0].payload.reply_markup.inline_keyboard, KEYBOARDS.welcome);
});

test('/start: при сбое sendPhoto — fallback на текст с теми же кнопками', async () => {
  const app = makeApp();
  app.failOnce('sendPhoto', new Error('Bad Request: wrong remote file'));

  await app.send('/start');

  assert.deepEqual(app.calls.map((call) => call.method), ['sendPhoto', 'sendMessage']);
  const fallback = app.calls[1].payload;
  assert.equal(fallback.text, welcomeText());
  assert.equal(fallback.parse_mode, 'HTML');
  assert.deepEqual(fallback.reply_markup.inline_keyboard, KEYBOARDS.welcome);
  assert.equal(app.logs.length, 1);
});

test('/help: при сбое sendPhoto — fallback на текст', async () => {
  const app = makeApp();
  app.failOnce('sendPhoto');

  await app.send('/help');

  assert.deepEqual(app.calls.map((call) => call.method), ['sendPhoto', 'sendMessage']);
  assert.equal(app.calls[1].payload.text, howItWorksText());
  assert.deepEqual(app.calls[1].payload.reply_markup.inline_keyboard, KEYBOARDS.welcome);
});

test('email в сообщении: HTML-подтверждение и кнопки «Последние записи» + «Открыть таблицу»', async () => {
  const app = makeApp();
  await app.send('Почта a@b.ru');

  assert.equal(app.calls.length, 1);
  const call = app.calls[0];
  assert.equal(call.method, 'sendMessage');
  assert.equal(call.payload.parse_mode, 'HTML');
  assert.match(call.payload.text, /<b>Записал: <code>a@b\.ru<\/code><\/b>/);
  assert.match(call.payload.text, /В листе «Задача 2» теперь 1 запись\./);
  assert.deepEqual(buttonLabels(call.payload), [['Последние записи', 'Открыть таблицу']]);
  assert.equal(call.payload.reply_markup.inline_keyboard[0][0].callback_data, 'last');
  assert.equal(
    call.payload.reply_markup.inline_keyboard[0][1].url,
    'https://docs.google.com/spreadsheets/d/1ANsBMw6eBpSw-4CU2Puqb_T38Us7estESXGGpm_yFHg/edit',
  );
});

test('несколько адресов: одна строка на адрес и кнопка «Последние записи»', async () => {
  const app = makeApp();
  await app.send('a@b.ru, c@d.com и e@f.io');

  assert.equal(app.store.rows.length, 3);
  assert.match(app.calls[0].payload.text, /^<b>Записал 3 адреса<\/b>/);
  assert.match(app.calls[0].payload.text, /<code>c@d\.com<\/code> — № 2/);
  assert.match(app.calls[0].payload.text, /теперь 3 записи\./);
});

test('email в подписи к медиа тоже записывается', async () => {
  const app = makeApp();
  await app.sendCaption('Контакты: c@d.com');

  assert.equal(app.store.rows.length, 1);
  assert.equal(app.store.rows[0].email, 'c@d.com');
  assert.equal(app.calls[0].method, 'sendMessage');
  assert.match(app.calls[0].payload.text, /<code>c@d\.com<\/code>/);
});

test('/last: список с HTML и кнопками «Обновить» + «Открыть таблицу»', async () => {
  const app = makeApp({ initial: 3 });
  await app.send('/last');

  assert.equal(app.calls.length, 1);
  const call = app.calls[0];
  assert.equal(call.method, 'sendMessage');
  assert.equal(call.payload.parse_mode, 'HTML');
  assert.match(call.payload.text, /^<b>Последние записи<\/b>/);
  assert.match(call.payload.text, /<b>№ 3<\/b>/);
  assert.deepEqual(buttonLabels(call.payload), [['Обновить', 'Открыть таблицу']]);
  assert.equal(call.payload.reply_markup.inline_keyboard[0][0].callback_data, 'refresh');
});

test('callback «Обновить»: answerCallbackQuery, затем editMessageText со свежими данными', async () => {
  const app = makeApp({ initial: 3 });
  await app.send('/last');
  app.calls.length = 0;

  app.store.rows.push({
    number: 4,
    dateTime: '2026-12-24T00:15:30+05:00',
    email: 'new@x.ru',
    telegram: '@ivan',
    chatId: CHAT.id,
    messageId: 50,
    text: 'new@x.ru',
  });

  await app.click('refresh', { messageId: 1 });

  assert.deepEqual(app.calls.map((call) => call.method), ['answerCallbackQuery', 'editMessageText']);
  assert.equal(app.calls[0].payload.callback_query_id, 'cb-2');
  const edit = app.calls[1].payload;
  assert.equal(edit.chat_id, CHAT.id);
  assert.equal(edit.message_id, 1);
  assert.equal(edit.parse_mode, 'HTML');
  assert.match(edit.text, /new@x\.ru/);
  assert.match(edit.text, /всего 4 записи/);
  assert.deepEqual(
    edit.reply_markup.inline_keyboard.map((row) => row.map((button) => button.text)),
    [['Обновить', 'Открыть таблицу']],
  );
});

test('callback «Обновить» без изменений: «message is not modified» не шлёт дубль', async () => {
  const app = makeApp({ initial: 1 });
  await app.send('/last');
  app.calls.length = 0;
  app.failOnce('editMessageText', new Error('Bad Request: message is not modified: specified new message content and reply markup are exactly the same'));

  await app.click('refresh', { messageId: 1 });

  assert.deepEqual(app.calls.map((call) => call.method), ['answerCallbackQuery', 'editMessageText']);
  assert.equal(app.logs.length, 0);
});

test('callback «Обновить» при другой ошибке edit — fallback на новое сообщение', async () => {
  const app = makeApp({ initial: 1 });
  await app.send('/last');
  app.calls.length = 0;
  app.failOnce('editMessageText', new Error('Bad Request: message to edit not found'));

  await app.click('refresh', { messageId: 1 });

  assert.deepEqual(app.calls.map((call) => call.method), ['answerCallbackQuery', 'editMessageText', 'sendMessage']);
  assert.match(app.calls[2].payload.text, /Последние записи/);
  assert.deepEqual(buttonLabels(app.calls[2].payload), [['Обновить', 'Открыть таблицу']]);
  assert.equal(app.logs.length, 1);
});

test('callback «Последние записи»: answerCallbackQuery + новое сообщение со списком', async () => {
  const app = makeApp({ initial: 2 });
  await app.click('last');

  assert.deepEqual(app.calls.map((call) => call.method), ['answerCallbackQuery', 'sendMessage']);
  assert.equal(app.calls[0].payload.callback_query_id, 'cb-1');
  assert.match(app.calls[1].payload.text, /^<b>Последние записи<\/b>/);
  assert.deepEqual(buttonLabels(app.calls[1].payload), [['Обновить', 'Открыть таблицу']]);
});

test('callback «Как это работает»: answerCallbackQuery + текст справки с followup-кнопками', async () => {
  const app = makeApp();
  await app.click('how');

  assert.deepEqual(app.calls.map((call) => call.method), ['answerCallbackQuery', 'sendMessage']);
  assert.equal(app.calls[0].payload.callback_query_id, 'cb-1');
  assert.equal(app.calls[1].payload.text, howItWorksText());
  assert.equal(app.calls[1].payload.parse_mode, 'HTML');
  assert.deepEqual(buttonLabels(app.calls[1].payload), [['Последние записи', 'Открыть таблицу']]);
});

test('неизвестный callback: answerCallbackQuery с подсказкой, без сообщений', async () => {
  const app = makeApp();
  await app.click('legacy-button');

  assert.equal(app.calls.length, 1);
  assert.equal(app.calls[0].method, 'answerCallbackQuery');
  assert.equal(app.calls[0].payload.text, UNKNOWN_CALLBACK_ANSWER);
  assert.equal(app.calls[0].payload.callback_query_id, 'cb-1');
  assert.equal(app.calls.some((call) => call.method === 'sendMessage'), false);
});

test('email при сбое хранилища: дружелюбный HTML-ответ без клавиатуры', async () => {
  const app = makeApp();
  app.store.failAppend = true;
  await app.send('a@b.ru');

  assert.equal(app.calls.length, 1);
  assert.equal(app.calls[0].method, 'sendMessage');
  assert.equal(app.calls[0].payload.text, storeErrorText());
  assert.equal(app.calls[0].payload.reply_markup, undefined);
});

test('/last при сбое хранилища: тот же дружелюбный ответ', async () => {
  const app = makeApp();
  app.store.failLast = true;
  await app.send('/last');

  assert.equal(app.calls.length, 1);
  assert.equal(app.calls[0].payload.text, storeErrorText());
  assert.equal(app.calls[0].payload.reply_markup, undefined);
});

test('текст без email: подсказка, без клавиатуры', async () => {
  const app = makeApp();
  await app.send('Просто сообщение');
  assert.equal(app.calls.length, 1);
  assert.equal(app.calls[0].payload.text, noEmailText());
  assert.equal(app.calls[0].payload.reply_markup, undefined);
});

test('/start с упоминанием бота обрабатывается как команда', async () => {
  const app = makeApp();
  await app.send('/start@iloyou820_bot');
  assert.equal(app.calls[0].method, 'sendPhoto');
  assert.equal(app.calls[0].payload.caption, welcomeText());
});

test('после ошибки обработчик продолжает отвечать на следующие сообщения', async () => {
  const app = makeApp();
  app.failOnce('sendPhoto', new Error('telegram is down'));
  await app.send('/start'); // sendPhoto падает, срабатывает fallback sendMessage
  await app.send('a@b.ru');
  assert.equal(app.store.rows.length, 1);
  assert.equal(app.calls.at(-1).method, 'sendMessage');
  assert.match(app.calls.at(-1).payload.text, /<code>a@b\.ru<\/code>/);
});
