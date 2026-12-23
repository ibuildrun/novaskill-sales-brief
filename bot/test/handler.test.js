import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCallbackHandler,
  createMessageHandler,
  parseCommand,
  recordsWord,
} from '../src/handler.js';
import {
  howItWorksText,
  lastText,
  noEmailText,
  storeErrorText,
  welcomeText,
} from '../src/ui.js';

function makeMessage(text, overrides = {}) {
  return {
    text,
    chatId: 900001,
    messageId: 11,
    userId: 42,
    username: 'ivan',
    date: new Date('2026-12-23T19:15:30Z'),
    ...overrides,
  };
}

class MemoryStore {
  constructor({ initial = 0 } = {}) {
    this.rows = Array.from({ length: initial }, (_, index) => ({
      number: index + 1,
      dateTime: '2026-01-01T00:00:00+05:00',
      email: `old${index + 1}@x.ru`,
      telegram: '@old',
      chatId: 1,
      messageId: index + 1,
      text: '',
    }));
    this.appended = [];
    this.lastLimit = null;
    this.countCalls = 0;
    this.failAppend = false;
    this.failLast = false;
  }

  async appendEmails(emails, context) {
    if (this.failAppend) throw new Error('store is down');
    this.appended.push({ emails: [...emails], context });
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
    this.countCalls += 1;
    if (this.failLast) throw new Error('read is down');
    return this.rows.length;
  }

  async lastRows(limit) {
    this.lastLimit = limit;
    if (this.failLast) throw new Error('read is down');
    return this.rows.slice(-limit);
  }
}

function setup({ initial = 0, sheetName, ...rest } = {}) {
  const store = new MemoryStore({ initial });
  const loggedErrors = [];
  const logger = { error: (...args) => loggedErrors.push(args), info() {} };
  const handleMessage = createMessageHandler({ store, logger, ...(sheetName ? { sheetName } : {}), ...rest });
  const handleCallback = createCallbackHandler({ store, logger, ...(sheetName ? { sheetName } : {}), ...rest });
  return { store, handleMessage, handleCallback, loggedErrors };
}

test('подтверждение для одного адреса — HTML, кнопки followup', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('a@b.ru'));

  assert.equal(reply.kind, 'saved');
  assert.equal(reply.keyboard, 'followup');
  assert.equal(reply.text, '<b>Записал: <code>a@b.ru</code></b>\nСтрока № 1.\n\nВ листе «Задача 2» теперь 1 запись.');
  assert.match(reply.text, /Записал/);
  assert.deepEqual(store.appended[0].emails, ['a@b.ru']);
});

test('подтверждение для нескольких адресов', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('Мои почты: a@b.ru и c@d.com.'));

  assert.equal(reply.kind, 'saved');
  assert.equal(reply.keyboard, 'followup');
  assert.deepEqual(store.appended[0].emails, ['a@b.ru', 'c@d.com']);
  assert.equal(store.rows.length, 2);
  assert.match(reply.text, /^<b>Записал 2 адреса<\/b>\n<code>a@b\.ru<\/code> — № 1\n<code>c@d\.com<\/code> — № 2\n\nВ листе «Задача 2» теперь 2 записи\.$/);
});

test('подтверждение учитывает прежние записи и склоняет слово', async () => {
  const { handleMessage } = setup({ initial: 3 });
  const reply = await handleMessage(makeMessage('c@d.com, e@f.io'));
  assert.match(reply.text, /<code>c@d\.com<\/code> — № 4/);
  assert.match(reply.text, /<code>e@f\.io<\/code> — № 5/);
  assert.match(reply.text, /В листе «Задача 2» теперь 5 записей\./);
});

test('сообщение без email — короткая подсказка, а не ошибка', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('Просто текст без адреса'));
  assert.equal(reply.kind, 'hint');
  assert.equal(reply.keyboard, null);
  assert.equal(reply.text, noEmailText());
  assert.equal(store.appended.length, 0);
});

test('ошибка хранилища — вежливый ответ, обработчик не падает', async () => {
  const { store, handleMessage, loggedErrors } = setup();
  store.failAppend = true;
  const reply = await handleMessage(makeMessage('a@b.ru'));
  assert.equal(reply.kind, 'error');
  assert.equal(reply.text, storeErrorText());
  assert.equal(reply.keyboard, null);
  assert.equal(loggedErrors.length, 1);
});

test('/start — welcome-ответ без приветствия, с клавиатурой welcome', async () => {
  const { handleMessage } = setup();
  const reply = await handleMessage(makeMessage('/start'));
  assert.equal(reply.kind, 'welcome');
  assert.equal(reply.keyboard, 'welcome');
  assert.equal(reply.text, welcomeText());
  assert.match(reply.text, /email/i);
  assert.match(reply.text, /лист «Задача 2»/);
  assert.doesNotMatch(reply.text, /^(привет|здравствуй|добрый)/i);
});

test('/help — справка «Как это работает» с клавиатурой welcome', async () => {
  const { handleMessage } = setup();
  const reply = await handleMessage(makeMessage('/help'));
  assert.equal(reply.kind, 'help');
  assert.equal(reply.keyboard, 'welcome');
  assert.equal(reply.text, howItWorksText());
  assert.match(reply.text, /<b>Как это работает<\/b>/);
});

test('/start с упоминанием бота', async () => {
  const { handleMessage } = setup();
  const reply = await handleMessage(makeMessage('/start@iloyou_novaskill_bot'));
  assert.equal(reply.kind, 'welcome');
  assert.equal(reply.text, welcomeText());
});

test('/last показывает последние 5 записей и клавиатуру last', async () => {
  const { store, handleMessage } = setup({ initial: 7 });
  const reply = await handleMessage(makeMessage('/last'));

  assert.equal(store.lastLimit, 5);
  assert.equal(store.countCalls, 1);
  assert.equal(reply.kind, 'last');
  assert.equal(reply.keyboard, 'last');
  assert.match(reply.text, /^<b>Последние записи<\/b>\nЛист «Задача 2» · всего 7 записей/);
  assert.match(reply.text, /old7@x\.ru/);
  assert.match(reply.text, /old3@x\.ru/);
  assert.doesNotMatch(reply.text, /old1@x\.ru/);
  assert.match(reply.text, /<b>№ 7<\/b>/);
});

test('/last на пустом листе', async () => {
  const { handleMessage } = setup();
  const reply = await handleMessage(makeMessage('/last'));
  assert.equal(reply.kind, 'last');
  assert.equal(reply.keyboard, 'last');
  assert.equal(reply.text, lastText([], 0));
  assert.match(reply.text, /пока нет записей/);
});

test('/last при ошибке чтения — ответ об ошибке', async () => {
  const { store, handleMessage, loggedErrors } = setup();
  store.failLast = true;
  const reply = await handleMessage(makeMessage('/last'));
  assert.equal(reply.kind, 'error');
  assert.equal(reply.text, storeErrorText());
  assert.equal(reply.keyboard, null);
  assert.equal(loggedErrors.length, 1);
});

test('в хранилище уходит контекст сообщения', async () => {
  const { store, handleMessage } = setup();
  const date = new Date('2026-12-23T19:15:30Z');
  await handleMessage(makeMessage('Текст с a@b.ru', { chatId: 123456789, messageId: 77, userId: 555, username: 'vasya', date }));
  const [{ context }] = store.appended;
  assert.equal(context.text, 'Текст с a@b.ru');
  assert.equal(context.chatId, 123456789);
  assert.equal(context.messageId, 77);
  assert.equal(context.userId, 555);
  assert.equal(context.username, 'vasya');
  assert.equal(context.date.getTime(), date.getTime());
});

test('своё название листа попадает в ответы', async () => {
  const { handleMessage } = setup({ sheetName: 'Другая вкладка' });
  assert.match((await handleMessage(makeMessage('a@b.ru'))).text, /В листе «Другая вкладка» теперь 1 запись\./);
  assert.match((await handleMessage(makeMessage('/help'))).text, /лист «Другая вкладка»/);
  assert.match((await handleMessage(makeMessage('/last'))).text, /Лист «Другая вкладка» · всего 1 запись/);
});

test('повтор адреса в сообщении не создаёт вторую строку', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('A@b.ru и a@B.RU'));
  assert.match(reply.text, /<b>Записал: <code>A@b\.ru<\/code><\/b>/);
  assert.match(reply.text, /В листе «Задача 2» теперь 1 запись\./);
  assert.equal(store.appended.length, 1);
  assert.equal(store.appended[0].emails.length, 1);
});

test('пустой текст — подсказка', async () => {
  const { handleMessage } = setup();
  assert.equal((await handleMessage(makeMessage(''))).text, noEmailText());
});

test('неизвестная команда — подсказка про email', async () => {
  const { handleMessage } = setup();
  assert.equal((await handleMessage(makeMessage('/unknown'))).text, noEmailText());
});

test('текст «/start» не считается email-сообщением', async () => {
  const { store, handleMessage } = setup();
  await handleMessage(makeMessage('/start a@b.ru'));
  assert.equal(store.appended.length, 0);
});

test('/last экранирует динамические значения из таблицы', async () => {
  const { store, handleMessage } = setup();
  store.rows.push({
    number: 1,
    dateTime: '2026-12-24T00:15:30+05:00',
    email: '<script>@x.ru',
    telegram: '@<b>bad</b>',
    chatId: 1,
    messageId: 1,
    text: '<img src=x onerror=alert(1)> <i>&</i>',
  });
  const reply = await handleMessage(makeMessage('/last'));
  assert.equal(reply.text.includes('<script>'), false);
  assert.equal(reply.text.includes('<img'), false);
  assert.match(reply.text, /&lt;script&gt;@x\.ru/);
  assert.match(reply.text, /@&lt;b&gt;bad&lt;\/b&gt;/);
  assert.match(reply.text, /&lt;img src=x onerror=alert\(1\)&gt; &lt;i&gt;&amp;&lt;\/i&gt;/);
});

test('recordsWord: склонение «запись / записи / записей»', () => {
  const cases = [
    [1, 'запись'],
    [2, 'записи'],
    [4, 'записи'],
    [5, 'записей'],
    [11, 'записей'],
    [12, 'записей'],
    [14, 'записей'],
    [21, 'запись'],
    [22, 'записи'],
    [101, 'запись'],
    [111, 'записей'],
    [112, 'записей'],
  ];
  for (const [count, word] of cases) assert.equal(recordsWord(count), word, `для ${count}`);
});

test('parseCommand', () => {
  assert.equal(parseCommand('/start'), 'start');
  assert.equal(parseCommand('  /HELP '), 'help');
  assert.equal(parseCommand('/last@iloyou_novaskill_bot'), 'last');
  assert.equal(parseCommand('обычный текст'), null);
  assert.equal(parseCommand('/startfoo'), 'startfoo');
});

test('подтверждение режет слишком длинный список адресов', async () => {
  const { handleMessage } = setup();
  const emails = Array.from({ length: 35 }, (_, index) => `u${index}@example.com`);
  const reply = await handleMessage(makeMessage(emails.join(', ')));
  assert.match(reply.text, /^<b>Записал 35 адресов<\/b>/);
  assert.match(reply.text, /…и ещё 5/);
  assert.match(reply.text, /В листе «Задача 2» теперь 35 записей\./);
  assert.ok(reply.text.length < 4096);
});

test('callback «how»: текст «Как это работает» и followup-клавиатура', async () => {
  const { store, handleCallback } = setup();
  const result = await handleCallback('how');
  assert.equal(result.mode, 'send');
  assert.equal(result.reply.kind, 'how');
  assert.equal(result.reply.keyboard, 'followup');
  assert.equal(result.reply.text, howItWorksText());
  assert.equal(store.lastLimit, null);
});

test('callback «last»: последние записи, режим send', async () => {
  const { store, handleCallback } = setup({ initial: 6 });
  const result = await handleCallback('last');
  assert.equal(result.mode, 'send');
  assert.equal(result.reply.kind, 'last');
  assert.equal(result.reply.keyboard, 'last');
  assert.equal(store.lastLimit, 5);
  assert.match(result.reply.text, /old6@x\.ru/);
  assert.match(result.reply.text, /всего 6 записей/);
});

test('callback «refresh»: те же последние записи, режим edit', async () => {
  const { handleCallback } = setup({ initial: 2 });
  const result = await handleCallback('refresh');
  assert.equal(result.mode, 'edit');
  assert.equal(result.reply.kind, 'last');
  assert.equal(result.reply.keyboard, 'last');
  assert.match(result.reply.text, /всего 2 записи/);
});

test('callback «last» при ошибке чтения — ответ об ошибке', async () => {
  const { store, handleCallback, loggedErrors } = setup();
  store.failLast = true;
  const result = await handleCallback('last');
  assert.equal(result.reply.kind, 'error');
  assert.equal(result.reply.text, storeErrorText());
  assert.equal(result.reply.keyboard, null);
  assert.equal(loggedErrors.length, 1);
});

test('неизвестный callback: null (обрабатывается в app.js)', async () => {
  const { handleCallback } = setup();
  assert.equal(await handleCallback('nope'), null);
  assert.equal(await handleCallback(''), null);
});
