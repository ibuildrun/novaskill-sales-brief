import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALLBACK_DATA,
  KEYBOARDS,
  SHEET_URL,
  SITE_URL,
  UNKNOWN_CALLBACK_ANSWER,
  addressesWord,
  confirmationText,
  escapeHtml,
  formatRecordWhen,
  howItWorksText,
  isKnownCallback,
  lastText,
  noEmailText,
  previewText,
  recordsWord,
  storeErrorText,
  welcomeText,
} from '../src/ui.js';

const EMOJI = /\p{Extended_Pictographic}/u;
const ARROWS = /[\u2190-\u21FF\u27F0-\u27FF\u2B00-\u2BFF\u2900-\u297F]/;

test('escapeHtml экранирует &, < и >', () => {
  assert.equal(escapeHtml('a < b & c > d'), 'a &lt; b &amp; c &gt; d');
  assert.equal(escapeHtml('<b>bold</b>'), '&lt;b&gt;bold&lt;/b&gt;');
  assert.equal(escapeHtml(''), '');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml('<a href="x">&</a>'), '&lt;a href="x"&gt;&amp;&lt;/a&gt;');
});

test('recordsWord: склонение «запись / записи / записей»', () => {
  const cases = [
    [1, 'запись'],
    [2, 'записи'],
    [4, 'записи'],
    [5, 'записей'],
    [11, 'записей'],
    [12, 'записей'],
    [14, 'записей'],
    [21, 'запись'],
    [22, 'записи'],
    [101, 'запись'],
    [111, 'записей'],
    [112, 'записей'],
  ];
  for (const [count, word] of cases) assert.equal(recordsWord(count), word, `для ${count}`);
});

test('addressesWord: склонение «адрес / адреса / адресов»', () => {
  assert.equal(addressesWord(1), 'адрес');
  assert.equal(addressesWord(2), 'адреса');
  assert.equal(addressesWord(4), 'адреса');
  assert.equal(addressesWord(5), 'адресов');
  assert.equal(addressesWord(11), 'адресов');
  assert.equal(addressesWord(21), 'адрес');
  assert.equal(addressesWord(22), 'адреса');
});

test('formatRecordWhen: ISO в «24.12.2026, 00:15», мусор экранируется', () => {
  assert.equal(formatRecordWhen('2026-12-24T00:15:30+05:00'), '24.12.2026, 00:15');
  assert.equal(formatRecordWhen('2026-01-02T09:05:00+05:00'), '02.01.2026, 09:05');
  assert.equal(formatRecordWhen('<b>нет даты</b>'), '&lt;b&gt;нет даты&lt;/b&gt;');
  assert.equal(formatRecordWhen(''), '');
});

test('previewText: схлопывает пробелы и обрезает с многоточием', () => {
  assert.equal(previewText('  Почта:  a@b.ru\n\n и c@d.com  '), 'Почта: a@b.ru и c@d.com');
  const cut = previewText('я'.repeat(50), 20);
  assert.equal(cut.length, 20);
  assert.equal(cut.endsWith('…'), true);
  assert.equal(previewText('', 20), '');
});

test('welcomeText: бренд, суть, пример и лимит подписи к фото', () => {
  const text = welcomeText();
  assert.match(text, /^<b>NovaSkill · sales brief<\/b>/);
  assert.match(text, /<b>Email — в таблицу\.<\/b>/);
  assert.match(text, /лист «Задача 2»/);
  assert.match(text, /один или несколько адресов/);
  assert.match(text, /<code>anna@example\.com, ivan@example\.com<\/code>/);
  assert.ok(text.length <= 1024, `длина ${text.length} > 1024`);
  assert.equal(EMOJI.test(text), false);
});

test('howItWorksText: секции, шаги, команды и лимит подписи', () => {
  const text = howItWorksText();
  assert.match(text, /^<b>Как это работает<\/b>/);
  assert.match(text, /<b>Что сохраняется<\/b>/);
  assert.match(text, /<b>Команды<\/b>/);
  assert.match(text, /1\. Пришлите email/);
  assert.match(text, /\/start/);
  assert.match(text, /\/help/);
  assert.match(text, /\/last/);
  assert.ok(text.length <= 1024, `длина ${text.length} > 1024`);
  assert.equal(EMOJI.test(text), false);
});

test('howItWorksText экранирует название листа', () => {
  assert.match(howItWorksText('<i>Лист</i> & Co'), /&lt;i&gt;Лист&lt;\/i&gt; &amp; Co/);
  assert.equal(howItWorksText('<i>Лист</i> & Co').includes('<i>Лист'), false);
});

test('confirmationText: один адрес и несколько — структура, №, склонения', () => {
  assert.equal(
    confirmationText(['a@b.ru'], 12, 'Задача 2', [12]),
    '<b>Записал: <code>a@b.ru</code></b>\nСтрока № 12.\n\nВ листе «Задача 2» теперь 12 записей.',
  );

  assert.equal(
    confirmationText(['a@b.ru', 'c@d.com'], 13, 'Задача 2', [12, 13]),
    [
      '<b>Записал 2 адреса</b>',
      '<code>a@b.ru</code> — № 12',
      '<code>c@d.com</code> — № 13',
      '',
      'В листе «Задача 2» теперь 13 записей.',
    ].join('\n'),
  );

  assert.match(confirmationText(['a@b.ru'], 1, 'Задача 2', [1]), /теперь 1 запись\./);
  assert.match(confirmationText(['a@b.ru', 'c@d.com'], 2), /теперь 2 записи\./);
  assert.match(confirmationText(['a@b.ru', 'c@d.com', 'e@f.io'], 5), /теперь 5 записей\./);
});

test('confirmationText: без номеров и с экранированием динамических значений', () => {
  const text = confirmationText(['weird<b>@x.ru'], 1);
  assert.equal(text.includes('weird<b>'), false);
  assert.match(text, /weird&lt;b&gt;@x\.ru/);
  assert.equal(text.includes('Строка №'), false);
  const withoutNumbers = confirmationText(['a@b.ru', 'c@d.com'], 2);
  assert.equal(withoutNumbers.includes('№'), false);
});

test('confirmationText: длинный список режется до 30 адресов', () => {
  const emails = Array.from({ length: 35 }, (_, index) => `u${index}@example.com`);
  const text = confirmationText(emails, 35);
  assert.match(text, /^<b>Записал 35 адресов<\/b>/);
  assert.match(text, /…и ещё 5/);
  assert.match(text, /u29@example\.com/);
  assert.equal(text.includes('u30@example.com'), false);
  assert.match(text, /теперь 35 записей\./);
  assert.ok(text.length < 4096);
});

test('lastText: пустой лист', () => {
  const text = lastText([], 0, 'Задача 2');
  assert.match(text, /^<b>Последние записи<\/b>/);
  assert.match(text, /пока нет записей/);
  assert.match(text, /«Задача 2»/);
  assert.equal(EMOJI.test(text), false);
});

test('lastText: записи, дата, счётчик и экранирование email, ника и текста', () => {
  const rows = [
    {
      number: 12,
      dateTime: '2026-12-24T00:15:30+05:00',
      email: 'a@b.ru',
      telegram: '@vasya',
      text: 'Почта <b>a@b.ru</b> & друзья',
    },
    {
      number: 11,
      dateTime: '2026-12-23T09:05:00+05:00',
      email: 'c@d.com',
      telegram: 'id:42',
      text: '',
    },
  ];
  const text = lastText(rows, 12, 'Задача 2');

  assert.match(text, /^<b>Последние записи<\/b>\nЛист «Задача 2» · всего 12 записей/);
  assert.match(text, /<b>№ 12<\/b> · 24\.12\.2026, 00:15 · <code>a@b\.ru<\/code> · @vasya/);
  assert.match(text, /<i>Почта &lt;b&gt;a@b\.ru&lt;\/b&gt; &amp; друзья<\/i>/);
  assert.equal(text.includes('<b>a@b.ru'), false);
  assert.match(text, /<b>№ 11<\/b> · 23\.12\.2026, 09:05 · <code>c@d\.com<\/code> · id:42/);
  assert.equal(text.includes('№ 11</b> · 23.12.2026, 09:05 · <code>c@d.com</code> · id:42\n<i>'), false);
});

test('lastText: злонамеренные значения из таблицы экранируются', () => {
  const text = lastText(
    [
      {
        number: 1,
        dateTime: '<i>bad</i>',
        email: '<script>@x.ru',
        telegram: '@<b>bad</b>',
        text: '<img src=x onerror=alert(1)>',
      },
    ],
    1,
  );
  assert.equal(text.includes('<script>'), false);
  assert.equal(text.includes('<img'), false);
  assert.equal(text.includes('@<b>'), false);
  assert.match(text, /&lt;script&gt;@x\.ru/);
  assert.match(text, /@&lt;b&gt;bad&lt;\/b&gt;/);
  assert.match(text, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(text, /&lt;i&gt;bad&lt;\/i&gt;/);
});

test('клавиатуры: состав, тексты, URL и допустимые callback_data', () => {
  const flat = Object.values(KEYBOARDS).flat(2);
  const byText = Object.fromEntries(flat.map((button) => [button.text, button]));

  for (const label of ['Как это работает', 'Последние записи', 'Открыть таблицу', 'О проекте', 'Обновить']) {
    assert.ok(byText[label], `нет кнопки «${label}»`);
  }

  assert.equal(byText['Как это работает'].callback_data, CALLBACK_DATA.HOW);
  assert.equal(byText['Последние записи'].callback_data, CALLBACK_DATA.LAST);
  assert.equal(byText['Обновить'].callback_data, CALLBACK_DATA.REFRESH);
  assert.equal(byText['Открыть таблицу'].url, SHEET_URL);
  assert.equal(byText['О проекте'].url, SITE_URL);

  assert.deepEqual(
    KEYBOARDS.welcome.map((row) => row.map((button) => button.text)),
    [
      ['Как это работает', 'Последние записи'],
      ['Открыть таблицу', 'О проекте'],
    ],
  );
  assert.deepEqual(
    KEYBOARDS.followup.map((row) => row.map((button) => button.text)),
    [['Последние записи', 'Открыть таблицу']],
  );
  assert.deepEqual(
    KEYBOARDS.last.map((row) => row.map((button) => button.text)),
    [['Обновить', 'Открыть таблицу']],
  );

  for (const button of flat) {
    if (button.callback_data !== undefined) {
      assert.ok(Buffer.byteLength(button.callback_data, 'utf8') <= 64);
      assert.equal(isKnownCallback(button.callback_data), true);
    }
    assert.equal(EMOJI.test(button.text), false);
  }
});

test('isKnownCallback', () => {
  assert.equal(isKnownCallback(CALLBACK_DATA.HOW), true);
  assert.equal(isKnownCallback(CALLBACK_DATA.LAST), true);
  assert.equal(isKnownCallback(CALLBACK_DATA.REFRESH), true);
  assert.equal(isKnownCallback('nope'), false);
  assert.equal(isKnownCallback(''), false);
  assert.equal(isKnownCallback(null), false);
});

test('тексты без эмодзи, без внутренних формулировок и с полезной подсказкой', () => {
  const copy = [
    welcomeText(),
    howItWorksText(),
    noEmailText(),
    storeErrorText(),
    confirmationText(['a@b.ru'], 1),
    lastText([], 0),
    UNKNOWN_CALLBACK_ANSWER,
  ].join('\n');
  assert.equal(EMOJI.test(copy), false);
  assert.equal(ARROWS.test(copy), false);
  assert.equal(/\uFE0F/.test(copy), false);
  for (const rows of Object.values(KEYBOARDS)) {
    for (const button of rows.flat()) assert.equal(ARROWS.test(button.text), false, `стрелка в кнопке «${button.text}»`);
  }
  assert.equal(/LENIVINS/i.test(copy), false);
  assert.equal(/тестово[еы][а-я]*\s+задани/i.test(copy), false);
  assert.match(noEmailText(), /Email в сообщении не нашёл/);
  assert.match(noEmailText(), /name@example\.com/);
  assert.match(storeErrorText(), /Не смог записать адреса/);
  assert.match(storeErrorText(), /через минуту/);
  assert.match(UNKNOWN_CALLBACK_ANSWER, /\/start/);
});

function assertWellFormedHtml(html) {
  const allowed = new Set(['b', 'i', 'code']);
  const stack = [];
  for (const match of html.matchAll(/<\/?([a-z]+)>/g)) {
    const tag = match[1];
    assert.ok(allowed.has(tag), `неожиданный тег <${tag}>`);
    if (match[0].startsWith('</')) {
      assert.equal(stack.pop(), tag, `закрыт не тот тег: ${tag}`);
    } else {
      stack.push(tag);
    }
  }
  assert.deepEqual(stack, [], 'незакрытые теги');
  const stripped = html.replace(/<\/?[a-z]+>/g, '');
  assert.equal(/[<>]/.test(stripped), false, 'сырые < или > остались в тексте');
}

test('HTML-разметка всех сообщений сбалансирована, сырых < > нет', () => {
  const samples = [
    welcomeText(),
    welcomeText('Лист <b>&</b>'),
    howItWorksText(),
    howItWorksText('Лист <b>&</b>'),
    noEmailText(),
    storeErrorText(),
    confirmationText(['a@b.ru'], 1, 'Задача 2', [1]),
    confirmationText(['a@b.ru', 'c@d.com'], 2, 'Задача 2', [1, 2]),
    confirmationText(['a<b>@x.ru'], 1),
    lastText([], 0),
    lastText(
      [
        {
          number: 1,
          dateTime: '2026-12-24T00:15:30+05:00',
          email: 'a<b>@x.ru',
          telegram: '@<i>x</i>',
          text: '<b>text</b> & <i>more</i>',
        },
      ],
      1,
    ),
  ];

  for (const html of samples) assertWellFormedHtml(html);
});
