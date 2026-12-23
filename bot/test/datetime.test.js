import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDateTime, isValidTimeZone } from '../src/datetime.js';

test('Екатеринбург: переход через полночь и смещение +05:00', () => {
  const formatted = formatDateTime(new Date('2026-12-23T19:15:30Z'), 'Asia/Yekaterinburg');
  assert.equal(formatted, '2026-12-24T00:15:30+05:00');
});

test('Екатеринбург: январь', () => {
  assert.equal(formatDateTime(new Date('2026-01-01T00:00:00Z'), 'Asia/Yekaterinburg'), '2026-01-01T05:00:00+05:00');
});

test('UTC даёт +00:00', () => {
  assert.equal(formatDateTime(new Date('2026-01-01T00:00:00Z'), 'UTC'), '2026-01-01T00:00:00+00:00');
});

test('часовой пояс с летним временем: -04:00 летом и -05:00 зимой', () => {
  assert.equal(formatDateTime(new Date('2026-07-01T12:00:00Z'), 'America/New_York'), '2026-07-01T08:00:00-04:00');
  assert.equal(formatDateTime(new Date('2026-01-15T12:00:00Z'), 'America/New_York'), '2026-01-15T07:00:00-05:00');
});

test('по умолчанию используется Asia/Yekaterinburg', () => {
  assert.equal(formatDateTime(new Date('2026-12-23T19:15:30Z')), '2026-12-24T00:15:30+05:00');
});

test('строка — валидный ISO-8601 с секундами и смещением', () => {
  const formatted = formatDateTime(new Date('2026-03-01T05:06:07Z'), 'Asia/Yekaterinburg');
  assert.match(formatted, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  assert.equal(new Date(formatted).getTime(), Date.parse('2026-03-01T05:06:07Z'));
});

test('некорректная дата — RangeError', () => {
  assert.throws(() => formatDateTime(new Date('invalid')), RangeError);
});

test('isValidTimeZone', () => {
  assert.equal(isValidTimeZone('Asia/Yekaterinburg'), true);
  assert.equal(isValidTimeZone('UTC'), true);
  assert.equal(isValidTimeZone('Mars/Olympus'), false);
  assert.equal(isValidTimeZone(''), false);
});
