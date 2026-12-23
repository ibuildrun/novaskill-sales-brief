import { DEFAULT_SHEET_NAME, DEFAULT_TIMEZONE, HEADER, LAST_ROWS_LIMIT } from '../constants.js';
import { buildRows, valuesToRecord } from '../rows.js';
import { withRetry } from '../retry.js';

const DEFAULT_RETRY = { attempts: 4, baseDelayMs: 300 };

export function quoteSheetName(name) {
  return `'${String(name).replace(/'/g, "''")}'`;
}

// Хранилище на Google Sheets API. Клиент передаётся снаружи — в тестах это фейк.
// Все записи идут через внутреннюю очередь: номер и добавление строк атомарны в рамках процесса.
export class GoogleSheetsStore {
  #queue = Promise.resolve();
  #ready = false;

  constructor({
    sheetsApi,
    spreadsheetId,
    sheetName = DEFAULT_SHEET_NAME,
    timezone = DEFAULT_TIMEZONE,
    logger = console,
    retry = {},
  }) {
    if (!sheetsApi?.spreadsheets?.values) {
      throw new TypeError('GoogleSheetsStore: нужен sheetsApi (клиент Google Sheets API)');
    }
    if (!spreadsheetId) throw new TypeError('GoogleSheetsStore: нужен spreadsheetId');

    this.sheetsApi = sheetsApi;
    this.spreadsheetId = spreadsheetId;
    this.sheetName = sheetName;
    this.timezone = timezone;
    this.logger = logger;
    this.retry = { ...DEFAULT_RETRY, ...retry };
    this.range = quoteSheetName(sheetName);
  }

  #call(run) {
    return withRetry(run, this.retry);
  }

  #enqueue(task) {
    const result = this.#queue.then(task);
    this.#queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async #sheetTitles() {
    const response = await this.#call(() =>
      this.sheetsApi.spreadsheets.get({
        spreadsheetId: this.spreadsheetId,
        fields: 'sheets.properties(title,sheetId)',
      }),
    );
    return (response.data.sheets ?? []).map((sheet) => sheet.properties?.title).filter(Boolean);
  }

  async ensureSheet() {
    const titles = await this.#sheetTitles();
    if (titles.includes(this.sheetName)) return false;

    await this.#call(() =>
      this.sheetsApi.spreadsheets.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: { requests: [{ addSheet: { properties: { title: this.sheetName } } }] },
      }),
    );
    this.logger.info?.(`Создан лист «${this.sheetName}»`);
    return true;
  }

  async ensureHeader() {
    const response = await this.#call(() =>
      this.sheetsApi.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `${this.range}!A1:G1`,
      }),
    );
    const current = response.data.values?.[0] ?? [];
    const headerOk = HEADER.every((title, index) => current[index] === title);
    if (headerOk) return false;

    await this.#call(() =>
      this.sheetsApi.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: `${this.range}!A1:G1`,
        valueInputOption: 'RAW',
        requestBody: { values: [HEADER] },
      }),
    );
    return true;
  }

  async #ensureReady() {
    if (this.#ready) return;
    await this.ensureSheet();
    await this.ensureHeader();
    this.#ready = true;
  }

  async init() {
    await this.#ensureReady();
    return { total: await this.count() };
  }

  async #readNumberColumn() {
    const response = await this.#call(() =>
      this.sheetsApi.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `${this.range}!A2:A`,
      }),
    );
    const rows = response.data.values ?? [];
    let max = 0;
    let count = 0;
    for (const row of rows) {
      const raw = row?.[0];
      if (raw === undefined || raw === null || raw === '') continue;
      const number = Number(raw);
      if (!Number.isFinite(number)) continue;
      max = Math.max(max, number);
      count += 1;
    }
    return { max, count };
  }

  async appendEmails(emails, context) {
    if (!Array.isArray(emails) || emails.length === 0) {
      await this.#ensureReady();
      return { total: await this.count(), numbers: [] };
    }

    return this.#enqueue(async () => {
      await this.#ensureReady();
      const { max, count } = await this.#readNumberColumn();
      const rows = buildRows({ emails, context, nextNumber: max + 1, timeZone: this.timezone });

      // RAW сохраняет дату строкой ISO-8601 как есть; числа передаём числами.
      await this.#call(() =>
        this.sheetsApi.spreadsheets.values.append({
          spreadsheetId: this.spreadsheetId,
          range: `${this.range}!A:G`,
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: rows },
        }),
      );

      return { total: count + rows.length, numbers: rows.map((row) => row[0]) };
    });
  }

  async count() {
    const { count } = await this.#readNumberColumn();
    return count;
  }

  async lastRows(limit = LAST_ROWS_LIMIT) {
    const response = await this.#call(() =>
      this.sheetsApi.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `${this.range}!A2:G`,
      }),
    );
    const rows = (response.data.values ?? []).filter((row) =>
      row.some((cell) => cell !== undefined && cell !== null && cell !== ''),
    );
    return rows.slice(-limit).map(valuesToRecord);
  }

  // Только чтение: состояние листа для check:sheets, без создания листа и заголовка.
  async inspect() {
    const titles = await this.#sheetTitles();
    const sheetExists = titles.includes(this.sheetName);
    if (!sheetExists) return { sheetExists: false, headerOk: false, total: 0, lastRows: [] };

    const headerResponse = await this.#call(() =>
      this.sheetsApi.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `${this.range}!A1:G1`,
      }),
    );
    const header = headerResponse.data.values?.[0] ?? [];
    const headerOk = HEADER.every((title, index) => header[index] === title);
    const { count } = await this.#readNumberColumn();
    const lastRows = count === 0 ? [] : await this.lastRows(LAST_ROWS_LIMIT);

    return { sheetExists, headerOk, total: count, lastRows };
  }
}
