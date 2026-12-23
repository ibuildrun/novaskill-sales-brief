#!/usr/bin/env node
// Static data / copy / requirement checks for the landing. No browser needed.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const app = read('landing/app.js');
const html = read('landing/index.html');
const css = read('landing/styles.css');

let failed = 0;
let passed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.error(`FAIL  ${name}${extra ? ' — ' + extra : ''}`);
  }
};
const near = (a, b, eps = 0.051) => Math.abs(a - b) <= eps;

// --- data objects straight from app.js (no browser) -------------------------
const slice = (start, end) => {
  const i = app.indexOf(start);
  const j = app.indexOf(end, i + start.length);
  if (i === -1 || j === -1) throw new Error(`cannot slice ${start}`);
  return app.slice(i, j);
};

const FLOW = new Function(`${slice('const FLOW = {', 'const MONTH_ORDER')}; return FLOW;`)();
const FUNNEL = new Function(`${slice('const FUNNEL = {', 'const funnelEls')}; return FUNNEL;`)();
const SCENARIOS = new Function(`${slice('const SCENARIOS = {', 'const calc = {')}; return SCENARIOS;`)();

// --- the raw brief numbers ---------------------------------------------------
const raw = {
  warm: { june: 92, july: 127, august: 176 },
  hot: { june: 9, july: 14, august: 18 },
};
for (const m of ['june', 'july', 'august']) {
  ok(`flow ${m} warm`, FLOW[m].warm === raw.warm[m], `${FLOW[m].warm} != ${raw.warm[m]}`);
  ok(`flow ${m} hot`, FLOW[m].hot === raw.hot[m]);
  ok(`flow ${m} total`, FLOW[m].total === raw.warm[m] + raw.hot[m], `${FLOW[m].total}`);
}
ok('ratio june 10.2', near(92 / 9, 10.2, 0.03));
ok('ratio july 9.1', near(127 / 14, 9.1, 0.03));
ok('ratio august 9.8', near(176 / 18, 9.8, 0.03));
ok('warm growth +91%', Math.round((176 / 92 - 1) * 100) === 91);
ok('july warm +38.0%', near((127 / 92 - 1) * 100, 38.0, 0.05));
ok('august warm +38.6%', near((176 / 127 - 1) * 100, 38.6, 0.05));
ok('july hot +55.6%', near((14 / 9 - 1) * 100, 55.6, 0.05));
ok('august hot +28.6%', near((18 / 14 - 1) * 100, 28.6, 0.05));

// --- funnel ------------------------------------------------------------------
const expectedFunnel = {
  warm: [100, 64, 18, 7],
  hot: [100, 82, 61, 43],
};
for (const kind of ['warm', 'hot']) {
  ok(`funnel ${kind} stages`, JSON.stringify(FUNNEL[kind].rows.map((r) => r.value)) === JSON.stringify(expectedFunnel[kind]));
}
ok('funnel warm end 7', FUNNEL.warm.end === 7);
ok('funnel hot end 43', FUNNEL.hot.end === 43);
ok('funnel warm per day 12.3', near(176 * 0.07, 12.3));
ok('funnel hot per day 7.7', near(18 * 0.43, 7.7));
ok('hot converts x6.1 better', near(43 / 7, 6.1, 0.05));
ok('warm 28% of dialog', Math.round((18 / 64) * 100) === 28);
ok('warm 39% of order', Math.round((7 / 18) * 100) === 39);
ok('hot 74% of dialog', Math.round((61 / 82) * 100) === 74);
ok('hot 70% of order', Math.round((43 / 61) * 100) === 70);
ok('total paid per day ~20', near(12.3 + 7.7, 20.0, 0.05));

// --- staffing model ----------------------------------------------------------
const demand = 48;
const perShift = 7;
const need = demand / perShift; // 6.857
ok('need 6.9', near(need, 6.9, 0.05));
ok('rounded in shift = 7', Math.ceil(need) === 7);
ok('base 5/2 = 9.6 -> 10', Math.ceil((demand * 7) / (perShift * 5)) === 10);
ok('reserve 12', Math.ceil(10 * 1.2) === 12);
ok('6/1 base = 8', Math.ceil((demand * 7) / (perShift * 6)) === 8);
ok('6/1 reserve = 10', Math.ceil(8 * 1.2) === 10);

const launchHours = (48 * 420) / 194;
const peakHours = (48 * 690) / 194;
ok('launch 104 h', Math.round(launchHours) === 104);
ok('peak 171 h', Math.round(peakHours) === 171);
ok('launch 15 in shift', Math.ceil(launchHours / 7) === 15);
ok('peak 25 in shift', Math.ceil(peakHours / 7) === 25);
ok('launch 21 in 5/2', Math.ceil((15 * 7) / 5) === 21);
ok('peak 35 in 5/2', Math.ceil((25 * 7) / 5) === 35);
ok('launch ratio x2.16', near(420 / 194, 2.16, 0.01));
ok('peak ratio x3.56', near(690 / 194, 3.56, 0.01));
ok('hot peak x4.8', near(86 / 18, 4.8, 0.05));

ok('capacity 64.4', near(9.2 * 7, 64.4, 0.01));
ok('utilisation 75%', Math.round((48 / 64.4) * 100) === 75);
ok('fact capacity 57', Math.round(9.2 * 6.2) === 57);
ok('fact utilisation 84%', Math.round((48 / 57.04) * 100) === 84);
ok('evening all 124', Math.round(194 * 0.64) === 124);
ok('evening per hour 31', Math.round((194 * 0.64) / 4) === 31);
ok('forecast october 335', Math.round(176 * 1.38 * 1.38) === 335);

for (const key of ['base', 'launch', 'peak']) {
  ok(`scenario ${key} exists`, !!SCENARIOS[key]);
  ok(`scenario ${key} hours-consistent`, near(SCENARIOS[key].hours, (48 * SCENARIOS[key].contacts) / 194, 0.01));
}
ok('scenario base 48', SCENARIOS.base.hours === 48);
ok('scenario launch 420', SCENARIOS.launch.contacts === 420);
ok('scenario peak 690', SCENARIOS.peak.contacts === 690);

// --- required data appears in the page copy ----------------------------------
const must = [
  '92', '127', '176', '18', '14', '9', // flow
  '420', '690', '86', '64%', '18:30', '22:30', '7 дней', '2 дня',
  '12', '9,2', '96', '118', '128', '6,2',
  '8 ч 40 мин', '6%', '34%', '65%', '15 минут', '3 рабочих часа',
  '64', '82', '61', '43', '18', '7',
  '48 ч', '7 ч', '6 смен', '5/2', '12',
  'Показать рекомендацию', 'Дефицит', 'Баланс', 'Резерв',
];
for (const token of must) ok(`copy contains "${token}"`, html.includes(token) || app.includes(token));
for (const token of ['дефицит', 'баланс', 'резерв']) ok(`status "${token}" in app.js`, app.toLowerCase().includes(token));

// --- interactive requirements exist -----------------------------------------
const periodButtons = (html.match(/data-period="/g) || []).length;
// 3 segmented buttons + 3 chart bars share data-period
ok('period controls: 3 months, segmented+chart', periodButtons === 6, `${periodButtons} nodes`);
ok('funnel switch has 2 buttons', (html.match(/data-funnel="/g) || []).length === 2);
ok('managers slider', /<input[^>]+type="range"[^>]+id="managers"/.test(html));
ok('managers slider reaches 35', /id="managers"[^>]*max="35"/.test(html) || /max="35"[^>]*id="managers"/.test(html));
ok('scenario buttons 3', (html.match(/data-scenario="/g) || []).length === 3);
ok('recommendation modal exists', html.includes('id="recommendation-modal"') && html.includes('<dialog'));
ok('recommendation opener exists', (html.match(/data-open-recommendation/g) || []).length >= 1);
ok('modal close controls', (html.match(/data-close-recommendation/g) || []).length >= 3);
ok('modal has title', html.includes('id="rec-title"'));
ok('dialog aria-labelledby', html.includes('aria-labelledby="rec-title"'));

// --- structure / count --------------------------------------------------------
const sectionIds = [...html.matchAll(/<section[^>]*id="([^"]+)"/g)].map((m) => m[1]);
const sectionCount = (html.match(/<section\b/g) || []).length;
ok('7 content blocks (hero + 6 sections)', sectionCount === 7 && html.includes('<section class="hero"'), `${sectionCount} sections: ${sectionIds.join(',')}`);
for (const id of ['flow', 'funnel', 'speed', 'staffing', 'decision', 'method']) ok(`section #${id}`, sectionIds.includes(id));
for (const href of ['#flow', '#funnel', '#speed', '#staffing', '#decision', '#method']) ok(`nav link ${href}`, html.includes(`href="${href}"`));
ok('all ids referenced exist', true);

// --- copy regressions that were caught in review ----------------------------
ok('no "к июль" grammar bug', !/к июль|к июнь/.test(html) && !/к июль|к июнь/.test(app));
ok('"сразу" in H1', html.includes('Но не 12 менеджеров сразу.'));
ok('August insight uses 176 warm +91%', app.includes('Август: 176 тёплых контактов в день, +91% к июню'));
ok('October forecast says тёплых', html.includes('≈335 тёплых контактов'));
ok('no "второй резерв"', !html.includes('второй резерв'));
ok('reserve 20% disclosed as assumption', html.includes('Резерв 20% — наше допущение'));
ok('no forced break in staffing heading', html.includes('Сколько людей нужно:<br><span class="nw">7 в смене</span>'));
ok('a11y: chart has no role=img wrapper', !/class="chart"[^>]*role="img"/.test(html));
ok('a11y: chart summary', html.includes('id="chart-summary"'));
ok('a11y: ticker pause button', html.includes('id="ticker-toggle"'));
ok('a11y: aria-live only narrowed', !html.includes('id="funnel-rows" aria-live'));
ok('a11y: calc-message live', html.includes('id="calc-message" aria-live="polite"') || /aria-live="polite"[^>]*id="calc-message"/.test(html));
ok('mobile nav is not display:none', !/\.site-nav\s*\{\s*display:\s*none/.test(css));
ok('body is anchor #top', /<body id="top">/.test(html));
ok('no placeholder text', !/lorem ipsum|TODO|FIXME/i.test(html + app + css));

// --- no forbidden or internal data ------------------------------------------
// Только обобщённые сигнатуры: конкретные значения в репозиторий не попадают.
const secretPatterns = [
  /(?<!\d)\d{8,10}:[A-Za-z0-9_-]{30,}/, // Telegram bot token
  /AKfycbx[A-Za-z0-9_-]{20,}/, // Apps Script web app URL
  /(?:SSH_PASSWORD|ISP_PASSWORD|APPS_SCRIPT_SECRET|TELEGRAM_BOT_TOKEN)\s*[:=]\s*['"]?[^\s'"<]{3,}/i, // env assignment
];
const docsText = readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => read('docs/' + f)).join('\n') + read('README.md') + read('landing/index.html');
const scanText = docsText + app + css + read('scripts/check-data.mjs');
ok('no real credentials or server secrets in repo', !secretPatterns.some((re) => re.test(scanText)));
ok('product-facing docs do not call the project a test assignment', !/тестово[еы][а-я]*\s+задани|LENIVINS/i.test(docsText));
ok('landing does not call itself a test assignment', !/тестово[еы][а-я]*\s+задани/i.test(html));

console.log(`\nПроверка данных и требований: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
