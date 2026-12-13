/* Weekly transaction aggregation helpers.
   UMD: CommonJS for tests, window.WeeklyTx in the browser.
   No dependencies, no network calls, no ES modules. Week keys are Sunday-start
   calendar weeks expressed as YYYY-MM-DD (UTC), e.g. 2025-12-28. All helpers
   are pure and return safe defaults for empty / malformed input. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WeeklyTx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAY_MS = 86400000;
  const EXCEL_EPOCH_OFFSET = 25569; // 1970-01-01 in Excel serial days
  const FORMATTER = typeof Intl !== 'undefined' && Intl.NumberFormat ? new Intl.NumberFormat('en-US') : null;
  const SDG_FORMATTER = typeof Intl !== 'undefined' && Intl.NumberFormat
    ? new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : null;

  /* Resolve optional peer globals lazily so nothing is required at load time. */
  function getRules() {
    if (typeof TransactionRules !== 'undefined' && TransactionRules) return TransactionRules;
    if (typeof module === 'object' && module.exports && typeof require === 'function') {
      try { return require('./transaction-rules.js'); } catch (error) { /* ignore */ }
    }
    return null;
  }
  function getXLSX() {
    if (typeof XLSX !== 'undefined' && XLSX) return XLSX;
    if (typeof module === 'object' && module.exports && typeof require === 'function') {
      try { return require('../libs/xlsx.full.min.js'); } catch (error) { /* ignore */ }
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * Small primitives
   * ------------------------------------------------------------------ */
  function pad2(value) { return String(value).padStart(2, '0'); }

  function number(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const cleaned = String(value ?? '').replace(/[,%\s]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function norm(value) { return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function naturalCompare(a, b) {
    const rules = getRules();
    if (rules && typeof rules.naturalCompare === 'function') return rules.naturalCompare(a, b);
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  }

  function dateKeyFromParts(year, month, day) {
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  /* Build a UTC-midnight Date from a YYYY-MM-DD key, rejecting rollovers. */
  function dateFromKey(key) {
    const match = String(key ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date;
  }

  function dateKey(date) {
    if (!date || Number.isNaN(date.getTime())) return null;
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
  }

  function addDays(date, days) {
    if (!date || Number.isNaN(date.getTime())) return null;
    const copy = new Date(date.getTime());
    copy.setUTCDate(copy.getUTCDate() + days);
    return copy;
  }

  /* Accept Excel serial numbers, Date objects and ISO-ish strings. */
  function parseDate(value) {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) return null;
      return new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      const XLSX = getXLSX();
      const parts = XLSX && XLSX.SSF && typeof XLSX.SSF.parse_date_code === 'function'
        ? XLSX.SSF.parse_date_code(value)
        : null;
      let year;
      let month;
      let day;
      if (parts && Number.isFinite(parts.y)) {
        year = parts.y; month = parts.m; day = parts.d;
      } else {
        const fallback = new Date(Math.round((value - EXCEL_EPOCH_OFFSET) * DAY_MS));
        year = fallback.getUTCFullYear(); month = fallback.getUTCMonth() + 1; day = fallback.getUTCDate();
      }
      const key = dateKeyFromParts(year, month, day);
      return key ? dateFromKey(key) : null;
    }
    const text = String(value).trim();
    if (!text) return null;
    const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso) {
      const key = dateKeyFromParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));
      return key ? dateFromKey(key) : null;
    }
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) {
      return new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * Week / month keys and labels
   * ------------------------------------------------------------------ */
  /* Sunday-start week key for any date. Works for all dates, including those
     before week 1 (2025-12-28): 2025-01-01 -> the week of 2024-12-29. */
  function weekKeyFor(date) {
    const parsed = parseDate(date);
    if (!parsed) return null;
    return dateKey(addDays(parsed, -parsed.getUTCDay()));
  }

  /* Compact Sun-Sat label: 15-21 Nov, 28 Oct - 3 Nov, 28 Dec - 3 Jan. */
  function weekLabel(weekKey) {
    const sunday = dateFromKey(weekKey);
    if (!sunday) return String(weekKey ?? '');
    const saturday = addDays(sunday, 6);
    const startDay = sunday.getUTCDate();
    const endDay = saturday.getUTCDate();
    const startMonth = MONTHS[sunday.getUTCMonth()];
    const endMonth = MONTHS[saturday.getUTCMonth()];
    if (sunday.getUTCFullYear() === saturday.getUTCFullYear() && sunday.getUTCMonth() === saturday.getUTCMonth()) {
      return `${startDay}–${endDay} ${endMonth}`;
    }
    return `${startDay} ${startMonth} – ${endDay} ${endMonth}`;
  }

  function monthLabel(monthKey) {
    const rules = getRules();
    if (rules && typeof rules.monthLabel === 'function') return rules.monthLabel(monthKey);
    const match = String(monthKey ?? '').match(/^(\d{4})-(\d{2})$/);
    if (!match) return String(monthKey ?? '');
    const index = Number(match[2]) - 1;
    return index >= 0 && index < 12 ? `${MONTHS[index]} ${match[1]}` : String(monthKey);
  }

  function formatLongDate(dateKeyValue) {
    const parsed = dateFromKey(dateKeyValue);
    if (!parsed) return String(dateKeyValue ?? '');
    return `${parsed.getUTCDate()} ${MONTHS[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
  }

  function latestWeek(rows) {
    const list = Array.isArray(rows) ? rows : [];
    let latest = null;
    for (let index = 0; index < list.length; index += 1) {
      const row = list[index];
      const source = row && (row.dateKey || row.date || row.weekKey);
      if (!source) continue;
      const key = weekKeyFor(source);
      if (key && (!latest || key > latest)) latest = key;
    }
    return latest;
  }

  /* Last `count` contiguous Sunday-start weeks ending at the latest week.
     Because keys are stepped back in 7-day increments the sequence has no gaps. */
  function weekSequence(rows, count) {
    const requested = Number(count);
    const size = Number.isFinite(requested) ? Math.max(1, Math.floor(requested)) : 4;
    const latest = latestWeek(rows);
    const end = latest ? dateFromKey(latest) : null;
    if (!end) return [];
    const keys = [];
    for (let offset = size - 1; offset >= 0; offset -= 1) {
      const key = dateKey(addDays(end, -offset * 7));
      if (key) keys.push(key);
    }
    return keys;
  }

  /* ------------------------------------------------------------------ *
   * Aggregation
   * ------------------------------------------------------------------ */
  /* keyName: week|weekKey, month|monthKey, channel|product, type|trans_type.
     Weeks/months sort chronologically; channels/types sort by value. */
  function aggregateBy(rows, keyName) {
    const list = Array.isArray(rows) ? rows : [];
    const name = norm(keyName || 'week');
    let mode = 'week';
    let field = 'weekKey';
    let labelFn = weekLabel;
    let chronological = true;
    if (name === 'month' || name === 'monthkey' || name === 'monthly') {
      mode = 'month'; field = 'monthKey'; labelFn = monthLabel; chronological = true;
    } else if (name === 'channel' || name === 'product' || name === 'productschannel') {
      mode = 'channel'; field = 'channel'; labelFn = String; chronological = false;
    } else if (name === 'type' || name === 'transtype' || name === 'transactiontype') {
      mode = 'type'; field = 'type'; labelFn = String; chronological = false;
    }

    const groups = new Map();
    for (let index = 0; index < list.length; index += 1) {
      const row = list[index];
      if (!row) continue;
      let key = row[field];
      if (mode === 'week' && !key) key = weekKeyFor(row.dateKey || row.date);
      if (mode === 'month' && !key) key = String(row.dateKey || row.date || '').slice(0, 7);
      key = String(key ?? '').trim();
      if (!key) continue;
      const group = groups.get(key) || { key, label: labelFn(key), count: 0, value: 0 };
      group.count += number(row.count);
      group.value += number(row.amount);
      groups.set(key, group);
    }

    const result = [];
    groups.forEach(group => {
      result.push({
        key: group.key,
        label: group.label,
        count: group.count,
        value: group.value,
        average: group.count ? group.value / group.count : 0
      });
    });
    if (chronological) {
      result.sort((a, b) => String(a.key).localeCompare(String(b.key)));
    } else {
      result.sort((a, b) => (b.value - a.value) || naturalCompare(a.key, b.key));
    }
    return result;
  }

  function channelTotals(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const groups = new Map();
    for (let index = 0; index < list.length; index += 1) {
      const row = list[index];
      const channel = String((row && row.channel) ?? '').trim();
      if (!channel) continue; // blank-channel rows are excluded from channel views
      const group = groups.get(channel) || { channel, count: 0, value: 0 };
      group.count += number(row.count);
      group.value += number(row.amount);
      groups.set(channel, group);
    }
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
    for (let index = 0; index < list.length; index += 1) {
      const row = list[index];
      const type = String((row && row.type) ?? '').trim();
      if (!type) continue;
      const group = groups.get(type) || { type, count: 0, value: 0 };
      group.count += number(row.count);
      group.value += number(row.amount);
      groups.set(type, group);
    }
    const totalValue = [...groups.values()].reduce((sum, row) => sum + row.value, 0);
    return [...groups.values()]
      .sort((a, b) => (b.value - a.value) || naturalCompare(a.type, b.type))
      .map(row => ({
        ...row,
        average: row.count ? row.value / row.count : 0,
        share: totalValue ? (row.value / totalValue) * 100 : 0
      }));
  }

  function rowsForWeek(rows, weekKey) {
    if (!weekKey) return [];
    const target = String(weekKey);
    return (Array.isArray(rows) ? rows : []).filter(row => row && String(row.weekKey ?? '') === target);
  }

  function rowsForMonth(rows, monthKey) {
    if (!monthKey) return [];
    const target = String(monthKey);
    return (Array.isArray(rows) ? rows : []).filter(row => row && String(row.monthKey ?? '') === target);
  }

  function rowsYtd(rows, year) {
    const target = String(year ?? '').trim();
    if (!/^\d{4}$/.test(target)) return [];
    const prefix = `${target}-`;
    return (Array.isArray(rows) ? rows : []).filter(row => row && String(row.monthKey ?? '').startsWith(prefix));
  }

  function summarize(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const value = list.reduce((sum, row) => sum + number(row && row.amount), 0);
    const count = list.reduce((sum, row) => sum + number(row && row.count), 0);
    return { value, count, average: count ? value / count : 0 };
  }

  /* ------------------------------------------------------------------ *
   * Partial weeks and change helpers
   * ------------------------------------------------------------------ */
  function partialWeekInfo(rows) {
    const empty = {
      partial: false, through: null, rangeLabel: '',
      weekKey: null, latestDate: null, endDateKey: null, sunday: null, saturday: null
    };
    const list = Array.isArray(rows) ? rows : [];
    let latestDate = null;
    for (let index = 0; index < list.length; index += 1) {
      const row = list[index];
      const key = row && (row.dateKey || row.date);
      if (key && (!latestDate || String(key) > latestDate)) latestDate = String(key);
    }
    if (!latestDate) return empty;
    const weekKey = weekKeyFor(latestDate);
    const sunday = weekKey ? dateFromKey(weekKey) : null;
    if (!weekKey || !sunday) return empty;
    const saturdayKey = dateKey(addDays(sunday, 6));
    const complete = latestDate >= saturdayKey;
    return {
      partial: !complete,
      through: formatLongDate(latestDate),
      rangeLabel: complete ? weekLabel(weekKey) : `${weekLabel(weekKey)} (MTD)`,
      weekKey,
      latestDate,
      endDateKey: saturdayKey,
      sunday: weekKey,
      saturday: saturdayKey
    };
  }

  function percentChange(current, previous) {
    if (!Number.isFinite(previous) || previous === 0) return null;
    return ((current - previous) / previous) * 100;
  }

  function monthlyChange(rows) {
    const months = aggregateBy(rows, 'month');
    const latest = months.length ? months[months.length - 1] : null;
    if (months.length < 2) {
      return { count: null, value: null, latestMonth: latest ? latest.key : null, previousMonth: null };
    }
    const current = months[months.length - 1];
    const previous = months[months.length - 2];
    return {
      count: percentChange(current.count, previous.count),
      value: percentChange(current.value, previous.value),
      latestMonth: current.key,
      previousMonth: previous.key,
      currentCount: current.count,
      previousCount: previous.count,
      currentValue: current.value,
      previousValue: previous.value
    };
  }

  function wowChange(rows) {
    const weeks = aggregateBy(rows, 'week');
    const latest = weeks.length ? weeks[weeks.length - 1] : null;
    if (weeks.length < 2) {
      return { count: null, value: null, currentWeek: latest ? latest.key : null, previousWeek: null };
    }
    const current = weeks[weeks.length - 1];
    const previous = weeks[weeks.length - 2];
    return {
      count: percentChange(current.count, previous.count),
      value: percentChange(current.value, previous.value),
      currentWeek: current.key,
      previousWeek: previous.key,
      currentCount: current.count,
      previousCount: previous.count,
      currentValue: current.value,
      previousValue: previous.value
    };
  }

  /* ------------------------------------------------------------------ *
   * Formatting (compact figures for charts/KPIs, exact for tooltips)
   * ------------------------------------------------------------------ */
  function formatNumber(value) {
    const amount = number(value);
    return FORMATTER ? FORMATTER.format(Math.round(amount)) : String(Math.round(amount));
  }

  function compactNumber(value) {
    const amount = number(value);
    const abs = Math.abs(amount);
    if (abs >= 1e9) return `${(amount / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${(amount / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `${(amount / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}K`;
    return formatNumber(amount);
  }

  function compactSdg(value) {
    const amount = number(value);
    const abs = Math.abs(amount);
    if (abs >= 1e9) return `SDG ${(amount / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `SDG ${(amount / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `SDG ${(amount / 1e3).toFixed(1)}K`;
    return `SDG ${formatNumber(amount)}`;
  }

  function exactSdg(value) {
    const amount = number(value);
    return `SDG ${SDG_FORMATTER ? SDG_FORMATTER.format(amount) : amount.toFixed(2)}`;
  }

  function sdgCompactNumber(value) { return compactSdg(value).replace(/^SDG\s/, ''); }

  /* ------------------------------------------------------------------ *
   * Workbook import
   * ------------------------------------------------------------------ */
  function normalizeChannel(value) {
    const text = String(value ?? '').trim();
    const match = text.match(/^channel\s*[-#]?\s*(\d+)$/i);
    return match ? `Channel ${Number(match[1])}` : text;
  }

  function normalizeType(value) {
    const text = String(value ?? '').trim();
    const match = text.match(/^type\s*[-#]?\s*(\d+)$/i);
    return match ? `Type ${Number(match[1])}` : text;
  }

  /* Read the raw "Transactions" sheet and return one aggregate row per
     day/channel/type combination. Rows with an unusable date or a blank
     channel are counted as excluded but are not dropped before aggregation
     consumers can report them. */
  function parseWorkbook(input) {
    const empty = {
      rows: [], sourceRows: 0, startDate: null, endDate: null,
      latestDate: null, latestWeek: null, excludedRows: 0
    };
    const XLSX = getXLSX();
    if (!XLSX || !XLSX.utils || !XLSX.utils.sheet_to_json || !input) return empty;

    let workbook;
    try {
      workbook = (input && input.SheetNames && input.Sheets) ? input : XLSX.read(input, { type: 'array' });
    } catch (error) { return empty; }
    const sheetNames = workbook.SheetNames || [];
    function readSheet(name) {
      try {
        return XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
      } catch (error) { return []; }
    }
    const headerAliases = {
      date: ['event_dt', 'event date', 'date', 'reporting date', 'transaction date'],
      channel: ['product', 'channel', 'transaction channel', 'product channel'],
      type: ['trans_type', 'transaction type', 'type'],
      count: ['transactions count', 'transaction count', 'count', 'trans count', 'trans_count'],
      amount: ['transactions amount', 'transaction amount', 'amount', 'trans amount', 'trans_amount']
    };
    function isTransactionHeader(row) {
      if (!Array.isArray(row)) return false;
      const cells = row.map(cell => norm(cell));
      return Object.keys(headerAliases).every(field =>
        headerAliases[field].some(alias => cells.includes(norm(alias))));
    }

    /* Prefer a conventionally named sheet, then inspect the remaining sheets
       from the last one backwards so a transaction table can live in the
       weekly report workbook under any name or position. */
    const candidates = [];
    function addCandidate(name) {
      if (name && workbook.Sheets[name] && !candidates.includes(name)) candidates.push(name);
    }
    addCandidate(sheetNames.find(name => norm(name) === 'transactions'));
    addCandidate(sheetNames.find(name => /trans/i.test(String(name))));
    sheetNames.slice().reverse().forEach(addCandidate);

    let matrix = null;
    let headers = null;
    for (const name of candidates) {
      const rows = readSheet(name);
      if (!rows.length) continue;
      const limit = Math.min(8, rows.length);
      for (let index = 0; index < limit; index += 1) {
        if (!isTransactionHeader(rows[index])) continue;
        headers = rows[index].map(header => String(header ?? '').trim());
        matrix = rows.slice(index + 1);
        break;
      }
      if (matrix) break;
    }
    if (!matrix || !headers) return empty;
    function columnIndex(aliases) {
      for (let index = 0; index < aliases.length; index += 1) {
        const wanted = norm(aliases[index]);
        const found = headers.findIndex(header => norm(header) === wanted);
        if (found >= 0) return found;
      }
      return -1;
    }
    const dateColumn = columnIndex(['event_dt', 'event date', 'date', 'reporting date', 'transaction date']);
    const channelColumn = columnIndex(['product', 'channel', 'transaction channel', 'product channel']);
    const typeColumn = columnIndex(['trans_type', 'transaction type', 'type']);
    const countColumn = columnIndex(['transactions count', 'transaction count', 'count', 'trans count', 'trans_count']);
    const amountColumn = columnIndex(['transactions amount', 'transaction amount', 'amount', 'trans amount', 'trans_amount']);
    const cell = (row, index) => (index >= 0 ? row[index] : undefined);

    const rows = [];
    let excludedRows = 0;
    for (let index = 0; index < matrix.length; index += 1) {
      const raw = matrix[index];
      if (!Array.isArray(raw) || !raw.some(value => value !== null && value !== '' && value !== undefined)) continue;
      const parsed = parseDate(cell(raw, dateColumn));
      if (!parsed) { excludedRows += 1; continue; }
      const dateKeyValue = dateKey(parsed);
      const channel = normalizeChannel(cell(raw, channelColumn));
      if (!channel) excludedRows += 1;
      rows.push({
        dateKey: dateKeyValue,
        monthKey: dateKeyValue.slice(0, 7),
        weekKey: dateKey(addDays(parsed, -parsed.getUTCDay())),
        channel,
        type: normalizeType(cell(raw, typeColumn)),
        count: number(cell(raw, countColumn)),
        amount: number(cell(raw, amountColumn))
      });
    }

    rows.sort((a, b) =>
      a.dateKey.localeCompare(b.dateKey) ||
      naturalCompare(a.channel, b.channel) ||
      naturalCompare(a.type, b.type)
    );

    let startDate = null;
    let endDate = null;
    for (let index = 0; index < rows.length; index += 1) {
      const key = rows[index].dateKey;
      if (!startDate || key < startDate) startDate = key;
      if (!endDate || key > endDate) endDate = key;
    }

    return {
      rows,
      sourceRows: matrix.length,
      startDate,
      endDate,
      latestDate: endDate,
      latestWeek: latestWeek(rows),
      excludedRows
    };
  }

  return {
    // dates, weeks and months
    parseDate, weekKeyFor, weekLabel, monthLabel, formatLongDate,
    latestWeek, weekSequence,
    // aggregation
    aggregateBy, channelTotals, typeTotals, summarize,
    rowsForWeek, rowsForMonth, rowsYtd,
    // period helpers
    partialWeekInfo, monthlyChange, wowChange,
    // formatting
    compactSdg, exactSdg, compactNumber, formatNumber,
    sdgCompactNumber, formatSdg: compactSdg, formatSdgExact: exactSdg,
    // import and normalization
    parseWorkbook, normalizeChannel, normalizeType
  };
});
