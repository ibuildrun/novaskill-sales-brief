import { DEFAULT_SHEET_NAME } from './constants.js';

export const SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1ANsBMw6eBpSw-4CU2Puqb_T38Us7estESXGGpm_yFHg/edit';
export const SITE_URL = 'https://iloyou.ibuildrun.ru';

export const CALLBACK_DATA = Object.freeze({
  HOW: 'how',
  LAST: 'last',
  REFRESH: 'refresh',
});

export const UNKNOWN_CALLBACK_ANSWER = 'Кнопка устарела — откройте меню командой /start.';

const OPEN_SHEET = { text: 'Открыть таблицу', url: SHEET_URL };
const LAST_BUTTON = { text: 'Последние записи', callback_data: CALLBACK_DATA.LAST };

// Двумерные массивы кнопок: grammy InlineKeyboard принимает их как есть.
export const KEYBOARDS = Object.freeze({
  welcome: [
    [{ text: 'Как это работает', callback_data: CALLBACK_DATA.HOW }, LAST_BUTTON],
    [OPEN_SHEET, { text: 'О проекте', url: SITE_URL }],
  ],
  followup: [[LAST_BUTTON, OPEN_SHEET]],
  last: [[{ text: 'Обновить', callback_data: CALLBACK_DATA.REFRESH }, OPEN_SHEET]],
});

export function isKnownCallback(data) {
  return data === CALLBACK_DATA.HOW || data === CALLBACK_DATA.LAST || data === CALLBACK_DATA.REFRESH;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function plural(count, [one, few, many]) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export const recordsWord = (count) => plural(count, ['запись', 'записи', 'записей']);
export const addressesWord = (count) => plural(count, ['адрес', 'адреса', 'адресов']);

// ISO-8601 из колонки «Дата и время» в «24.12.2026, 00:15» (время уже в нужном поясе).
export function formatRecordWhen(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value ?? ''));
  if (!match) return escapeHtml(String(value ?? ''));
  const [, year, month, day, hours, minutes] = match;
  return `${day}.${month}.${year}, ${hours}:${minutes}`;
}

export function previewText(text, max = 110) {
  const collapsed = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (collapsed.length <= max) return collapsed;
  return `${collapsed.slice(0, max - 1).trimEnd()}…`;
}

export function welcomeText(sheetName = DEFAULT_SHEET_NAME) {
  return [
    '<b>NovaSkill · sales brief</b>',
    '',
    '<b>Email — в таблицу.</b> Пришлите один или несколько адресов — бот запишет каждый строкой в лист «' +
      escapeHtml(sheetName) +
      '»: с датой, отправителем и исходным текстом.',
    '',
    'Адрес может быть внутри текста или в подписи к медиа. Например: <code>anna@example.com, ivan@example.com</code>',
  ].join('\n');
}

export function howItWorksText(sheetName = DEFAULT_SHEET_NAME) {
  return [
    '<b>Как это работает</b>',
    '',
    '1. Пришлите email — один адрес или несколько в одном сообщении.',
    `2. Бот найдёт адреса в тексте или подписи к медиа и запишет каждый строкой в лист «${escapeHtml(sheetName)}».`,
    '3. В ответ придут подтверждение и счётчик записей; последние строки — /last или кнопка «Открыть таблицу».',
    '',
    '<b>Что сохраняется</b>',
    'Дата и время, email, отправитель (@username или id), Chat ID, Message ID и исходный текст сообщения.',
    '',
    '<b>Команды</b>',
    '/start — приветствие · /help — эта справка · /last — последние записи',
  ].join('\n');
}

export function noEmailText() {
  return [
    '<b>Email в сообщении не нашёл</b>',
    'Пришлите адрес вида <code>name@example.com</code> — один или несколько в одном сообщении. Можно вставить в любой текст или подпись к медиа. Справка — /help.',
  ].join('\n');
}

export function storeErrorText() {
  return [
    '<b>Не смог записать адреса</b>',
    'Таблица сейчас недоступна. Попробуйте отправить сообщение ещё раз через минуту.',
  ].join('\n');
}

const MAX_LISTED_EMAILS = 30;

export function confirmationText(emails, total, sheetName = DEFAULT_SHEET_NAME, numbers = []) {
  const hasNumbers = Array.isArray(numbers) && numbers.length === emails.length;
  const lines = [];

  if (emails.length === 1) {
    lines.push(`<b>Записал: <code>${escapeHtml(emails[0])}</code></b>`);
    if (hasNumbers) lines.push(`Строка № ${numbers[0]}.`);
  } else {
    lines.push(`<b>Записал ${emails.length} ${addressesWord(emails.length)}</b>`);
    emails.slice(0, MAX_LISTED_EMAILS).forEach((email, index) => {
      const suffix = hasNumbers ? ` — № ${numbers[index]}` : '';
      lines.push(`<code>${escapeHtml(email)}</code>${suffix}`);
    });
    if (emails.length > MAX_LISTED_EMAILS) lines.push(`<i>…и ещё ${emails.length - MAX_LISTED_EMAILS}</i>`);
  }

  lines.push('', `В листе «${escapeHtml(sheetName)}» теперь ${total} ${recordsWord(total)}.`);
  return lines.join('\n');
}

export function lastText(rows, total = rows.length, sheetName = DEFAULT_SHEET_NAME) {
  if (rows.length === 0) {
    return [
      '<b>Последние записи</b>',
      `В листе «${escapeHtml(sheetName)}» пока нет записей. Пришлите email — первая строка появится сразу.`,
    ].join('\n');
  }

  const lines = ['<b>Последние записи</b>', `Лист «${escapeHtml(sheetName)}» · всего ${total} ${recordsWord(total)}`];

  for (const row of rows) {
    const parts = [
      `<b>№ ${escapeHtml(row.number)}</b>`,
      formatRecordWhen(row.dateTime),
      `<code>${escapeHtml(row.email)}</code>`,
      escapeHtml(row.telegram),
    ].filter(Boolean);
    lines.push('', parts.join(' · '));

    const preview = previewText(row.text, 110);
    if (preview) lines.push(`<i>${escapeHtml(preview)}</i>`);
  }

  return lines.join('\n');
}
