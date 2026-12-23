import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createStore } from '../src/store-factory.js';
import { XlsxStore } from '../src/stores/xlsx-store.js';
import { GoogleSheetsStore } from '../src/stores/google-sheets-store.js';
import { AppsScriptStore } from '../src/stores/apps-script-store.js';

test('createStore: STORE=local отдаёт XlsxStore с путём по умолчанию', () => {
  const store = createStore(loadConfig({ STORE: 'local' }));
  assert.ok(store instanceof XlsxStore);
  assert.equal(store.filePath, loadConfig({}).localXlsxPath);
  assert.equal(store.sheetName, 'Задача 2');
});

test('createStore: по умолчанию отдаёт GoogleSheetsStore', () => {
  const store = createStore({
    ...loadConfig({}),
    spreadsheetId: 'spreadsheet-1',
    serviceAccountJson: '{}',
  });
  assert.ok(store instanceof GoogleSheetsStore);
  assert.equal(store.spreadsheetId, 'spreadsheet-1');
});

test('createStore: GOOGLE_APPS_SCRIPT_URL выбирает AppsScriptStore', () => {
  const url = 'https://script.google.com/macros/s/ABC/exec';
  const store = createStore(loadConfig({ GOOGLE_APPS_SCRIPT_URL: url, GOOGLE_APPS_SCRIPT_SECRET: 's3cret' }));
  assert.ok(store instanceof AppsScriptStore);
  assert.equal(store.url, url);
  assert.equal(store.timezone, 'Asia/Yekaterinburg');
});

test('createStore: STORE=local сильнее заданного URL Apps Script', () => {
  const store = createStore(
    loadConfig({ STORE: 'local', GOOGLE_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/ABC/exec' }),
  );
  assert.ok(store instanceof XlsxStore);
});
