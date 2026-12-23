import { access, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { DEFAULT_SHEET_NAME, DEFAULT_TIMEZONE, HEADER, LAST_ROWS_LIMIT } from '../constants.js';
import { buildRows, valuesToRecord } from '../rows.js';

const COLUMN_WIDTHS = [6, 26, 32, 24, 14, 12, 60];

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text ?? '').join('');
    if ('text' in value) return String(value.text);
    if ('result' in value) return value.result == null ? '' : String(value.result);
    return '';
  }
  return String(value);
}

export function readWorksheetRecords(worksheet) {
  const records = [];
  for (let rowIndex = 2; rowIndex <= worksheet.rowCount; rowIndex += 1) {
    const row = worksheet.getRow(rowIndex);
    const values = HEADER.map((_, index) => cellText(row.getCell(index + 1).value));
    if (values.every((value) => value === '')) continue;
    records.push(valuesToRecord(values));
  }
  return records;
}

// Локальное хранилище в формате xlsx — для демо и STORE=local.
export class XlsxStore {
  #queue = Promise.resolve();

  constructor({
    filePath,
    sheetName = DEFAULT_SHEET_NAME,
    timezone = DEFAULT_TIMEZONE,
    logger = console,
  }) {
    if (!filePath) throw new TypeError('XlsxStore: нужен filePath');
    this.filePath = filePath;
    this.sheetName = sheetName;
    this.timezone = timezone;
    this.logger = logger;
  }

  #enqueue(task) {
    const result = this.#queue.then(task);
    this.#queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async #loadWorkbook() {
    const workbook = new ExcelJS.Workbook();
    if (await fileExists(this.filePath)) await workbook.xlsx.readFile(this.filePath);
    return workbook;
  }

  #ensureSheet(workbook) {
    const worksheet = workbook.getWorksheet(this.sheetName) ?? workbook.addWorksheet(this.sheetName);
    const currentHeader = HEADER.map((_, index) => cellText(worksheet.getRow(1).getCell(index + 1).value));
    const headerOk = HEADER.every((title, index) => currentHeader[index] === title);

    if (!headerOk) {
      const headerRow = worksheet.getRow(1);
      HEADER.forEach((title, index) => {
        const cell = headerRow.getCell(index + 1);
        cell.value = title;
        cell.font = { bold: true };
      });
      worksheet.views = [{ state: 'frozen', ySplit: 1 }];
    }
    HEADER.forEach((_, index) => {
      worksheet.getColumn(index + 1).width = COLUMN_WIDTHS[index] ?? 20;
    });
    return worksheet;
  }

  async #save(workbook) {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await workbook.xlsx.writeFile(tmpPath);
    try {
      await rename(tmpPath, this.filePath);
    } catch (error) {
      await rm(tmpPath, { force: true });
      throw error;
    }
  }

  async #readRecords() {
    if (!(await fileExists(this.filePath))) return [];
    const workbook = await this.#loadWorkbook();
    const worksheet = workbook.getWorksheet(this.sheetName);
    return worksheet ? readWorksheetRecords(worksheet) : [];
  }

  async init() {
    return this.#enqueue(async () => {
      const workbook = await this.#loadWorkbook();
      const worksheet = this.#ensureSheet(workbook);
      await this.#save(workbook);
      return { total: readWorksheetRecords(worksheet).length };
    });
  }

  async appendEmails(emails, context) {
    if (!Array.isArray(emails) || emails.length === 0) {
      return { total: await this.count(), numbers: [] };
    }

    return this.#enqueue(async () => {
      const workbook = await this.#loadWorkbook();
      const worksheet = this.#ensureSheet(workbook);
      const records = readWorksheetRecords(worksheet);
      const maxNumber = records.reduce(
        (max, record) => (Number.isFinite(record.number) ? Math.max(max, record.number) : max),
        0,
      );

      const rows = buildRows({ emails, context, nextNumber: maxNumber + 1, timeZone: this.timezone });
      for (const row of rows) worksheet.addRow(row);
      await this.#save(workbook);

      return { total: records.length + rows.length, numbers: rows.map((row) => row[0]) };
    });
  }

  async count() {
    const records = await this.#readRecords();
    return records.length;
  }

  async lastRows(limit = LAST_ROWS_LIMIT) {
    const records = await this.#readRecords();
    return records.slice(-limit);
  }
}
