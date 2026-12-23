import { GoogleAuth } from 'google-auth-library';
import { sheets as createSheetsClient } from '@googleapis/sheets';

export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

// Создаёт клиент Sheets API из сервисного аккаунта: JSON строкой или путём к файлу.
export function createSheetsApi(config) {
  const authOptions = { scopes: [SHEETS_SCOPE] };

  if (config.serviceAccountJson) {
    try {
      authOptions.credentials = JSON.parse(config.serviceAccountJson);
    } catch {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON содержит некорректный JSON.');
    }
  } else if (config.serviceAccountFile) {
    authOptions.keyFile = config.serviceAccountFile;
  } else {
    throw new Error('Нужен GOOGLE_SERVICE_ACCOUNT_FILE или GOOGLE_SERVICE_ACCOUNT_JSON.');
  }

  return createSheetsClient({ version: 'v4', auth: new GoogleAuth(authOptions) });
}
