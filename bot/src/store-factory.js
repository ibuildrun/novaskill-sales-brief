import { XlsxStore } from './stores/xlsx-store.js';
import { GoogleSheetsStore } from './stores/google-sheets-store.js';
import { AppsScriptStore } from './stores/apps-script-store.js';
import { createSheetsApi } from './google-client.js';

export function createStore(config) {
  if (config.store === 'local') {
    return new XlsxStore({
      filePath: config.localXlsxPath,
      sheetName: config.sheetName,
      timezone: config.timezone,
    });
  }

  if (config.store === 'appsscript') {
    return new AppsScriptStore({
      url: config.appsScriptUrl,
      secret: config.appsScriptSecret,
      timezone: config.timezone,
    });
  }

  return new GoogleSheetsStore({
    sheetsApi: createSheetsApi(config),
    spreadsheetId: config.spreadsheetId,
    sheetName: config.sheetName,
    timezone: config.timezone,
  });
}
