import { formatDateTime } from './datetime.js';

export function telegramLabel({ username, userId }) {
  const login = typeof username === 'string' ? username.replace(/^@/, '').trim() : '';
  return login ? `@${login}` : `id:${userId}`;
}

// Строки листа для одного сообщения: № растёт по порядку, дата у всех строк общая.
export function buildRows({ emails, context, nextNumber, timeZone }) {
  const dateTime = formatDateTime(context.date, timeZone);
  const telegram = telegramLabel(context);

  return emails.map((email, index) => [
    nextNumber + index,
    dateTime,
    email,
    telegram,
    Number(context.chatId),
    Number(context.messageId),
    context.text,
  ]);
}

export function valuesToRecord(values) {
  const [number, dateTime, email, telegram, chatId, messageId, text] = values;
  const parseNumber = (value) => (value === undefined || value === null || value === '' ? null : Number(value));
  return {
    number: Number(number),
    dateTime: dateTime == null ? '' : String(dateTime),
    email: email == null ? '' : String(email),
    telegram: telegram == null ? '' : String(telegram),
    chatId: parseNumber(chatId),
    messageId: parseNumber(messageId),
    text: text == null ? '' : String(text),
  };
}
