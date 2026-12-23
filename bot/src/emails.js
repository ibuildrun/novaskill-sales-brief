// Кандидат в адрес: локальная часть (буквы/цифры Unicode — RFC 6531, плюс . _ % + -),
// домен из меток, TLD — буквы от 2 символов либо punycode. Lookahead не даёт оборвать
// адрес посреди метки (иначе «a@example.xn--p1ai» превратился бы в «a@example.xn»).
const CANDIDATE_RE =
  /[\p{L}\p{N}._%+-]+@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:\p{L}{2,}|xn--[A-Za-z0-9-]{2,})(?![\p{L}\p{N}-])/gu;

const LOCAL_RE = /^[\p{L}\p{N}._%+-]+$/u;
const LABEL_RE = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u;
const TLD_RE = /^(?:\p{L}{2,}|xn--[A-Za-z0-9-]{2,})$/iu;

export function isValidEmail(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 254) return false;
  const at = value.lastIndexOf('@');
  if (at <= 0 || at === value.length - 1) return false;

  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > 64 || !LOCAL_RE.test(local)) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;

  const labels = domain.split('.');
  if (labels.length < 2) return false;
  if (labels.some((label) => label.length === 0 || label.length > 63 || !LABEL_RE.test(label))) return false;

  return TLD_RE.test(labels.at(-1));
}

// Возвращает адреса в порядке появления, без повторов (регистр при сравнении не важен).
// Написание первого вхождения сохраняется как в тексте.
export function extractEmails(text) {
  if (typeof text !== 'string' || !text.includes('@')) return [];

  const seen = new Set();
  const emails = [];
  for (const match of text.matchAll(CANDIDATE_RE)) {
    const candidate = match[0].replace(/^\.+/, ''); // точки перед адресом — пунктуация
    if (!isValidEmail(candidate)) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    emails.push(candidate);
  }
  return emails;
}
