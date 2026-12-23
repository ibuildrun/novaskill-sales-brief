#!/usr/bin/env node
// E2E-проверка лендинга: обязательные интерактивы, доступность, адаптив.
// Запуск: npm run test:e2e  (нужен Playwright + Chromium; локально можно CHROME_PATH=...).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.E2E_PORT || 4173);
const BASE = process.env.E2E_BASE_URL || `http://127.0.0.1:${PORT}`;

let server = null;
async function ensureServer() {
  try {
    const r = await fetch(`${BASE}/index.html`);
    if (r.ok) return;
  } catch {}
  server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'landing'), '--bind', '127.0.0.1'], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try {
      const r = await fetch(`${BASE}/index.html`);
      if (r.ok) return;
    } catch {}
  }
  throw new Error('Не удалось поднять локальный сервер для e2e');
}

const launchOptions = { headless: true };
if (process.env.CHROME_PATH) launchOptions.executablePath = process.env.CHROME_PATH;
else if (process.platform === 'darwin' && existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') && !process.env.CI) {
  launchOptions.executablePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
}

let passed = 0;
let failed = 0;
const failures = [];
async function step(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  OK   ${name}`);
  } catch (err) {
    failed++;
    failures.push({ name, err });
    console.error(`  FAIL ${name}\n      ${String(err.message || err).split('\n').slice(0, 4).join('\n      ')}`);
  }
}

const ctx = (page) => ({
  text: async (sel) => (await page.locator(sel).first().innerText()).trim(),
  values: async (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.textContent.trim())),
});

async function setManagers(page, n) {
  await page.locator('#managers').evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, n);
  await page.waitForTimeout(120);
}

async function scrollThrough(page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = await page.evaluate(() => window.innerHeight);
  for (let y = 0; y < h; y += Math.round(vh * 0.85)) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(70);
  }
  await page.waitForTimeout(250);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
}

await ensureServer();

const browser = await chromium.launch(launchOptions);
const errors = [];

try {
  // ============================ DESKTOP =====================================
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await desktop.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

  await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const t = ctx(page);

  await step('title и H1 несут решение', async () => {
    assert.match(await page.title(), /NovaSkill/);
    const h1 = await t.text('h1');
    assert.match(h1, /Свой отдел/);
    assert.match(h1, /Но не 12 менеджеров сразу\./);
    assert.match(await t.text('.hero-lead'), /8 ч 40 мин/);
  });

  await step('hero: 4 ключевых показателя и вердикт', async () => {
    assert.equal(await t.text('[data-kpi="warm"]'), '176');
    assert.equal(await t.text('[data-kpi="hot"]'), '18');
    assert.equal(await t.text('[data-kpi="total"]'), '194');
    assert.equal(await t.text('[data-kpi="ratio"]'), '9,8');
    const verdict = await t.text('.verdict-card');
    assert.match(verdict, /Переходить/);
    assert.match(verdict, /7/);
    assert.match(verdict, /10/);
    assert.match(verdict, /12/);
    assert.match(await t.text('.hero-stats'), /64,4 ч/);
  });

  await step('переключатель периода: июнь → июль → август, KPI/график/ARIA', async () => {
    await page.locator('.segmented [data-period="june"]').click();
    await page.waitForTimeout(150);
    assert.equal(await t.text('[data-kpi="warm"]'), '92');
    assert.equal(await t.text('[data-kpi="hot"]'), '9');
    assert.equal(await t.text('[data-kpi="total"]'), '101');
    assert.equal(await t.text('[data-kpi="ratio"]'), '10,2');
    assert.equal(await t.text('[data-kpi-delta="warm"]'), 'начало наблюдения');
    assert.match(await t.text('#period-insight'), /Июнь/);
    assert.equal(await page.locator('.segmented [data-period="june"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.segmented [data-period="august"]').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('.bar-col[data-period="june"]').getAttribute('aria-pressed'), 'true');
    assert.match(await t.text('#chart-summary'), /Выделен июнь/);
    assert.match(await page.locator('.bar-col[data-period="june"]').getAttribute('aria-label'), /Июнь: 101 контакт в день \(92 тёплых \+ 9 горячих\)/);

    await page.locator('.segmented [data-period="july"]').click();
    await page.waitForTimeout(150);
    assert.equal(await t.text('[data-kpi="warm"]'), '127');
    assert.equal(await t.text('[data-kpi="hot"]'), '14');
    assert.equal(await t.text('[data-kpi="total"]'), '141');
    assert.equal(await t.text('[data-kpi-delta="warm"]'), '+38,0% к июню');
    assert.match(await t.text('#period-insight'), /Июль/);

    // клик по столбцу графика тоже переключает месяц
    await page.locator('.bar-col[data-period="august"]').click();
    await page.waitForTimeout(150);
    assert.equal(await t.text('[data-kpi="warm"]'), '176');
    assert.equal(await t.text('[data-kpi-delta="warm"]'), '+38,6% к июлю');
    assert.match(await t.text('#period-insight'), /Август: 176 тёплых контактов в день, \+91% к июню/);
  });

  await step('переключатель воронки: тёплые ↔ горячие, цифры, ширины, подписи', async () => {
    assert.equal(await t.text('#funnel-end'), '7');
    assert.equal(await t.text('#funnel-perday'), '12,3');
    assert.deepEqual(await t.values('.funnel-row .funnel-num strong'), ['100', '64', '18', '7']);
    assert.match(await t.text('#funnel-caption'), /тёплых/i);
    let widths = await page.locator('.funnel-row .funnel-fill').evaluateAll((els) => els.map((e) => e.style.width));
    assert.deepEqual(widths, ['100%', '64%', '18%', '7%']);

    await page.locator('.segmented [data-funnel="hot"]').click();
    await page.waitForTimeout(150);
    assert.equal(await t.text('#funnel-end'), '43');
    assert.equal(await t.text('#funnel-perday'), '7,7');
    assert.deepEqual(await t.values('.funnel-row .funnel-num strong'), ['100', '82', '61', '43']);
    assert.match(await t.text('#funnel-caption'), /горячих/i);
    assert.match(await t.text('#funnel-insight'), /−21/);
    assert.equal(await page.locator('.segmented [data-funnel="hot"]').getAttribute('aria-pressed'), 'true');
    widths = await page.locator('.funnel-row .funnel-fill').evaluateAll((els) => els.map((e) => e.style.width));
    assert.deepEqual(widths, ['100%', '82%', '61%', '43%']);
    assert.equal(await page.locator('.funnel').getAttribute('data-kind'), 'hot');

    await page.locator('.segmented [data-funnel="warm"]').click();
    await page.waitForTimeout(150);
    assert.equal(await t.text('#funnel-end'), '7');
    assert.deepEqual(await t.values('.funnel-row .funnel-num strong'), ['100', '64', '18', '7']);
  });

  await step('слайдер: 7 → баланс, 6 → дефицит, 9/35 → резерв; пересчёт нагрузки', async () => {
    assert.equal(await t.text('#managers-out'), '7');
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
    assert.equal(await t.text('#calc-load'), '6,9');
    assert.equal(await t.text('#calc-pct'), '98% от нормы');
    assert.equal(await t.text('#calc-capacity'), '49 ч');
    assert.equal(await t.text('#calc-staff'), '10 человек');
    assert.equal(await page.locator('#calc-out').getAttribute('data-status'), 'balance');

    await setManagers(page, 6);
    assert.equal(await t.text('#calc-status'), 'ДЕФИЦИТ');
    assert.equal(await t.text('#calc-load'), '8,0');
    assert.equal(await t.text('#calc-pct'), '114% от нормы');
    assert.match(await t.text('#calc-message'), /не хватает 1/);
    assert.equal(await page.locator('#calc-out').getAttribute('data-status'), 'deficit');
    assert.match(await page.locator('#managers').getAttribute('aria-valuetext'), /дефицит/i);

    await setManagers(page, 8);
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
    assert.equal(await t.text('#calc-load'), '6,0');
    assert.equal(await t.text('#calc-pct'), '86% от нормы');
    assert.equal(await t.text('#calc-staff'), '12 человек');

    await setManagers(page, 9);
    assert.equal(await t.text('#calc-status'), 'РЕЗЕРВ');
    assert.equal(await t.text('#calc-load'), '5,3');
    assert.equal(await t.text('#calc-pct'), '76% от нормы');

    await setManagers(page, 35);
    assert.equal(await t.text('#calc-status'), 'РЕЗЕРВ');
    assert.equal(await t.text('#calc-load'), '1,4');
    assert.equal(await t.text('#calc-staff'), '49 человек');

    await setManagers(page, 7);
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
  });

  await step('кнопки ± меняют численность и состояние', async () => {
    await page.locator('[data-managers-step="1"]').click();
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#managers').inputValue(), '8');
    assert.equal(await t.text('#managers-out'), '8');
    await page.locator('[data-managers-step="-1"]').click();
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#managers').inputValue(), '7');
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
  });

  await step('сценарии: запуск — 15 в смене; пик — 25 в смене; статусы на границах', async () => {
    await page.locator('[data-scenario="launch"]').click();
    await page.waitForTimeout(120);
    assert.equal(await t.text('#calc-need-hours'), '104 ч');
    assert.equal(await t.text('#calc-need'), '15');
    assert.equal(await t.text('#calc-status'), 'ДЕФИЦИТ');
    assert.match(await t.text('#calc-message'), /не хватает 8/);
    assert.match(await t.text('#calc-scenario-note'), /420 контактов/);

    await setManagers(page, 15);
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
    assert.equal(await t.text('#calc-load'), '6,9');
    assert.equal(await t.text('#calc-pct'), '99% от нормы');
    await setManagers(page, 14);
    assert.equal(await t.text('#calc-status'), 'ДЕФИЦИТ');

    await page.locator('[data-scenario="peak"]').click();
    await page.waitForTimeout(120);
    assert.equal(await t.text('#calc-need-hours'), '171 ч');
    assert.equal(await t.text('#calc-need'), '25');
    assert.equal(await t.text('#calc-status'), 'ДЕФИЦИТ');

    await setManagers(page, 25);
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
    assert.equal(await t.text('#calc-load'), '6,8');
    await setManagers(page, 24);
    assert.equal(await t.text('#calc-status'), 'ДЕФИЦИТ');
    await setManagers(page, 30);
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
    await setManagers(page, 31);
    assert.equal(await t.text('#calc-status'), 'РЕЗЕРВ');

    await page.locator('[data-scenario="base"]').click();
    await page.waitForTimeout(120);
    await setManagers(page, 7);
    assert.equal(await t.text('#calc-status'), 'БАЛАНС');
    assert.equal(await t.text('#calc-scenario-note'), 'Обычный день · 194 контакта в день (176 тёплых + 18 горячих) · 48 ч полезной работы');
  });

  await step('кнопка «Показать рекомендацию»: модалка, Esc, крестик, фон, переход к решению', async () => {
    const dialog = page.locator('#recommendation-modal');
    const isOpen = () => dialog.evaluate((el) => el.open);
    await page.getByRole('button', { name: 'Показать рекомендацию' }).click();
    await page.waitForTimeout(350);
    assert.equal(await isOpen(), true);
    assert.match(await t.text('#rec-title'), /Переходить на свой отдел/);
    assert.match(await t.text('#recommendation-modal'), /ПОЧЕМУ/i);
    assert.match(await t.text('#recommendation-modal'), /ЧТО СДЕЛАТЬ/i);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.equal(await isOpen(), false);

    await page.locator('.header-cta').click();
    await page.waitForTimeout(300);
    assert.equal(await isOpen(), true);
    await page.locator('.modal-close').click();
    await page.waitForTimeout(250);
    assert.equal(await isOpen(), false);

    await page.locator('.hero-actions [data-open-recommendation]').click();
    await page.waitForTimeout(300);
    assert.equal(await isOpen(), true);
    // клик по фону (вне окна) закрывает
    await page.mouse.click(8, 8);
    await page.waitForTimeout(250);
    assert.equal(await isOpen(), false);

    await page.getByRole('button', { name: 'Показать рекомендацию' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('link', { name: /Открыть план перехода/ }).click();
    await page.waitForTimeout(1200);
    assert.equal(await isOpen(), false);
    assert.equal(await page.evaluate(() => location.hash), '#decision');
    const top = await page.locator('#decision').evaluate((el) => Math.round(el.getBoundingClientRect().top));
    assert.ok(top >= 0 && top < 260, `#decision top=${top}px after anchor link`);
  });

  await step('якорные ссылки ведут к существующим элементам; навигация скроллит к разделу', async () => {
    const broken = await page.evaluate(() =>
      [...document.querySelectorAll('a[href^="#"]')]
        .map((a) => a.getAttribute('href'))
        .filter((h) => h && h.length > 1 && !document.getElementById(h.slice(1)))
    );
    assert.deepEqual(broken, []);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await page.locator('.site-nav a[href="#staffing"]').click();
    await page.waitForTimeout(1100);
    const top = await page.locator('#staffing').evaluate((el) => Math.round(el.getBoundingClientRect().top));
    assert.ok(top >= 0 && top < 200, `#staffing top=${top}px`);
    const header = await page.locator('.site-header').evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
    assert.ok(top >= header, `section top ${top} hidden behind header bottom ${header}`);
  });

  await step('лента фактов ставится на паузу и продолжается', async () => {
    const ticker = page.locator('.ticker');
    assert.equal(await ticker.evaluate((el) => el.classList.contains('is-paused')), false);
    await page.locator('#ticker-toggle').click();
    await page.waitForTimeout(100);
    assert.equal(await ticker.evaluate((el) => el.classList.contains('is-paused')), true);
    assert.equal(await ticker.locator('.ticker-track').evaluate((el) => getComputedStyle(el).animationPlayState), 'paused');
    assert.equal((await t.text('#ticker-toggle')).toLowerCase(), 'продолжить');
    assert.equal(await page.locator('#ticker-toggle').getAttribute('aria-pressed'), 'true');
    await page.locator('#ticker-toggle').click();
    await page.waitForTimeout(100);
    assert.equal(await ticker.evaluate((el) => el.classList.contains('is-paused')), false);
    assert.equal(await ticker.locator('.ticker-track').evaluate((el) => getComputedStyle(el).animationPlayState), 'running');
    assert.equal((await t.text('#ticker-toggle')).toLowerCase(), 'пауза');
  });

  await step('после прокрутки все reveal-блоки видимы (нет вечного opacity:0)', async () => {
    await scrollThrough(page);
    const hidden = await page.locator('.reveal:not(.is-inview)').count();
    assert.equal(hidden, 0);
    const offscreen = await page.evaluate(() => {
      return [...document.querySelectorAll('.reveal')].filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length;
    });
    assert.equal(offscreen, 0);
  });

  await step('десктоп 1440: нет горизонтального переполнения, консоль без ошибок', async () => {
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.equal(m.sw, m.cw);
    assert.equal(errors.length, 0, errors.join('\n'));
  });

  // ============================ MOBILE 360 ===================================
  const mobileCtx = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const mobile = await mobileCtx.newPage();
  const merrors = [];
  mobile.on('console', (m) => m.type() === 'error' && merrors.push(m.text()));
  mobile.on('pageerror', (e) => merrors.push(e.message));

  await mobile.goto(`${BASE}/index.html`, { waitUntil: 'load' });
  await mobile.evaluate(() => document.fonts.ready);
  await mobile.waitForTimeout(400);
  const mt = ctx(mobile);

  await step('360px: нет горизонтального скролла, мобильная навигация видима', async () => {
    const m = await mobile.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.equal(m.sw, 360);
    assert.equal(m.cw, 360);
    const nav = mobile.locator('.site-nav');
    assert.notEqual(await nav.evaluate((el) => getComputedStyle(el).display), 'none');
    assert.ok((await mobile.locator('.site-nav a').count()) >= 6);
    const h1 = await mobile.locator('h1').evaluate((el) => el.getBoundingClientRect());
    assert.ok(h1.right <= 360.5);
    assert.ok(h1.width > 250);
  });

  await step('360px: интерактивы работают (период, воронка, слайдер, модалка)', async () => {
    await mobile.locator('.segmented [data-period="june"]').click();
    await mobile.waitForTimeout(150);
    assert.equal(await mt.text('[data-kpi="warm"]'), '92');
    await mobile.locator('.segmented [data-period="august"]').click();
    await mobile.waitForTimeout(150);

    await mobile.locator('.segmented [data-funnel="hot"]').click();
    await mobile.waitForTimeout(150);
    assert.equal(await mt.text('#funnel-end'), '43');
    await mobile.locator('.segmented [data-funnel="warm"]').click();

    await setManagers(mobile, 6);
    assert.equal(await mt.text('#calc-status'), 'ДЕФИЦИТ');
    await setManagers(mobile, 7);

    await mobile.locator('.hero-actions [data-open-recommendation]').click();
    await mobile.waitForTimeout(350);
    assert.equal(await mobile.locator('#recommendation-modal').evaluate((el) => el.open), true);
    const box = await mobile.locator('#recommendation-modal').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { l: r.left, r: r.right, w: r.width, vw: innerWidth, h: r.height, vh: innerHeight };
    });
    assert.ok(box.l >= 0 && box.r <= box.vw + 0.5, `modal ${JSON.stringify(box)}`);
    await mobile.locator('.modal-close').click();
    await mobile.waitForTimeout(250);
    assert.equal(await mobile.locator('#recommendation-modal').evaluate((el) => el.open), false);
  });

  await step('360px: мобильная навигация кликабельна и скроллит к разделу', async () => {
    await mobile.evaluate(() => window.scrollTo(0, 0));
    await mobile.waitForTimeout(200);
    const link = mobile.locator('.site-nav a[href="#flow"]');
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await mobile.waitForTimeout(1000);
    const top = await mobile.locator('#flow').evaluate((el) => Math.round(el.getBoundingClientRect().top));
    assert.ok(top >= 0 && top < 260, `#flow top=${top}`);
  });

  await step('360px: нет переполнения после интерактивов, ошибок консоли нет', async () => {
    await scrollThrough(mobile);
    const m = await mobile.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.equal(m.sw, m.cw);
    assert.equal(merrors.length, 0, merrors.join('\n'));
    const hidden = await mobile.locator('.reveal:not(.is-inview)').count();
    assert.equal(hidden, 0);
  });

  await desktop.close();
  await mobileCtx.close();
} finally {
  await browser.close();
  if (server) server.kill();
}

console.log(`\nE2E: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
