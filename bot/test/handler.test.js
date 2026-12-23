import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_EMAIL_HINT,
  STORE_ERROR_TEXT,
  confirmationText,
  createMessageHandler,
  helpText,
  parseCommand,
  recordsWord,
} from '../src/handler.js';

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
    this.failAppend = false;
    this.failLast = false;
  }

  async appendEmails(emails, context) {
    if (this.failAppend) throw new Error('store is down');
    this.appended.push({ emails: [...emails], context });
    for (const email of emails) {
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
    return { total: this.rows.length, numbers: [] };
  }

  async lastRows(limit) {
    this.lastLimit = limit;
    if (this.failLast) throw new Error('read is down');
    return this.rows.slice(-limit);
  }
}

function setup({ initial = 0, sheetName, timezone, ...rest } = {}) {
  const store = new MemoryStore({ initial });
  const loggedErrors = [];
  const logger = { error: (...args) => loggedErrors.push(args), info() {} };
  const handleMessage = createMessageHandler({ store, logger, ...(sheetName ? { sheetName } : {}), ...rest });
  return { store, handleMessage, loggedErrors };
}

test('подтверждение для одного адреса', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('a@b.ru'));
  assert.equal(reply, 'Записал: a@b.ru. В листе «Задача 2» теперь 1 запись.');
  assert.deepEqual(store.appended[0].emails, ['a@b.ru']);
});

test('подтверждение для нескольких адресов', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('Мои почты: a@b.ru и c@d.com.'));
  assert.equal(reply, 'Записал: a@b.ru, c@d.com. В листе «Задача 2» теперь 2 записи.');
  assert.deepEqual(store.appended[0].emails, ['a@b.ru', 'c@d.com']);
  assert.equal(store.rows.length, 2);
});

test('подтверждение учитывает прежние записи и склоняет слово', async () => {
  const { handleMessage } = setup({ initial: 3 });
  const reply = await handleMessage(makeMessage('c@d.com, e@f.io'));
  assert.equal(reply, 'Записал: c@d.com, e@f.io. В листе «Задача 2» теперь 5 записей.');
});

test('сообщение без email — короткая подсказка, а не ошибка', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('Просто текст без адреса'));
  assert.equal(reply, NO_EMAIL_HINT);
  assert.equal(store.appended.length, 0);
});

test('ошибка хранилища — вежливый ответ, обработчик не падает', async () => {
  const { store, handleMessage, loggedErrors } = setup();
  store.failAppend = true;
  const reply = await handleMessage(makeMessage('a@b.ru'));
  assert.equal(reply, STORE_ERROR_TEXT);
  assert.equal(loggedErrors.length, 1);
});

test('/start — справка на русском без приветствия', async () => {
  const { handleMessage } = setup();
  const reply = await handleMessage(makeMessage('/start'));
  assert.equal(reply, helpText());
  assert.match(reply, /email/i);
  assert.match(reply, /\/last/);
  assert.doesNotMatch(reply, /^(привет|здравствуй|добрый)/i);
});

test('/help — та же справка', async () => {
  const { handleMessage } = setup();
  assert.equal(await handleMessage(makeMessage('/help')), helpText());
});

test('/start с упоминанием бота', async () => {
  const { handleMessage } = setup();
  assert.equal(await handleMessage(makeMessage('/start@iloyou_novaskill_bot')), helpText());
});

test('/last показывает последние 5 записей', async () => {
  const { store, handleMessage } = setup({ initial: 7 });
  const reply = await handleMessage(makeMessage('/last'));
  assert.equal(store.lastLimit, 5);
  assert.match(reply, /^Последние записи в листе «Задача 2»:/);
  assert.match(reply, /old7@x\.ru/);
  assert.match(reply, /old3@x\.ru/);
  assert.doesNotMatch(reply, /old1@x\.ru/);
  assert.equal(reply.split('\n').length, 6);
});

test('/last на пустом листе', async () => {
  const { handleMessage } = setup();
  assert.equal(await handleMessage(makeMessage('/last')), 'В листе «Задача 2» пока нет записей.');
});

test('/last при ошибке чтения — ответ об ошибке', async () => {
  const { store, handleMessage, loggedErrors } = setup();
  store.failLast = true;
  assert.equal(await handleMessage(makeMessage('/last')), STORE_ERROR_TEXT);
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
  assert.match(await handleMessage(makeMessage('a@b.ru')), /В листе «Другая вкладка» теперь 1 запись\./);
  assert.match(await handleMessage(makeMessage('/help')), /лист «Другая вкладка»/);
  assert.match(await handleMessage(makeMessage('/last')), /^Последние записи в листе «Другая вкладка»:/);
});

test('повтор адреса в сообщении не создаёт вторую строку', async () => {
  const { store, handleMessage } = setup();
  const reply = await handleMessage(makeMessage('A@b.ru и a@B.RU'));
  assert.equal(reply, 'Записал: A@b.ru. В листе «Задача 2» теперь 1 запись.');
  assert.equal(store.appended.length, 1);
  assert.equal(store.appended[0].emails.length, 1);
});

test('пустой текст — подсказка', async () => {
  const { handleMessage } = setup();
  assert.equal(await handleMessage(makeMessage('')), NO_EMAIL_HINT);
});

test('неизвестная команда — подсказка про email', async () => {
  const { handleMessage } = setup();
  assert.equal(await handleMessage(makeMessage('/unknown')), NO_EMAIL_HINT);
});

test('текст «/start» не считается email-сообщением', async () => {
  const { store, handleMessage } = setup();
  await handleMessage(makeMessage('/start a@b.ru'));
  assert.equal(store.appended.length, 0);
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

test('confirmationText режет слишком длинный список адресов', () => {
  const emails = Array.from({ length: 35 }, (_, index) => `u${index}@example.com`);
  const text = confirmationText(emails, 35);
  assert.match(text, /и ещё 5\. В листе «Задача 2» теперь 35 записей\.$/);
  assert.ok(text.length < 1500);
});
