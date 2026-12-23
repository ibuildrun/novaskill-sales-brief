import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_ENV_PATH = fileURLToPath(new URL('../.env', import.meta.url));

// Мини-парсер .env: KEY=VALUE, # комментарии, кавычки вокруг значения.
export function parseEnv(source) {
  const result = {};
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;

    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    const quoted =
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")));
    if (quoted) {
      value = value.slice(1, -1);
    } else {
      const inlineComment = value.indexOf(' #');
      if (inlineComment !== -1) value = value.slice(0, inlineComment).trim();
    }
    result[key] = value;
  }
  return result;
}

// Загружает bot/.env, не перезаписывая уже заданные переменные окружения.
export function loadDotEnv(filePath = DEFAULT_ENV_PATH, env = process.env) {
  if (!existsSync(filePath)) return false;
  const parsed = parseEnv(readFileSync(filePath, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (env[key] === undefined) env[key] = value;
  }
  return true;
}
