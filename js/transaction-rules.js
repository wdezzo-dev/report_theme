/* Transaction aggregation and reporting-period rules.
   UMD: CommonJS for the Node parser/tests, window.TransactionRules in the browser.
   No dependencies. All dates are normalized to YYYY-MM-DD / YYYY-MM in UTC. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TransactionRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const DAY_MS = 86400000;
  const EXCEL_EPOCH_OFFSET = 25569; // 1970-01-01 in Excel serial days

  function pad2(value) { return String(value).padStart(2, '0'); }
  function number(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    let text = String(value ?? '').trim();
    if (!text) return 0;
    /* Excel accounting text: "(1,234.50)", "SDG 1,234.50", "94%". */
    const negative = /^\(.*\)$/.test(text);
    text = text.replace(/[()]/g, '').replace(/[^0-9.\-]/g, '');
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) return 0;
    return negative ? -parsed : parsed;
  }

  function dateKeyFromParts(year, month, day) {
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  function parseDateKey(value) {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return dateKeyFromParts(value.getFullYear(), value.getMonth() + 1, value.getDate());
    }
    if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 80000) {
      const date = new Date(Math.round((value - EXCEL_EPOCH_OFFSET) * DAY_MS));
      return dateKeyFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    }
    const text = String(value).trim();
    if (!text) return null;
    const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso) return dateKeyFromParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    /* 01/11/2026 is 1 November in a day-first locale; a value above 12 settles
       the order and an ambiguous one is read day-first. */
    const dmy = text.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (dmy) {
      let day = Number(dmy[1]);
      let month = Number(dmy[2]);
      if (month > 12 && day <= 12) { const swap = day; day = month; month = swap; }
      const year = Number(dmy[3]) < 100 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
      const key = dateKeyFromParts(year, month, day);
      if (key) return key;
    }
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) {
      return dateKeyFromParts(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
    }
    return null;
  }

  function monthKey(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number' && Number.isFinite(value)) {
      const date = parseDateKey(value);
      return date ? date.slice(0, 7) : null;
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}`;
    }
    const text = String(value).trim();
    if (!text) return null;
    const iso = text.match(/^(\d{4})[-/](\d{1,2})/);
    if (iso) return `${iso[1]}-${pad2(Number(iso[2]))}`;
    const monthYear = text.match(/^([A-Za-z]{3,9})[\s\-/]+(\d{2,4})$/);
    if (monthYear) {
      const index = MONTHS.findIndex(month => month.toLowerCase() === monthYear[1].slice(0, 3).toLowerCase());
      if (index < 0) return null;
      const year = Number(monthYear[2]) < 100 ? 2000 + Number(monthYear[2]) : Number(monthYear[2]);
      return `${year}-${pad2(index + 1)}`;
    }
    const date = parseDateKey(text);
    return date ? date.slice(0, 7) : null;
  }

  function monthLabel(key) {
    const match = String(key ?? '').match(/^(\d{4})-(\d{2})$/);
    if (!match) return String(key ?? '');
    const index = Number(match[2]) - 1;
    return index >= 0 && index < 12 ? `${MONTHS[index]} ${match[1]}` : String(key);
  }

  function monthIndex(key) {
    const match = String(key ?? '').match(/^(\d{4})-(\d{2})$/);
    return match ? Number(match[1]) * 12 + Number(match[2]) - 1 : null;
  }

  function indexToMonth(index) {
    const year = Math.floor(index / 12);
    const month = index % 12;
    return `${year}-${pad2(month + 1)}`;
  }

  function monthsBetween(startKey, endKey) {
    const start = monthIndex(startKey);
    const end = monthIndex(endKey);
    if (start === null || end === null || end < start) return [];
    const keys = [];
    for (let index = start; index <= end; index += 1) keys.push(indexToMonth(index));
    return keys;
  }

  function daysInMonth(key) {
    const match = String(key ?? '').match(/^(\d{4})-(\d{2})$/);
    if (!match) return 0;
    return new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
  }

  function isPartialMonth(key, throughDate) {
    const through = parseDateKey(throughDate);
    if (!through || through.slice(0, 7) !== key) return false;
    return Number(through.slice(8, 10)) < daysInMonth(key);
  }

  function naturalCompare(a, b) {
    const na = Number((String(a).match(/(\d+)\s*$/) || [])[1]);
    const nb = Number((String(b).match(/(\d+)\s*$/) || [])[1]);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  }

  function aggregateTransactions(rows, options = {}) {
    const input = Array.isArray(rows) ? rows : [];
    const groups = new Map();
    const maxDateByMonth = new Map();
    let excludedRows = 0;
    let excludedCount = 0;
    let excludedAmount = 0;
    let startDate = null;
    let endDate = null;

    input.forEach(row => {
      const count = number(row?.count);
      const amount = number(row?.amount);
      const channel = String(row?.channel ?? '').trim();
      const type = String(row?.type ?? '').trim();
      const date = parseDateKey(row?.date);
      const month = date ? date.slice(0, 7) : monthKey(row?.month);
      if (date) {
        if (!startDate || date < startDate) startDate = date;
        if (!endDate || date > endDate) endDate = date;
        const current = maxDateByMonth.get(month);
        if (!current || date > current) maxDateByMonth.set(month, date);
      }
      if (!channel || !month || !type) {
        excludedRows += 1;
        excludedCount += count;
        excludedAmount += amount;
        return;
      }
      const key = `${month}\u0000${channel}\u0000${type}`;
      const current = groups.get(key) || { month, channel, type, count: 0, amount: 0 };
      current.count += count;
      current.amount += amount;
      groups.set(key, current);
    });

    const normalized = [...groups.values()].sort((a, b) =>
      (a.month.localeCompare(b.month)) ||
      naturalCompare(a.channel, b.channel) ||
      naturalCompare(a.type, b.type)
    );

    const channelNames = [...new Set(normalized.map(row => row.channel))].sort(naturalCompare);
    const typeNames = [...new Set(normalized.map(row => row.type))].sort(naturalCompare);
    const monthKeys = [...new Set(normalized.map(row => row.month))].sort();
    const latestMonth = monthKeys.length ? monthKeys[monthKeys.length - 1] : null;
    const latestMonthThrough = latestMonth ? (maxDateByMonth.get(latestMonth) || endDate) : null;
    const channelCountTotal = normalized.reduce((sum, row) => sum + row.count, 0);
    const channelAmountTotal = normalized.reduce((sum, row) => sum + row.amount, 0);

    return {
      rows: normalized,
      coverage: {
        sourceRows: input.length,
        excludedRows,
        excludedCount,
        excludedAmount,
        channelCount: channelNames.length,
        typeCount: typeNames.length,
        startDate,
        endDate,
        latestMonth,
        latestMonthThrough,
        latestMonthPartial: latestMonth ? isPartialMonth(latestMonth, latestMonthThrough) : false,
        channelCountTotal,
        channelAmountTotal,
        currency: String(options.currency || 'SDG')
      }
    };
  }

  function summarize(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const value = list.reduce((sum, row) => sum + number(row.amount), 0);
    const count = list.reduce((sum, row) => sum + number(row.count), 0);
    return { value, count, average: count ? value / count : 0 };
  }

  function channelTotals(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const groups = new Map();
    list.forEach(row => {
      const channel = String(row.channel ?? '').trim();
      if (!channel) return;
      const current = groups.get(channel) || { channel, value: 0, count: 0 };
      current.value += number(row.amount);
      current.count += number(row.count);
      groups.set(channel, current);
    });
    const totalValue = [...groups.values()].reduce((sum, row) => sum + row.value, 0);
    return [...groups.values()]
      .sort((a, b) => naturalCompare(a.channel, b.channel))
      .map(row => ({
        ...row,
        average: row.count ? row.value / row.count : 0,
        share: totalValue ? (row.value / totalValue) * 100 : 0
      }));
  }

  function typeTotals(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const groups = new Map();
    list.forEach(row => {
      const type = String(row.type ?? '').trim();
      if (!type) return;
      const current = groups.get(type) || { type, value: 0, count: 0 };
      current.value += number(row.amount);
      current.count += number(row.count);
      groups.set(type, current);
    });
    const totalValue = [...groups.values()].reduce((sum, row) => sum + row.value, 0);
    return [...groups.values()]
      .sort((a, b) => (b.value - a.value) || naturalCompare(a.type, b.type))
      .map(row => ({
        ...row,
        average: row.count ? row.value / row.count : 0,
        share: totalValue ? (row.value / totalValue) * 100 : 0
      }));
  }

  function buildYearToDate(rows, latestMonthKey) {
    const list = Array.isArray(rows) ? rows : [];
    const monthKeys = [...new Set(list.map(row => row.month).filter(Boolean))].sort();
    const latest = latestMonthKey || (monthKeys.length ? monthKeys[monthKeys.length - 1] : null);
    if (!latest) return { months: [], start: null, end: null, firstAvailableIndex: -1, latest: null };
    const year = latest.slice(0, 4);
    const keys = monthsBetween(`${year}-01`, latest);
    const months = keys.map(key => {
      const monthRows = list.filter(row => row.month === key);
      const available = monthRows.length > 0;
      const summary = summarize(monthRows);
      return {
        key,
        label: monthLabel(key),
        count: available ? summary.count : null,
        value: available ? summary.value : null,
        available
      };
    });
    return {
      months,
      start: months[0]?.key || null,
      end: latest,
      firstAvailableIndex: months.findIndex(row => row.available),
      latest
    };
  }

  function latestMonths(rows, count = 3, coverage = null) {
    const keys = [...new Set((Array.isArray(rows) ? rows : []).map(row => row.month).filter(Boolean))].sort();
    return keys.slice(-Math.max(1, count)).map(key => ({
      key,
      label: monthLabel(key),
      partial: Boolean(coverage && coverage.latestMonth === key && coverage.latestMonthPartial)
    }));
  }

  return {
    monthKey,
    monthLabel,
    parseDateKey,
    aggregateTransactions,
    summarize,
    channelTotals,
    typeTotals,
    buildYearToDate,
    latestMonths,
    isPartialMonth,
    monthsBetween,
    daysInMonth,
    naturalCompare
  };
});
