/* NovaSkill · sales brief — data, interactivity, accessibility */
(() => {
  'use strict';

  document.documentElement.classList.add('js');

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const fmt = (n, digits = 0) => {
    const s = Number(n).toFixed(digits);
    const [int, frac] = s.split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
    return frac ? `${grouped},${frac}` : grouped;
  };

  const plural = (n, one, few, many) => {
    const mod10 = Math.abs(n) % 10;
    const mod100 = Math.abs(n) % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  };

  /* ============================================================
     01 · FLOW — period switcher
     ============================================================ */

  const FLOW = {
    june: {
      name: 'Июнь', warm: 92, hot: 9, total: 101,
      insight: 'Июнь — точка отсчёта: 101 контакт в день, горячих — 9. Это одна горячая заявка на 10,2 тёплых контакта.',
    },
    july: {
      name: 'Июль', warm: 127, hot: 14, total: 141,
      insight: 'Июль: 141 контакт в день, +39,6% к июню. Горячие заявки выросли на 55,6% — быстрее тёплых.',
    },
    august: {
      name: 'Август', warm: 176, hot: 18, total: 194,
      insight: 'Август: 176 тёплых контактов в день, +91% к июню; всего — 194 контакта в день. Самая высокая точка лета.',
    },
  };
  const MONTH_ORDER = ['june', 'july', 'august'];
  const PREV_DATIVE = { june: 'июню', july: 'июлю' };
  const state = { period: 'august', funnel: 'warm', scenario: 'base', managers: 7 };

  const flowEls = {
    kpis: {
      warm: $('[data-kpi="warm"]'),
      hot: $('[data-kpi="hot"]'),
      total: $('[data-kpi="total"]'),
      ratio: $('[data-kpi="ratio"]'),
    },
    deltas: {
      warm: $('[data-kpi-delta="warm"]'),
      hot: $('[data-kpi-delta="hot"]'),
      total: $('[data-kpi-delta="total"]'),
      ratio: $('[data-kpi-delta="ratio"]'),
    },
    insight: $('#period-insight'),
    chartSummary: $('#chart-summary'),
  };

  const monthDelta = (key, period) => {
    const idx = MONTH_ORDER.indexOf(period);
    if (idx === 0) return 'начало наблюдения';
    const prev = FLOW[MONTH_ORDER[idx - 1]];
    const cur = FLOW[period];
    const pct = ((cur[key] - prev[key]) / prev[key]) * 100;
    return `+${fmt(pct, 1)}% к ${PREV_DATIVE[prev ? MONTH_ORDER[idx - 1] : 'june']}`;
  };

  function initFlow() {
    // Draw bar heights from the data so the picture can never drift from the numbers.
    $$('.bar-col').forEach((col) => {
      const m = FLOW[col.dataset.period];
      const stack = $('.bar-stack', col);
      const warm = $('.bar-warm', col);
      const hot = $('.bar-hot', col);
      stack.style.height = `${((m.total / 200) * 100).toFixed(1)}%`;
      warm.style.height = `${((m.warm / m.total) * 100).toFixed(1)}%`;
      hot.style.height = `${((m.hot / m.total) * 100).toFixed(1)}%`;
      const totalEl = $('.bar-total', col);
      if (totalEl) {
        totalEl.innerHTML = `${fmt(m.total)}<span class="bar-split">${fmt(m.warm)} + ${fmt(m.hot)}</span>`;
      }
    });
    applyPeriod(state.period);
  }

  function applyPeriod(period) {
    state.period = period;
    const m = FLOW[period];
    const ratio = m.warm / m.hot;
    const hotShare = (m.hot / m.total) * 100;

    flowEls.kpis.warm.textContent = fmt(m.warm);
    flowEls.kpis.hot.textContent = fmt(m.hot);
    flowEls.kpis.total.textContent = fmt(m.total);
    flowEls.kpis.ratio.textContent = fmt(ratio, 1);

    flowEls.deltas.warm.textContent = monthDelta('warm', period);
    flowEls.deltas.hot.textContent = monthDelta('hot', period);
    flowEls.deltas.total.textContent = monthDelta('total', period);
    flowEls.deltas.ratio.textContent = `доля горячих — ${fmt(hotShare, 1)}%`;
    flowEls.insight.textContent = m.insight;

    $$('[data-period]').forEach((btn) => {
      const active = btn.dataset.period === period;
      btn.classList.toggle('is-active', active);
      if (btn.hasAttribute('aria-pressed')) btn.setAttribute('aria-pressed', String(active));
    });

    flowEls.chartSummary.textContent = `Столбчатая диаграмма новых контактов в день: июнь — 101, июль — 141, август — 194. Выделен ${m.name.toLowerCase()}: ${m.warm} тёплых и ${m.hot} горячих контактов в день. Полные данные — в таблице ниже.`;
    $$('.bar-col').forEach((col) => {
      const active = col.dataset.period === period;
      col.setAttribute('aria-pressed', String(active));
      const label = FLOW[col.dataset.period];
      col.setAttribute(
        'aria-label',
        `${label.name}: ${label.total} ${plural(label.total, 'контакт', 'контакта', 'контактов')} в день (${label.warm} тёплых + ${label.hot} горячих). ${active ? 'Показан ' + label.name.toLowerCase() : 'Показать ' + label.name.toLowerCase()}`
      );
    });
  }

  $$('[data-period]').forEach((btn) => {
    btn.addEventListener('click', () => applyPeriod(btn.dataset.period));
  });

  /* ============================================================
     02 · FUNNEL — warm vs hot switcher
     ============================================================ */

  const FUNNEL = {
    warm: {
      kind: 'warm',
      caption: 'Из 100 тёплых контактов',
      rows: [
        { name: 'Из 100 тёплых контактов', value: 100, share: 'вход' },
        { name: 'Начали диалог', value: 64, share: '64% от входа' },
        { name: 'Оформили заказ или внесли деньги', value: 18, share: '28% от диалога' },
        { name: 'Полностью оплатили за 14 дней', value: 7, share: '39% от заказа' },
      ],
      end: 7,
      perday: '12,3',
      insight: 'Самая большая потеря — между диалогом и заказом: −46 из 100. До оплаты доходит 39% оформивших заказ.',
      label: 'тёплых контактов',
    },
    hot: {
      kind: 'hot',
      caption: 'Из 100 горячих заявок',
      rows: [
        { name: 'Из 100 горячих заявок', value: 100, share: 'вход' },
        { name: 'Начали диалог', value: 82, share: '82% от входа' },
        { name: 'Оформили заказ или внесли деньги', value: 61, share: '74% от диалога' },
        { name: 'Полностью оплатили за 14 дней', value: 43, share: '70% от заказа' },
      ],
      end: 43,
      perday: '7,7',
      insight: 'Самая большая потеря — между диалогом и заказом: −21 из 100. До оплаты доходит 70% оформивших заказ.',
      label: 'горячих заявок',
    },
  };

  const funnelEls = {
    rows: $$('.funnel-row'),
    wrap: $('#funnel-rows'),
    caption: $('#funnel-caption'),
    end: $('#funnel-end'),
    perday: $('#funnel-perday'),
    insight: $('#funnel-insight'),
    compare: $$('.compare-card'),
  };

  function applyFunnel(kind) {
    state.funnel = kind;
    const data = FUNNEL[kind];
    funnelEls.wrap.dataset.kind = kind;
    funnelEls.caption.textContent = data.caption;
    funnelEls.end.textContent = fmt(data.end);
    funnelEls.perday.textContent = data.perday;
    funnelEls.insight.textContent = data.insight;

    funnelEls.rows.forEach((row, i) => {
      const stage = data.rows[i];
      $('.funnel-name', row).textContent = stage.name;
      $('.funnel-num strong', row).textContent = fmt(stage.value);
      $('.funnel-share', row).textContent = stage.share;
      $('.funnel-fill', row).style.width = `${Math.max(stage.value, 3)}%`;
    });

    funnelEls.wrap.setAttribute(
      'aria-label',
      `Воронка из 100 ${data.label}: начали диалог — ${data.rows[1].value}, оформили заказ или внесли деньги — ${data.rows[2].value}, полностью оплатили за 14 дней — ${data.end}.`
    );

    $$('[data-funnel]').forEach((btn) => {
      const active = btn.dataset.funnel === kind;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    funnelEls.compare.forEach((card, i) => {
      card.classList.toggle('is-active', (i === 0 && kind === 'warm') || (i === 1 && kind === 'hot'));
    });
  }

  $$('[data-funnel]').forEach((btn) => {
    btn.addEventListener('click', () => applyFunnel(btn.dataset.funnel));
  });

  /* ============================================================
     04 · STAFFING — scenario + managers slider
     ============================================================ */

  const SCENARIOS = {
    base: {
      label: 'Обычный день', contacts: 194, hours: 48,
      note: 'Обычный день · 194 контакта в день (176 тёплых + 18 горячих) · 48 ч полезной работы',
    },
    launch: {
      label: 'День запуска', contacts: 420, hours: (48 * 420) / 194,
      note: 'День запуска · 420 контактов в день · ≈104 ч полезной работы (×2,16 к августу)',
    },
    peak: {
      label: 'Пиковый день', contacts: 690, hours: (48 * 690) / 194,
      note: 'Пиковый день · 690 контактов в день · ≈171 ч полезной работы (×3,56 к августу)',
    },
  };

  const calc = {
    range: $('#managers'),
    out: $('#managers-out'),
    outBox: $('#calc-out'),
    status: $('#calc-status'),
    pct: $('#calc-pct'),
    load: $('#calc-load'),
    marker: $('#calc-marker'),
    message: $('#calc-message'),
    capacity: $('#calc-capacity'),
    needOut: $('#calc-need-out'),
    staff: $('#calc-staff'),
    needHours: $('#calc-need-hours'),
    need: $('#calc-need'),
    scenarioNote: $('#calc-scenario-note'),
    scenarioBtns: $$('[data-scenario]'),
    stepBtns: $$('[data-managers-step]'),
  };

  const STATUS_LABEL = { deficit: 'Дефицит', balance: 'Баланс', reserve: 'Резерв' };
  const MIN_MANAGERS = 1;
  const MAX_MANAGERS = 35;

  function calculateStaffing(scenarioKey, managers) {
    const sc = SCENARIOS[scenarioKey];
    const need = Math.ceil(sc.hours / 7);
    const load = sc.hours / managers;
    const util = (load / 7) * 100;
    const capacity = managers * 7;
    const slack = capacity - sc.hours;

    let status = 'balance';
    if (util > 100.05) status = 'deficit';
    else if (util < 80) status = 'reserve';

    let message;
    if (status === 'deficit') {
      message = `Нужно ${need} в смене — не хватает ${Math.max(need - managers, 0)}. Перегрузка ${Math.max(0, Math.round(util - 100))}%: очередь и первое касание растут.`;
    } else if (status === 'balance') {
      message = `Загрузка ${Math.round(util)}% от нормы — баланс. Запас ёмкости: ${fmt(slack, 0)} ч в день.`;
    } else {
      message = `Загрузка ${Math.round(util)}% от нормы — резерв ${fmt(slack, 0)} ч в день. Хватит на обучение и часть пика.`;
    }

    const staff = Math.ceil((managers * 7) / 5);

    return { sc, need, load, util, capacity, slack, status, message, staff };
  }

  function applyCalc() {
    const m = Math.max(MIN_MANAGERS, Math.min(MAX_MANAGERS, Math.round(state.managers)));
    state.managers = m;
    calc.range.value = String(m);
    calc.out.textContent = fmt(m);

    const r = calculateStaffing(state.scenario, m);

    calc.outBox.dataset.status = r.status;
    calc.status.textContent = STATUS_LABEL[r.status];
    calc.pct.textContent = `${Math.round(r.util)}% от нормы`;
    calc.load.textContent = fmt(r.load, 1);
    calc.marker.style.left = `${Math.max(0, Math.min(120, r.util)) / 120 * 100}%`;
    calc.message.textContent = r.message;
    calc.capacity.textContent = `${fmt(r.capacity)} ч`;
    calc.needOut.textContent = `${Math.round(r.sc.hours)} ч`;
    calc.staff.textContent = `${fmt(r.staff)} ${plural(r.staff, 'человек', 'человека', 'человек')}`;
    calc.needHours.textContent = `${Math.round(r.sc.hours)} ч`;
    calc.need.textContent = fmt(r.need);
    calc.scenarioNote.textContent = r.sc.note;

    // Colour zones on the slider track, in manager units (they depend on the scenario).
    const toPos = (v) => Math.max(0, Math.min(100, ((v - MIN_MANAGERS) / (MAX_MANAGERS - MIN_MANAGERS)) * 100));
    const p100 = toPos(r.sc.hours / 7);
    const p80 = toPos(r.sc.hours / 5.6);
    calc.range.style.setProperty('--p100', `${p100}%`);
    calc.range.style.setProperty('--p80', `${p80}%`);

    calc.range.setAttribute(
      'aria-valuetext',
      `${m} ${plural(m, 'менеджер', 'менеджера', 'менеджеров')} в смене: ${STATUS_LABEL[r.status].toLowerCase()}, ${fmt(r.load, 1)} ${plural(Math.round(r.load), 'час', 'часа', 'часов')} на менеджера в день, ${Math.round(r.util)}% от нормы`
    );

    calc.scenarioBtns.forEach((btn) => {
      const active = btn.dataset.scenario === state.scenario;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function initStaffing() {
    calc.range.addEventListener('input', () => {
      state.managers = Number(calc.range.value) || 1;
      applyCalc();
    });
    calc.stepBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.managers = Math.max(
          MIN_MANAGERS,
          Math.min(MAX_MANAGERS, state.managers + Number(btn.dataset.managersStep))
        );
        applyCalc();
      });
    });
    calc.scenarioBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.scenario = btn.dataset.scenario;
        applyCalc();
      });
    });
    applyCalc();
  }

  /* ============================================================
     RECOMMENDATION MODAL
     ============================================================ */

  const modal = $('#recommendation-modal');
  const openers = $$('[data-open-recommendation]');

  function openModal() {
    if (!modal) return;
    if (typeof modal.showModal === 'function') {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }
    document.body.classList.add('modal-open');
  }

  function closeModal() {
    if (!modal) return;
    if (typeof modal.close === 'function') {
      if (modal.open) modal.close();
    } else {
      modal.removeAttribute('open');
    }
    document.body.classList.remove('modal-open');
  }

  if (modal) {
    openers.forEach((btn) => btn.addEventListener('click', openModal));
    $$('[data-close-recommendation]', modal).forEach((el) => {
      el.addEventListener('click', (e) => {
        const href = el.getAttribute('href');
        if (href && href.charAt(0) === '#') {
          e.preventDefault();
          closeModal();
          const target = document.querySelector(href);
          if (target) {
            setTimeout(() => {
              target.scrollIntoView({ behavior: 'smooth', block: 'start' });
              if (history.replaceState) history.replaceState(null, '', href);
              target.setAttribute('tabindex', '-1');
              target.focus({ preventScroll: true });
            }, 20);
          }
        } else {
          closeModal();
        }
      });
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    modal.addEventListener('cancel', () => {
      document.body.classList.remove('modal-open');
    });
    modal.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
    });
  }

  /* ============================================================
     REVEAL + HEADER STATE
     ============================================================ */

  const header = $('.site-header');
  const onScroll = () => {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 8);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const revealEls = $$('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-inview');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-inview'));
  }

  /* ============================================================
     TICKER PAUSE (WCAG 2.2.2)
     ============================================================ */

  const ticker = $('.ticker');
  const tickerToggle = $('#ticker-toggle');
  if (ticker && tickerToggle) {
    tickerToggle.addEventListener('click', () => {
      const paused = ticker.classList.toggle('is-paused');
      tickerToggle.setAttribute('aria-pressed', String(paused));
      tickerToggle.textContent = paused ? 'Продолжить' : 'Пауза';
    });
  }

  /* ============================================================
     INIT
     ============================================================ */

  initFlow();
  applyFunnel(state.funnel);
  initStaffing();

  window.__NOVASKILL__ = {
    FLOW,
    FUNNEL,
    SCENARIOS,
    calculateStaffing,
    plural,
    fmt,
    getState: () => ({ ...state }),
    applyPeriod,
    applyFunnel,
  };
})();
