import test from 'node:test';
import assert from 'node:assert/strict';
import { toIncomingMessage } from '../src/telegram.js';

test('toIncomingMessage: поля Telegram-сообщения', () => {
  const date = new Date('2026-12-23T19:15:30Z');
  const incoming = toIncomingMessage({
    text: 'Почта a@b.ru',
    chat: { id: 123456789 },
    message_id: 42,
    from: { id: 777, username: 'vasya' },
    date: Math.floor(date.getTime() / 1000),
  });

  assert.equal(incoming.text, 'Почта a@b.ru');
  assert.equal(incoming.chatId, 123456789);
  assert.equal(incoming.messageId, 42);
  assert.equal(incoming.userId, 777);
  assert.equal(incoming.username, 'vasya');
  assert.equal(incoming.date.getTime(), date.getTime());
});

test('toIncomingMessage: без username — пустая строка', () => {
  const incoming = toIncomingMessage({
    text: 'a@b.ru',
    chat: { id: 1 },
    message_id: 2,
    from: { id: 777 },
    date: 1700000000,
  });
  assert.equal(incoming.username, '');
  assert.equal(incoming.userId, 777);
});

test('toIncomingMessage: запись канала без from — берём sender_chat', () => {
  const incoming = toIncomingMessage({
    text: 'a@b.ru',
    chat: { id: -100500 },
    message_id: 9,
    sender_chat: { id: -100500, username: 'channel' },
    date: 1700000000,
  });
  assert.equal(incoming.userId, -100500);
  assert.equal(incoming.username, 'channel');
  assert.equal(incoming.chatId, -100500);
});

test('toIncomingMessage: пустой текст и отсутствующая дата не ломают обработчик', () => {
  const incoming = toIncomingMessage({ chat: { id: 1 }, message_id: 1 });
  assert.equal(incoming.text, '');
  assert.ok(incoming.date instanceof Date);
  assert.equal(Number.isNaN(incoming.date.getTime()), false);
});

test('toIncomingMessage: подпись к медиа используется как текст', () => {
  const incoming = toIncomingMessage({
    caption: 'Контакты: a@b.ru',
    chat: { id: 1 },
    message_id: 2,
    from: { id: 7 },
    date: 1700000000,
  });
  assert.equal(incoming.text, 'Контакты: a@b.ru');
});
