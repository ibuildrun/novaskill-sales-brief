import { DEFAULT_SHEET_NAME, LAST_ROWS_LIMIT } from './constants.js';
import { extractEmails } from './emails.js';
import {
  CALLBACK_DATA,
  confirmationText,
  howItWorksText,
  lastText,
  noEmailText,
  storeErrorText,
  welcomeText,
} from './ui.js';

export { recordsWord } from './ui.js';

const COMMAND_RE = /^\/([a-zA-Z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s|$)/;

export function parseCommand(text) {
  const match = COMMAND_RE.exec(String(text ?? '').trim());
  return match ? match[1].toLowerCase() : null;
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

// Ответ — объект { kind, text, keyboard }: text уже HTML, keyboard — ключ из ui.KEYBOARDS.
async function readLastReply(store, sheetName, logger) {
  try {
    const [rows, total] = await Promise.all([store.lastRows(LAST_ROWS_LIMIT), store.count()]);
    return { kind: 'last', text: lastText(rows, total, sheetName), keyboard: 'last' };
  } catch (error) {
    logger.error?.('Не удалось прочитать последние записи:', error);
    return { kind: 'error', text: storeErrorText(), keyboard: null };
  }
}

export function createMessageHandler({ store, sheetName = DEFAULT_SHEET_NAME, logger = console }) {
  return async function handleMessage(message) {
    const text = typeof message?.text === 'string' ? message.text : '';
    const command = parseCommand(text);

    if (command === 'start') {
      return { kind: 'welcome', text: welcomeText(sheetName), keyboard: 'welcome' };
    }

    if (command === 'help') {
      return { kind: 'help', text: howItWorksText(sheetName), keyboard: 'welcome' };
    }

    if (command === 'last') {
      return readLastReply(store, sheetName, logger);
    }

    const emails = extractEmails(text);
    if (emails.length === 0) {
      return { kind: 'hint', text: noEmailText(), keyboard: null };
    }

    try {
      const result = await store.appendEmails(emails, toStoreContext(message));
      return {
        kind: 'saved',
        text: confirmationText(emails, result.total, sheetName, result.numbers),
        keyboard: 'followup',
      };
    } catch (error) {
      logger.error?.('Не удалось записать email в таблицу:', error);
      return { kind: 'error', text: storeErrorText(), keyboard: null };
    }
  };
}

// Колбэки инлайн-кнопок: null — кнопка неизвестна (обработается тостом в app.js).
export function createCallbackHandler({ store, sheetName = DEFAULT_SHEET_NAME, logger = console }) {
  return async function handleCallback(data) {
    if (data === CALLBACK_DATA.HOW) {
      return {
        mode: 'send',
        reply: { kind: 'how', text: howItWorksText(sheetName), keyboard: 'followup' },
      };
    }
    if (data === CALLBACK_DATA.LAST) {
      return { mode: 'send', reply: await readLastReply(store, sheetName, logger) };
    }
    if (data === CALLBACK_DATA.REFRESH) {
      return { mode: 'edit', reply: await readLastReply(store, sheetName, logger) };
    }
    return null;
  };
}
