import test from 'node:test';
import assert from 'node:assert/strict';
import { extractEmails, isValidEmail } from '../src/emails.js';

test('простой адрес', () => {
  assert.deepEqual(extractEmails('a@b.ru'), ['a@b.ru']);
});

test('регистр букв не важен', () => {
  assert.deepEqual(extractEmails('Пишите: A.User@Example.COM'), ['A.User@Example.COM']);
});

test('плюс-тег в локальной части', () => {
  assert.deepEqual(extractEmails('user+tag@example.com'), ['user+tag@example.com']);
});

test('точки, дефис, подчёркивание и процент', () => {
  assert.deepEqual(extractEmails('first.last_1-2%3@example.com'), ['first.last_1-2%3@example.com']);
});

test('поддомены', () => {
  assert.deepEqual(extractEmails('x@mail.sub.example.co.uk'), ['x@mail.sub.example.co.uk']);
});

test('пунктуация вокруг адреса', () => {
  const text = '(a@b.ru), "c@d.com"; [e@f.io]! <g@h.org>';
  assert.deepEqual(extractEmails(text), ['a@b.ru', 'c@d.com', 'e@f.io', 'g@h.org']);
});

test('несколько адресов в одном сообщении', () => {
  const text = 'Мои почты: a@b.ru, c@d.com и ещё e@f.io.';
  assert.deepEqual(extractEmails(text), ['a@b.ru', 'c@d.com', 'e@f.io']);
});

test('mailto: со строкой запроса', () => {
  assert.deepEqual(extractEmails('mailto:sales@example.com?subject=Hi'), ['sales@example.com']);
});

test('mailto: в угловых скобках', () => {
  assert.deepEqual(extractEmails('Пишите на <mailto:user+1@example.com>'), ['user+1@example.com']);
});

test('точка в конце предложения не входит в адрес', () => {
  assert.deepEqual(extractEmails('Почта: a@b.ru.'), ['a@b.ru']);
});

test('кириллица в локальной части и домене', () => {
  assert.deepEqual(extractEmails('мария@example.com и тест@пример.рф'), ['мария@example.com', 'тест@пример.рф']);
});

test('punycode-домен не обрезается', () => {
  assert.deepEqual(extractEmails('user@example.xn--p1ai'), ['user@example.xn--p1ai']);
});

test('повторы не дублируются, регистр при сравнении не важен', () => {
  assert.deepEqual(extractEmails('A@B.ru, a@b.ru, A@B.RU'), ['A@B.ru']);
});

test('многострочный текст', () => {
  const text = 'Строка 1\nПочта a@b.ru\n\nЕщё c@d.com;';
  assert.deepEqual(extractEmails(text), ['a@b.ru', 'c@d.com']);
});

test('адреса вплотную через запятую и точку с запятой', () => {
  assert.deepEqual(extractEmails('a@b.ru,c@d.com;e@f.io'), ['a@b.ru', 'c@d.com', 'e@f.io']);
});

test('точки перед адресом — пунктуация', () => {
  assert.deepEqual(extractEmails('...a@b.ru'), ['a@b.ru']);
});

test('негатив: текст без адресов', () => {
  assert.deepEqual(extractEmails('Просто сообщение без почты'), []);
});

test('негатив: foo@bar без TLD', () => {
  assert.deepEqual(extractEmails('foo@bar'), []);
});

test('негатив: TLD из одной буквы', () => {
  assert.deepEqual(extractEmails('foo@bar.c'), []);
});

test('негатив: цифровой TLD', () => {
  assert.deepEqual(extractEmails('foo@bar.123'), []);
});

test('негатив: нет локальной части', () => {
  assert.deepEqual(extractEmails('@example.com'), []);
});

test('негатив: нет домена', () => {
  assert.deepEqual(extractEmails('foo@'), []);
});

test('негатив: пустая метка домена и двойная точка', () => {
  assert.deepEqual(extractEmails('foo@.com и foo@bar..com'), []);
});

test('негатив: дефис в начале или конце метки', () => {
  assert.deepEqual(extractEmails('foo@-bar.com и foo@bar-.com'), []);
});

test('негатив: пробелы вокруг собаки', () => {
  assert.deepEqual(extractEmails('foo @ bar.ru'), []);
});

test('негатив: localhost', () => {
  assert.deepEqual(extractEmails('user@localhost'), []);
});

test('негатив: дефис после TLD', () => {
  assert.deepEqual(extractEmails('foo@bar.com-'), []);
});

test('негатив: двойная собака', () => {
  assert.deepEqual(extractEmails('foo@@bar.com'), []);
});

test('негатив: URL без адреса', () => {
  assert.deepEqual(extractEmails('https://example.com/path?x=1'), []);
});

test('не строка возвращает пустой список', () => {
  assert.deepEqual(extractEmails(null), []);
  assert.deepEqual(extractEmails(42), []);
});

test('isValidEmail: границы и длина', () => {
  assert.equal(isValidEmail('user@example.com'), true);
  assert.equal(isValidEmail('foo@bar'), false);
  assert.equal(isValidEmail('.a@b.ru'), false);
  assert.equal(isValidEmail('a..b@c.ru'), false);
  assert.equal(isValidEmail(`${'a'.repeat(65)}@b.ru`), false);
  assert.equal(isValidEmail(`${'a'.repeat(64)}@b.ru`), true);
  assert.equal(isValidEmail(`a@${'b'.repeat(64)}.ru`), false);
});
