# Деплой и CI/CD

## Что где живёт

| Часть | Где | Как обновляется |
| --- | --- | --- |
| Лендинг | https://iloyou.ibuildrun.ru (REG.RU shared hosting, Apache, Let's Encrypt) | GitHub Actions — rsync по SSH |
| Бот | тот же хостинг, private-каталог вне webroot, Node 24, PM2 (long polling) | GitHub Actions — rsync + `npm ci --omit=dev` + PM2 |
| Данные бота | Google Таблица (ссылка в README) — лист «Задача 2» | Google Apps Script Web App (`append` / `state`) |
| Секреты | GitHub Actions — Secrets (repo level) | `gh secret set …`, в репозитории отсутствуют |

Публичные ссылки намеренно указаны в README; IP, логин хостинга, SSH-ключи, токен бота,
URL и секрет Apps Script — **не хранятся в репозитории**. Проверка утечек — `scripts/check-data.mjs`
(регулярка на токен/хост/секрет) и `git grep` перед push.

## GitHub Actions

Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

**Job `test`** (push в PR, push в main, manual):

1. `npm ci` (Playwright) + `npm --prefix bot ci`.
2. `npm --prefix bot test` — 184 unit-теста (node:test).
3. `npm run test:data` — 146 проверок: цифры, формулы, обязательные интерактивы, копирайт, отсутствие секретов.
4. `npx playwright install --with-deps chromium` — `npm run test:e2e` — 16 сценариев на 1440 и 360.

**Job `deploy`** (только push в `main`, после зелёного `test`):

1. SSH-ключ из секрета — `~/.ssh/deploy_key`, `ssh-keyscan`.
2. `rsync -az --delete landing/ $LANDING_PATH/` + `chmod`.
3. `rsync -az --delete` исходников бота в `$BOT_PATH` (исключая `node_modules`, `.env`, `data`, `test`).
4. `.env` собирается из секретов (`TELEGRAM_BOT_TOKEN`, `GOOGLE_APPS_SCRIPT_URL`, `GOOGLE_APPS_SCRIPT_SECRET`).
5. `npm ci --omit=dev` — `pm2 startOrReload ecosystem.config.cjs --only novaskill-bot --update-env` — `pm2 save`.
6. Smoke: `node src/check-sheets.js` (читает состояние листа «Задача 2»), `curl` лендинга и проверка `NovaSkill`.

Откат: `git revert <commit>` — push в `main` — workflow передеплоит. Либо `workflow_dispatch` на нужном коммите.

## Секреты GitHub (repo — Settings — Secrets and variables — Actions)

| Secret | Что это |
| --- | --- |
| `SSH_HOST` | адрес хостинга |
| `SSH_USER` | пользователь хостинга |
| `SSH_PRIVATE_KEY` | отдельный ed25519 deploy-ключ (публичная часть в `~/.ssh/authorized_keys` хостинга) |
| `LANDING_PATH` | webroot сайта `iloyou.ibuildrun.ru` |
| `BOT_PATH` | каталог бота вне webroot |
| `TELEGRAM_BOT_TOKEN` | токен бота (BotFather) |
| `GOOGLE_APPS_SCRIPT_URL` | URL веб-приложения Apps Script (`…/exec`) |
| `GOOGLE_APPS_SCRIPT_SECRET` | общий секрет из кода Apps Script |

Значения этих секретов в репозиторий не попадают. Само приложение на сервере читает `.env`
в каталоге бота (создан workflow, `chmod 600`).

## Первичная настройка (что уже сделано)

1. **Сайт**: в ispmanager создан поддомен `iloyou.ibuildrun.ru` — `/www/iloyou.ibuildrun.ru`;
   DNS A-запись `iloyou` — IP хостинга; SSL Let's Encrypt выпущен на `iloyou.ibuildrun.ru` и `www.iloyou.ibuildrun.ru`.
   На хостинге включён PHP 8.4 (FastCGI/Apache), но лендинг статический и PHP не использует.
2. **Бот**: каталог `BOT_PATH` (вне webroot), `.env`, `npm ci --omit=dev`, PM2:
   `pm2 startOrReload ecosystem.config.cjs --only novaskill-bot` — `pm2 save`.
   Для перезапуска после ребута хостинга добавлена строка `@reboot … pm2 resurrect` в crontab пользователя
   и сохранён `pm2 save` (dump).
3. **Google**: создана таблица, в неё импортированы листы «Задание №1» и «Задача 2»; в таблице
   есть связанный проект Apps Script, развёрнутый как Web App (Execute as: me; Access: anyone).
   Шаблон кода без секрета — [`docs/apps-script.gs`](apps-script.gs), протокол и схема — в [`docs/bot.md`](bot.md).
   Сам секрет и URL живут в GitHub Secrets и в `.env` на сервере, не в репозитории.
4. **Бот-профиль**: `setMyName` — «NovaSkill · Sales Brief», короткое описание и описание, команды `/start`, `/help`, `/last`,
   аватар `deliverables/bot-avatar.png` (метод `setMyProfilePhoto`).
5. **CI/CD**: workflow закоммичен, секреты добавлены в repo; push в `main` деплоит всё сам.

## Локально

```bash
npm install
npm run serve        # http://127.0.0.1:4173
npm run test:e2e     # локально используется системный Chrome (или CHROME_PATH=...)
```

Для e2e на другой машине: `npx playwright install chromium`.
Если Chrome не в `/Applications/Google Chrome.app`, задайте `CHROME_PATH`.

## Замечания по безопасности

- У бота нет доступа к приватным данным: он пишет только в лист «Задача 2» через заранее
  развёрнутый Apps Script; секрет проверяется на стороне скрипта.
- Ссылка на веб-приложение Apps Script и секрет не публикуются: без секрета `doPost` отвечает
  `forbidden`. `doGet` отдаёт только health-check.
- Ссылка на Google Таблицу — view-only для всех, у кого есть ссылка (редактирование не нужно).
- API-токен Telegram не хранится в браузере или лендинге — только в GitHub Secrets и `.env` на сервере.
