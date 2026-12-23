// Приводит message из grammy к простому объекту, который понимает обработчик.
export function toIncomingMessage(message) {
  const sender = message.from ?? message.sender_chat ?? {};
  return {
    text: message.text ?? message.caption ?? '',
    chatId: message.chat?.id ?? 0,
    messageId: message.message_id ?? 0,
    userId: sender.id ?? message.chat?.id ?? 0,
    username: sender.username ?? '',
    date: typeof message.date === 'number' ? new Date(message.date * 1000) : new Date(),
  };
}
