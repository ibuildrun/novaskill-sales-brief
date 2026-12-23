#!/usr/bin/env python3
"""Собирает локальную копию книги для сдачи: листы «Задание №1», «Задача 2», «Расчёты».
Запуск: python3 scripts/build-xlsx.py  (нужен openpyxl).
TIME_SPENT можно передать переменной окружения.
"""
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "deliverables", "NOVASKILL-sales-brief.xlsx")

INK = "14160F"
PAPER = "F7F5EE"
CARD = "FFFFFF"
LIME = "D9F65A"
LIME_SOFT = "ECF7BA"
MUTED = "5A5E52"
LINE = "D5D0C2"
ORANGE = "F26430"
BLUE = "2F4BD8"
SANS = "Arial"

PAGE = "https://iloyou.ibuildrun.ru"
CODE = "https://github.com/ibuildrun/novaskill-sales-brief"
BOT = "https://t.me/iloyou820_bot"
SHEET = "https://docs.google.com/spreadsheets/d/1ANsBMw6eBpSw-4CU2Puqb_T38Us7estESXGGpm_yFHg/edit"
TIME_SPENT = os.environ.get("TIME_SPENT", "—")

CONCLUSION = (
    "Да, переходить на собственный отдел продаж стоит: за лето поток тёплых контактов вырос на 91% "
    "(92 → 176 в день), а аутсорс отвечает в среднем через 8 ч 40 мин и только 6% клиентов получают ответ "
    "за 15 минут. Стартовать нужно не с 12 менеджеров, а с 7 в смене (10 в базовом штате 5/2, 12 с резервом), "
    "вечерней смены под 64% обращений и surge-пула на 2-дневные пики запусков. Переход — поэтапный: "
    "4–6 недель пилота на 4–5 менеджерах, затем масштабирование до 12 и вывод аутсорса после трёх месяцев "
    "стабильного SLA. Ключевая причина — не численность (9,2 в смене дают 64,4 ч против 48 нужных), "
    "а управляемость графика и скорость первого касания."
)

STEPS = [
    ("Переключатель периода", "«Июнь / Июль / Август» — меняются 4 KPI, дельты, инсайт и активный столбец графика; столбцы графика тоже кликабельны."),
    ("Переключатель воронки", "«Тёплые контакты ↔ Горячие заявки» — 100 → 64 → 18 → 7 и 100 → 82 → 61 → 43, итог, оплаты в день, ширины полос."),
    ("Слайдер «менеджеров в смене»", "1–35 + сценарии «Обычный день / Запуск / Пик»: нагрузка на человека, % нормы, статус дефицит / баланс / резерв, штат 5/2, ёмкость."),
    ("«Показать рекомендацию»", "Модальное окно: почему переходить и что сделать; закрывается Esc, крестиком, кликом по фону, ведёт к плану перехода."),
]

LS = Side(style="thin", color=LINE)
THIN = Border(left=LS, right=LS, top=LS, bottom=LS)


def fill(color):
    return PatternFill("solid", fgColor=color)


def style(ws, cell, *, bold=False, size=11, color=INK, bg=None, wrap=False, h=None, v="center",
          italic=False, underline=None):
    c = ws[cell] if isinstance(cell, str) else cell
    c.font = Font(name=SANS, bold=bold, size=size, color=color, italic=italic, underline=underline)
    c.alignment = Alignment(vertical=v, wrap_text=wrap, horizontal=h or "left")
    if bg:
        c.fill = fill(bg)
    return c


def band(ws, row, text, last_col=7, color=INK, text_color=LIME):
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=last_col)
    for c in range(1, last_col + 1):
        ws.cell(row=row, column=c).fill = fill(color)
    cell = ws.cell(row=row, column=1, value=text)
    style(ws, cell, bold=True, size=10.5, color=text_color, bg=color, wrap=False)
    ws.row_dimensions[row].height = 24
    return row + 1


def kv(ws, row, label, value, *, link=None, last_col=7, label_w=32, bold_val=False, size=11,
       value_color=INK, height=None, bg=None):
    a = ws.cell(row=row, column=1, value=label)
    style(ws, a, bold=True, size=10, color=MUTED, bg=bg or PAPER, wrap=True)
    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=last_col)
    b = ws.cell(row=row, column=2, value=value)
    style(ws, b, bold=bold_val, size=size, color=value_color, bg=bg or PAPER, wrap=True)
    for c in range(2, last_col + 1):
        ws.cell(row=row, column=c).fill = fill(bg or PAPER)
    if link:
        b.hyperlink = link
        b.font = Font(name=SANS, size=size, color=BLUE, underline="single")
    if height:
        ws.row_dimensions[row].height = height
    return row + 1


def table_header(ws, row, headers, widths, *, bg=INK, color=LIME):
    """headers — список (text, span)."""
    col = 1
    for text, span in headers:
        if span > 1:
            ws.merge_cells(start_row=row, start_column=col, end_row=row, end_column=col + span - 1)
        cell = ws.cell(row=row, column=col, value=text)
        style(ws, cell, bold=True, size=10, color=color, bg=bg, wrap=True)
        for c in range(col, col + span):
            ws.cell(row=row, column=c).fill = fill(bg)
            ws.cell(row=row, column=c).border = THIN
        col += span
    ws.row_dimensions[row].height = 24
    return row + 1


def table_row(ws, row, cells, spans, *, bg=CARD, bold_cols=None, colors=None, heights=None):
    bold_cols = bold_cols or set()
    colors = colors or {}
    col = 1
    for i, ((text, span), bgc) in enumerate(zip(cells, [bg] * len(cells))):
        if span > 1:
            ws.merge_cells(start_row=row, start_column=col, end_row=row, end_column=col + span - 1)
        cell = ws.cell(row=row, column=col, value=text)
        style(ws, cell, bold=i in bold_cols, size=11, color=colors.get(i, INK), bg=bg, wrap=True)
        for c in range(col, col + span):
            ws.cell(row=row, column=c).fill = fill(bg)
            ws.cell(row=row, column=c).border = THIN
        col += span
    if heights:
        ws.row_dimensions[row].height = heights
    return row + 1


# ============================================================================
wb = Workbook()
ws = wb.active
ws.title = "Задание №1"
ws.sheet_properties.tabColor = "9BCB2F"
ws.sheet_view.showGridLines = False

widths = {"A": 30, "B": 30, "C": 22, "D": 32, "E": 16, "F": 16, "G": 30}
for col, w in widths.items():
    ws.column_dimensions[col].width = w

# --- Title -------------------------------------------------------------------
ws.merge_cells("A1:G1")
ws["A1"] = "NOVASKILL  ·  SALES BRIEF  ·  РЕШЕНИЕ О СОБСТВЕННОМ ОТДЕЛЕ ПРОДАЖ"
style(ws, "A1", bold=True, size=10, color=LIME, bg=INK)
for c in range(1, 8):
    ws.cell(row=1, column=c).fill = fill(INK)
ws.row_dimensions[1].height = 24

ws.merge_cells("A2:G2")
ws["A2"] = "Задание №1 — интерактивный лендинг-отчёт «Свой отдел продаж»"
style(ws, "A2", bold=True, size=22, color=INK, bg=PAPER)
ws.row_dimensions[2].height = 38

ws.merge_cells("A3:G3")
ws["A3"] = "NovaSkill · июнь — август 2026 · демо-данные · страница, код, бот и эта таблица — по ссылкам ниже"
style(ws, "A3", size=10, color=MUTED, bg=PAPER)
ws.row_dimensions[3].height = 20

row = 5
row = band(ws, row, "1 · ССЫЛКИ И ДЕМО")
row = kv(ws, row, "Опубликованная страница", PAGE, link=PAGE, size=12, bold_val=True)
row = kv(ws, row, "Исходный код", CODE, link=CODE)
row = kv(ws, row, "Telegram-бот (Задача 2)", "https://t.me/iloyou820_bot — пришлите любой email, строка появится в листе «Задача 2»", link=BOT)
row = kv(ws, row, "Google Таблица", SHEET, link=SHEET)
row += 1

# --- Conclusion --------------------------------------------------------------
row = band(ws, row, "2 · КРАТКИЙ ВЫВОД (2–4 ПРЕДЛОЖЕНИЯ)")
ws.merge_cells(start_row=row, start_column=1, end_row=row + 4, end_column=7)
cell = ws.cell(row=row, column=1, value=CONCLUSION)
style(ws, cell, size=13, color=INK, bg=CARD, wrap=True, v="top")
for r in range(row, row + 5):
    for c in range(1, 8):
        ws.cell(row=r, column=c).fill = fill(CARD)
        ws.cell(row=r, column=c).border = THIN
    ws.row_dimensions[r].height = 30
row += 6

# --- Calculation answers ------------------------------------------------------
row = band(ws, row, "3 · РАСЧЁТ ШТАТА — КЛЮЧЕВЫЕ ОТВЕТЫ")
row = table_header(ws, row, [("Показатель", 1), ("Расчёт", 2), ("Ответ", 2), ("Комментарий", 2)], widths)
answers = [
    ("Расчётная потребность", "48 ч ÷ 7 ч = 6,86 → округляем вверх", "7 менеджеров в смене", "Столько нужно, чтобы закрыть обычный день без очереди."),
    ("Базовый штат при 5/2", "48 × 7 ÷ (7 × 5) = 9,6 → 10", "10 человек", "Отдел работает 7 дней в неделю; один сотрудник на 5/2 даёт 5 смен."),
    ("Штат с резервом", "10 × 1,2 = 12 · резерв 20%", "12 человек", "Резерв 20% — допущение проекта (в брифе его нет): при 10% — 11, при 25% — 13."),
    ("День запуска · 420 контактов", "48 × (420 ÷ 194) = 104 ч → 15 в смене", "15 в смене · 21 в штате 5/2", "+11 к базовым десяти. Пик длится 2 дня → surge-пул, не постоянный штат."),
    ("Пиковый день · 690 контактов", "48 × (690 ÷ 194) = 171 ч → 25 в смене", "25 в смене · 35 в штате 5/2", "+25 к базовым десяти. Закрывается surge-пулом на 2 дня."),
    ("Пик горячих · 86 заявок", "86 ÷ 18 = ×4,8 к августу", "Отдельная приоритетная очередь", "В такие дни — дежурная смена и приоритет горячих заявок (SLA 15 минут)."),
    ("Справочно · график 6/1", "48 × 7 ÷ (7 × 6) = 8; ×1,2 → 10", "8 базовых · 10 с резервом", "Сотрудник работает 6 смен в неделю (из брифа). В расчёте выше — более консервативный 5/2."),
    ("Ёмкость аутсорса · норма", "9,2 × 7 = 64,4 ч; 48 ÷ 64,4 = 75%", "64,4 ч/день · загрузка 75%", "Запас +16,4 ч в день."),
    ("Ёмкость аутсорса · факт", "9,2 × 6,2 = 57 ч; 48 ÷ 57 = 84%", "57 ч/день · загрузка 84%", "Запас +9 ч в день. Люди есть — узкое место в графике."),
    ("Вечернее окно", "176 × 64% = 113; 113 ÷ 4 = 28 в час", "113 тёплых контактов в день · 28 в час", "Окно 18:30–22:30. Это ≈4× среднесуточной нагрузки."),
    ("Оплаты в день · август", "176 × 7% = 12,3; 18 × 43% = 7,7", "≈20 оплат в день", "Тёплые — 12,3; горячие — 7,7. Горячие конвертят ×6,1 лучше."),
]
for i, rowv in enumerate(answers):
    bg = CARD if i % 2 == 0 else PAPER
    row = table_row(ws, row, [(t, s) for t, s in zip(rowv, [1, 2, 2, 2])], None, bg=bg,
                    bold_cols={2}, colors={2: INK}, heights=30)
ROW_ANSWERS_END = row - 1
row += 1

# --- What is implemented -----------------------------------------------------
row = band(ws, row, "4 · ЧТО РЕАЛИЗОВАНО В ЛЕНДИНГЕ")
impl = [
    ("Блоки", "7 блоков: Hero-решение → 01 Поток → 02 Воронка → 03 Скорость → 04 Штат → 05 Решение → 06 Методика (в рамках «5–7» из брифа)."),
    ("Обязательные интерактивы", "4 из 4: переключатель периода · переключатель воронки · слайдер «менеджеров в смене» со статусами дефицит / баланс / резерв · кнопка «Показать рекомендацию» → модальное окно."),
    ("Дополнительно", "Кликабельные столбцы графика, кнопки ±, сценарии «Обычный день / Запуск / Пик», пауза бегущей строки, мобильная навигация."),
    ("Адаптив", "360 · 768 · 1024 · 1440 px; без горизонтального скролла; на мобильном — прокручиваемая навигация и мобильная раскладка графика/воронки/калькулятора."),
    ("Стек", "Vanilla HTML / CSS / JS, 0 зависимостей, без трекеров и CDN. Шрифты Onest, Unbounded, JetBrains Mono — локальные woff2 (OFL)."),
    ("Доступность", "Семантика, aria-pressed / aria-valuetext / aria-live, <dialog>, focus-visible, prefers-reduced-motion, контраст WCAG AA, пауза движения."),
    ("Проверка", "140 unit-тестов бота · 146 проверок данных · 16 e2e (1440 и 360) · независимый дизайн-критик и аудит корректности."),
]
for label, val in impl:
    ws.cell(row=row, column=1, value=label)
    style(ws, ws.cell(row=row, column=1), bold=True, size=10, color=MUTED, bg=PAPER, wrap=True)
    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=7)
    c = ws.cell(row=row, column=2, value=val)
    style(ws, c, size=11, color=INK, bg=PAPER, wrap=True)
    for cc in range(2, 8):
        ws.cell(row=row, column=cc).fill = fill(PAPER)
    ws.row_dimensions[row].height = 30 if len(val) > 110 else 22
    row += 1
row += 1

# --- Time & tools ------------------------------------------------------------
row = band(ws, row, "5 · ФАКТИЧЕСКОЕ ВРЕМЯ РАБОТЫ")
row = kv(ws, row, "Время", TIME_SPENT, size=13, bold_val=True, height=26)
row += 1

row = band(ws, row, "6 · ИСПОЛЬЗОВАННЫЕ AI-ИНСТРУМЕНТЫ И КОНСТРУКТОРЫ")
tools = [
    "DeepSeek Harness + DeepSeek-V4.1-Flash — агентное ядро: дизайн-концепция, вёрстка, тексты, расчёты, код, проверки; независимые субагенты-критики (дизайн и аудит данных).",
    "Playwright + Chrome — e2e-проверка интерактивов на 1440 и 360, скриншоты, визуальный аудит (включая axe-core).",
    "Node.js 26 (node:test) — 140 unit-тестов Telegram-бота; Python 3 + openpyxl — локальная копия книги Excel.",
    "Google Apps Script + Google Sheets — приём email в лист «Задача 2» (таблица как база данных).",
    "macOS say (озвучка) + ffmpeg (монтаж) — скринкасты существующих проектов для анкеты.",
    "No-code конструкторы не использовались; внешние источники и маркетинговые исследования — нет (по условию брифа).",
]
for t in tools:
    ws.cell(row=row, column=1, value="•")
    style(ws, ws.cell(row=row, column=1), size=11, color=LIME, bg=INK, h="center")
    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=7)
    c = ws.cell(row=row, column=2, value=t)
    style(ws, c, size=11, color=INK, bg=PAPER, wrap=True)
    for cc in range(2, 8):
        ws.cell(row=row, column=cc).fill = fill(PAPER)
    ws.row_dimensions[row].height = 30
    row += 1
row += 1

# --- Next steps --------------------------------------------------------------
row = band(ws, row, "7 · ЧТО БЫ ДОБАВИЛИ СЛЕДУЮЩИМ ШАГОМ")
nexts = [
    "Финансовую модель: ФОТ, комиссию аутсорса, стоимость найма и обучения → порог окупаемости. В брифе этих данных нет — расчёт операционный, не P&L.",
    "Пилот с A/B-метрикой: SLA 15 минут, конверсия в полную оплату, загрузка менеджера.",
    "Живой дашборд с CRM и телефонией: алерты по медиане первого касания и SLA.",
    "Сценарную модель под анонсы запусков и автоматический расчёт surge-пула.",
]
for i, t in enumerate(nexts, 1):
    ws.cell(row=row, column=1, value=f"{i}.")
    style(ws, ws.cell(row=row, column=1), size=11, color=LIME, bg=INK, h="center")
    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=7)
    c = ws.cell(row=row, column=2, value=t)
    style(ws, c, size=11, color=INK, bg=PAPER, wrap=True)
    for cc in range(2, 8):
        ws.cell(row=row, column=cc).fill = fill(PAPER)
    ws.row_dimensions[row].height = 26
    row += 1
row += 1

# --- How to verify -----------------------------------------------------------
row = band(ws, row, "8 · КАК ПРОВЕРИТЬ ЗА 60 СЕКУНД")
for i, (title, desc) in enumerate(STEPS, 1):
    ws.cell(row=row, column=1, value=f"{i}. {title}")
    style(ws, ws.cell(row=row, column=1), bold=True, size=10.5, color=INK, bg=LIME_SOFT, wrap=True)
    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=7)
    c = ws.cell(row=row, column=2, value=desc)
    style(ws, c, size=11, color=INK, bg=PAPER, wrap=True)
    for cc in range(1, 8):
        ws.cell(row=row, column=cc).border = THIN
    ws.row_dimensions[row].height = 28
    row += 1
ws.cell(row=row, column=1, value="5. Бот")
style(ws, ws.cell(row=row, column=1), bold=True, size=10.5, color=INK, bg=LIME_SOFT, wrap=True)
ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=7)
style(ws, ws.cell(row=row, column=2, value="Написать @iloyou820_bot любой email → строка появится на листе «Задача 2» этой книги; /last покажет последние 5 записей."), size=11, wrap=True)
for cc in range(1, 8):
    ws.cell(row=row, column=cc).border = THIN
row += 2

# --- Repo map ----------------------------------------------------------------
row = band(ws, row, "9 · ЧТО ГДЕ ЛЕЖИТ")
repo = [
    ("landing/", "Статический лендинг: index.html, styles.css, app.js, assets/fonts."),
    ("bot/", "Telegram-бот (grammy + Apps Script store / Google Sheets API / локальный xlsx), 140 тестов, docs/bot.md."),
    ("scripts/", "check-data.mjs — 146 проверок данных и требований; e2e.mjs — 16 браузерных сценариев; build-xlsx.py — эта книга."),
    ("docs/", "brief.md — исходные данные; solution.md — вывод и расчёт; bot.md; deploy.md — CI/CD; submission.md; screenshots/."),
    (".github/workflows/ci.yml", "CI: тесты на каждый PR/push; деплой лендинга и бота на хостинг по SSH при push в main."),
]
for label, val in repo:
    row = kv(ws, row, label, val, size=10.5, height=22)
row += 1

ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=7)
style(ws, ws.cell(row=row, column=1, value="Демо-данные. Внешние источники не использовались. Скриншоты — docs/screenshots."), size=9.5, color=MUTED)
ws.freeze_panes = "A4"
ws.page_setup.orientation = "landscape"
ws.page_setup.fitToWidth = 1
ws.page_setup.fitToHeight = 0
ws.sheet_properties.pageSetUpPr.fitToPage = True

# ============================================================================
# Sheet «Расчёты»
rs = wb.create_sheet("Расчёты")
rs.sheet_properties.tabColor = "B8B5A5"
rs.sheet_view.showGridLines = False
for col, w in {"A": 32, "B": 18, "C": 18, "D": 18, "E": 20, "F": 20, "G": 20, "H": 20}.items():
    rs.column_dimensions[col].width = w

rs.merge_cells("A1:H1")
rs["A1"] = "ПРИЛОЖЕНИЕ · ИСХОДНЫЕ ДАННЫЕ И РАСЧЁТЫ"
style(rs, "A1", bold=True, size=10, color=LIME, bg=INK)
for c in range(1, 9):
    rs.cell(row=1, column=c).fill = fill(INK)
rs.row_dimensions[1].height = 24

rs.merge_cells("A2:H2")
rs["A2"] = "Все числа — из брифа. Формулы открыты; людей округляем вверх. Округления: проценты — до целых / одного знака."
style(rs, "A2", size=10, color=MUTED)
rs.row_dimensions[2].height = 20
rr = 4


def rband(text):
    global rr
    rr = band(rs, rr, text, last_col=8)
    return rr


def rrow(vals, *, bold=False, bg=None, fmt=None):
    global rr
    for i, v in enumerate(vals, 1):
        c = rs.cell(row=rr, column=i, value=v)
        style(rs, c, size=10.5, bold=bold, bg=bg or (CARD if rr % 2 else PAPER), wrap=True)
    if bg:
        for i in range(1, 9):
            rs.cell(row=rr, column=i).fill = fill(bg)
    rr += 1


rband("1 · ПОТОК КОНТАКТОВ В ДЕНЬ")
rrow(["Месяц", "Тёплые", "Горячие", "Всего", "Тёплых на 1 горячую", "Рост тёплых, %", "Рост горячих, %", "Рост всего, %"], bold=True, bg=INK)
for vals in [
    ["Июнь", 92, 9, 101, "10,2", "—", "—", "—"],
    ["Июль", 127, 14, 141, "9,1", 38.0, 55.6, 39.6],
    ["Август", 176, 18, 194, "9,8", 38.6, 28.6, 37.6],
]:
    rrow(vals, bg=CARD)
rr += 1

rband("2 · ВОРОНКА (ИЗ 100 КОНТАКТОВ)")
rrow(["Этап", "Тёплые, из 100", "Горячие, из 100", "Доля от предыдущего · тёплые", "Доля от предыдущего · горячие", "", "", ""], bold=True, bg=INK)
for vals in [
    ["Вход", 100, 100, "—", "—"],
    ["Начали диалог", 64, 82, "64%", "82%"],
    ["Оформили заказ или внесли деньги", 18, 61, "28%", "74%"],
    ["Полностью оплатили за 14 дней", 7, 43, "39%", "70%"],
]:
    rrow(vals + ["", "", ""], bg=CARD)
rrow(["Оплаты в день · август", "12,3 (176 × 7%)", "7,7 (18 × 43%)", "≈20 оплат в день", "", "", "", ""], bg=LIME_SOFT, bold=True)
rr += 1

rband("3 · АУТСОРС И СКОРОСТЬ")
rrow(["Показатель", "Значение", "Показатель", "Значение", "", "", "", ""], bold=True, bg=INK)
for a, b, c, d in [
    ["Менеджеров в штате", 12, "Менеджеров в смене (среднее)", 9.2],
    ["Попыток звонка на менеджера в день", 96, "Сообщений на менеджера в день", 118],
    ["Телефон (с гудками), мин/день", 128, "Зафиксированная активность, ч/день", 6.2],
    ["Медиана первого касания", "8 ч 40 мин", "Ответ за 15 минут", "6%"],
    ["Ответ за 3 рабочих часа", "34%", "Сначала только автоматика", "65%"],
]:
    rrow([a, b, c, d, "", "", "", ""], bg=CARD)
rr += 1

rband("4 · ПИКИ И ВРЕМЯ")
rrow(["Показатель", "Значение", "Комментарий", "", "", "", "", ""], bold=True, bg=INK)
for a, b, c in [
    ["Вечернее окно", "64%", "18:30–22:30"],
    ["Дней в неделю", 7, "отдел работает без выходных"],
    ["Длительность пика", "2 дня", "обычно длится пиковая нагрузка запуска"],
    ["Дни живого запуска", 420, "новых контактов в среднем"],
    ["Максимальный пик", 690, "новых контактов в день"],
    ["Пик горячих", 86, "заявок в день (×4,8 к августу)"],
]:
    rrow([a, b, c, "", "", "", "", ""], bg=CARD)
rr += 1

rband("5 · ДОПУЩЕНИЯ РАСЧЁТА (ИЗ БРИФА + НАШЕ)")
for a, b, c in [
    ["Полезная работа потока", "48 ч/день", "из брифа"],
    ["Полезная смена менеджера", "7 ч", "из брифа"],
    ["Режим отдела", "7 дней в неделю", "из брифа"],
    ["Смен в неделю у сотрудника", "6", "из брифа"],
    ["Резерв на отпуска/болезни", "20%", "НАШЕ допущение (в брифе нет): 10% → 11 чел., 25% → 13 чел."],
]:
    rrow([a, b, c, "", "", "", "", ""], bg=CARD)
rr += 1

rband("6 · ПРОИЗВОДНЫЕ РАСЧЁТЫ")
rrow(["Показатель", "Формула", "Значение", "Комментарий", "", "", "", ""], bold=True, bg=INK)
for a, b, c, d in [
    ["Потребность в смене", "48 ÷ 7", "6,86 → 7", "округление вверх"],
    ["Базовый штат 5/2", "48 × 7 ÷ (7 × 5)", "9,6 → 10", "7 дней без выходных"],
    ["Штат с резервом", "10 × 1,2", "12", "резерв 20% — допущение"],
    ["График 6/1", "48 × 7 ÷ (7 × 6)", "8 → 10 с резервом", "6 смен в неделю"],
    ["Ёмкость аутсорса · норма", "9,2 × 7", "64,4 ч", "загрузка 48 ÷ 64,4 = 75%"],
    ["Ёмкость аутсорса · факт", "9,2 × 6,2", "57,0 ч", "загрузка 48 ÷ 57 = 84%"],
    ["Запас ёмкости", "64,4 − 48 / 57 − 48", "+16,4 ч / +9 ч", "люди есть — узкое место в графике"],
    ["Вечернее окно · контакты", "176 × 64%", "113 тёплых", "в день"],
    ["Вечернее окно · в час", "113 ÷ 4", "28,2", "≈4× среднесуточной нагрузки"],
    ["Оплаты · тёплые", "176 × 7%", "12,3", "в день, август"],
    ["Оплаты · горячие", "18 × 43%", "7,7", "в день, август"],
    ["Горячие vs тёплые", "43 ÷ 7", "×6,1", "конверсия в полную оплату"],
    ["День запуска", "48 × 420 ÷ 194", "104 ч → 15 в смене → 21 в 5/2", "+11 к базе; surge-пул"],
    ["Пиковый день", "48 × 690 ÷ 194", "171 ч → 25 в смене → 35 в 5/2", "+25 к базе; surge-пул"],
    ["Пик горячих", "86 ÷ 18", "×4,8", "к августу"],
    ["Рост за лето · тёплые", "176 ÷ 92 − 1", "+91,3%", "92 → 176 в день"],
    ["Рост августа · тёплые", "176 ÷ 127 − 1", "+38,6%", "июль → август"],
    ["Тёплых на 1 горячую · август", "176 ÷ 18", "9,8", "из брифа"],
    ["Прогноз октября (иллюстрация)", "176 × 1,38²", "≈335 тёплых", "если темп +38% в месяц сохранится"],
]:
    rrow([a, b, c, d, "", "", "", ""], bg=CARD)
rr += 1

rband("7 · СТАТУСЫ КАЛЬКУЛЯТОРА (СЛАЙДЕР «МЕНЕДЖЕРОВ В СМЕНЕ»)")
for a, b in [
    ["Дефицит", "> 7 ч на менеджера в день (загрузка > 100% нормы)"],
    ["Баланс", "5,6–7 ч на менеджера в день (80–100% нормы)"],
    ["Резерв", "< 5,6 ч на менеджера в день (< 80% нормы)"],
]:
    rs.cell(row=rr, column=1, value=a)
    style(rs, rs.cell(row=rr, column=1), bold=True, size=10.5, bg=CARD)
    rs.merge_cells(start_row=rr, start_column=2, end_row=rr, end_column=8)
    style(rs, rs.cell(row=rr, column=2, value=b), size=10.5, bg=CARD)
    rr += 1
rr += 1

rband("8 · ОГРАНИЧЕНИЯ")
for t in [
    "Не учитывали ФОТ, комиссию аутсорса, стоимость найма и обучения — это операционный расчёт, не P&L.",
    "Пики масштабируются пропорционально числу контактов от августовской базы 194 контакта = 48 ч. Если считать только по тёплым — 17 и 27 в смене; вывод тот же.",
    "6,2 ч активности — зафиксированное время в CRM; 128 мин телефона идут с гудками и входят в активность.",
    "Демо-данные; внешние источники не использовались.",
]:
    rs.merge_cells(start_row=rr, start_column=1, end_row=rr, end_column=8)
    style(rs, rs.cell(row=rr, column=1, value="• " + t), size=10.5, bg=PAPER, wrap=True)
    rr += 1

# ============================================================================
# Sheet «Задача 2» — база email (та же схема, что у бота)
zs = wb.create_sheet("Задача 2")
zs.sheet_properties.tabColor = "F26430"
zs.sheet_view.showGridLines = False
for col, w in {"A": 6, "B": 27, "C": 30, "D": 18, "E": 12, "F": 13, "G": 46, "I": 30, "J": 12}.items():
    zs.column_dimensions[col].width = w

HEADER = ["№", "Дата и время", "Email", "Telegram", "Chat ID", "Message ID", "Исходный текст"]
for i, h in enumerate(HEADER, 1):
    c = zs.cell(row=1, column=i, value=h)
    style(zs, c, bold=True, size=11, color=LIME, bg=INK, wrap=True)
zs.row_dimensions[1].height = 30

DEMO_ROWS = [
    [1, "2026-12-24T00:22:08+05:00", "мария@example.com", "@demo_user", 100001, 100, "мария@example.com"],
    [2, "2026-12-24T00:22:08+05:00", "второй@example.com", "@demo_user", 100001, 101, "второй@example.com"],
]
for r_i, values in enumerate(DEMO_ROWS, 2):
    for c_i, v in enumerate(values, 1):
        cell = zs.cell(row=r_i, column=c_i, value=v)
        style(zs, cell, size=11, bg=CARD)
        cell.border = THIN
    zs.row_dimensions[r_i].height = 20

zs["I1"] = "Живая база email · бот @iloyou820_bot"
style(zs, "I1", bold=True, size=10, color=MUTED, wrap=True)
zs["I2"] = "Каждое сообщение с email добавляет строку сюда. Можно несколько адресов в одном сообщении."
style(zs, "I2", size=10, color=MUTED, wrap=True)
zs["I4"] = "Записей:"
style(zs, "I4", bold=True, size=10, color=MUTED)
zs["J4"] = "=COUNTA(C2:C)"
style(zs, "J4", bold=True, size=12, color=INK, bg=LIME_SOFT, h="center")
zs.freeze_panes = "A2"
zs.auto_filter.ref = "A1:G3"

wb.properties.title = "NovaSkill · Sales Brief — Задание №1 и Задача 2"
wb.properties.creator = "NovaSkill test assignment"
wb.properties.description = "NovaSkill · интерактивный отчёт и база email Telegram-бота. Демо-данные."

os.makedirs(os.path.dirname(OUT), exist_ok=True)
wb.save(OUT)
print("saved", OUT)
