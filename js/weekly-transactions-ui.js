(function () {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const SIDEBAR_KEY = 'servicePulseWeeklySidebarCollapsedV1';
  const REPORT_KEY = 'servicePulseWeeklyActiveReportV1';
  let CHANNEL_COLORS = ['#4FC3B7', '#79B7FF', '#B6A0FF', '#F2BB68', '#8ED3A6'];
  let MONTH_COLORS = ['#79B7FF', '#F2BB68', '#4FC3B7'];
  function refreshChartColors() {
    const computed = getComputedStyle(document.documentElement);
    const read = (name, fallback) => (computed.getPropertyValue(name) || '').trim() || fallback;
    CHANNEL_COLORS = [
      read('--chart-1', '#4FC3B7'), read('--chart-2', '#79B7FF'), read('--chart-3', '#B6A0FF'),
      read('--chart-4', '#F2BB68'), read('--chart-5', '#8ED3A6')
    ];
    MONTH_COLORS = [
      read('--chart-4', '#79B7FF'), read('--chart-3', '#F2BB68'), read('--chart-1', '#4FC3B7')
    ];
  }
  let currentData = null;
  let activeTab = 'service';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function tx() { return window.WeeklyTx; }
  function number(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }

  function themeColors() {
    const computed = getComputedStyle(document.documentElement);
    const read = (name, fallback) => (computed.getPropertyValue(name) || '').trim() || fallback;
    return {
      text: read('--text', read('--ink', '#edf4f8')),
      fontFamily: read('--font-family', 'Inter, system-ui, sans-serif'),
      axis: read('--muted', '#c3d0da'),
      grid: read('--grid', 'rgba(177,197,211,.15)'),
      label: read('--chart-label', '#c8d5de'),
      tooltip: read('--surface', '#192630')
    };
  }
  function chartBase() {
    const c = themeColors();
    return {
      animationDuration: 400,
      textStyle: { fontFamily: c.fontFamily, color: c.text },
      tooltip: {
        backgroundColor: c.tooltip, borderColor: 'rgba(150,180,200,.18)', borderWidth: 1,
        padding: [9, 11], textStyle: { color: c.text, fontSize: 12 }, confine: true
      }
    };
  }
  function setChart(id, option) {
    const dom = document.getElementById(id);
    if (!dom || !window.echarts) return;
    let instance = echarts.getInstanceByDom(dom);
    if (!instance) instance = echarts.init(dom);
    instance.setOption(option, true);
  }
  function resize() {
    // Registered app.js charts first (covers hosts without the .chart
    // class, e.g. AHT mini donuts initialized while their panel was hidden),
    // then this module's own chart hosts found in the DOM.
    if (window.WeeklyCharts) window.WeeklyCharts.resizeAll();
    $$('.chart, .aht-mini-donut').forEach((dom) => {
      const instance = window.echarts && echarts.getInstanceByDom(dom);
      if (instance) { try { instance.resize(); } catch (error) { /* stale instance */ } }
    });
  }
  function channelColor(name, fallbackIndex) {
    const match = String(name || '').match(/(\d+)/);
    const index = match ? Number(match[1]) - 1 : fallbackIndex;
    return CHANNEL_COLORS[index % CHANNEL_COLORS.length];
  }

  /* ---------- shell ---------- */
  function setSidebarCollapsed(collapsed, persist) {
    const rail = Boolean(collapsed);
    document.documentElement.dataset.sidebar = rail ? 'rail' : 'expanded';
    const toggle = $('#sidebarToggle');
    if (toggle) {
      const action = rail ? 'Expand navigation' : 'Collapse navigation';
      toggle.setAttribute('aria-expanded', rail ? 'false' : 'true');
      toggle.setAttribute('aria-label', action);
      toggle.title = action;
    }
    if (persist) {
      try { localStorage.setItem(SIDEBAR_KEY, rail ? '1' : '0'); } catch (error) { /* storage may be unavailable */ }
    }
    fitNavLabels();
    syncTopbarHeight();
    window.setTimeout(resize, 200);
  }
  function fitNavLabels() {
    $$('.side-nav').forEach((nav) => {
      if (!nav.querySelector('.nav-full')) return;
      nav.classList.remove('is-short');
      if (nav.scrollWidth > nav.clientWidth) nav.classList.add('is-short');
    });
  }
  function syncTopbarHeight() {
    const topbar = $('#topbar');
    if (!topbar) return;
    document.documentElement.style.setProperty('--topbar-h', `${topbar.offsetHeight}px`);
  }
  /* Hide the sticky top bar on downward scroll, show it again on any upward
     scroll or at the top of the page. */
  const topbarScroll = { last: 0, queued: false };
  function setTopbarHidden(hidden) {
    document.documentElement.dataset.topbar = hidden ? 'hidden' : 'shown';
  }
  function initTopbarAutoHide() {
    setTopbarHidden(false);
    window.addEventListener('scroll', () => {
      if (topbarScroll.queued) return;
      topbarScroll.queued = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY || document.documentElement.scrollTop || 0;
        const delta = y - topbarScroll.last;
        if (y <= 24) setTopbarHidden(false);
        else if (delta > 6) setTopbarHidden(true);
        else if (delta < -6) setTopbarHidden(false);
        topbarScroll.last = y;
        topbarScroll.queued = false;
      });
    }, { passive: true });
  }
  function setDataStatus(label, live) {
    const text = $('#source-status');
    if (text) text.textContent = label;
    const dot = $('#dataStatusDot');
    if (dot) {
      dot.className = `data-status-dot ${live ? 'loaded' : 'demo'}`;
      dot.title = label;
    }
  }
  function activate(tab, options = {}) {
    activeTab = tab === 'overview' || tab === 'transactions' ? tab : 'service';
    const overview = activeTab === 'overview';
    const transactions = activeTab === 'transactions';
    const overviewPanel = $('#overviewReport');
    const servicePanel = $('#serviceReport');
    const transactionPanel = $('#transactionReport');
    if (overviewPanel) overviewPanel.hidden = !overview;
    if (servicePanel) servicePanel.hidden = overview || transactions;
    if (transactionPanel) transactionPanel.hidden = !transactions;
    const serviceNav = $('#serviceNav');
    const transactionNav = $('#transactionNav');
    if (serviceNav) serviceNav.hidden = overview || transactions;
    if (transactionNav) transactionNav.hidden = !transactions;
    $$('.report-tab').forEach((button) => {
      const selected = button.dataset.report === activeTab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    const eyebrow = $('#topbarEyebrow');
    const title = $('#topbarTitle');
    const label = $('#sideNavLabel');
    if (eyebrow) eyebrow.textContent = overview ? 'OPERATIONS / AT A GLANCE' : transactions ? 'PAYMENTS OPERATIONS / WEEKLY REPORT' : 'CUSTOMER OPERATIONS / WEEKLY REPORT';
    if (title) title.textContent = overview ? 'Overview KPI' : transactions ? 'Fintech Channel Performance' : 'Customer Service Performance';
    if (label) label.textContent = overview ? 'LATEST WEEK SNAPSHOT' : transactions ? 'TRANSACTION SECTIONS' : 'REPORT SECTIONS';
    document.title = overview ? 'Service Pulse | Overview KPI' : transactions ? 'Service Pulse | Weekly Transactions' : 'Service Pulse | Weekly Report';
    try { localStorage.setItem(REPORT_KEY, activeTab); } catch (error) { /* storage may be unavailable */ }
    fitNavLabels();
    window.setTimeout(() => { resize(); syncTopbarHeight(); }, 80);
    if (options.scroll !== false && !transactions) window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function preferredTab() {
    const hash = window.location.hash || '';
    if (/^#overview-kpi/.test(hash)) return 'overview';
    if (/^#txn-/.test(hash)) return 'transactions';
    try {
      const saved = localStorage.getItem(REPORT_KEY);
      if (saved === 'overview') return 'overview';
    } catch (error) { /* storage may be unavailable */ }
    return 'overview';
  }
  function initShell() {
    $$('.report-tab').forEach((button) => button.addEventListener('click', () => activate(button.dataset.report)));
    $$('.nav-link').forEach((link) => link.addEventListener('click', () => {
      const nav = link.closest('.side-nav');
      if (nav) $$('.nav-link', nav).forEach((item) => item.classList.toggle('active', item === link));
    }));
    const toggle = $('#sidebarToggle');
    if (toggle) toggle.addEventListener('click', () => {
      setSidebarCollapsed(document.documentElement.dataset.sidebar !== 'rail', true);
    });
    let narrow = window.matchMedia('(max-width: 980px)').matches;
    if (narrow) setSidebarCollapsed(true, false);
    else {
      let saved = false;
      try { saved = localStorage.getItem(SIDEBAR_KEY) === '1'; } catch (error) { /* ignore */ }
      setSidebarCollapsed(saved, false);
    }
    window.addEventListener('resize', () => {
      const next = window.matchMedia('(max-width: 980px)').matches;
      if (next !== narrow) { narrow = next; setSidebarCollapsed(narrow, false); }
      fitNavLabels();
      syncTopbarHeight();
    });
    if ('ResizeObserver' in window) {
      const nav = $('#topbarNav');
      if (nav) new ResizeObserver(() => { fitNavLabels(); syncTopbarHeight(); }).observe(nav);
    }
    initTopbarAutoHide();
    activate(preferredTab(), { scroll: false });
  }

  /* ---------- shared option builders ---------- */
  function dualAxisOption(categories, countValues, valueValues, names, options = {}) {
    const c = themeColors();
    const weekly = Boolean(options.weekly);
    const showCountLabels = Boolean(options.showCountLabels);
    const weekLabelInterval = weekly && window.matchMedia('(max-width: 760px)').matches ? 3 : 0;
    const countColor = CHANNEL_COLORS[0];
    const valueColor = CHANNEL_COLORS[3];
    const option = chartBase();
    option.grid = { left: 8, right: 8, top: 48, bottom: 48, containLabel: true };
    option.legend = {
      top: 0, right: 2, itemWidth: 10, itemHeight: 10,
      data: [names.count, names.value], textStyle: { color: c.axis, fontSize: 11 }
    };
    option.tooltip = {
      ...option.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const index = params?.[0]?.dataIndex ?? 0;
        const heading = escapeHtml(categories[index] || '');
        const lines = (params || []).map((p) => `${p.marker}${escapeHtml(p.seriesName)}: <b>${escapeHtml(p.seriesName === names.value ? tx().exactSdg(p.value) : tx().formatNumber(p.value))}</b>`).join('<br>');
        return `<b>${heading}</b><br>${lines}`;
      }
    };
    option.xAxis = {
      type: 'category', data: categories, boundaryGap: true,
      axisLabel: {
        color: c.axis, fontSize: weekly ? 10 : 11,
        interval: weekLabelInterval, rotate: weekly ? -45 : 0,
        margin: weekly ? 18 : 12, width: weekly ? 62 : 96, overflow: weekly ? 'truncate' : 'break'
      },
      axisLine: { lineStyle: { color: c.grid } }
    };
    option.yAxis = [
      {
        type: 'value', min: 0, name: 'COUNT', nameTextStyle: { color: countColor, fontSize: 11, align: 'left' },
        axisLabel: { color: countColor, fontSize: 11, formatter: (v) => tx().compactNumber(v) },
        splitLine: { lineStyle: { color: c.grid, type: 'dashed' } }
      },
      {
        type: 'value', min: 0, name: 'SDG', nameTextStyle: { color: valueColor, fontSize: 11, align: 'right' },
        axisLabel: { color: valueColor, fontSize: 11, formatter: (v) => tx().sdgCompactNumber(v) },
        splitLine: { show: false }
      }
    ];
    option.series = [
      {
        name: names.count, type: 'bar', barMaxWidth: 42, data: countValues,
        itemStyle: { color: countColor, borderRadius: [4, 4, 0, 0] },
        label: {
          show: showCountLabels, position: 'top', distance: 3,
          color: c.label, fontSize: 11, fontWeight: 500,
          formatter: (p) => tx().compactNumber(p.value)
        }
      },
      {
        name: names.value, type: 'line', yAxisIndex: 1, data: valueValues, smooth: false, symbolSize: 7,
        lineStyle: { width: 2.5, color: valueColor }, itemStyle: { color: valueColor }, label: { show: false }
      }
    ];
    return option;
  }
  function trendOption(categories, countValues, valueValues, names, weekly) {
    const option = dualAxisOption(categories, countValues, valueValues, names, { weekly });
    option.series = option.series.map((series, index) => ({
      ...series, type: 'line', barMaxWidth: undefined, smooth: false, label: { show: false },
      lineStyle: { width: 2.5, color: index === 0 ? CHANNEL_COLORS[0] : CHANNEL_COLORS[3] },
      itemStyle: { color: index === 0 ? CHANNEL_COLORS[0] : CHANNEL_COLORS[3] }
    }));
    option.grid.top = 46;
    option.grid.bottom = weekly ? 86 : 48;
    return option;
  }
  function weekShortLabel(key) {
    const parts = String(key || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return String(key || '');
    const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[date.getUTCMonth()]} ${date.getUTCDate()}`;
  }
  function highestSummary(rows, keyName, periodLabel) {
    const totals = keyName === 'type' ? tx().typeTotals(rows) : tx().channelTotals(rows);
    if (!totals.length) return `No ${keyName} data supplied.`;
    const byVolume = [...totals].sort((a, b) => b.count - a.count)[0];
    const byValue = [...totals].sort((a, b) => b.value - a.value)[0];
    const name = (row) => keyName === 'type' ? row.type : row.channel;
    return `${periodLabel} Highest Vol: ${name(byVolume)} (${tx().formatNumber(byVolume.count)}). Highest Val: ${name(byValue)} (${tx().sdgCompactNumber(byValue.value)} SDG).`;
  }
  function renderTotals(id, rows, periodLabel) {
    const host = document.getElementById(id);
    if (host) host.textContent = highestSummary(rows, 'channel', periodLabel);
  }
  function weekChip(percent, higherIsBetter = true) {
    if (!Number.isFinite(percent)) return { text: 'N/A WoW', cls: '' };
    if (percent === 0) return { text: '0.0% WoW', cls: '' };
    const up = percent >= 0;
    return { text: `${up ? '+' : ''}${percent.toFixed(1)}% WoW`, cls: up === higherIsBetter ? 'good' : 'bad' };
  }

  function weekCountChip(difference) {
    if (!Number.isFinite(difference)) return { text: 'THIS WEEK', cls: '' };
    if (difference === 0) return { text: '0 WoW', cls: '' };
    return { text: `${difference >= 0 ? '+' : ''}${difference} WoW`, cls: difference >= 0 ? 'good' : 'bad' };
  }

  function renderKpis(id, rows, assigned, latestWeek, info, options) {
    const host = document.getElementById(id);
    if (!host) return;
    const weekMissing = Boolean(options && options.weekMissing);
    const summary = tx().summarize(rows);
    const channelCount = tx().channelTotals(rows).length;
    const weekRows = tx().rowsForWeek(assigned || [], latestWeek);
    const weekSummary = weekMissing ? { count: null, value: null } : tx().summarize(weekRows);
    const change = weekMissing
      ? { value: null, count: null, previousCount: null, previousValue: null }
      : tx().wowChange(assigned || []);
    const previousWeekRows = change.previousWeek ? tx().rowsForWeek(assigned || [], change.previousWeek) : [];
    const weekChannels = tx().channelTotals(weekRows).length;
    const previousChannels = change.previousWeek ? tx().channelTotals(previousWeekRows).length : NaN;
    const weekAverage = weekSummary.count ? weekSummary.value / weekSummary.count : null;
    const previousAverage = change.previousCount ? change.previousValue / change.previousCount : null;
    const averageChange = weekAverage !== null && Number.isFinite(previousAverage) && previousAverage !== 0
      ? ((weekAverage - previousAverage) / previousAverage) * 100 : null;
    const weekValue = (value, formatter) => (weekMissing || value === null || value === undefined) ? 'N/A' : formatter(value);
    const weekLabel = weekMissing ? 'WEEK · NO DATA' : (info && info.partial ? 'LAST WEEK (MTD)' : 'LAST WEEK');
    const cards = [
      { label: 'TOTAL TRANSACTION VALUE', value: tx().compactSdg(summary.value), foot: 'Total across all channels', primary: true, week: weekValue(weekSummary.value, tx().compactSdg), chip: weekChip(change.value), ytd: tx().compactSdg(summary.value) },
      { label: 'TOTAL VOLUME', value: tx().formatNumber(summary.count), foot: 'Completed transactions', week: weekValue(weekSummary.count, tx().formatNumber), chip: weekChip(change.count), ytd: tx().formatNumber(summary.count) },
      { label: 'AVERAGE TRANSACTION VALUE', value: tx().exactSdg(summary.average), foot: 'Per transaction average', week: weekValue(weekAverage, tx().exactSdg), chip: weekChip(averageChange), ytd: tx().exactSdg(summary.average) },
      { label: 'OPERATIONAL CHANNELS', value: tx().formatNumber(channelCount), foot: 'Operational channels', week: weekMissing ? 'N/A' : `${tx().formatNumber(weekChannels)} Active${info && info.partial ? ' · MTD' : ''}`, chip: weekMissing ? { text: 'N/A WoW', cls: '' } : weekCountChip(weekChannels - previousChannels) }
    ];
    host.innerHTML = cards.map((card) => card.ytd ? `
      <article class="kpi-card${card.primary ? ' primary-kpi' : ''}">
        <div class="kpi-label">${card.label}</div>
        <div class="kpi-value">${escapeHtml(card.week)}</div>
        <div class="kpi-week-line kpi-week-line-plain">
          <span class="kpi-week-label">${weekLabel}</span>
          <span class="kpi-chip ${card.chip.cls}">${escapeHtml(card.chip.text)}</span>
        </div>
        <div class="kpi-ytd-line"><span>YTD</span><strong>${escapeHtml(card.ytd)}</strong><span class="kpi-ytd-foot">${escapeHtml(card.foot)}</span></div>
      </article>` : `
      <article class="kpi-card${card.primary ? ' primary-kpi' : ''}">
        <div class="kpi-label">${card.label}</div>
        <div class="kpi-value">${escapeHtml(card.value)}</div>
        <div class="kpi-foot"><span class="kpi-caption">${card.foot}</span></div>
        <div class="kpi-week-line">
          <span class="kpi-week-label">${weekLabel}</span>
          <strong class="kpi-week-value">${escapeHtml(card.week)}</strong>
          <span class="kpi-chip ${card.chip.cls}">${escapeHtml(card.chip.text)}</span>
        </div>
      </article>`).join('');
  }

  /* ---------- the eight views ---------- */
  function renderChannelView(rows, chartId, totalsId, labelId, periodLabel) {
    const totals = tx().channelTotals(rows);
    const categories = totals.map((row) => row.channel);
    setChart(chartId, dualAxisOption(
      categories, totals.map((row) => row.count), totals.map((row) => row.value),
      { count: 'Count', value: 'Value (SDG)' }, { showCountLabels: true }
    ));
    renderTotals(totalsId, rows, periodLabel);
    if (labelId) {
      const info = tx().partialWeekInfo(rows);
      const element = document.getElementById(labelId);
      if (element) element.textContent = info.weekKey ? `${tx().weekLabel(info.weekKey)}${info.partial ? ' · MTD' : ''}` : 'SELECTED WEEK';
    }
  }
  function renderServiceView(rows, chartId, totalsId, periodLabel) {
    const totals = tx().typeTotals(rows);
    setChart(chartId, dualAxisOption(
      totals.map((row) => row.type), totals.map((row) => row.count), totals.map((row) => row.value),
      { count: 'Count', value: 'Value (SDG)' }, { showCountLabels: true }
    ));
    const host = document.getElementById(totalsId);
    if (host) host.textContent = highestSummary(rows, 'type', periodLabel);
  }
  function allMonthsInYear(rows, year) {
    const result = [];
    if (!year) return result;
    const months = tx().aggregateBy(rows, 'month');
    const lastKey = months.length ? months[months.length - 1].key : null;
    const lastMonth = lastKey && lastKey.startsWith(`${year}-`) ? Number(lastKey.slice(5, 7)) : 12;
    for (let month = 1; month <= lastMonth; month += 1) {
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const monthRows = tx().rowsForMonth(rows, key);
      if (monthRows.length) result.push({ key, label: tx().monthLabel(key), ...tx().summarize(monthRows), missing: false });
      else result.push({ key, label: tx().monthLabel(key), count: null, value: null, missing: true });
    }
    return result;
  }
  function allWeeks(rows) {
    const latest = tx().latestWeek(rows);
    if (!latest) return [];
    const [year, month, day] = latest.split('-').map(Number);
    const end = new Date(Date.UTC(year, month - 1, day));
    const first = new Date(Date.UTC(2025, 11, 28));
    const result = [];
    for (let cursor = first.getTime(); cursor <= end.getTime(); cursor += 7 * 86400000) {
      const key = new Date(cursor).toISOString().slice(0, 10);
      const weekRows = tx().rowsForWeek(rows, key);
      result.push({
        key,
        label: tx().weekLabel(key),
        ...(weekRows.length ? tx().summarize(weekRows) : { count: null, value: null }),
        missing: weekRows.length === 0
      });
    }
    return result;
  }
  function setTrendTitle(titleId, points, available, info, weekly) {
    const element = document.getElementById(titleId);
    if (!element) return;
    const fallback = available.length ? available[available.length - 1].key : (points.length ? points[points.length - 1].key : '');
    const dateKey = info.latestDate || fallback || '';
    const year = dateKey.slice(0, 4) || String(new Date().getUTCFullYear());
    if (weekly) {
      element.textContent = `${year} Weekly Trend (Sun-Sat)`;
      return;
    }
    let period = '';
    if (dateKey.length >= 10) {
      const monthKey = dateKey.slice(0, 7);
      const monthNumber = Number(monthKey.slice(5, 7));
      const day = Number(dateKey.slice(8, 10));
      const lastDay = new Date(Date.UTC(Number(year), monthNumber, 0)).getUTCDate();
      if (day > 0 && day < lastDay) {
        const monthName = tx().monthLabel(monthKey).split(' ')[0];
        period = ` (${monthName} = 1-${day} only)`;
      }
    }
    element.textContent = `${year} Monthly Trend${period}`;
  }

  function renderTrend(chartId, noteId, rangeId, titleId, points, kind, changeRows) {
    const available = points.filter((point) => !point.missing);
    const sourceRows = changeRows || (currentData && currentData.rows) || [];
    const info = tx().partialWeekInfo(sourceRows);
    const weekly = kind === 'week';
    setTrendTitle(titleId, points, available, info, weekly);
    const categories = points.map((point) => weekly ? weekShortLabel(point.key) : point.label);
    setChart(chartId, trendOption(
      categories, points.map((point) => point.count), points.map((point) => point.value),
      { count: 'Count', value: 'Value (SDG)' }, weekly
    ));
    const change = weekly ? tx().wowChange(sourceRows) : tx().monthlyChange(sourceRows);
    const last = available[available.length - 1];
    const fmt = (v) => v === null || v === undefined ? 'n/a' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
    const pct = (v, suffix) => {
      if (v === null || v === undefined) return `<span style="color:var(--soft)">n/a ${suffix}</span>`;
      const color = v >= 0 ? 'var(--green)' : 'var(--red)';
      return `<span style="color:${color}">${fmt(v)} ${suffix}</span>`;
    };
    const note = document.getElementById(noteId);
    if (note) {
      if (weekly) {
        note.innerHTML = `Current Week Vol: ${escapeHtml(tx().formatNumber(change.currentCount || 0))} (${pct(change.count, 'WoW')}). Current Week Val: ${escapeHtml(tx().sdgCompactNumber(change.currentValue || 0))} SDG (${pct(change.value, 'WoW')}).`;
      } else if (info.latestDate) {
        const dateParts = info.latestDate.split('-');
        const monthName = tx().monthLabel(`${dateParts[0]}-${dateParts[1]}`).split(' ')[0];
        const previous = change.previousMonth ? tx().monthLabel(change.previousMonth).split(' ')[0] : 'previous month';
        const suffix = `vs full ${previous}`;
        note.innerHTML = `Current Month (${escapeHtml(monthName)} 1-${Number(dateParts[2])}) Vol: ${escapeHtml(tx().formatNumber(change.currentCount || 0))} (${pct(change.count, suffix)}). Val: ${escapeHtml(tx().sdgCompactNumber(change.currentValue || 0))} SDG (${pct(change.value, suffix)}).`;
      } else note.textContent = 'No transaction rows supplied for the latest month.';
    }
    const range = document.getElementById(rangeId);
    if (range) {
      range.textContent = weekly
        ? `${points[0] ? tx().formatLongDate(points[0].key) : ''} → ${points[points.length - 1]?.label || ''}${info.partial ? ' (MTD)' : ''}`
        : `${available[0]?.label || ''} – ${last?.label || ''}${info.through ? ' · MTD' : ''}`;
    }
  }
  function rowsFromPoints(points) {
    /* The change helpers expect raw rows; rebuild minimal rows from the
       aggregated points so month/week deltas stay derived from data. */
    return (points || []).filter((point) => !point.missing && point.key).map((point) => ({
      dateKey: point.key,
      monthKey: /^\d{4}-\d{2}$/.test(point.key) ? point.key : point.key.slice(0, 7),
      weekKey: /^\d{4}-\d{2}-\d{2}$/.test(point.key) ? point.key : point.key,
      channel: 'Channel 1', type: 'Type 1', count: point.count, amount: point.value
    }));
  }
  function renderWow(chartId, noteId, rows, groupBy, weekCount, noteText) {
    const weeks = tx().weekSequence(rows, weekCount || 3).slice(-(weekCount || 3));
    const c = themeColors();
    const option = chartBase();
    option.grid = { left: 8, right: 8, top: 46, bottom: 62, containLabel: true };
    option.legend = { top: 0, right: 2, itemWidth: 10, itemHeight: 10, data: weeks.map((key) => tx().weekLabel(key)), textStyle: { color: c.axis, fontSize: 11 } };
    option.tooltip = { ...option.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' } };
    option.xAxis = {
      type: 'category', data: groupBy.labels, boundaryGap: true,
      axisLabel: { color: c.axis, fontSize: 11, interval: 0, margin: 12, width: 92, overflow: 'break' }
    };
    option.yAxis = {
      type: 'value', min: 0, name: 'COUNT', nameTextStyle: { color: c.axis, fontSize: 11, align: 'left' },
      axisLabel: { color: c.axis, fontSize: 11, formatter: (v) => tx().compactNumber(v) },
      splitLine: { lineStyle: { color: c.grid, type: 'dashed' } }
    };
    option.series = weeks.map((key, index) => ({
      name: tx().weekLabel(key), type: 'bar', barMaxWidth: 38, barCategoryGap: '12%', barGap: '0%',
      itemStyle: { color: MONTH_COLORS[index % MONTH_COLORS.length], borderRadius: [3, 3, 0, 0] },
      label: { show: true, position: 'top', distance: 3, color: c.label, fontSize: 12, fontWeight: 400, formatter: (p) => tx().compactNumber(p.value) },
      labelLayout: { hideOverlap: true },
      data: groupBy.labels.map((label) => {
        const found = groupBy.rows.find((row) => row.label === label && row.weekKey === key);
        return found ? found.count : 0;
      })
    }));
    setChart(chartId, option);
    const note = document.getElementById(noteId);
    if (note) note.textContent = noteText;
  }

  function render(data, selectedWeekKey) {
    refreshChartColors();
    currentData = data;
    if (!window.WeeklyTx) return;
    const rows = (data && data.rows) || [];
    const allAssigned = rows.filter((row) => row && row.channel && row.type);
    /* The Week picker sets the period: YTD and every week view end at the
       selected week, and WoW compares it with the week before it. */
    const selected = selectedWeekKey ? String(selectedWeekKey) : null;
    const assigned = selected ? allAssigned.filter((row) => String(row.weekKey || '') <= selected) : allAssigned;
    const latestWeek = selected || tx().latestWeek(assigned);
    const weekHasData = selected ? tx().rowsForWeek(assigned, selected).length > 0 : true;
    const latestYear = (assigned.reduce((max, row) => String(row.monthKey || '').localeCompare(max) > 0 ? String(row.monthKey) : max, '') || '').slice(0, 4);
    const ytd = tx().rowsYtd(assigned, latestYear);
    const weekRows = tx().rowsForWeek(assigned, latestWeek);
    renderKpis('txnKpiGrid', ytd, assigned, latestWeek, tx().partialWeekInfo((data && data.rows) || []), { weekMissing: !weekHasData });
    renderChannelView(ytd, 'txnChannelYtdChart', 'txnChannelYtdTotals', null, 'YTD');
    renderChannelView(weekRows, 'txnChannelWeekChart', 'txnChannelWeekTotals', 'txnChannelWeekLabel', 'Last Week');
    renderServiceView(ytd, 'txnServiceYtdChart', 'txnServiceYtdTotals', 'YTD');
    renderServiceView(weekRows, 'txnServiceWeekChart', 'txnServiceWeekTotals', 'Last Week');
    renderTrend('txnMonthlyTrendChart', 'txnMonthlyTrendNote', 'txnMonthlyRange', 'txnMonthlyTitle', allMonthsInYear(assigned, latestYear), 'month', assigned);
    renderTrend('txnWeeklyTrendChart', 'txnWeeklyTrendNote', 'txnWeeklyRange', 'txnWeeklyTitle', allWeeks(assigned), 'week', assigned);

    const channelLabels = tx().channelTotals(assigned).map((row) => row.channel);
    const channelRows = [];
    weeksForGroups(assigned, 3).forEach((key) => {
      tx().channelTotals(tx().rowsForWeek(assigned, key)).forEach((row) => channelRows.push({ label: row.channel, weekKey: key, count: row.count }));
    });
    renderWow('txnChannelWowChart', 'txnChannelWowNote', assigned, { labels: channelLabels, rows: channelRows }, 3, 'Tracks Volume (Count) fluctuations across the last 3 operational weeks (Sun–Sat).');

    const typeLabels = tx().typeTotals(assigned).map((row) => row.type);
    const typeRows = [];
    weeksForGroups(assigned, 2).forEach((key) => {
      tx().typeTotals(tx().rowsForWeek(assigned, key)).forEach((row) => typeRows.push({ label: row.type, weekKey: key, count: row.count }));
    });
    renderWow('txnTypeWowChart', 'txnTypeWowNote', assigned, { labels: typeLabels, rows: typeRows }, 2, 'Direct Week-over-Week Volume comparison across all services (PW vs CW, Sun–Sat).');
    window.setTimeout(resize, 100);
  }
  function weeksForGroups(rows, count) {
    return tx().weekSequence(rows, count).slice(-count);
  }

  function setThemeIcons() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const action = isLight ? 'Switch to dark mode' : 'Switch to light mode';
    const button = $('#theme-toggle');
    if (button) { button.setAttribute('aria-label', action); button.title = action; }
  }

  window.WeeklyTxUI = {
    initShell,
    initTopbarAutoHide,
    render,
    resize,
    activate,
    preferredTab,
    setDataStatus,
    setThemeIcons,
    fitNavLabels,
    syncTopbarHeight,
    setSidebarCollapsed
  };
})();
