import { DEFAULT_SHEET_NAME, LAST_ROWS_LIMIT } from './constants.js';
import { extractEmails } from './emails.js';

export const NO_EMAIL_HINT =
  'Email в сообщении не нашёл. Пришлите адрес вида name@example.com — можно несколько адресов в одном сообщении. Справка — /help.';

export const STORE_ERROR_TEXT =
  'Не смог записать адреса: таблица сейчас недоступна. Попробуйте отправить сообщение ещё раз через минуту.';

const COMMAND_RE = /^\/([a-zA-Z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s|$)/;

export function parseCommand(text) {
  const match = COMMAND_RE.exec(String(text ?? '').trim());
  return match ? match[1].toLowerCase() : null;
}

export function recordsWord(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'запись';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'записи';
  return 'записей';
}

export function helpText(sheetName = DEFAULT_SHEET_NAME) {
  return [
    `Пришлите один или несколько email — запишу каждый в лист «${sheetName}».`,
    'Адреса можно отправить просто текстом или внутри другого сообщения, например: «мария@example.com, второй@example.com».',
    'Команды: /help — эта справка, /last — последние записи.',
  ].join('\n');
}

const MAX_LISTED_EMAILS = 30;

export function confirmationText(emails, total, sheetName = DEFAULT_SHEET_NAME) {
  const listed =
    emails.length > MAX_LISTED_EMAILS
      ? `${emails.slice(0, MAX_LISTED_EMAILS).join(', ')} и ещё ${emails.length - MAX_LISTED_EMAILS}`
      : emails.join(', ');
  return `Записал: ${listed}. В листе «${sheetName}» теперь ${total} ${recordsWord(total)}.`;
}

function formatLast(rows, sheetName) {
  if (rows.length === 0) return `В листе «${sheetName}» пока нет записей.`;
  const lines = [`Последние записи в листе «${sheetName}»:`];
  for (const row of rows) {
    lines.push(`${row.number}. ${row.dateTime} — ${row.email} — ${row.telegram}`);
  }
  return lines.join('\n');
}

function toStoreContext(message) {
  return {
    text: typeof message.text === 'string' ? message.text : '',
    chatId: message.chatId,
    messageId: message.messageId,
    userId: message.userId,
    username: message.username ?? '',
    date: message.date instanceof Date ? message.date : new Date(message.date ?? Date.now()),
  };
}

export function createMessageHandler({ store, sheetName = DEFAULT_SHEET_NAME, logger = console }) {
  return async function handleMessage(message) {
    const text = typeof message?.text === 'string' ? message.text : '';
    const command = parseCommand(text);

    if (command === 'start' || command === 'help') return helpText(sheetName);

    if (command === 'last') {
      try {
        const rows = await store.lastRows(LAST_ROWS_LIMIT);
        return formatLast(rows, sheetName);
      } catch (error) {
        logger.error?.('Не удалось прочитать последние записи:', error);
        return STORE_ERROR_TEXT;
      }
    }

    const emails = extractEmails(text);
    if (emails.length === 0) return NO_EMAIL_HINT;

    try {
      const result = await store.appendEmails(emails, toStoreContext(message));
      return confirmationText(emails, result.total, sheetName);
    } catch (error) {
      logger.error?.('Не удалось записать email в таблицу:', error);
      return STORE_ERROR_TEXT;
    }
  };
}
