# Telegram-бот «Задача 2» — email из сообщений в Google Таблицу

Бот слушает Telegram (long polling), находит в тексте сообщения все email и добавляет по строке на каждый в Google Таблицу — в лист **«Задача 2»**. Таблица и есть база: отдельной БД нет. Тот же файл, что и лист «Задание №1».

Планируемое имя бота — **@iloyou_novaskill_bot**. Его регистрирует владелец через @BotFather; в этом репозитории бот не создан и токен не хранится.

## Что умеет

- Любое текстовое сообщение (или подпись к медиа) с email: один адрес или несколько, внутри текста, через запятую, в `mailto:`. Регистр не важен, поддерживаются `+теги`, поддомены, кириллица. Повторы в одном сообщении не дублируются.
- На каждый email — строка в листе «Задача 2». Нет листа — хранилище создаст его и шапку.
- Ответ: `Записал: a@b.ru. В листе «Задача 2» теперь 12 записей.`
- Сообщение без email — короткая подсказка, а не ошибка.
- `/start`, `/help` — справка; `/last` — 5 последних записей.
- Записи идут через очередь: параллельные сообщения не получают одинаковый №. Временные сбои (5xx/сеть) повторяются до 4 раз с нарастающей паузой.

## Схема листа «Задача 2»

| Колонка | Заголовок | Значение |
| --- | --- | --- |
| A | `№` | целое, автоинкремент: максимум по колонке + 1 |
| B | `Дата и время` | ISO-8601 со смещением: `2026-12-24T00:15:30+05:00` (время сообщения, `TIMEZONE`) |
| C | `Email` | адрес в написании из сообщения |
| D | `Telegram` | `@username`, а если его нет — `id:<user_id>` |
| E | `Chat ID` | числом |
| F | `Message ID` | числом |
| G | `Исходный текст` | текст сообщения целиком |

Шапка — ровно эти 7 заголовков в A1:G1; бот проверяет её и перезаписывает при запуске/записи. Лист ищется по точному названию `GOOGLE_SHEET_NAME` (по умолчанию «Задача 2»); если его нет — создаётся.

## Режим 1 (основной): Google Apps Script

В таблице развёрнуто веб-приложение Apps Script, привязанное к ней: оно само пишет строки в «Задачу 2» (№ считает через `LockService`, шапку проверяет и создаёт лист). Сервисный аккаунт не нужен. Бот шлёт POST на адрес веб-приложения, поэтому в `bot/.env` нужны только две переменные:

- `GOOGLE_APPS_SCRIPT_URL` — адрес развёрнутого веб-приложения, заканчивается на `/exec`;
- `GOOGLE_APPS_SCRIPT_SECRET` — общий секрет из кода веб-приложения.

Как это устроено на сервере: таблица → Расширения → Apps Script → код с `doPost` (`action: append | state`, проверка `secret`) → «Развернуть → Веб-приложение», запуск от имени владельца, доступ **«Все, у кого есть ссылка»**. После изменения кода нужно переразвернуть и при необходимости обновить URL/секрет в `bot/.env`.

Протокол (для справки): `POST`, `content-type: text/plain;charset=utf-8`, тело `{secret, action}`.

- `append`: `entries: [{dateTime, email, telegram, chatId, messageId, text}]` → `{ok: true, total, numbers}`. № считает скрипт — бот его не передаёт.
- `state`: `limit` → `{ok: true, sheetExists, headerOk, total, lastRows}` (только чтение).
- ошибка → `{ok: false, error: 'forbidden' | 'busy' | ...}`. `forbidden` — неверный секрет, `busy` — сервер занят, повторять сразу не нужно.

Ответ приходит после 302 на `script.googleusercontent.com` — `fetch` идёт по редиректу сам (проверено живым запросом). `GET` на тот же URL отвечает `{ok: true, service: 'novaskill-telegram-sheet', time}` — быстрый health-check. Секрет в логи и тексты ошибок не попадает.

Проверить доступ без записи: `npm run check:sheets` (делает `state`: лист, шапка, всего записей, последние 5).

## Режим 2 (альтернатива): сервисный аккаунт

Используется, только если `GOOGLE_APPS_SCRIPT_URL` не задан. Нужен проект Google Cloud и сервисный аккаунт.

1. Google Cloud Console → нужный проект → **APIs & Services → Library** → **Google Sheets API** → **Enable**.
2. **IAM & Admin → Service Accounts** → **Create service account** → вкладка **Keys** → **Add key → Create new key → JSON** → сохранить файл, например в `bot/secrets/google-service-account.json` (каталог `secrets/` в `.gitignore`).
3. Открыть нужную таблицу → **Share** → добавить email сервисного аккаунта (`...@...iam.gserviceaccount.com`) с правами **Editor / Редактор**.
4. Из адресной строки таблицы `https://docs.google.com/spreadsheets/d/<ID>/edit` взять `<ID>` → в `GOOGLE_SPREADSHEET_ID`.
5. Указать ключ: `GOOGLE_SERVICE_ACCOUNT_FILE` (путь относительно `bot/`) или `GOOGLE_SERVICE_ACCOUNT_JSON` (JSON целиком одной строкой).
6. Лист «Задача 2» создавать вручную не нужно — бот сделает это сам при запуске. Проверить доступ без записи: `npm run check:sheets`.

В этом режиме бот сам создаёт лист, проверяет шапку, считает `№` и пишет значения как `RAW` (дата остаётся строкой ISO, числа — числами). Бот должен работать в одном экземпляре (очередь номеров — в процессе).

## Telegram: @BotFather

1. Открыть @BotFather → `/newbot` → имя (например, «iloyou · NovaSkill») → username `iloyou_novaskill_bot`.
2. Скопировать токен из ответа BotFather в `TELEGRAM_BOT_TOKEN` в `bot/.env`.
3. По желанию: `/setcommands` → `start - справка`, `help - справка`, `last - последние записи`.
4. Если бот работает в группе и не видит обычные сообщения — `/setprivacy` → выбрать бота → Disable (или пишите команды с упоминанием).

## Настройки: `bot/.env`

```bash
cd bot
cp .env.example .env
```

| Переменная | Когда нужна | Что это |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | всегда | токен от @BotFather |
| `GOOGLE_APPS_SCRIPT_URL` | режим Apps Script | адрес веб-приложения (…/exec) |
| `GOOGLE_APPS_SCRIPT_SECRET` | режим Apps Script | общий секрет из кода веб-приложения |
| `GOOGLE_SPREADSHEET_ID` | режим сервисного аккаунта | ID таблицы из ссылки |
| `GOOGLE_SERVICE_ACCOUNT_FILE` | одно из двух для сервисного аккаунта | путь к JSON-ключу (относительно `bot/`) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | одно из двух для сервисного аккаунта | тот же JSON одной строкой |
| `GOOGLE_SHEET_NAME` | нет | имя листа для сервисного аккаунта, по умолчанию `Задача 2` |
| `TIMEZONE` | нет | часовой пояс для даты, по умолчанию `Asia/Yekaterinburg` |
| `STORE` | нет | `local` — xlsx вместо Google; `appsscript` — явно Apps Script |
| `LOCAL_XLSX_FILE` | нет | путь локального xlsx, по умолчанию `bot/data/task2-demo.xlsx` |

Выбор хранилища: `STORE=local` → xlsx; иначе если задан `GOOGLE_APPS_SCRIPT_URL` → Apps Script; иначе → сервисный аккаунт. В режиме Apps Script `GOOGLE_SHEET_NAME` не используется: имя листа «Задача 2» зашито в коде веб-приложения (в ответах бота остаётся значение из `.env`, по умолчанию совпадает).

`bot/.env` читает встроенный мини-загрузчик (без зависимостей, уже заданные переменные окружения не перезаписывает). Подойдёт и штатный флаг Node: `node --env-file=.env src/index.js` из каталога `bot` (Node 22+, проверено на Node 26). Секреты (`.env`, `bot/secrets/`) в репозиторий не попадают: они в `bot/.gitignore`.

## Запуск и демо

```bash
cd bot
npm ci
npm start                # long polling; нужны токен и доступ к таблице
```

При старте бот проверяет хранилище и печатает `Бот @... запущен (long polling)`.

Демо без Telegram и Google — тот же обработчик, но с xlsx:

```bash
npm run demo -- "мария@example.com" "второй@example.com"
```

Каждый аргумент — текст отдельного сообщения. Файл `bot/data/task2-demo.xlsx` пересоздаётся, печатаются ответы бота, затем файл перечитывается и выводится число записей. Без аргументов — демо-сообщения по умолчанию (второе содержит два адреса). `STORE=local npm start` — тот же xlsx вместо Google, нужен только `TELEGRAM_BOT_TOKEN`.

```bash
npm test                 # node --test: 140 тестов (email, обработчик, xlsx, оба Google-хранилища, retry, демо)
npm run check:sheets     # только чтение: доступ, лист, шапка, последние 5 записей (appsscript или google)
```

## 24/7 на VPS

Long polling: достаточно **исходящего** HTTPS до `api.telegram.org` и `script.google.com` (или `sheets.googleapis.com` в режиме сервисного аккаунта), входящие порты не нужны. Запускать ровно один процесс на токен (два polling-клиента дают 409 Conflict). Подойдёт любой VPS с Node 22+.

PM2:

```bash
npm install -g pm2
cd /opt/novaskill-sales-brief/bot
pm2 start src/index.js --name novaskill-bot
pm2 save && pm2 startup
```

systemd (`/etc/systemd/system/novaskill-bot.service`):

```ini
[Unit]
Description=novaskill Telegram bot (Задача 2)
After=network-online.target

[Service]
WorkingDirectory=/opt/novaskill-sales-brief/bot
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now novaskill-bot
```

## Если что-то не работает

- **`forbidden` от Apps Script** — неверный `GOOGLE_APPS_SCRIPT_SECRET`; взять секрет из кода веб-приложения.
- **`busy` от Apps Script** — сервер занят (долгий `LockService`); бот не повторяет автоматически, отправьте сообщение ещё раз через несколько секунд.
- **«Apps Script вернул не JSON»** — веб-приложение закрыто (доступ должен быть «Все, у кого есть ссылка») или `GOOGLE_APPS_SCRIPT_URL` не заканчивается на `/exec` / ведёт не на то развёртывание.
- **`fetch failed` / `ENOTFOUND`** — нет связи с `script.google.com` или неверный URL.
- **`HTTP 5xx` от Apps Script** — бот повторит сам (до 4 попыток); если не вышло — ответит «Не смог записать адреса…».
- **`401 Unauthorized` при старте** — неверный `TELEGRAM_BOT_TOKEN`; взять актуальный у @BotFather (`/token`).
- **`403` / `The caller does not have permission`** (сервисный аккаунт) — таблица не расшарена на email сервисного аккаунта с правами редактора.
- **`invalid_grant` / `invalid_client`** (сервисный аккаунт) — проверьте системное время сервера и что JSON-ключ не перевыпущен.
- **`ENOENT` по ключу** (сервисный аккаунт) — неверный путь в `GOOGLE_SERVICE_ACCOUNT_FILE` (относительный путь считается от каталога `bot/`).
- **Лист не найден / пусто** — `npm run check:sheets`; для сервисного аккаунта проверьте `GOOGLE_SPREADSHEET_ID`, для Apps Script — что скрипт привязан к нужной таблице.
- **`409 Conflict`** — запущено два экземпляра бота с одним токеном; оставьте один.
- **Бот молчит в группе** — включён privacy mode: `/setprivacy` → Disable у @BotFather.
- **«Email в сообщении не нашёл»** — адрес должен быть настоящим: `name@example.com`; `foo@bar` без TLD не считается.
- **`STORE=local` не пишет в Google** — так и задумано: локальный режим пишет только xlsx; уберите `STORE=local`, чтобы вернуться к Apps Script или сервисному аккаунту.
