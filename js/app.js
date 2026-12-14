(() => {
  'use strict';

  let COLORS = ['#4dcbbb', '#b79cff', '#f2bd68', '#7bb9ff', '#8bd2a8'];
  let CHANNEL_COLORS = { Voice: '#f2bd68', WhatsApp: '#35d978', 'Social Media': '#b79cff' };
  function refreshChartColors() {
    const css = getComputedStyle(document.documentElement);
    const read = (name, fallback) => (css.getPropertyValue(name) || '').trim() || fallback;
    COLORS = [
      read('--chart-1', '#4dcbbb'), read('--chart-2', '#b79cff'), read('--chart-3', '#f2bd68'),
      read('--chart-4', '#7bb9ff'), read('--chart-5', '#8bd2a8')
    ];
    CHANNEL_COLORS = {
      Voice: read('--chart-3', '#f2bd68'),
      WhatsApp: read('--green', '#35d978'),
      'Social Media': read('--chart-2', '#b79cff')
    };
  }
  refreshChartColors();
  // AHT colour rules approved by the team: Voice and WhatsApp AHT must sit
  // between 5 and 8 minutes (below 5 or above 8 turns red); Social Media must
  // stay under 1 minute (1.0 minutes or more turns red).
  const AHT_BANDS = {
    Voice: { min: 5, max: 8 },
    WhatsApp: { min: 5, max: 8 },
    'Social Media': { min: null, max: 1, maxInclusive: true }
  };

  function ahtBandRed(band, value) {
    if (!band || value === null || value === undefined) return false;
    if (band.min !== null && value < band.min) return true;
    if (band.max !== null && (band.maxInclusive ? value >= band.max : value > band.max)) return true;
    return false;
  }

  function ahtBandStatusText(band, value) {
    if (value === null || !band || (band.min === null && band.max === null)) return 'no band configured';
    if (band.min !== null && value < band.min) return `↓ ${minuteText(band.min - value)} below the band · band ${minuteText(band.min)}–${minuteText(band.max)}`;
    if (band.max !== null && (band.maxInclusive ? value >= band.max : value > band.max)) return `↑ ${minuteText(value - band.max)} over the ${minuteText(band.max)} min limit`;
    if (band.min !== null) return `Within the ${minuteText(band.min)}–${minuteText(band.max)} min band`;
    return `Under the ${minuteText(band.max)} min limit`;
  }
  const chartInstances = new Map();
  let reportData = window.SERVICE_PULSE_DEMO || null;
  let transactionData = window.WEEKLY_TRANSACTION_DEMO || null;
  let toastTimer = null;
  let selectedWeek = null; // null = latest
  let opsTimelineYear = null; // null = follow the selected week's year
  let opsTimelineYearManual = false;
  let currentSourceName = null;
  const STORAGE_KEY = 'servicePulseWeeklyStateV1';

  function readSavedState() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); }
    catch (error) { console.warn('Could not read the saved weekly state.', error); return null; }
  }

  function writeSavedState(patch) {
    try {
      const current = readSavedState() || {};
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
      return true;
    } catch (error) {
      console.warn('Could not save the weekly state in this browser.', error);
      return false;
    }
  }

  function clearSavedState() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (error) { console.warn('Could not clear the saved weekly state.', error); }
  }

  const WEEKLY_PREPARED_CSV_SHEETS = [
    'Weekly Summary', 'Enquiry Topics', 'AHT by Channel', 'AHT Topics',
    'Complaints KPIs', 'Complaint Topics', 'Targets', 'agent activity',
    'agent activity logs', 'Transactions', 'Operations Projects',
    'Operations Summary'
  ];

  /* Excel-exported CSV can carry a byte-order mark, semicolon/tab separators,
     quoted fields with commas, and numbers written with thousands separators,
     which a plain comma split turns into extra columns. Normalise the text
     before SheetJS reads it so an Excel-saved CSV still loads correctly. */
  function detectCsvDelimiter(text) {
    const sample = String(text || '').split(/\r?\n/).slice(0, 12).join('\n');
    const counts = { ',': 0, ';': 0, '\t': 0, '|': 0 };
    let quoted = false;
    for (let i = 0; i < sample.length; i += 1) {
      const char = sample[i];
      if (char === '"') { quoted = !quoted; continue; }
      if (quoted) continue;
      if (counts[char] !== undefined) counts[char] += 1;
    }
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || ',';
  }

  function splitCsvRows(text, delimiter) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    const pushField = () => { row.push(field); field = ''; };
    const pushRow = () => { pushField(); rows.push(row); row = []; };
    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];
      if (quoted) {
        if (char === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 1; }
          else quoted = false;
        } else field += char;
        continue;
      }
      if (char === '"' && field === '') { quoted = true; continue; }
      if (char === delimiter) { pushField(); continue; }
      if (char === '\r') { if (text[i + 1] === '\n') i += 1; pushRow(); continue; }
      if (char === '\n') { pushRow(); continue; }
      field += char;
    }
    if (field !== '' || row.length) pushRow();
    return rows;
  }

  function repairCsvRows(rows) {
    const clean = rows.filter(row => row.some(cell => String(cell).trim() !== ''));
    if (!clean.length) return clean;
    const headerWidth = clean[0].length;
    return clean.map((row, index) => {
      if (index === 0 || row.length <= headerWidth) return row;
      const merged = [];
      row.forEach(cell => {
        const text = String(cell).trim();
        const previous = merged.length ? String(merged[merged.length - 1]).trim() : '';
        if (/^\d{3}(\.[0-9]+)?$/.test(text) && /[\d]$/.test(previous)) {
          merged[merged.length - 1] = `${previous},${text}`;
        } else {
          merged.push(cell);
        }
      });
      return merged;
    });
  }

  function csvTextToWorksheet(text) {
    if (!window.XLSX) return null;
    const normalized = String(text ?? '').replace(/^\uFEFF/, '');
    if (!normalized.trim()) return null;
    const rows = repairCsvRows(splitCsvRows(normalized, detectCsvDelimiter(normalized)));
    if (!rows.length) return null;
    return XLSX.utils.aoa_to_sheet(rows);
  }

  function buildWorkbookFromCsvTexts(textMap, sheetNames = WEEKLY_PREPARED_CSV_SHEETS) {
    const workbook = { SheetNames: [], Sheets: {} };
    const lookup = new Map();
    Object.entries(textMap || {}).forEach(([key, value]) => {
      const text = String(value ?? '');
      const base = String(key).replace(/\.csv$/i, '').trim().toLowerCase();
      if (base) lookup.set(base, text);
    });
    for (const name of sheetNames) {
      const text = lookup.get(name.toLowerCase());
      if (!text || !text.trim()) continue;
      const sheet = csvTextToWorksheet(text);
      if (!sheet) continue;
      workbook.SheetNames.push(name);
      workbook.Sheets[name] = sheet;
    }
    return workbook.SheetNames.length ? workbook : null;
  }

  const MONTHLY_PREPARED_CSV_SHEETS = [
    'Monthly Overview', 'Enquiry Channels', 'Enquiry Topics', 'Complaint Topics',
    'Escalation', 'AHT', 'AHT Targets', 'AHT Topics', 'SLA', 'QA Summary',
    'QA Top 5', 'Operations Summary', 'Operations Projects',
    'Social Media Performance', 'Social Media Content Format',
    'Transactions', 'agent activity', 'agent activity logs',
    'agent network directory', 'agent network performance'
  ];

  function classifyFolderFiles(fileList) {
    const files = [...(fileList || [])].filter((file) => file && !file.name.startsWith('~$'));
    const monthly = [];
    const weekly = [];
    const workbooks = [];
    for (const file of files) {
      const rel = String(file.webkitRelativePath || file.name).replace(/\\/g, '/');
      const lowerParts = rel.split('/').filter(Boolean).map((part) => part.toLowerCase());
      const isCsv = /\.csv$/i.test(file.name);
      const isXlsx = /\.(xlsx|xls)$/i.test(file.name);
      if (isCsv) {
        const monthIdx = lowerParts.lastIndexOf('monthly');
        const weekIdx = lowerParts.lastIndexOf('weekly');
        if (weekIdx !== -1 && weekIdx > monthIdx) { weekly.push(file); continue; }
        if (monthIdx !== -1) { monthly.push(file); continue; }
        const base = file.name.replace(/\.csv$/i, '').trim().toLowerCase();
        const inWeekly = WEEKLY_PREPARED_CSV_SHEETS.some((name) => name.toLowerCase() === base);
        const inMonthly = MONTHLY_PREPARED_CSV_SHEETS.some((name) => name.toLowerCase() === base);
        if (inWeekly) weekly.push(file);
        if (inMonthly) monthly.push(file);
      } else if (isXlsx) {
        workbooks.push(file);
      }
    }
    return { monthly, weekly, workbooks };
  }

  async function readFilesAsTextMap(files) {
    const map = {};
    for (const file of files || []) {
      const base = String(file.name || '').replace(/\.csv$/i, '').trim();
      if (!base) continue;
      map[base] = await file.text();
    }
    return map;
  }

  async function loadFolderCsvData(classified, label) {
    const monthlyTextMap = classified.monthly.length ? await readFilesAsTextMap(classified.monthly) : null;
    const weeklyTextMap = classified.weekly.length ? await readFilesAsTextMap(classified.weekly) : null;
    const sourceLabel = label || 'selected folder';

    if (monthlyTextMap && Object.keys(monthlyTextMap).length) {
      try {
        const target = window.parent && window.parent !== window ? window.parent : window;
        target.postMessage({
          type: 'service-pulse:folder-data',
          monthly: monthlyTextMap,
          weekly: weeklyTextMap,
          label: sourceLabel,
          source: 'weekly'
        }, '*');
      } catch (error) { console.warn('Could not distribute folder data', error); }
    }

    if (weeklyTextMap && Object.keys(weeklyTextMap).length) {
      const workbook = buildWorkbookFromCsvTexts(weeklyTextMap, WEEKLY_PREPARED_CSV_SHEETS);
      if (!workbook) {
        showToast('No recognised weekly CSV files were found in the selected folder.', true);
        return false;
      }
      return applyPreparedWeeklyWorkbook(workbook, `${sourceLabel} (weekly CSV)`, { notice: false, toast: 'Weekly data loaded from folder.' });
    }

    if (monthlyTextMap && Object.keys(monthlyTextMap).length) {
      showToast('Monthly CSV files detected. Open the Monthly report to view them.');
      return true;
    }
    return false;
  }

  async function loadPreparedWeeklyCsv() {
    const workbook = { SheetNames: [], Sheets: {} };
    for (const name of WEEKLY_PREPARED_CSV_SHEETS) {
      try {
        const response = await fetch('/data/csv/weekly/' + encodeURIComponent(name) + '.csv', { cache: 'no-store' });
        if (!response.ok) { console.warn('Prepared weekly CSV missing: ' + name); continue; }
        const text = await response.text();
        if (!text.trim()) continue;
        const sheet = csvTextToWorksheet(text);
        if (!sheet) continue;
        workbook.SheetNames.push(name);
        workbook.Sheets[name] = sheet;
      } catch (error) { console.warn('Could not read prepared weekly CSV ' + name, error); }
    }
    return workbook.SheetNames.includes('Weekly Summary') ? workbook : null;
  }

  function applyPreparedWeeklyWorkbook(workbook, sourceName, options = {}) {
    if (!workbook) return false;
    try {
      const parsed = parseWorkbook(workbook);
      reportData = parsed;
      if (window.WeeklyTx) {
        const tx = window.WeeklyTx.parseWorkbook(workbook);
        if (tx && tx.rows && tx.rows.length) transactionData = tx;
      }
      renderAll(reportData, sourceName);
      const status = $('#source-status');
      if (status) status.textContent = String(sourceName || '').toUpperCase().includes('PREPARED') ? 'PREPARED CSV' : 'LOADED DATA';
      if (options.toast) showToast(options.toast);
      if (options.notice !== false) showToast(`Loaded ${sourceName}.`);
      return true;
    } catch (error) {
      console.error('Could not load prepared weekly data', error);
      if (options.errorNotice !== false) showToast(error.message || 'Could not load prepared weekly data.', true);
      return false;
    }
  }

  async function bootstrapPreparedWeeklyData(options = {}) {
    const workbook = await loadPreparedWeeklyCsv();
    if (!workbook) {
      if (options.userInitiated) showToast('No prepared weekly data found to refresh.', true);
      return false;
    }
    const ok = applyPreparedWeeklyWorkbook(workbook, 'prepared CSV', options);
    if (!ok && options.userInitiated) showToast('Could not refresh prepared weekly data.', true);
    return ok;
  }

  async function refreshPreparedWeeklyData() {
    showToast('Refreshing data…');
    await bootstrapPreparedWeeklyData({ userInitiated: true, toast: 'Data refreshed.', notice: false });
  }

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const asNumber = (value) => {
    if (value === null || value === undefined || value === '' || String(value).trim().toUpperCase() === 'N/A') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const raw = String(value).trim();
    const isPercentText = raw.endsWith('%');
    /* Excel accounting text: "(1,234.50)", "SDG 1,234.50", "2.8 days". */
    const negative = /^\(.*\)$/.test(raw);
    const n = Number(raw.replace(/[()]/g, '').replace(/[^0-9.\-]/g, ''));
    if (!Number.isFinite(n)) return null;
    const result = isPercentText ? n / 100 : n;
    return negative ? -result : result;
  };
  const numberText = (value) => value === null || value === undefined ? 'N/A' : Math.round(value).toLocaleString('en-US');
  const percentText = (value) => value === null || value === undefined ? 'N/A' : `${(value * 100).toFixed(1)}%`;
  const minuteText = (minutes) => {
    if (minutes === null || minutes === undefined || !Number.isFinite(Number(minutes))) return 'N/A';
    const totalSeconds = Math.round(Number(minutes) * 60);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  /* Pick readable inside-slice label text for a given slice colour by WCAG
     contrast (ported from the monthly dashboard's aht-color.js): whichever of
     the dark ink or white has the higher contrast ratio against the colour. */
  const LABEL_DARK_INK = '#14232b';
  function labelColorOn(bg) {
    const rgb = [1, 3, 5].map((i) => parseInt(String(bg).slice(i, i + 2), 16));
    if (!rgb.every(Number.isFinite)) return LABEL_DARK_INK;
    const linear = (value) => {
      const channel = Math.min(1, Math.max(0, value / 255));
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    };
    const luminance = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
    const darkRatio = (luminance + 0.05) / 0.06807; // 0.01807 = luminance of #14232b
    const whiteRatio = 1.05 / (luminance + 0.05);
    return darkRatio >= whiteRatio ? LABEL_DARK_INK : '#FFFFFF';
  }
  const sum = (values) => values.reduce((a, b) => a + (Number.isFinite(Number(b)) ? Number(b) : 0), 0);
  const safeDivide = (a, b) => b ? a / b : null;
  const getLatest = (rows) => {
    const arr = rows || [];
    if (!arr.length) return null;
    if (selectedWeek && arr[0] && Object.prototype.hasOwnProperty.call(arr[0], 'week')) {
      const found = arr.find((w) => w.week === selectedWeek);
      if (found) return found;
    }
    return arr[arr.length - 1];
  };
  const weekLabels = (data) => (data?.weeks || []).map((w) => w.week);
  const lastFour = (rows) => {
    const arr = rows || [];
    if (!arr.length) return [];
    if (selectedWeek && arr[0] && Object.prototype.hasOwnProperty.call(arr[0], 'week')) {
      const idx = arr.findIndex((w) => w.week === selectedWeek);
      const end = idx >= 0 ? idx + 1 : arr.length;
      return arr.slice(Math.max(0, end - 4), end);
    }
    return arr.slice(-4);
  };

  function ensureSelectedWeek(data) {
    const weeks = data?.weeks || [];
    if (!weeks.length) { selectedWeek = null; return null; }
    if (selectedWeek && weeks.some((w) => w.week === selectedWeek)) return selectedWeek;
    selectedWeek = weeks[weeks.length - 1].week;
    return selectedWeek;
  }
  function getSelectedWeekRow(data) {
    const weeks = data?.weeks || [];
    ensureSelectedWeek(data);
    return weeks.find((w) => w.week === selectedWeek) || getLatest(weeks);
  }
  function weekWindow(rows, n = 4) {
    const arr = rows || [];
    if (!arr.length) return [];
    const idx = selectedWeek ? arr.findIndex((w) => w.week === selectedWeek) : arr.length - 1;
    const end = idx >= 0 ? idx + 1 : arr.length;
    return arr.slice(Math.max(0, end - n), end);
  }
  function selectedWeekLabel() { return selectedWeek || 'N/A'; }
  function hasRowsForWeek(rows, week, key = 'week') {
    if (!week) return false;
    return (rows || []).some((r) => String(r?.[key] ?? '').trim() === week);
  }
  function missingWeekSections(data, week) {
    const missing = [];
    if (!hasRowsForWeek(data?.weeks, week)) missing.push('Weekly Summary');
    if (!hasRowsForWeek(data?.enquiryTopics, week)) missing.push('Enquiry Topics');
    if (!hasRowsForWeek(data?.ahtByChannel, week)) missing.push('AHT by Channel');
    if (!hasRowsForWeek(data?.ahtTopics, week)) missing.push('AHT Topics');
    if (!hasRowsForWeek(data?.complaintsKpis, week)) missing.push('Complaints KPIs');
    if (!hasRowsForWeek(data?.complaintTopics, week)) missing.push('Complaint Topics');
    return missing;
  }
  function renderMissingNote(targetSelector, week, sectionName) {
    const el = typeof targetSelector === 'string' ? document.querySelector(targetSelector) : targetSelector;
    if (!el) return;
    el.innerHTML = `<div class="empty-note" role="status">Data not available for ${escapeHtml(week || 'selected week')}${sectionName ? ` (${escapeHtml(sectionName)})` : ''}.</div>`;
  }

  function showToast(message, isError = false) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.style.borderColor = isError ? 'var(--red)' : 'var(--line)';
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3400);
  }

  function normaliseHeader(value) {
    return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function rowValue(row, candidates) {
    const entries = Object.entries(row || {});
    for (const candidate of candidates) {
      const norm = normaliseHeader(candidate);
      const found = entries.find(([key]) => normaliseHeader(key) === norm);
      if (found) return found[1];
    }
    return null;
  }

  function sheetRows(workbook, sheetName) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return [];
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, blankrows: false });
    const first = Array.isArray(aoa[0]) ? aoa[0].map((value) => normaliseHeader(value)) : [];
    const known = new Set(['weeklabel','week','weekstart','weekend','channel','metric','agentname','user','ticket','date','enquirytopic','complainttopic','totalenquiries','voice','whatsapp','socialmedia','complaints','ahtminutes','targetvalue','no','agentstatus']);
    const range = first.some((header) => known.has(header)) ? 0 : 3;
    return XLSX.utils.sheet_to_json(sheet, { range, defval: null, raw: true, blankrows: false });
  }

  function sheetRowsAny(workbook, names) {
    for (const name of names) {
      const rows = sheetRows(workbook, name);
      if (rows.length) return rows;
    }
    return [];
  }

  function parseWorkbook(input) {
    const workbook = (input && input.SheetNames && input.Sheets)
      ? input
      : XLSX.read(input, { type: 'array', cellDates: true });
    const summaryRows = sheetRows(workbook, 'Weekly Summary');
    if (!summaryRows.length) throw new Error('The workbook needs a "Weekly Summary" sheet with headers in row 4.');

    const weeks = summaryRows.map((row) => {
      const voice = asNumber(rowValue(row, ['Voice']));
      const whatsapp = asNumber(rowValue(row, ['WhatsApp', 'Whatsapp']));
      const socialMedia = asNumber(rowValue(row, ['Social Media', 'SM']));
      const totalEntered = asNumber(rowValue(row, ['Total Enquiries', 'Total Enquiries Count']));
      const week = rowValue(row, ['Week Label', 'Week']);
      if (week === null || week === undefined || String(week).trim() === '') return null;
      return {
        week: String(week).trim(),
        weekStart: rowValue(row, ['Week Start']),
        weekEnd: rowValue(row, ['Week End']),
        voice, whatsapp, socialMedia,
        totalEnquiries: totalEntered ?? sum([voice, whatsapp, socialMedia]),
        growth: asNumber(rowValue(row, ['Week-on-week Growth', 'Growth'])),
      };
    }).filter(Boolean);

    const weekSortKey = (w) => {
      const raw = w?.weekStart ?? w?.weekEnd ?? '';
      if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.getTime();
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) return Math.round((raw - 25569) * 86400000);
      const text = String(raw ?? '').trim();
      const iso = text.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
      if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
      const d = new Date(text);
      if (!Number.isNaN(d.getTime())) return d.getTime();
      // Fallback: parse label like OctW2 / NovW1
      const m = String(w?.week || '').match(/^([A-Za-z]{3})W(\d)$/i);
      if (m) {
        const months = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
        const mon = months[m[1].toLowerCase()] || 99;
        return new Date(2000, mon - 1, Number(m[2])).getTime();
      }
      return Number.MAX_SAFE_INTEGER;
    };
    weeks.sort((a,b) => weekSortKey(a) - weekSortKey(b) || String(a.week).localeCompare(String(b.week)));

    if (!weeks.length) throw new Error('No reporting weeks were found in "Weekly Summary".');

    // Keep all weeks from CSV (full history). Missing week/sheet data is handled per-section at render time.
    const labels = new Set(weeks.map((w) => w.week));
    const enquiryTopics = sheetRows(workbook, 'Enquiry Topics').map((row) => {
      const voice = asNumber(rowValue(row, ['Voice']));
      const whatsapp = asNumber(rowValue(row, ['WhatsApp', 'Whatsapp']));
      const socialMedia = asNumber(rowValue(row, ['Social Media', 'SM']));
      const total = asNumber(rowValue(row, ['Total']));
      const week = String(rowValue(row, ['Week Label', 'Week']) ?? '').trim();
      const topic = String(rowValue(row, ['Enquiry Topic', 'Topic']) ?? '').trim();
      if (!week || !topic) return null;
      return { week, topic, voice, whatsapp, socialMedia, total: total ?? sum([voice, whatsapp, socialMedia]) };
    }).filter(Boolean);

    const ahtByChannel = sheetRows(workbook, 'AHT by Channel').map((row) => {
      const week = String(rowValue(row, ['Week Label', 'Week']) ?? '').trim();
      const channel = String(rowValue(row, ['Channel']) ?? '').trim();
      if (!week || !channel) return null;
      return {
        week, channel,
        ahtMinutes: asNumber(rowValue(row, ['AHT Minutes', 'Average AHT Minutes'])),
        targetMinutes: asNumber(rowValue(row, ['Target Minutes', 'AHT Target Minutes']))
      };
    }).filter(Boolean);

    const ahtTopics = sheetRows(workbook, 'AHT Topics').map((row) => {
      const week = String(rowValue(row, ['Week Label', 'Week']) ?? '').trim();
      const channel = String(rowValue(row, ['Channel']) ?? '').trim();
      const topic = String(rowValue(row, ['Enquiry Topic', 'Topic']) ?? '').trim();
      if (!week || !channel || !topic) return null;
      return {
        week, channel, topic,
        enquiries: asNumber(rowValue(row, ['Enquiry Count', 'Enquiries', 'Count'])),
        ahtMinutes: asNumber(rowValue(row, ['AHT Minutes', 'Average AHT Minutes']))
      };
    }).filter(Boolean);

    const complaintsKpis = sheetRows(workbook, 'Complaints KPIs').map((row) => {
      const week = String(rowValue(row, ['Week Label', 'Week']) ?? '').trim();
      if (!week) return null;
      return {
        week,
        complaints: asNumber(rowValue(row, ['Complaints', 'Complaint', 'Number of Complaints'])),
        serviceRequests: asNumber(rowValue(row, ['Service Requests', 'Service Request', 'Number of Service Requests'])),
        resolved: asNumber(rowValue(row, ['Resolved Issues', 'Resolved', 'Issues Resolved'])),
        unresolved: asNumber(rowValue(row, ['Unresolved Issues', 'Unresolved', 'Unresolved Tickets'])),
        escalationRate: asNumber(rowValue(row, ['Escalation Rate'])),
        tatDays: asNumber(rowValue(row, ['TAT Days', 'Average TAT Days', 'Average TAT (Days)', 'Average Resolution Time'])),
        slaCompliance: asNumber(rowValue(row, ['SLA Compliance', 'SLA'])),
        resolutionRate: asNumber(rowValue(row, ['Resolution Rate', 'Resolution Rate Resolved']))
      };
    }).filter(Boolean);

    const complaintTopics = sheetRows(workbook, 'Complaint Topics').map((row) => {
      const week = String(rowValue(row, ['Week Label', 'Week']) ?? '').trim();
      const topic = String(rowValue(row, ['Complaint Topic', 'Topic']) ?? '').trim();
      const count = asNumber(rowValue(row, ['Complaint Count', 'Complaints', 'Count']));
      if (!week || !topic) return null;
      return { week, topic, count };
    }).filter(Boolean);

    const targetRows = sheetRows(workbook, 'Targets');
    const targets = {
      aht: { Voice: 5, WhatsApp: 8, 'Social Media': 1 },
      escalationRate: 0.10,
      tatDays: 3,
      slaCompliance: 0.90,
      resolutionRate: 0.95
    };
    targetRows.forEach((row) => {
      const metric = String(rowValue(row, ['Metric']) ?? '').trim().toLowerCase();
      const channel = String(rowValue(row, ['Channel']) ?? '').trim();
      const value = asNumber(rowValue(row, ['Target Value', 'Target']));
      if (value === null) return;
      if (metric === 'aht' && channel) targets.aht[channel] = value;
      if (metric === 'escalation rate') targets.escalationRate = value;
      if (metric === 'tat') targets.tatDays = value;
      if (metric === 'sla compliance') targets.slaCompliance = value;
      if (metric === 'resolution rate') targets.resolutionRate = value;
    });
    // AHT by Channel row-level targets take precedence over the general Targets sheet.
    ahtByChannel.forEach((row) => {
      if (row.targetMinutes !== null) targets.aht[row.channel] = row.targetMinutes;
    });

    const agents = sheetRowsAny(workbook, ['agent activity', 'Agent Activity', 'Agent Activities', 'agent activities']).map((row) => {
      const user = rowValue(row, ['user', 'User ID', 'username', 'User Name']);
      const name = rowValue(row, ['Agent Name', 'Name']);
      if (user === null || user === undefined || String(user).trim() === '') return null;
      return {
        no: rowValue(row, ['No', '#']),
        name: String(name ?? '').trim(),
        user: String(user).trim(),
        channel: String(rowValue(row, ['channel', 'Channel']) ?? '').trim(),
        country: String(rowValue(row, ['country', 'Country']) ?? '').trim(),
        supervisor: String(rowValue(row, ['supervisor', 'Supervisor']) ?? '').trim()
      };
    }).filter(Boolean);

    const agentLogRows = sheetRowsAny(workbook, ['agent activity logs', 'Agent Activity Logs', 'Agent Activities Logs', 'agent activities logs']);
    const summaryRow = agentLogRows[0] || {};
    const summaryValue = (names) => {
      const raw = rowValue(summaryRow, names);
      return raw === null || raw === undefined || String(raw).trim() === '' ? null : asNumber(raw);
    };
    const agentSummary = {
      nonActive: summaryValue(['non-active', 'Non-active', 'non active', 'Non Active']),
      openTickets: summaryValue(['OT', 'Open Tickets', 'open tickets'])
    };
    const agentLogs = agentLogRows.map((row) => {
      const user = rowValue(row, ['user', 'User ID', 'username', 'User Name']);
      if (user === null || user === undefined || String(user).trim() === '') return null;
      return {
        no: rowValue(row, ['no', 'No', '#']),
        ticket: rowValue(row, ['ticket', 'Ticket', 'Ticket Number']),
        user: String(user).trim(),
        start: rowValue(row, ['start', 'Start', 'Start Time']),
        end: rowValue(row, ['end', 'End', 'End Time']),
        error: rowValue(row, ['error msg', 'Error Message', 'Error', 'error'])
      };
    }).filter(Boolean);

    const operationsSummary = {};
    sheetRows(workbook, 'Operations Summary').forEach((row) => {
      const metric = String(rowValue(row, ['Metric', 'Measure']) ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const value = rowValue(row, ['Value', 'Result']);
      if (metric === 'overallstatus') operationsSummary.overallStatus = value;
      if (metric === 'overallsummary') operationsSummary.overallSummary = value;
      if (metric === 'reportingperiod') operationsSummary.reportingPeriod = value;
    });
    const operationsProjects = sheetRows(workbook, 'Operations Projects').map((row) => ({
      weekLabel: String(rowValue(row, ['Week Label', 'Week']) ?? '').trim(),
      weekStart: rowValue(row, ['Week Start']),
      weekEnd: rowValue(row, ['Week End']),
      project: String(rowValue(row, ['Project', 'Project Name']) ?? '').trim(),
      owner: String(rowValue(row, ['Owner', 'Project Owner']) ?? '').trim(),
      status: String(rowValue(row, ['Status', 'Project Status']) ?? '').trim(),
      progress: rowValue(row, ['Progress %', 'Progress', 'Completion']),
      startDate: rowValue(row, ['Start Date', 'Start']),
      targetDate: rowValue(row, ['Target Date', 'End Date', 'Target']),
      actualCompletionDate: rowValue(row, ['Actual Completion Date', 'Completion Date', 'Completed Date', 'Actual Completion']),
      overallUpdate: String(rowValue(row, ['Overall Update', 'Update', 'Overall Status']) ?? '').trim(),
      nextStep: String(rowValue(row, ['Next Step', 'Next Action']) ?? '').trim(),
      risk: String(rowValue(row, ['Risk / Dependency', 'Risk', 'Dependency']) ?? '').trim()
    })).filter((row) => row.project);

    return { weeks, enquiryTopics, ahtByChannel, ahtTopics, complaintsKpis, complaintTopics, targets, agents, agentLogs, agentSummary, operationsProjects, operationsSummary };
  }

  function latestRows(rows, latestWeek) {
    return (rows || []).filter((r) => r.week === latestWeek);
  }

  function changeText(current, previous, suffix = '') {
    if (current === null || previous === null || current === undefined || previous === undefined) return 'N/A WoW';
    const diff = current - previous;
    const sign = diff > 0 ? '+' : '';
    return `${sign}${diff.toLocaleString('en-US')}${suffix} WoW`;
  }

  function renderKpiCard({ label, value, meta, color = '', chip = '', chipClass = '', primary = false, gauge = null, valueClass = '', extra = '' }) {
    const classes = ['kpi-card', primary ? 'primary-kpi' : '', gauge ? 'gauge-kpi' : ''].filter(Boolean).join(' ');
    const valClass = ['kpi-value', valueClass || color].filter(Boolean).join(' ');
    const chipHtml = chip ? `<span class="kpi-chip ${chipClass}">${escapeHtml(chip)}</span>` : '';
    const gaugeHtml = gauge ? `<div class="kpi-gauge-track"><div class="kpi-gauge-fill ${gauge.state}" style="width:${gauge.width}%"></div>${gauge.tickPct !== null && gauge.tickPct !== undefined ? `<span class="kpi-gauge-tick" style="left:${gauge.tickPct}%"></span>` : ''}</div><div class="kpi-target"><span>${escapeHtml(gauge.left)}</span><span>${escapeHtml(gauge.right)}</span></div>` : '';
    return `<article class="${classes}"><div class="kpi-label">${escapeHtml(label)}</div><div class="${valClass}">${escapeHtml(value)}</div><div class="kpi-meta"><span>${escapeHtml(meta || '')}</span>${chipHtml}</div>${gaugeHtml}${extra}</article>`;
  }

  function enquiryKpiCards(latest, previous) {
    const latestWeek = latest.week;
    const pct = (current, prior) => (prior === null || prior === undefined || prior === 0 || current === null || current === undefined)
      ? null : ((current - prior) / prior) * 100;
    const pctText = (value) => value === null ? 'N/A' : `${value >= 0 ? '+' : ''}${value.toFixed(1)}% WoW`;
    const pctClass = (value) => value === null ? '' : (value > 0 ? 'good' : value < 0 ? 'bad' : '');
    const diffClass = (current, prior) => {
      if (prior === null || prior === undefined || current === null || current === undefined) return '';
      const diff = current - prior;
      return diff > 0 ? 'good' : diff < 0 ? 'bad' : '';
    };
    const bottomRow = (left, percentValue) => `<div class="kpi-bottom-row"><span>${escapeHtml(left)}</span><span class="kpi-chip ${pctClass(percentValue)}">${escapeHtml(pctText(percentValue))}</span></div>`;

    const totalPct = pct(latest.totalEnquiries, previous?.totalEnquiries);
    const channelDefs = [
      { key: 'voice', label: 'Voice', color: 'voice-amber', metaColor: 'Voice channel' },
      { key: 'whatsapp', label: 'WhatsApp', color: 'green', metaColor: 'WhatsApp channel' },
      { key: 'socialMedia', label: 'Social Media', color: 'purple', metaColor: 'Social Media channel' }
    ];
    return [
      renderKpiCard({
        label: 'Total enquiries',
        value: numberText(latest.totalEnquiries),
        meta: `Latest week · ${latestWeek}`,
        chip: previous ? changeText(latest.totalEnquiries, previous.totalEnquiries) : 'NO COMPARISON',
        chipClass: diffClass(latest.totalEnquiries, previous?.totalEnquiries),
        primary: true,
        extra: bottomRow('vs previous week', totalPct)
      }),
      ...channelDefs.map((def) => {
        const val = latest[def.key];
        const prior = previous ? previous[def.key] : null;
        const share = latest.totalEnquiries ? safeDivide(val, latest.totalEnquiries) : null;
        const perDay = val === null || val === undefined ? 'N/A' : (val / 7).toFixed(1);
        const changePct = pct(val, prior);
        return renderKpiCard({
          label: `${def.label} enquiries`,
          value: numberText(val),
          meta: share === null ? def.metaColor : `${percentText(share)} of weekly volume`,
          color: def.color,
          chip: prior === null || val === null ? 'N/A' : `${val-prior >= 0 ? '+' : ''}${val-prior} WoW`,
          chipClass: diffClass(val, prior),
          extra: bottomRow(`${perDay} enquiries/day`, changePct)
        });
      })
    ];
  }

  function renderEnquiryKpis(data) {
    const weeks = data.weeks || [];
    const latest = getLatest(weeks);
    /* Week-on-week must compare the selected week with the one before it, not
       with a fixed week at the end of the workbook. */
    const index = weeks.findIndex((w) => w.week === latest?.week);
    const previous = index > 0 ? weeks[index - 1] : null;
    $('#enquiry-kpis').innerHTML = enquiryKpiCards(latest, previous).join('');
  }

  function latestEnquiryTopicRows(data) {
    const latestWeek = getLatest(data.weeks).week;
    return latestRows(data.enquiryTopics, latestWeek).map((r) => ({ name: r.topic, value: asNumber(r.total) ?? sum([r.voice,r.whatsapp,r.socialMedia]) }));
  }

  function topFive(rows) {
    return rows.filter((r) => Number.isFinite(Number(r.value))).sort((a,b) => b.value-a.value).slice(0,5);
  }

  function renderLegend(targetSelector, rows, valuesAreAht = false) {
    const el = $(targetSelector);
    el.innerHTML = rows.map((row,i) => `<div class="legend-row"><div class="legend-topic"><i class="legend-dot" style="background:${COLORS[i%COLORS.length]}"></i><span>${escapeHtml(row.name)}</span></div><span class="legend-value">${numberText(row.value)}</span></div>`).join('');
  }

  function themeColors() {
    const css = getComputedStyle(document.documentElement);
    return {
      text: css.getPropertyValue('--text').trim(),
      muted: css.getPropertyValue('--muted').trim(),
      soft: css.getPropertyValue('--soft').trim(),
      line: css.getPropertyValue('--line').trim(),
      surface: css.getPropertyValue('--surface').trim(),
      mint: css.getPropertyValue('--mint').trim(),
      green: css.getPropertyValue('--green').trim(),
      red: css.getPropertyValue('--red').trim(),
      blue: css.getPropertyValue('--blue').trim(),
      amber: css.getPropertyValue('--amber').trim(),
      purple: css.getPropertyValue('--purple').trim(),
      fontFamily: css.getPropertyValue('--font-family').trim() || 'Inter, system-ui, sans-serif'
    };
  }

  function getChart(id) {
    const dom = document.getElementById(id);
    if (!dom) return null;
    let chart = chartInstances.get(id);
    // A cached instance is stale when its host div was rebuilt (innerHTML wipe
    // in a re-render, e.g. after Load Excel): rebind by disposing and re-init.
    if (chart && (chart.isDisposed?.() || chart.getDom() !== dom)) {
      chart.dispose();
      chartInstances.delete(id);
      chart = null;
    }
    if (!chart) {
      chart = echarts.init(dom, null, { renderer: 'canvas' });
      chartInstances.set(id, chart);
    }
    return chart;
  }

  // Charts created while their panel is hidden (e.g. AHT mini donuts on a
  // first load, when the Overview tab is active) measure 0px at init.
  // WeeklyTxUI.resize() calls this on tab/sidebar changes so every
  // registered instance re-measures at its real size.
  window.WeeklyCharts = {
    resizeAll() {
      chartInstances.forEach((chart) => {
        try { if (!chart.isDisposed?.()) chart.resize(); } catch (error) { /* stale instance */ }
      });
    }
  };

  function chartBase() {
    const c = themeColors();
    return {
      textStyle: { fontFamily: c.fontFamily, color: c.muted },
      animationDuration: 450,
      grid: { left: 50, right: 20, top: 28, bottom: 36, containLabel: true },
      tooltip: { trigger: 'axis', backgroundColor: c.surface, borderColor: c.line, textStyle: { color: c.text }, padding: [9,11] }
    };
  }

  function renderEnquiryVolume(data) {
    const rows = lastFour(data.weeks);
    const c = themeColors();
    const chart = getChart('enquiry-volume-chart');
    const max = Math.max(...rows.map((r) => r.totalEnquiries || 0), 10);
    const channelDefs = [
      { key: 'voice', name: 'Voice', color: CHANNEL_COLORS.Voice },
      { key: 'whatsapp', name: 'WhatsApp', color: CHANNEL_COLORS.WhatsApp },
      { key: 'socialMedia', name: 'Social Media', color: CHANNEL_COLORS['Social Media'] }
    ];
    const series = channelDefs.map((def) => ({
      name: def.name,
      type: 'bar',
      stack: 'enquiries',
      barMaxWidth: 48,
      data: rows.map((r) => ({ value: r[def.key] ?? 0, itemStyle: { color: def.color } })),
      itemStyle: { color: def.color },
      // No counts inside the segments; per-channel totals live in the tooltip.
      label: { show: false },
      labelLayout: { hideOverlap: true },
      emphasis: { itemStyle: { color: def.color, opacity: .82 } },
      z: 3
    }));
    // Week total rendered above the stack via a transparent zero-height anchor,
    // with the week-on-week growth percent underneath it (green / red). This is
    // the proven pattern from the monthly dashboard: the change rides on the
    // data item, the label geometry uses align + lineHeight + a text halo, and
    // the anchor sits above the segments (z:4) with shiftY overlap handling.
    // Anchor the growth window to the selected week, mirroring lastFour():
    // rows end at selectedWeek, which is not always the last week in data.
    const selectedIndex = selectedWeek ? data.weeks.findIndex((w) => w.week === selectedWeek) : -1;
    const windowEnd = selectedIndex >= 0 ? selectedIndex + 1 : data.weeks.length;
    const weeklyGrowth = rows.map((row, index) => {
      const firstIndex = windowEnd - rows.length;
      const prev = firstIndex + index > 0 ? data.weeks[firstIndex + index - 1] : null;
      return prev && prev.totalEnquiries !== null && row.totalEnquiries !== null && prev.totalEnquiries
        ? row.totalEnquiries / prev.totalEnquiries - 1
        : null;
    });
    const haloColor = document.documentElement.getAttribute('data-theme') === 'light' ? '#FFFFFF' : c.surface;
    series.push({
      name: 'Total', type: 'bar', stack: 'enquiries', barMaxWidth: 48,
      silent: true, cursor: 'default', tooltip: { show: false },
      data: rows.map((row, index) => ({ value: 0, changePct: weeklyGrowth[index] })),
      itemStyle: { color: 'transparent' },
      label: {
        show: true, position: 'top', distance: 8, fontSize: 13, fontWeight: 850,
        formatter: (p) => {
          const valueLabel = `{num|${numberText(rows[p.dataIndex]?.totalEnquiries ?? 0)}}`;
          const change = p.data?.changePct;
          if (change === null || change === undefined || !Number.isFinite(change)) return valueLabel;
          const tone = change >= 0 ? 'growthUp' : 'growthDown';
          return `${valueLabel}\n{${tone}|${change >= 0 ? '+' : ''}${(change * 100).toFixed(1)}%}`;
        },
        rich: {
          num: { color: c.text, fontSize: 13, fontWeight: 850, lineHeight: 16, align: 'center', textBorderColor: haloColor, textBorderWidth: 3 },
          growthUp: { color: c.green, fontSize: 12, fontWeight: 850, lineHeight: 15, align: 'center', textBorderColor: haloColor, textBorderWidth: 3 },
          growthDown: { color: c.red, fontSize: 12, fontWeight: 850, lineHeight: 15, align: 'center', textBorderColor: haloColor, textBorderWidth: 3 }
        }
      },
      labelLayout: { hideOverlap: false, moveOverlap: 'shiftY' },
      z: 4
    });
    chart.setOption({
      ...chartBase(),
      grid: { left: 48, right: 18, top: 70, bottom: 34, containLabel: true },
      xAxis: { type: 'category', data: rows.map((r) => r.week), axisTick: { show: false }, axisLine: { lineStyle: { color: c.line } }, axisLabel: { color: c.muted, fontSize: 13, fontWeight: 700, margin: 13 } },
      yAxis: { type: 'value', min: 0, max: Math.ceil(max * 1.28 / 50) * 50, splitNumber: 4, axisLabel: { color: c.soft, fontSize: 10 }, splitLine: { lineStyle: { color: c.line, type: 'dashed' } }, axisLine: { show: false } },
      tooltip: {
        trigger: 'axis',
        backgroundColor: c.surface, borderColor: c.line, textStyle: { color: c.text }, padding: [9, 11],
        formatter: (params) => {
          const week = params?.[0]?.axisValue || '';
          const lines = params.filter((p) => p.seriesName !== 'Total' && p.value).map((p) => `${p.marker}${escapeHtml(p.seriesName)}: <strong>${numberText(p.value)}</strong>`).join('<br>');
          const index = params?.[0]?.dataIndex ?? 0;
          const total = rows[index]?.totalEnquiries;
          return `<strong>${escapeHtml(week)}</strong><br>${lines}<br>Total enquiries: <strong>${numberText(total)}</strong>`;
        }
      },
      series
    }, true);
    const latest = getLatest(data.weeks);
    const latestIdx = (data.weeks || []).findIndex((w) => w.week === latest?.week);
    const prev = latestIdx > 0 ? data.weeks[latestIdx - 1] : null;
    const growth = prev && prev.totalEnquiries ? latest.totalEnquiries/prev.totalEnquiries-1 : null;
    const diff = prev ? latest.totalEnquiries-prev.totalEnquiries : null;
    $('#enquiry-comparison').innerHTML = `
      <div><div class="compare-period">${escapeHtml(prev?.week || 'PRIOR WEEK')}</div><div class="compare-number">${prev ? numberText(prev.totalEnquiries) : 'N/A'}</div></div>
      <div class="compare-arrow">→</div>
      <div><div class="compare-period">${escapeHtml(latest?.week || 'N/A')}</div><div class="compare-number">${numberText(latest?.totalEnquiries)}</div></div>
      <div class="compare-change"><div class="compare-period">WEEK-ON-WEEK CHANGE</div><strong class="${growth===null?'muted':growth>=0?'green':'red'}">${growth===null?'N/A':`${growth>=0?'+':''}${(growth*100).toFixed(1)}%`}</strong><span>${diff===null?'No comparison available':`Enquiries ${diff>=0?'increased':'decreased'} by ${Math.abs(diff)} compared with ${prev.week}.`}</span></div>`;
  }

  function renderDonut(id, rows, centerLabel, totalOverride = null, labelMode = 'auto') {
    const chart = getChart(id); if (!chart) return;
    const c = themeColors();
    const total = totalOverride ?? sum(rows.map((r) => r.value));
    chart.setOption({
      animationDuration: 450,
      color: COLORS,
      tooltip: { trigger: 'item', backgroundColor: c.surface, borderColor: c.line, textStyle: { color: c.text }, formatter: (p) => `${escapeHtml(p.name)}<br><strong>${numberText(p.value)}</strong> (${p.percent}%)` },
      title: { text: numberText(total), left: 'center', top: '44%', textStyle: { color: c.text, fontSize: 25, fontWeight: 850 } },
      series: [{ type: 'pie', radius: ['56%','79%'], center: ['50%','51%'], avoidLabelOverlap: true, minAngle: 3, itemStyle: { borderColor: c.surface, borderWidth: 3, borderRadius: 5 }, label: { show: true, position: 'inside', color: '#14232b', fontSize: 12, fontWeight: 850, formatter: (p) => (labelMode === 'always' || p.value >= 10 ? numberText(p.value) : '') }, labelLine: { show: false }, data: rows.map((r) => ({ name: r.name, value: r.value })) }]
    }, true);
  }

  function renderMiniDonut(id, rows) {
    const chart = getChart(id); if (!chart) return;
    const c = themeColors();
    const total = sum(rows.map((r) => r.value));
    // Slices narrower than ~12% of the ring cannot legibly fit a number.
    const segmentLabelMinPercent = 12;
    chart.setOption({
      animationDuration: 450,
      color: COLORS,
      tooltip: { trigger: 'item', backgroundColor: c.surface, borderColor: c.line, textStyle: { color: c.text }, formatter: (p) => `${escapeHtml(p.name)}<br><strong>${numberText(p.value)}</strong> (${p.percent}%)` },
      title: { text: numberText(total), left: 'center', top: '43%', textStyle: { color: c.text, fontSize: 17, fontWeight: 850 } },
      series: [{ type: 'pie', radius: ['46%','70%'], center: ['50%','51%'], avoidLabelOverlap: true, minAngle: 4, itemStyle: { borderColor: c.surface, borderWidth: 3, borderRadius: 5 }, label: { show: true, position: 'inside', color: '#14232b', fontSize: 12, fontWeight: 850, formatter: (p) => (p.percent >= segmentLabelMinPercent ? numberText(p.value) : '') }, labelLine: { show: false }, data: rows.map((r) => ({ name: r.name, value: r.value })) }]
    }, true);
  }

  function renderTopFiveEnquiry(data) {
    const latest = getLatest(data.weeks);
    const rows = topFive(latestEnquiryTopicRows(data));
    renderDonut('enquiry-top5-chart', rows, 'TOP 5 ENQUIRIES');
    renderLegend('#enquiry-top5-legend', rows);
    $('#enquiry-top5-subtitle').textContent = `Combined across all channels · ${latest.week}`;
    const top = rows[0];
    $('#enquiry-top5-insight').textContent = top ? `${top.name} was the most common enquiry topic in ${latest.week}, with ${numberText(top.value)} enquiries. Counts combine Voice, WhatsApp and Social Media.` : 'No enquiry-topic data is available for the latest week.';
  }

  function buildTrend(sourceRows, weeksArr, nameKey, valueKey) {
    const weekNames = weeksArr.map((w) => w.week);
    const topicValues = new Map();

    // Build a topic/week value matrix. Duplicate rows for the same topic/week are
    // combined defensively so the rank is based on the weekly total.
    sourceRows.forEach((row) => {
      const name = String(row[nameKey] ?? '').trim();
      const week = String(row.week ?? '').trim();
      if (!name || !week || !weekNames.includes(week)) return;
      if (!topicValues.has(name)) topicValues.set(name, new Map());
      const byWeek = topicValues.get(name);
      const value = asNumber(row[valueKey]);
      if (value === null) {
        if (!byWeek.has(week)) byWeek.set(week, null);
      } else {
        byWeek.set(week, (byWeek.get(week) ?? 0) + value);
      }
    });

    // Rank every available topic independently in each week, not just the
    // latest Top 10. Ties share the same competition rank (1, 1, 3).
    const weeklyRankings = new Map();
    const weeklyRankMaps = new Map();
    const weeklyValueMaps = new Map();
    weekNames.forEach((week) => {
      const ranked = [];
      topicValues.forEach((values, name) => {
        if (!values.has(week) || values.get(week) === null) return;
        ranked.push({ name, value: values.get(week) });
      });
      ranked.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
      const ranks = new Map();
      const perWeekValues = new Map();
      let previousValue = null;
      let currentRank = 0;
      ranked.forEach((item, index) => {
        if (index === 0 || item.value !== previousValue) currentRank = index + 1;
        ranks.set(item.name, currentRank);
        perWeekValues.set(item.name, item.value);
        item.rank = currentRank;
        previousValue = item.value;
      });
      weeklyRankings.set(week, ranked);
      weeklyRankMaps.set(week, ranks);
      weeklyValueMaps.set(week, perWeekValues);
    });

    const latestWeek = weekNames[weekNames.length - 1];
    const previousWeek = weekNames.length > 1 ? weekNames[weekNames.length - 2] : null;
    const latestRanking = weeklyRankings.get(latestWeek) || [];
    const latestTop10 = latestRanking.slice(0, 10);
    const latestNames = new Set(latestTop10.map((item) => item.name));
    const previousRanking = previousWeek ? (weeklyRankings.get(previousWeek) || []) : [];
    const rows = latestTop10.map((item, index) => {
      const ranks = weekNames.map((week) => weeklyRankMaps.get(week)?.get(item.name) ?? null);
      const values = weekNames.map((week) => weeklyValueMaps.get(week)?.get(item.name) ?? null);
      const previousRank = previousWeek ? (weeklyRankMaps.get(previousWeek)?.get(item.name) ?? null) : null;
      let movement = { label: '—', className: 'movement-flat', title: 'No position change' };
      if (previousRank === null) {
        movement = { label: 'NEW', className: 'movement-new', title: 'No rank was recorded in the previous week' };
      } else if (previousRank > item.rank) {
        movement = { label: `↑ ${previousRank - item.rank}`, className: 'movement-up', title: `Improved from position ${previousRank} to ${item.rank}` };
      } else if (previousRank < item.rank) {
        movement = { label: `↓ ${item.rank - previousRank}`, className: 'movement-down', title: `Moved from position ${previousRank} to ${item.rank}` };
      }
      return {
        name: item.name,
        latestRank: item.rank,
        latestValue: item.value,
        ranks,
        values,
        previousRank,
        movement,
        rowNumber: item.rank
      };
    });

    // Topics which were in the previous week's Top 10 but are no longer in
    // the latest week's Top 10. Their latest rank is retained when available.
    const droppedOut = previousRanking.slice(0, 10)
      .filter((item) => !latestNames.has(item.name))
      .map((item) => ({
        name: item.name,
        previousRank: item.rank,
        latestRank: weeklyRankMaps.get(latestWeek)?.get(item.name) ?? null,
        previousValue: item.value
      }));

    return { rows, droppedOut, weeklyRankings, latestWeek, previousWeek, totalTopics: latestRanking.length };
  }

  function renderTrendTable(selector, trend, weeksArr, labelHeading, unitLabel, detailProvider) {
    const table = $(selector);
    const rows = trend.rows;
    if (!rows.length) {
      table.innerHTML = '<tbody><tr><td class="empty-state">No topic data available for the latest week.</td></tr></tbody>';
      return;
    }
    const latestLabel = weeksArr[weeksArr.length - 1]?.week;
    const headers = weeksArr.map((week) => `<th class="${week.week === latestLabel ? 'latest-col' : ''}">${escapeHtml(week.week)}</th>`).join('');
    const body = rows.map((row) => {
      const rankCells = row.ranks.map((rank, index) => {
        const isLatest = weeksArr[index]?.week === latestLabel;
        const weekLabel = weeksArr[index]?.week || '';
        const value = row.values?.[index];
        // Hovering a week cell explains the ranking with the actual volume:
        // "OctW3 · Account access — 51 enquiries" / "— 4 complaints".
        const detail = detailProvider ? detailProvider(row.name, weekLabel) : '';
        const hover = `${escapeHtml(weekLabel)} · ${escapeHtml(row.name)} — ${value === null || value === undefined ? 'no record' : `${numberText(value)} ${unitLabel}`}${detail ? ` | ${detail}` : ''}`;
        return `<td class="rank-cell ${isLatest ? 'latest-col' : ''}" title="${hover}">${rank === null ? '<span class="rank-na">N/A</span>' : numberText(rank)}</td>`;
      }).join('');
      return `<tr>
        <td class="current-rank">${String(row.rowNumber).padStart(2, '0')}</td>
        <td class="topic-name-cell">${escapeHtml(row.name)}</td>
        ${rankCells}
        <td class="movement-cell"><span class="rank-movement ${row.movement.className}" title="${escapeHtml(row.movement.title)}">${escapeHtml(row.movement.label)}</span></td>
      </tr>`;
    }).join('');
    table.innerHTML = `<thead><tr><th>Latest #</th><th>${escapeHtml(labelHeading)}</th>${headers}<th>Movement</th></tr></thead><tbody>${body}</tbody>`;
  }

  function renderTakeaways(selector, trend, weeksArr, unitLabel) {
    const el = $(selector);
    const rows = trend.rows;
    if (!rows.length) {
      el.innerHTML = '<div class="empty-state">No topic data available.</div>';
      return;
    }
    const top = rows[0];
    const latest = weeksArr[weeksArr.length - 1];
    const improvements = rows
      .filter((row) => row.previousRank !== null && row.previousRank > row.latestRank)
      .sort((a, b) => (b.previousRank - b.latestRank) - (a.previousRank - a.latestRank));
    const biggestGain = improvements[0] || null;
    const droppedHtml = trend.droppedOut.length
      ? `<div class="dropped-topic-list">${trend.droppedOut.map((item) => `<span class="dropped-topic">${escapeHtml(item.name)} <b>#${item.previousRank} → ${item.latestRank === null ? 'N/A' : `#${item.latestRank}`}</b></span>`).join('')}</div>`
      : '<div class="takeaway-copy">None this week. All previous-week Top 10 topics remain in the latest Top 10.</div>';

    el.innerHTML = `
      <div class="takeaway-item">
        <div class="takeaway-label">Latest week's #1 topic</div>
        <div class="takeaway-value">${escapeHtml(top.name)}</div>
        <div class="takeaway-copy">Ranked #1 in ${escapeHtml(latest.week)} with ${numberText(top.latestValue)} ${unitLabel}.</div>
      </div>
      <div class="takeaway-item">
        <div class="takeaway-label">Biggest rank improvement</div>
        <div class="takeaway-value">${escapeHtml(biggestGain?.name || 'No improvement')}</div>
        <div class="takeaway-copy">${biggestGain ? `Moved up ${biggestGain.previousRank - biggestGain.latestRank} position${biggestGain.previousRank - biggestGain.latestRank === 1 ? '' : 's'} compared with ${escapeHtml(trend.previousWeek)}.` : 'No topic improved its position compared with the previous week.'}</div>
      </div>
      <div class="takeaway-item">
        <div class="takeaway-label">Dropped out of the Top 10</div>
        ${droppedHtml}
      </div>
      <div class="takeaway-item">
        <div class="takeaway-label">Ranking coverage</div>
        <div class="takeaway-value">${trend.totalTopics} topics ranked</div>
        <div class="takeaway-copy">The latest Top 10 is selected using ${escapeHtml(latest.week)} volume. Earlier positions are calculated against every topic recorded in each respective week.</div>
      </div>`;
  }

  function ahtSeriesData(data, weeksArr) {
    const channels = ['Voice','WhatsApp','Social Media'];
    return channels.map((channel) => {
      const points = weeksArr.map((w) => {
        const row = data.ahtByChannel.find((r) => r.week===w.week && r.channel===channel);
        return row ? row.ahtMinutes : null;
      });
      const band = AHT_BANDS[channel] || (data.targets?.aht?.[channel] !== undefined ? { min: null, max: data.targets.aht[channel] } : null);
      return { channel, points, band };
    });
  }

  function renderAhtTrend(data) {
    const rows = lastFour(data.weeks);
    const seriesData = ahtSeriesData(data, rows);
    const c = themeColors();
    const chart = getChart('aht-trend-chart');
    const allVals = seriesData.flatMap((s)=>s.points.filter((v)=>v!==null));
    const max = Math.max(...allVals,6.5);
    const series = [];
    seriesData.forEach((s) => {
      series.push({
        name: s.channel,
        type: 'line',
        smooth: false,
        connectNulls: false,
        data: s.points.map((v)=>({ value:v, itemStyle: { color: ahtBandRed(s.band, v) ? c.red : CHANNEL_COLORS[s.channel] }, symbolSize: ahtBandRed(s.band, v) ? 12 : 8 })),
        symbol: 'circle',
        lineStyle: { width: 3, color: CHANNEL_COLORS[s.channel] },
        itemStyle: { color: CHANNEL_COLORS[s.channel], borderColor: c.surface, borderWidth: 2 },
        emphasis: { focus:'series', itemStyle:{ borderWidth:3 } },
        markLine: s.band ? {
          symbol:['none','none'], silent:true, lineStyle:{ type:'dashed', width:1, color:c.soft }, label:{ show:false },
          data: [s.band.min !== null ? { yAxis:s.band.min } : null, s.band.max !== null ? { yAxis:s.band.max } : null].filter(Boolean)
        } : undefined
      });
      // Overlay only the segments touching an out-of-band point in red.
      if (s.band !== null && s.points.some((v)=>ahtBandRed(s.band, v))) {
        const redSegments = s.points.map((v,i) => {
          const currentHigh = ahtBandRed(s.band, v);
          const next = s.points[i+1];
          const nextHigh = next!==null && next!==undefined && ahtBandRed(s.band, next);
          return currentHigh || nextHigh ? v : null;
        });
        series.push({ name:`${s.channel} over target`, type:'line', data:redSegments, symbol:'none', showSymbol:false, silent:true, tooltip:{show:false}, lineStyle:{color:c.red,width:4}, itemStyle:{color:c.red}, connectNulls:false, z:8 });
      }
    });
    chart.setOption({
      ...chartBase(),
      color: [CHANNEL_COLORS.Voice, CHANNEL_COLORS.WhatsApp, CHANNEL_COLORS['Social Media']],
      grid: { left: 50, right: 20, top: 36, bottom: 36, containLabel: true },
      legend: { top: 0, right: 4, itemWidth: 8, itemHeight: 8, textStyle:{ color:c.muted, fontSize:10 }, data:['Voice','WhatsApp','Social Media'] },
      tooltip: { trigger:'axis', backgroundColor:c.surface, borderColor:c.line, textStyle:{color:c.text}, formatter: (params) => {
        const week = params?.[0]?.axisValue || '';
        const lines = params.map((p)=>`${p.marker}${escapeHtml(p.seriesName)}: <strong>${minuteText(p.value)}</strong>`).join('<br>');
        return `<strong>${escapeHtml(week)}</strong><br>${lines}`;
      }},
      xAxis: { type:'category', data: rows.map((w)=>w.week), axisTick:{show:false}, axisLine:{lineStyle:{color:c.line}}, axisLabel:{color:c.muted,fontSize:11,fontWeight:700,margin:13} },
      yAxis: { type:'value', min:0, max:Math.ceil(max*1.12), splitNumber:5, axisLabel:{color:c.soft,fontSize:10,formatter:(v)=>`${v}m`}, splitLine:{lineStyle:{color:c.line,type:'dashed'}}, axisLine:{show:false} },
      series
    }, true);
    const latestWeek = getLatest(data.weeks).week;
    $('#aht-channel-summary').innerHTML = seriesData.map((s) => {
      const val = s.points[s.points.length-1];
      const status = ahtBandStatusText(s.band, val);
      const bandLabel = s.band ? `band ${s.band.min !== null ? `${minuteText(s.band.min)}–` : '< '}${minuteText(s.band.max)}` : 'no band';
      return `<div class="aht-summary-item"><i class="aht-summary-dot" style="background:${ahtBandRed(s.band, val) ? c.red : CHANNEL_COLORS[s.channel]}"></i><div class="aht-summary-name">${escapeHtml(s.channel)}</div><div class="aht-summary-meta">${minuteText(val)} latest · ${escapeHtml(status)} · ${escapeHtml(bandLabel)}</div></div>`;
    }).join('');
    $('#aht-latest-label').textContent = `LATEST: ${latestWeek.toUpperCase()}`;
  }

  function renderAhtTopicCards(data) {
    const latestWeek = getLatest(data.weeks).week;
    const channels = ['Voice','WhatsApp','Social Media'];
    const container = $('#aht-topic-cards');
    container.innerHTML = channels.map((channel) => {
      const rows = data.ahtTopics.filter((r)=>r.week===latestWeek && r.channel===channel && r.enquiries!==null).sort((a,b)=>b.enquiries-a.enquiries).slice(0,5);
      const id = `aht-donut-${channel.toLowerCase().replace(/\s/g,'-')}`;
      const total = sum(rows.map((r)=>r.enquiries));
      const donutHtml = rows.length
        ? `<div class="chart aht-mini-donut" id="${id}" role="img" aria-label="Top five ${escapeHtml(channel)} enquiry topics"></div>`
        : '<div class="empty-state">No topic AHT for this channel and week.</div>';
      const listHtml = rows.map((r,i)=>`<div class="aht-topic-row"><div class="aht-topic-row-name"><i class="legend-dot" style="background:${COLORS[i%COLORS.length]}"></i><span title="${escapeHtml(r.topic)}">${escapeHtml(r.topic)}</span></div><div class="aht-topic-row-value">${numberText(r.enquiries)}<small>${minuteText(r.ahtMinutes)}</small></div></div>`).join('') || '<div class="empty-state">No topic AHT for this channel and week.</div>';
      return `<article class="aht-topic-card"><div class="aht-card-head"><div><div class="aht-card-title">${escapeHtml(channel)}</div><div class="aht-card-meta">Top five topics · ${numberText(total)} enquiries</div></div><i class="aht-card-accent" style="background:${CHANNEL_COLORS[channel]}"></i></div><div class="aht-card-body">${donutHtml}<div class="aht-topic-list">${listHtml}</div></div></article>`;
    }).join('');
    channels.forEach((channel) => {
      const rows = data.ahtTopics.filter((r)=>r.week===latestWeek && r.channel===channel && r.enquiries!==null).sort((a,b)=>b.enquiries-a.enquiries).slice(0,5).map((r)=>({name:r.topic,value:r.enquiries}));
      const id = `aht-donut-${channel.toLowerCase().replace(/\s/g,'-')}`;
      if (rows.length) renderMiniDonut(id, rows);
    });
  }

  function complaintRowsForWeek(data, week) {
    return data.complaintsKpis.find((r)=>r.week===week) || null;
  }

  function metricGauge(value, target, direction) {
    if (value===null || value===undefined || target===null || target===undefined) return { width:0, state:'warn', left:'Target unavailable', right:'N/A', tickPct:null };
    const pass = direction==='below' ? value < target : value >= target;
    /* Absolute scale: fill is the value's position on a 0-100 line and the
       tick marks the target, so fill ending before the tick reads as
       below target. Percent ceilings use the full 0-100% scale; day-based
       ceilings (TAT) use 2x target as the scale max (tick at 50%). */
    let width, tickPct;
    if (direction==='below' && target > 1) {
      width = Math.min(100, Math.max(3, (value / (target * 2)) * 100));
      tickPct = 50;
    } else {
      width = Math.min(100, Math.max(3, value * 100));
      tickPct = Math.max(0, Math.min(100, target * 100));
    }
    let state = pass ? '' : 'bad';
    if (!pass && direction==='below' && value < target*1.2) state = 'warn';
    if (!pass && direction!=='below' && value >= target*0.9) state = 'warn';
    return { width, state, tickPct, left: pass?'TARGET MET':'TARGET MISSED', right: direction==='below' ? `Target < ${target<=1 ? `${(target*100).toFixed(0)}%` : `${target.toFixed(1)} days`}` : `Target ≥ ${(target*100).toFixed(0)}%` };
  }

  function renderComplaintsKpis(data) {
    const latest = getLatest(data.weeks);
    const row = complaintRowsForWeek(data, latest?.week);
    const hasData = !!row;
    const r = row || {};
    const targets = data.targets || {};
    const escalation = r.escalationRate;
    const tat = r.tatDays;
    const sla = r.slaCompliance;
    const resolution = r.resolutionRate;
    const naMeta = `Data not available for ${latest?.week || 'selected week'}`;
    const cards = [
      renderKpiCard({label:'Complaints',value:hasData?numberText(r.complaints):'N/A',meta:hasData?`Selected week · ${latest.week}`:naMeta,color:'red',chip:'CUSTOMER ISSUES',chipClass:'bad'}),
      renderKpiCard({label:'Service requests',value:numberText(row.serviceRequests),meta:'Latest-week service cases',color:'blue',chip:'REQUESTS'}),
      renderKpiCard({label:'Resolved issues',value:numberText(row.resolved),meta:'Resolved during the week',color:'green',chip:'RESOLVED',chipClass:'good'}),
      renderKpiCard({label:'Unresolved issues',value:numberText(row.unresolved),meta:'Still open at reporting cut-off',color:'amber',chip:'OPEN CASES',chipClass:'warn'}),
      renderKpiCard({label:'Escalation rate',value:percentText(escalation),meta:'Share of cases escalated',gauge:metricGauge(escalation,targets.escalationRate ?? 0.10,'below'),valueClass:escalation===null?'':escalation < (targets.escalationRate??.10)?'green':'red'}),
      renderKpiCard({label:'TAT · average days to resolve',value:window.Duration?window.Duration.dashDays(tat):(tat===null?'N/A':`${Number(tat).toFixed(1)} days`),meta:'Average turnaround time',gauge:metricGauge(tat,targets.tatDays??3,'below'),valueClass:`kpi-duration ${tat===null?'':tat<(targets.tatDays??3)?'green':'red'}`}),
      renderKpiCard({label:'SLA compliance',value:percentText(sla),meta:'Cases meeting SLA',gauge:metricGauge(sla,targets.slaCompliance??.90,'atleast'),valueClass:sla===null?'':sla>=(targets.slaCompliance??.90)?'green':'red'}),
      renderKpiCard({label:'Resolution rate',value:percentText(resolution),meta:resolution===null?'Fill the Resolution Rate column in Excel':'Share of cases resolved',gauge:metricGauge(resolution,targets.resolutionRate??.95,'atleast'),valueClass:resolution===null?'amber':resolution>=(targets.resolutionRate??.95)?'green':'red',chip:resolution===null?'INPUT NEEDED':'LATEST WEEK',chipClass:resolution===null?'warn':'good'})
    ];
    $('#complaint-kpis').innerHTML = cards.join('');
  }

  function renderComplaintsVolume(data) {
    const rows = lastFour(data.weeks);
    const c = themeColors();
    const complaintMap = new Map(data.complaintsKpis.map((r)=>[r.week,r]));
    const chart = getChart('complaints-volume-chart');
    chart.setOption({
      ...chartBase(),
      grid:{left:48,right:18,top:30,bottom:36,containLabel:true},
      legend:{top:0,right:4,itemWidth:9,itemHeight:9,textStyle:{color:c.muted,fontSize:10},data:['Complaints','Service requests']},
      xAxis:{type:'category',data:rows.map((w)=>w.week),axisTick:{show:false},axisLine:{lineStyle:{color:c.line}},axisLabel:{color:c.muted,fontSize:11,fontWeight:700,margin:13}},
      yAxis:{type:'value',min:0,splitNumber:4,axisLabel:{color:c.soft,fontSize:10},splitLine:{lineStyle:{color:c.line,type:'dashed'}},axisLine:{show:false}},
      series:[
        {name:'Complaints',type:'bar',barMaxWidth:34,data:rows.map((w)=>complaintMap.get(w.week)?.complaints ?? null),itemStyle:{color:c.red,borderRadius:[4,4,0,0]},label:{show:true,position:'top',color:c.text,fontWeight:800,fontSize:10}},
        {name:'Service requests',type:'bar',barMaxWidth:34,data:rows.map((w)=>complaintMap.get(w.week)?.serviceRequests ?? null),itemStyle:{color:c.blue,borderRadius:[4,4,0,0]},label:{show:true,position:'top',color:c.text,fontWeight:800,fontSize:10}}
      ]
    },true);
  }

  function renderTopFiveComplaints(data) {
    const latest = getLatest(data.weeks);
    const rows = topFive(data.complaintTopics.filter((r)=>r.week===latest.week).map((r)=>({name:r.topic,value:r.count})).filter((r)=>r.value!==null));
    renderDonut('complaint-top5-chart',rows,'TOP 5 COMPLAINTS',null,'always');
    renderLegend('#complaint-top5-legend',rows);
    $('#complaint-top5-subtitle').textContent = `Complaint topics · ${latest.week}`;
    const top = rows[0];
    $('#complaint-top5-insight').textContent = top ? `${top.name} was the most frequent complaint topic in ${latest.week}, with ${numberText(top.value)} cases.` : 'No complaint-topic data is available for the latest week.';
  }

  function renderEnquiryAndComplaintTrends(data) {
    const rows = lastFour(data.weeks);
    const enquiryTrend = buildTrend(data.enquiryTopics, rows, 'topic', 'total');
    const complaintTrend = buildTrend(data.complaintTopics, rows, 'topic', 'count');
    renderTrendTable('#enquiry-trend-table', enquiryTrend, rows, 'Enquiry topic', 'enquiries', (topic, week) => {
      const source = (data.enquiryTopics || []).find((item) => item.week === week && item.topic === topic);
      if (!source) return '';
      return `Voice ${numberText(source.voice)} · WhatsApp ${numberText(source.whatsapp)} · Social Media ${numberText(source.socialMedia)}`;
    });
    renderTrendTable('#complaint-trend-table', complaintTrend, rows, 'Complaint topic', 'complaints');
    const range = rows.map((week) => week.week.toUpperCase()).join(' · ');
    $('#enquiry-trend-range').textContent = range;
    $('#complaint-trend-range').textContent = range;
    renderTakeaways('#enquiry-takeaways', enquiryTrend, rows, 'enquiries');
    renderTakeaways('#complaint-takeaways', complaintTrend, rows, 'complaints');
  }

  // ---------------------------------------------------------------------------
  // Management notes
  // Local-only panel notes. Content is pasted into contenteditable, so every
  // save passes through sanitizeNoteHtml before storage and rendering.
  // ---------------------------------------------------------------------------

  const NOTES_STORAGE_KEY = 'service-pulse-notes';
  const NOTE_ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'DIV', 'SPAN', 'UL', 'OL', 'LI']);
  const NOTE_FONT_STEPS = { 1: 11, 2: 13, 3: 16, 4: 18, 5: 21, 6: 24, 7: 26 };

  function clampNoteFontSize(px) {
    return Math.min(26, Math.max(11, Math.round(px)));
  }

  function fontTagSizePx(element) {
    const raw = String(element.getAttribute('size') ?? '').trim();
    if (!raw) return null;
    const relative = /^([+-])(\d+)$/.exec(raw);
    const step = relative ? 3 + (relative[1] === '-' ? -1 : 1) * Number(relative[2]) : Number(raw);
    if (!Number.isFinite(step)) return null;
    const mapped = NOTE_FONT_STEPS[step] ?? (step < 1 ? 11 : step > 7 ? 26 : null);
    return mapped === null ? null : clampNoteFontSize(mapped);
  }

  function inlineFontSizePx(styleAttr) {
    const match = /font-size\s*:\s*([\d.]+)\s*(px|pt|%)?/i.exec(String(styleAttr ?? ''));
    if (!match) return null;
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    const px = match[2] ? (match[2].toLowerCase() === 'pt' ? value * (96 / 72) : match[2] === '%' ? value * 16 / 100 : value) : value;
    if (px <= 0 || px > 200) return null;
    return clampNoteFontSize(px);
  }

  function sanitizeNoteInto(node, target) {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(document.createTextNode(node.nodeValue));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE') return;
    if (tag === 'FONT' || tag === 'BIG' || tag === 'SMALL') {
      // BIG/SMALL/FONT[size] decay into whitelisted spans with a clamped size.
      const px = tag === 'FONT' ? fontTagSizePx(node) : tag === 'BIG' ? 20 : 11;
      const span = document.createElement('span');
      if (px !== null) span.style.fontSize = `${px}px`;
      Array.from(node.childNodes).forEach((child) => sanitizeNoteInto(child, span));
      target.appendChild(span);
      return;
    }
    if (!NOTE_ALLOWED_TAGS.has(tag)) {
      // Unknown wrappers are unwrapped; only their children are inspected.
      Array.from(node.childNodes).forEach((child) => sanitizeNoteInto(child, target));
      return;
    }
    const clone = document.createElement(tag.toLowerCase());
    if (tag === 'SPAN') {
      const px = inlineFontSizePx(node.getAttribute('style'));
      if (px !== null) clone.style.fontSize = `${px}px`;
    }
    Array.from(node.childNodes).forEach((child) => sanitizeNoteInto(child, clone));
    target.appendChild(clone);
  }

  function sanitizeNoteHtml(html) {
    const holder = document.createElement('div');
    holder.innerHTML = String(html ?? '');
    const out = document.createElement('div');
    Array.from(holder.childNodes).forEach((child) => sanitizeNoteInto(child, out));
    return out.innerHTML;
  }

  function readNoteStore() {
    try {
      const parsed = JSON.parse(localStorage.getItem(NOTES_STORAGE_KEY) || 'null');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      console.warn('Management notes could not be read from local storage.', error);
      return {};
    }
  }

  function writeNoteStore(store) {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch (error) {
      console.warn('Management notes could not be saved to local storage.', error);
      return false;
    }
  }

  function noteIds() {
    return `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  const noteWidgetsByPanel = new Map();

  function mountNoteWidget(strip) {
    const panelKey = strip.dataset.note;
    if (!panelKey || strip.dataset.noteMounted === 'true') return;
    strip.dataset.noteMounted = 'true';

    const label = document.createElement('span');
    label.className = 'chart-note-label';
    label.textContent = 'Management notes';

    const count = document.createElement('span');
    count.className = 'chart-note-count';
    count.hidden = true;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'note-add-button';
    trigger.dataset.noteOpen = '';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.textContent = '＋ Add note';

    const anchor = document.createElement('div');
    anchor.className = 'note-popover-anchor';

    const list = document.createElement('div');
    list.className = 'note-list';

    strip.append(label, count, trigger, anchor, list);

    const api = { panelKey, strip, label, count, trigger, anchor, list, popover: null, editingId: null };
    noteWidgetsByPanel.set(panelKey, api);
    trigger.addEventListener('click', () => {
      if (api.popover && api.editingId === null) { api.anchor.querySelector('.note-editor')?.focus(); return; }
      openNoteEditor(api, api.editingId);
    });
    renderNoteList(api);
  }

  function renderNoteList(api) {
    const notes = [...(readNoteStore()[api.panelKey] || [])].sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    api.count.hidden = notes.length === 0;
    api.count.textContent = `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`;
    api.list.innerHTML = '';
    notes.forEach((note) => {
      const item = document.createElement('div');
      item.className = 'note-item';
      item.dataset.noteId = note.id;

      const content = document.createElement('div');
      content.className = 'note-item-content';
      content.innerHTML = sanitizeNoteHtml(note.html);

      const actions = document.createElement('div');
      actions.className = 'note-item-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'note-edit-button';
      edit.textContent = 'Edit';
      edit.addEventListener('click', () => openNoteEditor(api, note.id));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'note-remove-button';
      remove.textContent = '✕';
      remove.title = 'Delete note';
      remove.setAttribute('aria-label', 'Delete this note');
      remove.addEventListener('click', () => removeNote(api, note.id));
      actions.append(edit, remove);

      item.append(content, actions);
      api.list.append(item);
    });
  }

  function removeNote(api, noteId) {
    if (api.editingId === noteId) closeNoteEditor(api, false);
    const store = readNoteStore();
    store[api.panelKey] = (store[api.panelKey] || []).filter((note) => note.id !== noteId);
    const persisted = writeNoteStore(store);
    renderNoteList(api);
    showToast(persisted ? 'Management note removed.' : 'Note removed, but it could not be updated in local storage.', !persisted);
  }

  function closeNoteEditor(api, restoreFocus = false) {
    if (api.popover) { api.popover.remove(); api.popover = null; }
    api.editingId = null;
    api.trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) api.trigger.focus();
  }

  function adjustSelectionFontSize(editor, delta) {
    const selection = window.getSelection();
    if (!selection.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    let anchor = range.commonAncestorContainer;
    if (anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentElement ?? editor;
    let base = Number.parseFloat(getComputedStyle(anchor).fontSize || '');
    if (!Number.isFinite(base)) base = 12;
    const size = clampNoteFontSize(base + delta);
    const contents = range.extractContents();
    const span = document.createElement('span');
    span.style.fontSize = `${size}px`;
    span.appendChild(contents);
    range.insertNode(span);
    selection.removeAllRanges();
    const wrapped = document.createRange();
    wrapped.selectNodeContents(span);
    selection.addRange(wrapped);
  }

  function runNoteCommand(editor, action) {
    editor.focus();
    if (action === 'font-plus') adjustSelectionFontSize(editor, 2);
    else if (action === 'font-minus') adjustSelectionFontSize(editor, -2);
    else if (action === 'clear') { document.execCommand('removeFormat'); document.execCommand('unlink'); }
    else if (action) document.execCommand(action);
  }

  function openNoteEditor(api, noteId) {
    const notes = readNoteStore()[api.panelKey] || [];
    const existing = noteId ? notes.find((note) => note.id === noteId) : null;
    noteWidgetsByPanel.forEach((other, key) => {
      if (key !== api.panelKey) closeNoteEditor(other, false);
    });
    closeNoteEditor(api, false);

    const popover = document.createElement('div');
    popover.className = 'note-popover';

    const toolbar = document.createElement('div');
    toolbar.className = 'note-toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', 'Note formatting');
    [
      { action: 'bold', html: '<b>B</b>', title: 'Bold' },
      { action: 'italic', html: '<i>I</i>', title: 'Italic' },
      { action: 'font-plus', html: 'A＋', title: 'Increase font size' },
      { action: 'font-minus', html: 'A－', title: 'Decrease font size' },
      { action: 'clear', html: '⌫ Clea&#8203;r', title: 'Clear formatting' }
    ].forEach((tool) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'note-tool';
      button.title = tool.title;
      button.setAttribute('aria-label', tool.title);
      button.innerHTML = tool.html;
      // Keep the editor's selection: nothing this button does may steal focus.
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', (event) => { event.preventDefault(); runNoteCommand(editor, tool.action); });
      toolbar.append(button);
    });

    const editor = document.createElement('div');
    editor.className = 'note-editor';
    editor.contentEditable = 'true';
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-multiline', 'true');
    editor.setAttribute('aria-label', 'Management note content');
    editor.dataset.notePlaceholder = 'Write an observation, finding or recommendation…';
    if (existing) editor.innerHTML = sanitizeNoteHtml(existing.html);

    const actions = document.createElement('div');
    actions.className = 'note-actions';
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'note-confirm';
    confirm.textContent = existing ? 'Save note' : 'Add note';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'note-cancel';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => closeNoteEditor(api, true));
    actions.append(confirm, cancel);

    confirm.addEventListener('click', () => saveNoteFromEditor(api, editor));

    popover.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeNoteEditor(api, true);
      }
    });

    popover.append(toolbar, editor, actions);
    api.anchor.appendChild(popover);
    api.popover = popover;
    api.editingId = existing?.id ?? null;
    api.trigger.setAttribute('aria-expanded', 'true');
    editor.focus();
  }

  function saveNoteFromEditor(api, editor) {
    const html = sanitizeNoteHtml(editor.innerHTML);
    if (!html.trim()) {
      showToast('Write a note first — nothing to save yet.', true);
      editor.focus();
      return;
    }
    const notes = readNoteStore()[api.panelKey] || [];
    const index = notes.findIndex((note) => note.id === api.editingId);
    const id = index >= 0 ? notes[index].id : noteIds();
    const entry = { id, html, updatedAt: Date.now() };
    if (index >= 0) notes[index] = entry; else notes.push(entry);
    const store = readNoteStore();
    store[api.panelKey] = notes;
    const persisted = writeNoteStore(store);
    closeNoteEditor(api, false);
    renderNoteList(api);
    showToast(persisted ? 'Management note saved.' : 'Note saved in this view, but local storage is not available.', !persisted);
  }

  const agentState = {
    rows: [], unmatched: [], search: '', status: 'all', channel: 'all', week: 'all',
    sortBy: 'name', sortDir: 'asc', page: 1, pageSize: 10, expanded: new Set()
  };

  function filteredAgents() {
    if (!window.AgentActivity) return [];
    return window.AgentActivity.filterAgents(agentState.rows, {
      search: agentState.search, status: agentState.status, channel: agentState.channel,
      sortBy: agentState.sortBy, sortDir: agentState.sortDir
    });
  }

  function renderAgentKpis(kpis) {
    $('#agent-kpis').innerHTML = [
      renderKpiCard({ label: 'Total agents', value: numberText(kpis.total), meta: 'Unique agent IDs', primary: true }),
      renderKpiCard({ label: 'Active', value: numberText(kpis.active), meta: 'No open tickets', color: 'green' }),
      renderKpiCard({ label: 'Non-active', value: numberText(kpis.nonActive), meta: 'Has an unclosed ticket', color: 'red' }),
      renderKpiCard({ label: 'Open tickets', value: numberText(kpis.openTickets), meta: 'Awaiting closure' })
    ].join('');
    $('#agentFilterAll').textContent = numberText(kpis.total);
    $('#agentFilterActive').textContent = numberText(kpis.active);
    $('#agentFilterNonActive').textContent = numberText(kpis.nonActive);
  }

  function agentKpisWithSummary(data, rows) {
    const kpis = window.AgentActivity ? window.AgentActivity.agentKpis(rows) : { total: 0, active: 0, nonActive: 0, openTickets: 0 };
    const supplied = data?.agentSummary || {};
    if (Number.isFinite(supplied.nonActive)) {
      kpis.nonActive = supplied.nonActive;
      kpis.active = Math.max(0, kpis.total - supplied.nonActive);
    }
    if (Number.isFinite(supplied.openTickets)) kpis.openTickets = supplied.openTickets;
    return kpis;
  }

  function renderChannelState() {
    const grid = $('#channelStateGrid');
    if (!grid || !window.AgentActivity) return;
    const channels = window.AgentActivity.channelSummary(agentState.rows, agentState.week);
    const unit = $('#channelStateUnit');
    if (unit) unit.textContent = `${numberText(channels.length)} CHANNEL${channels.length === 1 ? '' : 'S'}`;
    grid.innerHTML = channels.map((channel) => {
      const total = Math.max(1, channel.total);
      const activePct = (channel.active / total) * 100;
      const weekLabel = agentState.week === 'all' ? '' : `<div class="channel-state-week">${numberText(channel.weekTickets)} ticket${channel.weekTickets === 1 ? '' : 's'} this week</div>`;
      return `<button type="button" class="channel-state-card${agentState.channel === channel.channel ? ' is-selected' : ''}" data-channel="${escapeHtml(channel.channel)}" aria-pressed="${agentState.channel === channel.channel ? 'true' : 'false'}">
        <div class="channel-state-top"><span class="channel-state-name">${escapeHtml(channel.channel)}</span><span class="channel-state-total">${numberText(channel.total)} agent${channel.total === 1 ? '' : 's'}</span></div>
        <div class="channel-state-numbers">
          <span class="channel-state-number active"><b>${numberText(channel.active)}</b><small>active</small></span>
          <span class="channel-state-number nonactive"><b>${numberText(channel.nonActive)}</b><small>non-active</small></span>
        </div>
        <span class="channel-state-bar"><i class="active" style="width:${activePct}%"></i><i class="nonactive" style="width:${100 - activePct}%"></i></span>
        ${weekLabel}
      </button>`;
    }).join('');
  }

  function renderAgentWeekOptions() {
    const select = $('#agentWeekFilter');
    if (!select || !window.AgentActivity) return;
    const weeks = window.AgentActivity.ticketWeeks(agentState.rows);
    const previous = agentState.week;
    const options = ['<option value="all">All weeks</option>'];
    if (weeks.length) {
      const latest = weeks[weeks.length - 1];
      options.push(`<option value="${escapeHtml(latest.key)}">This week (${escapeHtml(latest.label)})</option>`);
      weeks.slice(0, -1).forEach((week) => options.push(`<option value="${escapeHtml(week.key)}">${escapeHtml(week.label)}</option>`));
    }
    select.innerHTML = options.join('');
    const valid = previous === 'all' || weeks.some((week) => week.key === previous);
    agentState.week = valid ? previous : 'all';
    select.value = agentState.week;
  }

  function renderAgentChannelOptions() {
    const select = $('#agentChannelFilter');
    if (!select) return;
    const channels = [...new Set(agentState.rows.map((row) => row.channel))].sort((a, b) => a.localeCompare(b));
    const previous = agentState.channel;
    select.innerHTML = '<option value="all">All channels</option>' + channels
      .map((channel) => `<option value="${escapeHtml(channel)}">${escapeHtml(channel)}</option>`).join('');
    agentState.channel = channels.includes(previous) ? previous : 'all';
    select.value = agentState.channel;
  }

  function renderAgentActiveFilters() {
    const host = $('#agentActiveFilters');
    if (!host) return;
    const chips = [];
    if (agentState.search) chips.push({ key: 'search', label: `Search: ${agentState.search}` });
    if (agentState.status !== 'all') chips.push({ key: 'status', label: `Status: ${agentState.status}` });
    if (agentState.channel !== 'all') chips.push({ key: 'channel', label: `Channel: ${agentState.channel}` });
    if (agentState.week !== 'all') chips.push({ key: 'week', label: `Tickets: ${window.AgentActivity.weekLabelFromKey(agentState.week)}` });
    host.hidden = chips.length === 0;
    host.innerHTML = chips.map((chip) => `<span class="agent-filter-chip">${escapeHtml(chip.label)}<button type="button" data-clear-filter="${chip.key}" aria-label="Clear ${escapeHtml(chip.key)} filter">×</button></span>`).join('') +
      (chips.length ? '<button type="button" class="agent-clear-all" data-clear-filter="all">Clear all</button>' : '');
  }

  function ticketCardHtml(log) {
    return `<div class="agent-ticket-card">
      <div class="agent-ticket-top"><span class="agent-ticket-id">${escapeHtml(log.ticket)}</span><span class="agent-ticket-result ${log.hasEnd ? 'resolved' : 'open'}">${log.hasEnd ? 'Resolved' : 'Open'}</span></div>
      <div class="agent-ticket-meta"><span>Start: ${escapeHtml(log.start)}</span><span>End: ${escapeHtml(log.end)}</span></div>
      <div class="agent-ticket-meta"><span>Error: ${escapeHtml(log.error || 'Not recorded')}</span></div>
    </div>`;
  }

  function detailRowHtml(row) {
    const visible = window.AgentActivity.ticketsForWeek(row, agentState.week);
    const openCount = window.AgentActivity.countOpenTickets(row, agentState.week);
    const tickets = visible.length
      ? visible.map(ticketCardHtml).join('')
      : '<div class="agent-detail-head">No tickets recorded for this agent in the selected week.</div>';
    const scope = agentState.week === 'all' ? 'ALL WEEKS' : escapeHtml(window.AgentActivity.weekLabelFromKey(agentState.week));
    return `<tr class="agent-detail-row"><td colspan="7"><div class="agent-detail"><div class="agent-detail-head">TICKET LOG · ${scope} · ${numberText(visible.length)} ticket${visible.length === 1 ? '' : 's'} · ${numberText(openCount)} open</div><div class="agent-detail-grid">${tickets}</div></div></td></tr>`;
  }

  function renderAgentTable() {
    const filtered = filteredAgents();
    const totalPages = Math.max(1, Math.ceil(filtered.length / agentState.pageSize));
    agentState.page = Math.min(Math.max(1, agentState.page), totalPages);
    const start = (agentState.page - 1) * agentState.pageSize;
    const visible = filtered.slice(start, start + agentState.pageSize);

    const body = $('#agent-table-body');
    if (body) {
      body.innerHTML = visible.map((row) => {
        const isOpen = row.status === 'Non-active';
        const expanded = agentState.expanded.has(row.user);
        const weekTickets = window.AgentActivity.countTickets(row, agentState.week);
        const weekOpen = window.AgentActivity.countOpenTickets(row, agentState.week);
        const main = `<tr>
          <td><div class="agent-cell-agent"><button type="button" class="agent-expand" data-expand="${escapeHtml(row.user)}" aria-expanded="${expanded}" aria-label="${expanded ? 'Hide' : 'Show'} tickets for ${escapeHtml(row.name)}">${expanded ? '▾' : '▸'}</button><div><div class="agent-name">${escapeHtml(row.name)}</div><div class="agent-user">${escapeHtml(row.user)}</div></div></div></td>
          <td>${escapeHtml(row.channel)}</td>
          <td>${escapeHtml(row.supervisor)}</td>
          <td class="num">${numberText(weekTickets)}</td>
          <td class="num"><span class="agent-open-pill${weekOpen ? '' : ' zero'}">${numberText(weekOpen)}</span></td>
          <td><span class="agent-badge ${isOpen ? 'nonactive' : 'active'}">${isOpen ? 'Non-active' : 'Active'}</span></td>
          <td class="agent-muted">${escapeHtml(row.lastActivity)}</td>
        </tr>`;
        return main + (expanded ? detailRowHtml(row) : '');
      }).join('');
    }

    document.querySelectorAll('.agent-table th').forEach((th) => {
      const button = th.querySelector('.agent-sort');
      if (!button) return;
      const key = button.dataset.sort;
      const active = key === agentState.sortBy;
      th.setAttribute('aria-sort', active ? (agentState.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
      button.querySelector('span').textContent = active ? (agentState.sortDir === 'asc' ? '↑' : '↓') : '↕';
    });

    const scoped = agentState.week !== 'all';
    const ticketsHeader = $('#agentTicketsHeader');
    if (ticketsHeader) ticketsHeader.firstChild.textContent = scoped ? 'Tickets (week) ' : 'Tickets ';
    const openHeader = $('#agentOpenHeader');
    if (openHeader) openHeader.firstChild.textContent = scoped ? 'Open (week) ' : 'Open ';
    const weekNote = $('#agentWeekNote');
    if (weekNote) weekNote.hidden = !scoped;
    renderChannelState();
    renderAgentActiveFilters();
    const count = $('#agent-table-count');
    if (count) count.textContent = `${numberText(filtered.length)} AGENT${filtered.length === 1 ? '' : 'S'}`;
    const empty = $('#agentEmpty');
    if (empty) {
      empty.hidden = filtered.length > 0;
      empty.firstChild.textContent = agentState.rows.length
        ? 'No agents match your filters. '
        : 'No agent data supplied in this workbook. ';
      const clear = $('#agentClearEmpty');
      if (clear) clear.hidden = agentState.rows.length === 0;
    }
    const info = $('#agentPageInfo');
    if (info) info.textContent = filtered.length
      ? `Showing ${numberText(start + 1)}–${numberText(Math.min(start + agentState.pageSize, filtered.length))} of ${numberText(filtered.length)} agents`
      : 'Showing 0 agents';
    const number = $('#agentPageNumber');
    if (number) number.textContent = `${agentState.page} / ${totalPages}`;
    const prev = $('#agentPrev');
    const next = $('#agentNext');
    if (prev) prev.disabled = agentState.page <= 1;
    if (next) next.disabled = agentState.page >= totalPages;

    const unmatched = $('#agentUnmatched');
    if (unmatched) {
      unmatched.hidden = !agentState.unmatched.length;
      unmatched.textContent = agentState.unmatched.length
        ? `${agentState.unmatched.length} ticket log entr${agentState.unmatched.length === 1 ? 'y has' : 'ies have'} a user ID that is not in the agent list and were not assigned to an agent.`
        : '';
    }
  }

  function resetAgentFilters() {
    agentState.search = '';
    agentState.status = 'all';
    agentState.channel = 'all';
    agentState.week = 'all';
    agentState.page = 1;
    const search = $('#agentSearch');
    if (search) search.value = '';
    const select = $('#agentChannelFilter');
    if (select) select.value = 'all';
    const weekSelect = $('#agentWeekFilter');
    if (weekSelect) weekSelect.value = 'all';
    document.querySelectorAll('.agent-filter').forEach((button) => {
      const active = button.dataset.status === 'all';
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function renderAgentActivities(data) {
    if (!window.AgentActivity) return;
    const result = window.AgentActivity.buildAgentRows(data.agents, data.agentLogs);
    agentState.rows = result.rows;
    agentState.unmatched = result.unmatched;
    agentState.expanded.clear();
    agentState.page = 1;
    renderAgentKpis(agentKpisWithSummary(data, result.rows));
    renderAgentChannelOptions();
    renderAgentWeekOptions();
    renderAgentTable();
  }

  function initAgentEvents() {
    const search = $('#agentSearch');
    if (search) search.addEventListener('input', () => {
      agentState.search = search.value.trim();
      agentState.page = 1;
      renderAgentTable();
    });
    document.querySelectorAll('.agent-filter').forEach((button) => button.addEventListener('click', () => {
      agentState.status = button.dataset.status;
      agentState.page = 1;
      document.querySelectorAll('.agent-filter').forEach((item) => {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderAgentTable();
    }));
    const channel = $('#agentChannelFilter');
    if (channel) channel.addEventListener('change', () => {
      agentState.channel = channel.value;
      agentState.page = 1;
      renderAgentTable();
    });
    const weekSelect = $('#agentWeekFilter');
    if (weekSelect) weekSelect.addEventListener('change', () => {
      agentState.week = weekSelect.value;
      agentState.page = 1;
      renderAgentTable();
    });
    const channelGrid = $('#channelStateGrid');
    if (channelGrid) channelGrid.addEventListener('click', (event) => {
      const card = event.target.closest('[data-channel]');
      if (!card) return;
      agentState.channel = agentState.channel === card.dataset.channel ? 'all' : card.dataset.channel;
      agentState.page = 1;
      const select = $('#agentChannelFilter');
      if (select) select.value = agentState.channel;
      renderAgentTable();
    });
    const pageSize = $('#agentPageSize');
    if (pageSize) pageSize.addEventListener('change', () => {
      agentState.pageSize = Number(pageSize.value) || 10;
      agentState.page = 1;
      renderAgentTable();
    });
    const prev = $('#agentPrev');
    const next = $('#agentNext');
    if (prev) prev.addEventListener('click', () => { agentState.page -= 1; renderAgentTable(); });
    if (next) next.addEventListener('click', () => { agentState.page += 1; renderAgentTable(); });
    document.querySelectorAll('.agent-sort').forEach((button) => button.addEventListener('click', () => {
      const key = button.dataset.sort;
      if (agentState.sortBy === key) agentState.sortDir = agentState.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        agentState.sortBy = key;
        agentState.sortDir = ['tickets', 'open', 'lastActivity'].includes(key) ? 'desc' : 'asc';
      }
      agentState.page = 1;
      renderAgentTable();
    }));
    const body = $('#agent-table-body');
    if (body) body.addEventListener('click', (event) => {
      const expand = event.target.closest('[data-expand]');
      if (expand) {
        const user = expand.dataset.expand;
        if (agentState.expanded.has(user)) agentState.expanded.delete(user);
        else agentState.expanded.add(user);
        renderAgentTable();
      }
    });
    const activeFilters = $('#agentActiveFilters');
    if (activeFilters) activeFilters.addEventListener('click', (event) => {
      const clear = event.target.closest('[data-clear-filter]');
      if (!clear) return;
      const key = clear.dataset.clearFilter;
      if (key === 'all') resetAgentFilters();
      else if (key === 'search') {
        agentState.search = '';
        const input = $('#agentSearch');
        if (input) input.value = '';
        agentState.page = 1;
      } else if (key === 'status') {
        agentState.status = 'all';
        agentState.page = 1;
        document.querySelectorAll('.agent-filter').forEach((item) => {
          const active = item.dataset.status === 'all';
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      } else if (key === 'channel') {
        agentState.channel = 'all';
        agentState.page = 1;
        const select = $('#agentChannelFilter');
        if (select) select.value = 'all';
      } else if (key === 'week') {
        agentState.week = 'all';
        agentState.page = 1;
        const weekDropdown = $('#agentWeekFilter');
        if (weekDropdown) weekDropdown.value = 'all';
      }
      renderAgentTable();
    });
    const clearEmpty = $('#agentClearEmpty');
    if (clearEmpty) clearEmpty.addEventListener('click', () => { resetAgentFilters(); renderAgentTable(); });
  }

  function overviewChip(percent, lowerIsBetter = false, neutral = false) {
    if (percent === null || percent === undefined || !Number.isFinite(percent)) return { text: 'NO COMPARISON', cls: '' };
    const good = lowerIsBetter ? percent < 0 : percent > 0;
    return {
      text: `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}% WoW`,
      cls: percent === 0 || neutral ? '' : (good ? 'good' : 'bad')
    };
  }

  function overviewBlock(title, meta, cards, extra = '', note = '', kpiClass = '') {
    return `<section class="overview-block">
      <div class="overview-block-head"><h3>${escapeHtml(title)}</h3><span>${escapeHtml(meta)}</span></div>
      <div class="overview-kpis${kpiClass ? ` ${kpiClass}` : ''}">${cards.join('')}${extra}</div>
      ${note}
    </section>`;
  }

  function overviewChangeNote(label, percent, lowerIsBetter = false, neutral = false) {
    if (!Number.isFinite(percent)) return '';
    const chip = overviewChip(percent, lowerIsBetter, neutral);
    return `<div class="overview-change-note"><span>Biggest move · ${escapeHtml(label)}</span><strong class="${chip.cls}">${escapeHtml(chip.text)}</strong></div>`;
  }

  function overviewChannelCard(title, meta, rows) {
    return `<div class="overview-channel-card">
      <div class="overview-channel-head"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(meta)}</span></div>
      ${rows.length ? rows.map((row) => `<div class="overview-channel-row">
        <span class="overview-channel-name"><i class="overview-channel-dot" style="background:${escapeHtml(row.color)}"></i>${escapeHtml(row.name)}</span>
        <span class="overview-channel-count">${escapeHtml(row.count)}</span>
        <span class="overview-channel-sub">${escapeHtml(row.sub)}</span>
      </div>`).join('') : '<div class="overview-channel-empty">No channel data supplied.</div>'}
    </div>`;
  }

  /* Start-of-week key for the selected week, used to align the transaction tab
     with the Week picker. Week Start may arrive as an Excel serial number. */
  function weekStartKey(row) {
    const raw = row?.weekStart ?? row?.weekEnd ?? '';
    let date = null;
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) date = raw;
    else if (raw !== '' && raw !== null && raw !== undefined) {
      const text = String(raw).trim();
      /* CSV keeps Excel serial dates as text: "46309" is a day count, not a year. */
      const serial = Number(text);
      if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
        date = new Date(Math.round((serial - 25569) * 86400000));
      } else {
        const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (iso) date = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
        else {
          const parsed = new Date(text);
          if (!Number.isNaN(parsed.getTime())) date = parsed;
        }
      }
    }
    if (!date || Number.isNaN(date.getTime())) return null;
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }

  function selectedTxWeekKey(data) {
    const row = getSelectedWeekRow(data);
    return row ? weekStartKey(row) : null;
  }

  /* Snap the summary week start to the Sunday-start week key the transaction
     rows use, so both tabs always talk about the same week. */
  function txWeekKeyForSelection(startKey) {
    if (!startKey || !window.WeeklyTx || typeof window.WeeklyTx.weekKeyFor !== 'function') return null;
    return window.WeeklyTx.weekKeyFor(startKey) || null;
  }

  function opsNormalizedStatus(status) {
    const s = String(status || '').toLowerCase().trim().replace(/[^a-z]+/g, '-');
    if (s === 'complete' || s === 'completed' || s === 'done') return 'complete';
    if (s.includes('risk') || s.includes('delay') || s.includes('block') || s.includes('attention')) return 'at-risk';
    if (s.includes('track')) return 'on-track';
    if (s.includes('progress') || s.includes('active')) return 'in-progress';
    if (s.includes('not-started') || s === 'planned') return 'not-started';
    return 'in-progress';
  }

  function opsParseProgress(value) {
    if (value === null || value === undefined || value === '') return 0;
    const text = String(value).trim();
    const raw = asNumber(text.replace('%', '').replace(',', ''));
    if (raw === null) return 0;
    const result = text.includes('%') || raw > 1 ? raw / 100 : raw;
    return Math.max(0, Math.min(1, result));
  }

  function opsToDate(value) {
    if (!value) return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    const serial = Number(value);
    if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
      const utc = new Date(Math.round((serial - 25569) * 86400000));
      return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    }
    const iso = String(value).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  function opsFormatDate(value) {
    const d = value instanceof Date ? value : opsToDate(value);
    return d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  }

  function opsIsoKey(d) {
    const pad = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /* Sunday-start weeks ending in the given year, labelled like the weekly
     sheets (JanW1 is the first week ending in January). */
  function opsWeeksOfYear(year) {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const weeks = [];
    const counters = {};
    const cursor = new Date(year, 0, 1);
    cursor.setDate(cursor.getDate() - cursor.getDay());
    while (cursor.getFullYear() <= year) {
      const end = new Date(cursor);
      end.setDate(end.getDate() + 6);
      if (end.getFullYear() === year) {
        const m = end.getMonth();
        counters[m] = (counters[m] || 0) + 1;
        weeks.push({ label: `${monthNames[m]}W${counters[m]}`, start: new Date(cursor), end });
      }
      cursor.setDate(cursor.getDate() + 7);
    }
    return weeks;
  }

  function renderOperations(data) {
    const host = $('#operationsProjects');
    if (!host) return;
    const rows = (data.operationsProjects || []).slice();
    const summary = data.operationsSummary || {};
    const selected = getSelectedWeekRow(data);

    const projects = new Map();
    rows.forEach((row) => {
      const name = String(row.project || '').trim();
      if (!name) return;
      if (!projects.has(name)) projects.set(name, { name, rows: [] });
      projects.get(name).rows.push({ ...row, weekKey: weekStartKey({ weekStart: row.weekStart, weekEnd: row.weekEnd }) });
    });

    const projectList = [...projects.values()].map((p) => {
      const sorted = p.rows.slice().sort((a, b) => String(a.weekKey || '').localeCompare(String(b.weekKey || '')));
      const first = sorted[0] || {};
      const latest = sorted[sorted.length - 1] || first;
      const owner = String(first.owner || sorted.find((r) => r.owner)?.owner || 'Unassigned').trim();
      const startDate = opsToDate(first.startDate) || opsToDate(sorted[0]?.weekStart);
      const targetDate = opsToDate(first.targetDate) || opsToDate(sorted[sorted.length - 1]?.weekEnd);
      const actualCompletionDate = opsToDate(first.actualCompletionDate) || sorted.map((r) => opsToDate(r.actualCompletionDate)).find(Boolean) || null;
      const progress = opsParseProgress(latest.progress ?? first.progress);
      const statusNorm = actualCompletionDate ? 'complete' : opsNormalizedStatus(latest.status);
      return { name: p.name, owner, startDate, targetDate, actualCompletionDate, progress, statusNorm, rows: sorted, latest };
    });

    const active = projectList.length;
    const average = active ? projectList.reduce((sum, p) => sum + p.progress, 0) / active : 0;
    const completeCount = projectList.filter((p) => p.statusNorm === 'complete').length;
    const onTrack = projectList.filter((p) => ['on-track', 'in-progress', 'complete'].includes(p.statusNorm)).length;
    const atRisk = projectList.filter((p) => p.statusNorm === 'at-risk').length;
    $('#opsProjectCount').textContent = numberText(active);
    $('#opsAverageProgress').textContent = `${Math.round(average * 100)}%`;
    $('#opsOnTrack').textContent = numberText(onTrack);
    $('#opsAtRisk').textContent = numberText(atRisk);
    const pillText = summary.overallStatus || (atRisk ? 'Needs attention' : 'In progress');
    const pill = $('#opsOverallStatus');
    pill.textContent = pillText;
    pill.className = `status-pill status-${opsNormalizedStatus(pillText)}`;
    $('#opsOverallSummary').textContent = summary.overallSummary
      || (active
        ? `Portfolio of ${active} projects: ${completeCount} complete, ${atRisk} at risk, ${Math.round(average * 100)}% average progress.`
        : 'Add an Overall Summary value to the Operations Summary sheet to describe portfolio status and key updates.');
    $('#opsReportingPeriod').textContent = summary.reportingPeriod
      || (selected ? `${selected.week} · ${opsFormatDate(selected.weekStart)} – ${opsFormatDate(selected.weekEnd)}` : 'Portfolio update');
    $('#operationsPeriod').textContent = active ? `${active} PROJECTS` : 'PROJECT PORTFOLIO';

    if (!projectList.length) {
      host.innerHTML = '<div class="panel empty-state">Add the Operations Projects sheet to show the project timeline.</div>';
      return;
    }

    /* Year axis: all weeks of the selected week's year (or the navigated year). */
    const dataYears = new Set();
    projectList.forEach((p) => {
      [p.startDate, p.targetDate, p.actualCompletionDate].forEach((d) => { if (d) dataYears.add(d.getFullYear()); });
      p.rows.forEach((r) => { if (r.weekKey) dataYears.add(Number(r.weekKey.slice(0, 4))); });
    });
    const selectedYear = (() => {
      const key = selected ? weekStartKey({ weekStart: selected.weekStart, weekEnd: selected.weekEnd }) : null;
      return key ? Number(key.slice(0, 4)) : null;
    })();
    if (!opsTimelineYearManual) opsTimelineYear = selectedYear || Math.max(...dataYears, new Date().getFullYear());
    const minYear = dataYears.size ? Math.min(...dataYears) : opsTimelineYear;
    const maxYear = dataYears.size ? Math.max(...dataYears) : opsTimelineYear;
    opsTimelineYear = Math.max(minYear, Math.min(maxYear, opsTimelineYear));
    const axisWeeks = opsWeeksOfYear(opsTimelineYear);
    const axisStart = new Date(opsTimelineYear, 0, 1);
    const axisEnd = new Date(opsTimelineYear, 11, 31);
    const totalMs = Math.max(1, axisEnd.getTime() - axisStart.getTime());
    const pct = (d) => Math.max(0, Math.min(100, ((d.getTime() - axisStart.getTime()) / totalMs) * 100));

    const visibleProjects = projectList.filter((p) => {
      const start = p.startDate || axisWeeks[0]?.start || axisStart;
      const target = p.targetDate || axisWeeks[axisWeeks.length - 1]?.end || axisEnd;
      return target >= axisStart && start <= axisEnd;
    });

    const ownerPalette = [...COLORS, themeColors().red, themeColors().purple, COLORS[0]];
    const owners = [...new Set(visibleProjects.map((p) => p.owner))];
    const ownerColor = new Map(owners.map((o, i) => [o, ownerPalette[i % ownerPalette.length]]));

    const statusLabel = { 'not-started': 'Not started', 'in-progress': 'In progress', 'on-track': 'On track', 'at-risk': 'At risk', 'complete': 'Complete' };
    const statusClass = { 'not-started': 'ops-st-not-started', 'in-progress': 'ops-st-in-progress', 'on-track': 'ops-st-on-track', 'at-risk': 'ops-st-at-risk', 'complete': 'ops-st-complete' };

    const legend = `<div class="ops-timeline-legend">
      <div class="ops-legend-group"><span class="ops-legend-title">Status</span>
        <span class="ops-legend-item"><i class="ops-legend-swatch ops-st-not-started"></i>Not started</span>
        <span class="ops-legend-item"><i class="ops-legend-swatch ops-st-in-progress"></i>In progress</span>
        <span class="ops-legend-item"><i class="ops-legend-swatch ops-st-on-track"></i>On track</span>
        <span class="ops-legend-item"><i class="ops-legend-swatch ops-st-at-risk"></i>At risk</span>
        <span class="ops-legend-item"><i class="ops-legend-swatch ops-st-complete"></i>Complete</span>
      </div>
      <div class="ops-legend-group"><span class="ops-legend-title">Completion</span>
        <span class="ops-legend-item"><i class="ops-legend-border ops-border-on-time"></i>On time</span>
        <span class="ops-legend-item"><i class="ops-legend-border ops-border-late"></i>Exceeded target</span>
      </div>
      <div class="ops-legend-group"><span class="ops-legend-title">Owners</span>
        ${owners.map((o) => `<span class="ops-legend-item"><i class="ops-legend-dot" style="background:${ownerColor.get(o)}"></i>${escapeHtml(o)}</span>`).join('')}
      </div>
    </div>`;

    const weekHeaders = axisWeeks.map((w) => `<div class="ops-tl-month">${escapeHtml(w.label)}</div>`).join('');

    const rowsHtml = visibleProjects.length ? visibleProjects.map((p) => {
      const start = p.startDate || axisWeeks[0]?.start || axisStart;
      const target = p.targetDate || axisWeeks[axisWeeks.length - 1]?.end || axisEnd;
      const left = pct(start);
      const right = pct(target);
      const width = Math.max(0.5, right - left);
      const completionClass = !p.actualCompletionDate ? 'ops-bar-neutral' : (p.actualCompletionDate <= target ? 'ops-bar-on-time' : 'ops-bar-late');

      const stateByWeek = new Map();
      p.rows.forEach((r) => { if (r.weekKey) stateByWeek.set(r.weekKey, r); });

      const segments = [];
      axisWeeks.forEach((w) => {
        if (w.end < start || w.start > target) return;
        const row = stateByWeek.get(opsIsoKey(w.start)) || p.rows.find((r) => r.weekLabel === w.label) || null;
        const state = row ? opsNormalizedStatus(row.status) : 'no-data';
        const label = row ? (statusLabel[state] || state) : 'No update';
        const segStart = new Date(Math.max(w.start.getTime(), start.getTime()));
        const segEnd = new Date(Math.min(w.end.getTime(), target.getTime()));
        const last = segments[segments.length - 1];
        if (last && last.state === state) {
          last.end = segEnd; last.weeks.push(w.label); last.note = row || last.note; last.rows.push(row);
        } else {
          segments.push({ state, label, note: row, rows: [row], start: segStart, end: segEnd, weeks: [w.label] });
        }
      });
      if (!segments.length) {
        segments.push({ state: p.statusNorm, label: statusLabel[p.statusNorm] || p.statusNorm, note: p.latest, rows: [p.latest], start, end: target, weeks: [] });
      }

      const segmentsHtml = segments.map((seg) => {
        const segLeft = pct(seg.start);
        const segWidth = Math.max(0.5, pct(seg.end) - segLeft);
        const periodText = seg.weeks.length
          ? (seg.weeks.length === 1 ? seg.weeks[0] : `${seg.weeks[0]} – ${seg.weeks[seg.weeks.length - 1]}`)
          : `${opsFormatDate(p.startDate)} – ${opsFormatDate(p.targetDate)}`;
        const note = seg.note || {};
        const segProgress = opsParseProgress(note.progress ?? p.latest?.progress);
        const tip = [
          `<div class="ops-tip-title">${escapeHtml(p.name)}</div>`,
          `<div class="ops-tip-row"><span>Owner</span><strong>${escapeHtml(p.owner)}</strong></div>`,
          `<div class="ops-tip-row"><span>Period</span><strong>${escapeHtml(periodText)}</strong></div>`,
          `<div class="ops-tip-row"><span>Status</span><strong>${escapeHtml(seg.label)}</strong></div>`,
          `<div class="ops-tip-row"><span>Progress</span><strong>${Math.round(segProgress * 100)}%</strong></div>`,
          `<div class="ops-tip-row"><span>Timeline</span><strong>${escapeHtml(opsFormatDate(p.startDate))} → ${escapeHtml(opsFormatDate(p.targetDate))}</strong></div>`,
          p.actualCompletionDate ? `<div class="ops-tip-row"><span>Actual completion</span><strong>${escapeHtml(opsFormatDate(p.actualCompletionDate))}</strong></div>` : '',
          `<div class="ops-tip-note"><span>Overall update</span><p>${escapeHtml(note.overallUpdate || p.latest?.overallUpdate || 'No update provided.')}</p></div>`,
          `<div class="ops-tip-note"><span>Next step</span><p>${escapeHtml(note.nextStep || p.latest?.nextStep || 'No next step provided.')}</p></div>`,
          (note.risk || p.latest?.risk) ? `<div class="ops-tip-note"><span>Risk / dependency</span><p>${escapeHtml(note.risk || p.latest?.risk)}</p></div>` : ''
        ].join('');
        const cls = seg.state === 'no-data' ? 'ops-st-no-data' : (statusClass[seg.state] || 'ops-st-in-progress');
        return `<div class="ops-seg ${cls}" style="left:${segLeft}%;width:${segWidth}%;" tabindex="0" role="img" aria-label="${escapeHtml(p.name)} ${escapeHtml(periodText)} ${escapeHtml(seg.label)}">
          <span class="ops-seg-label">${escapeHtml(seg.label)}</span>
          <div class="ops-tip" role="tooltip">${tip}</div>
        </div>`;
      }).join('');

      const completionBadge = !p.actualCompletionDate
        ? '<span class="ops-completion ops-completion-neutral">In delivery</span>'
        : (p.actualCompletionDate <= target
          ? '<span class="ops-completion ops-completion-on-time">On time</span>'
          : '<span class="ops-completion ops-completion-late">Exceeded target</span>');

      return `<div class="ops-tl-row">
        <div class="ops-tl-project">
          <div class="ops-project-name">${escapeHtml(p.name)}</div>
          <div class="ops-project-owner"><i class="ops-owner-dot" style="background:${ownerColor.get(p.owner)}"></i>${escapeHtml(p.owner)}</div>
          <div class="ops-project-meta">${escapeHtml(opsFormatDate(p.startDate))} → ${escapeHtml(opsFormatDate(p.targetDate))} ${completionBadge}</div>
        </div>
        <div class="ops-tl-track">
          <div class="ops-tl-track-grid">${axisWeeks.map(() => '<span class="ops-tl-gridline"></span>').join('')}</div>
          <div class="ops-tl-bar ${completionClass}" style="left:${left}%;width:${width}%;" aria-hidden="true"></div>
          ${segmentsHtml}
        </div>
      </div>`;
    }).join('') : `<div class="ops-tl-empty">No operations projects in ${opsTimelineYear}.</div>`;

    if (!host._opsYearWired) {
      host._opsYearWired = true;
      host.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-ops-year-dir]');
        if (!btn || !reportData) return;
        opsTimelineYearManual = true;
        opsTimelineYear += Number(btn.getAttribute('data-ops-year-dir') || 0);
        renderOperations(reportData);
      });
    }
    if (!host._opsDragWired) {
      host._opsDragWired = true;
      let dragState = null;
      host.addEventListener('pointerdown', (e) => {
        const scroller = e.target.closest('.ops-timeline-scroll');
        if (!scroller || e.button !== 0) return;
        dragState = { scroller, startX: e.clientX, startScrollLeft: scroller.scrollLeft, dragged: false };
        try { scroller.setPointerCapture(e.pointerId); } catch (err) { /* capture is best-effort */ }
      });
      host.addEventListener('pointermove', (e) => {
        if (!dragState) return;
        const dx = e.clientX - dragState.startX;
        if (!dragState.dragged && Math.abs(dx) < 4) return;
        dragState.dragged = true;
        dragState.scroller.classList.add('is-dragging');
        dragState.scroller.scrollLeft = dragState.startScrollLeft - dx;
      });
      const endDrag = () => {
        if (!dragState) return;
        const wasDragged = dragState.dragged;
        dragState.scroller.classList.remove('is-dragging');
        dragState = null;
        if (wasDragged) {
          const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); host.removeEventListener('click', swallow, true); };
          host.addEventListener('click', swallow, true);
        }
      };
      host.addEventListener('pointerup', endDrag);
      host.addEventListener('pointercancel', endDrag);
    }
    host.innerHTML = `<div class="panel ops-timeline-panel">
      <div class="ops-timeline-head">
        <div>
          <h3>Project timeline</h3>
          <p>Year view: Jan–Dec ${opsTimelineYear} by week. Hover or focus a segment for weekly update, next step, and risk.</p>
        </div>
        <div class="ops-year-nav" aria-label="Timeline year">
          <button type="button" class="ops-year-btn" data-ops-year-dir="-1" aria-label="Previous year" ${opsTimelineYear <= minYear ? 'disabled' : ''}>‹</button>
          <span class="ops-year-label">${opsTimelineYear}</span>
          <button type="button" class="ops-year-btn" data-ops-year-dir="1" aria-label="Next year" ${opsTimelineYear >= maxYear ? 'disabled' : ''}>›</button>
        </div>
      </div>
      ${legend}
      <div class="ops-timeline-scroll">
        <div class="ops-timeline-grid" style="--ops-month-count:${axisWeeks.length};">
          <div class="ops-tl-header">
            <div class="ops-tl-corner">Project</div>
            <div class="ops-tl-months">${weekHeaders}</div>
          </div>
          ${rowsHtml}
        </div>
      </div>
    </div>`;
  }

  function renderOverview(data, txData) {
    const host = $('#overview-sections');
    if (!host || !data || !data.weeks || !data.weeks.length) return;
    const latest = getLatest(data.weeks);
    const idx = (data.weeks || []).findIndex((w) => w.week === latest?.week);
    const previous = idx > 0 ? data.weeks[idx - 1] : null;
    const targets = data.targets || {};
    const complaint = complaintRowsForWeek(data, latest.week) || {};
    const priorComplaint = previous ? complaintRowsForWeek(data, previous.week) || {} : {};
    const agentResult = window.AgentActivity ? window.AgentActivity.buildAgentRows(data.agents, data.agentLogs) : { rows: [] };
    const agentSummary = agentKpisWithSummary(data, agentResult.rows);
    const allTxRows = ((txData && txData.rows) || []).filter((row) => row && row.channel && row.type);
    /* Transactions follow the selected week: compare it with the week before. */
    const selectedTxKey = txWeekKeyForSelection(selectedTxWeekKey(data));
    const txHasSelectedWeek = Boolean(selectedTxKey && allTxRows.some((row) => row.weekKey === selectedTxKey));
    const txRows = selectedTxKey ? allTxRows.filter((row) => row.weekKey <= selectedTxKey) : allTxRows;
    const change = window.WeeklyTx
      ? (selectedTxKey && !txHasSelectedWeek
        ? { count: null, value: null, currentWeek: selectedTxKey, previousWeek: null, currentCount: null, currentValue: null, previousCount: null, previousValue: null }
        : window.WeeklyTx.wowChange(txRows))
      : {};
    const txWeek = change.currentWeek && window.WeeklyTx ? window.WeeklyTx.weekLabel(change.currentWeek) : '';
    const yearSource = txRows.length && txRows[txRows.length - 1].monthKey ? String(txRows[txRows.length - 1].monthKey) : String((txData && txData.endDate) || '');
    const ytdYear = yearSource.slice(0, 4);
    const ytdTxRows = window.WeeklyTx && ytdYear ? window.WeeklyTx.rowsYtd(txRows, ytdYear) : [];
    const ytdTx = window.WeeklyTx ? window.WeeklyTx.summarize(ytdTxRows) : { value: 0, count: 0 };
    const ytdLine = (value) => `<div class="overview-ytd-line">YTD · ${escapeHtml(value)}</div>`;

    const enquiryPct = previous && previous.totalEnquiries
      ? ((latest.totalEnquiries - previous.totalEnquiries) / previous.totalEnquiries) * 100 : null;
    const complaintPct = priorComplaint.complaints
      ? ((asNumber(complaint.complaints) - asNumber(priorComplaint.complaints)) / asNumber(priorComplaint.complaints)) * 100 : null;
    const requestsPct = priorComplaint.serviceRequests
      ? ((asNumber(complaint.serviceRequests) - asNumber(priorComplaint.serviceRequests)) / asNumber(priorComplaint.serviceRequests)) * 100 : null;
    const slaTarget = targets.slaCompliance ?? 0.9;
    const sla = complaint.slaCompliance;
    const escalation = complaint.escalationRate;
    const tat = complaint.tatDays;
    const resolved = asNumber(complaint.resolved);
    const unresolved = asNumber(complaint.unresolved);
    const derivedResolution = resolved !== null && unresolved !== null && resolved + unresolved > 0
      ? resolved / (resolved + unresolved) : null;
    const resolution = asNumber(complaint.resolutionRate) ?? derivedResolution;
    const resolutionTarget = targets.resolutionRate ?? 0.95;
    const enqChip = overviewChip(enquiryPct, false, true);
    const volumeChip = overviewChip(change.count);
    const valueChip = overviewChip(change.value);

    const weekAverage = change.currentCount ? change.currentValue / change.currentCount : null;
    const previousAverage = change.previousCount ? change.previousValue / change.previousCount : null;
    const averagePct = weekAverage !== null && previousAverage
      ? ((weekAverage - previousAverage) / previousAverage) * 100 : null;
    const averageChip = overviewChip(averagePct);

    const weekTxRows = change.currentWeek && window.WeeklyTx ? window.WeeklyTx.rowsForWeek(txRows, change.currentWeek) : [];
    const txChannels = window.WeeklyTx ? window.WeeklyTx.channelTotals(weekTxRows) : [];
    const weekTxCount = txChannels.reduce((sum, row) => sum + row.count, 0);
    const txPalette = [...COLORS];
    const transactionChannels = txChannels.map((row, index) => {
      const match = String(row.channel).match(/(\d+)/);
      const colorIndex = match ? Number(match[1]) - 1 : index;
      return {
        name: row.channel,
        count: window.WeeklyTx ? window.WeeklyTx.compactNumber(row.count) : numberText(row.count),
        sub: `${weekTxCount ? ((row.count / weekTxCount) * 100).toFixed(1) : '0.0'}% of volume`,
        color: txPalette[colorIndex % txPalette.length]
      };
    });

    const agentChannels = window.AgentActivity ? window.AgentActivity.channelSummary(agentResult.rows, 'all') : [];
    const agentChannelRows = agentChannels.map((channel, index) => ({
      name: channel.channel,
      count: `${numberText(channel.total)} agent${channel.total === 1 ? '' : 's'}`,
      sub: `${numberText(channel.active)} active · ${numberText(channel.nonActive)} non-active`,
      color: CHANNEL_COLORS[channel.channel] || COLORS[index % COLORS.length]
    }));
    const escalationTarget = targets.escalationRate ?? 0.1;
    const tatTarget = targets.tatDays ?? 3;
    const tatText = window.Duration ? window.Duration.dashDays(tat) : (tat === null || tat === undefined ? 'N/A' : `${Number(tat).toFixed(1)} days`);
    const tatTargetText = Number.isInteger(Number(tatTarget)) ? `${tatTarget} days` : `${Number(tatTarget).toFixed(1)} days`;
    const complaintMover = Math.abs(complaintPct ?? 0) >= Math.abs(requestsPct ?? 0)
      ? { label: 'Complaints', pct: complaintPct, current: asNumber(complaint.complaints), prior: asNumber(priorComplaint.complaints) }
      : { label: 'Service requests', pct: requestsPct, current: asNumber(complaint.serviceRequests), prior: asNumber(priorComplaint.serviceRequests) };
    const complaintNote = Number.isFinite(complaintMover.pct)
      ? `<div class="overview-change-note"><span>Biggest move · ${escapeHtml(complaintMover.label)}</span><strong>${escapeHtml(changeText(complaintMover.current, complaintMover.prior))}</strong></div>` : '';
    const txMoves = [
      { label: 'Transaction volume', pct: change.count },
      { label: 'Transaction value', pct: change.value },
      { label: 'Average transaction value', pct: averagePct }
    ].filter((item) => Number.isFinite(item.pct)).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    const txMover = txMoves[0];

    host.innerHTML = [
      overviewBlock('Enquiries', `Latest week · ${latest.week}`, enquiryKpiCards(latest, previous), '',
        overviewChangeNote('Enquiries', enquiryPct, false, true), 'overview-kpis-four'),
      overviewBlock('Complaints & requests', `Latest week · ${latest.week}`, [
        renderKpiCard({ label: 'Complaints', value: numberText(complaint.complaints), meta: 'Latest week', color: 'red', chip: changeText(asNumber(complaint.complaints), asNumber(priorComplaint.complaints)) }),
        renderKpiCard({ label: 'Service requests', value: numberText(complaint.serviceRequests), meta: 'Latest week', color: 'blue', chip: changeText(asNumber(complaint.serviceRequests), asNumber(priorComplaint.serviceRequests)) }),
        renderKpiCard({ label: 'SLA compliance', value: percentText(sla), meta: 'Cases meeting SLA', gauge: metricGauge(sla, slaTarget, 'atleast'), valueClass: sla === null || sla === undefined ? '' : (sla >= slaTarget ? 'green' : 'red') }),
        renderKpiCard({ label: 'Resolution rate', value: percentText(resolution), meta: resolution === null ? 'Fill the Resolution Rate column in Excel' : 'Share of cases resolved', gauge: metricGauge(resolution, resolutionTarget, 'atleast'), valueClass: resolution === null ? 'amber' : (resolution >= resolutionTarget ? 'green' : 'red') }),
        renderKpiCard({ label: 'Escalation rate', value: percentText(escalation), meta: 'Share of cases escalated', gauge: metricGauge(escalation, escalationTarget, 'below'), valueClass: escalation === null || escalation === undefined ? '' : (escalation < escalationTarget ? 'green' : 'red') }),
        renderKpiCard({ label: 'TAT · average resolution', value: tatText, meta: 'Average turnaround time', gauge: metricGauge(tat, tatTarget, 'below'), valueClass: tat === null || tat === undefined ? '' : (tat < tatTarget ? 'green' : 'red') })
      ], '', complaintNote, 'overview-kpis-three'),
      overviewBlock('Agent Activities', 'Unique user IDs', [
        renderKpiCard({ label: 'Total agents', value: numberText(agentSummary.total), meta: 'Unique agent IDs' }),
        renderKpiCard({ label: 'Non-active agents', value: numberText(agentSummary.nonActive), meta: `${numberText(agentSummary.openTickets)} open tickets`, valueClass: agentSummary.nonActive ? 'red' : 'green' })
      ], overviewChannelCard('Agent channels', 'Agents by channel and current status', agentChannelRows),
        `<div class="overview-change-note"><span>Open tickets · ${escapeHtml(numberText(agentSummary.openTickets))}</span><strong class="${agentSummary.openTickets ? 'bad' : 'good'}">${escapeHtml(numberText(agentSummary.nonActive))} non-active agents</strong></div>`),
      overviewBlock('Fintech Channel Performance', `Week ${txWeek || 'N/A'}`, [
        renderKpiCard({ label: 'Transaction volume', value: change.currentCount === null || change.currentCount === undefined ? 'N/A' : (window.WeeklyTx ? window.WeeklyTx.compactNumber(change.currentCount) : numberText(change.currentCount)), meta: `Week ${txWeek || 'N/A'}`, chip: volumeChip.text, chipClass: volumeChip.cls, extra: ytdLine(window.WeeklyTx ? window.WeeklyTx.compactNumber(ytdTx.count) : numberText(ytdTx.count)) }),
        renderKpiCard({ label: 'Transaction value', value: change.currentValue === null || change.currentValue === undefined ? 'N/A' : (window.WeeklyTx ? window.WeeklyTx.compactSdg(change.currentValue) : 'N/A'), meta: `Week ${txWeek || 'N/A'}`, chip: valueChip.text, chipClass: valueChip.cls, extra: ytdLine(window.WeeklyTx ? window.WeeklyTx.compactSdg(ytdTx.value) : 'N/A') }),
        renderKpiCard({ label: 'Average transaction value', value: window.WeeklyTx && weekAverage !== null ? window.WeeklyTx.exactSdg(weekAverage) : 'N/A', meta: `Week ${txWeek || 'N/A'}`, chip: averageChip.text, chipClass: averageChip.cls, extra: ytdLine(window.WeeklyTx ? window.WeeklyTx.exactSdg(ytdTx.average || 0) : 'N/A') })
      ], overviewChannelCard('Transaction channels', selectedTxKey ? 'Volume share for the selected week' : 'No transaction rows for this week', transactionChannels),
        txMover ? overviewChangeNote(txMover.label, txMover.pct) : '')
    ].join('');

    const weekLabel = $('#overviewWeekLabel');
    if (weekLabel) {
      const missing = missingWeekSections(data, latest?.week);
      const missNote = missing.length ? ` · Missing: ${missing.join(', ')}` : '';
      weekLabel.textContent = `SELECTED WEEK · ${latest?.week || 'N/A'}${txWeek ? ` / ${txWeek}` : ''}${missNote}`;
      weekLabel.title = missing.length ? `Missing for ${latest?.week}: ${missing.join(', ')}` : '';
    }

  }

  function initPanelNotes() {
    $$('.chart-note').forEach(mountNoteWidget);
  }

  function syncWeekPicker(data) {
    const picker = $('#weekPicker');
    if (!picker) return;
    ensureSelectedWeek(data);
    const weeks = data?.weeks || [];
    picker.innerHTML = weeks.map((w) => `<option value="${escapeHtml(w.week)}">${escapeHtml(w.week)}</option>`).join('');
    picker.value = selectedWeek || '';
    const note = $('#weekPickerNote');
    if (note) {
      const missing = missingWeekSections(data, selectedWeek);
      note.textContent = missing.length ? `Missing for ${selectedWeek}: ${missing.join(', ')}.` : '';
      note.title = note.textContent;
    }
  }

  function renderAll(data, sourceName = null) {
    refreshChartColors();
    if (!data || !data.weeks || !data.weeks.length) throw new Error('No weekly summary data is available.');
    reportData = data;
    if (sourceName !== null) currentSourceName = sourceName;
    ensureSelectedWeek(data);
    const rows = weekWindow(data.weeks, 4);
    const latest = getSelectedWeekRow(data);
    const first = rows[0];
    $('#period-range').textContent = rows.length > 1 ? `${first.week} – ${latest.week}` : (latest?.week || '–');
    const rail = $('#periodRail');
    if (rail) {
      const match = String(latest?.week || '').match(/[A-Za-z]{3}/);
      rail.textContent = match ? match[0].toUpperCase() : '–';
    }
    $('#latest-week-label').textContent = latest?.week || 'N/A';
    $('#complaint-latest-week').textContent = latest?.week || 'N/A';
    const sourceLabel = sourceName !== null ? sourceName : currentSourceName;
    $('#source-status').textContent = sourceLabel ? 'WORKBOOK LOADED' : 'DEMO DATA';
    $('#source-status').classList.toggle('live', Boolean(sourceLabel));
    syncWeekPicker(data);
    if (window.WeeklyTxUI) {
      window.WeeklyTxUI.setDataStatus(sourceName ? 'Workbook loaded' : 'Sample data', Boolean(sourceName));
      window.WeeklyTxUI.render(transactionData, txWeekKeyForSelection(selectedTxWeekKey(data)));
      window.WeeklyTxUI.syncTopbarHeight();
    }
    renderEnquiryKpis(data);
    renderEnquiryVolume(data);
    renderTopFiveEnquiry(data);
    renderEnquiryAndComplaintTrends(data);
    renderAhtTrend(data);
    renderAhtTopicCards(data);
    renderComplaintsKpis(data);
    renderComplaintsVolume(data);
    renderTopFiveComplaints(data);
    renderAgentActivities(data);
    renderOperations(data);
    renderOverview(data, transactionData);
  }

  async function loadExcelFile(file) {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const parsedTransactions = window.WeeklyTx ? window.WeeklyTx.parseWorkbook(buffer) : null;
      if (parsedTransactions && parsedTransactions.rows && parsedTransactions.rows.length) transactionData = parsedTransactions;
      let data;
      try {
        data = parseWorkbook(buffer);
      } catch (error) {
        if (!parsedTransactions || !parsedTransactions.rows || !parsedTransactions.rows.length) throw error;
        data = reportData;
      }
      renderAll(data,file.name);
      const saved = writeSavedState({ data, sourceName: file.name, transactionData, importedAt: new Date().toISOString() });
      const txRows = parsedTransactions && parsedTransactions.rows ? parsedTransactions.rows.length : 0;
      const txNote = txRows
        ? ` Both tabs updated · ${txRows.toLocaleString('en-US')} transaction rows imported.`
        : ' Service tab updated; the Transactions tab kept its previous data.';
      showToast(`Loaded ${file.name} · latest week ${getLatest(data.weeks).week}.${txNote} ${saved ? 'It will be restored when you reopen this browser.' : 'Browser storage is unavailable, so it may not persist.'}`);
    } catch (error) {
      console.error(error);
      showToast(`Could not load workbook: ${error.message}`, true);
    }
  }

  function resetDemoData() {
    clearSavedState();
    reportData = window.SERVICE_PULSE_DEMO;
    transactionData = window.WEEKLY_TRANSACTION_DEMO;
    initPanelNotes();
    renderAll(reportData);
    showToast('Fictional sample data restored. The cached workbook was cleared.');
  }

  function setupEvents() {
    initAgentEvents();
    if (window.WeeklyTxUI) window.WeeklyTxUI.initShell();
    $('#weekPicker')?.addEventListener('change', (event) => {
      selectedWeek = event.target.value || null;
      if (reportData) renderAll(reportData);
    });
    $('#load-excel').addEventListener('click',()=>$('#file-input').click());
    $('#file-input').addEventListener('change',(event)=>{
      const file = event.target.files?.[0];
      if (file) loadExcelFile(file);
      event.target.value = '';
    });
    $('#refresh-data')?.addEventListener('click', () => { refreshPreparedWeeklyData(); });
    $('#load-folder')?.addEventListener('click', () => $('#folder-input')?.click());
    $('#folder-input')?.addEventListener('change', async (event) => {
      const files = event.target.files;
      const classified = classifyFolderFiles(files);
      if (classified.monthly.length || classified.weekly.length) {
        await loadFolderCsvData(classified, 'selected folder');
      } else if (classified.workbooks.length) {
        const selected = classified.workbooks.find((file) => /weekly_report_data/i.test(file.name)) || classified.workbooks[0];
        if (selected) await loadExcelFile(selected);
      } else {
        showToast('No workbook or CSV data found in the selected folder.', true);
      }
      event.target.value = '';
    });
    window.addEventListener('message', (event) => {
      const msg = event && event.data || {};
      if (msg.type === 'service-pulse:folder-data') {
        if (msg.source === 'weekly') return;
        if (msg.weekly && typeof msg.weekly === 'object') {
          const workbook = buildWorkbookFromCsvTexts(msg.weekly, WEEKLY_PREPARED_CSV_SHEETS);
          if (workbook) applyPreparedWeeklyWorkbook(workbook, `${msg.label || 'selected folder'} (weekly CSV)`, { notice: false, toast: 'Weekly data loaded from folder.' });
        }
        return;
      }
      if (msg.type === 'service-pulse:refresh') {
        refreshPreparedWeeklyData();
      }
    });
    $('#theme-toggle').addEventListener('click',()=>{
      const root = document.documentElement;
      const isLight = root.getAttribute('data-theme') === 'light';
      if (isLight) root.removeAttribute('data-theme'); else root.setAttribute('data-theme','light');
      if (window.SPTheme) window.SPTheme.syncModeFromDocument();
      if (window.WeeklyTxUI) window.WeeklyTxUI.setThemeIcons();
      if (reportData) renderAll(reportData, $('#source-status').classList.contains('live') ? 'loaded workbook' : null);
    });
    window.addEventListener('sp-theme-change', () => {
      if (window.WeeklyTxUI) window.WeeklyTxUI.setThemeIcons();
      if (reportData) renderAll(reportData, $('#source-status').classList.contains('live') ? 'loaded workbook' : null);
    });
    $('#reset-demo').addEventListener('click',()=>{
      if (window.confirm('Clear the cached workbook and restore demo data?')) resetDemoData();
    });
    const navLinks = $$('.nav-link');
    navLinks.forEach((link)=>link.addEventListener('click',()=>{
      navLinks.forEach((item)=>item.classList.toggle('active',item===link));
    }));
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries)=>{
        entries.forEach((entry)=>{
          if (entry.isIntersecting) navLinks.forEach((link)=>link.classList.toggle('active',link.dataset.section===entry.target.id));
        });
      },{rootMargin:'-25% 0px -65% 0px'});
      ['enquiries','complaints','agent-activities'].forEach((id)=>observer.observe(document.getElementById(id)));
    }
    window.addEventListener('resize',()=>{
      chartInstances.forEach((chart)=>chart.resize());
      if (window.WeeklyTxUI) window.WeeklyTxUI.resize();
    });
  }

  function validateDemoData(data) {
    if (!data || !Array.isArray(data.weeks) || !data.weeks.length) throw new Error('Demo data is not configured.');
    const latest = getLatest(data.weeks);
    if (!data.enquiryTopics.some((r)=>r.week===latest.week)) throw new Error('The latest week has no enquiry-topic data.');
    return true;
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      setupEvents();
      const prepared = await bootstrapPreparedWeeklyData({ notice: false });
      if (!prepared) {
        const saved = readSavedState();
        if (saved?.data && Array.isArray(saved.data.weeks) && saved.data.weeks.length && Array.isArray(saved.data.enquiryTopics)) {
          reportData = saved.data;
          if (saved.transactionData && Array.isArray(saved.transactionData.rows) && saved.transactionData.rows.length) transactionData = saved.transactionData;
          renderAll(reportData, saved.sourceName || 'restored workbook');
          $('#source-status').textContent = 'RESTORED DATA';
          showToast(`Restored ${saved.sourceName || 'your workbook'} from this browser.`);
        } else {
          validateDemoData(reportData);
          renderAll(reportData);
        }
      } else {
        const status = $('#source-status');
        if (status) status.textContent = 'PREPARED CSV';
      }
      initPanelNotes();
    } catch (error) {
      console.error(error);
      showToast(`Dashboard startup error: ${error.message}`, true);
    }
  });
})();
