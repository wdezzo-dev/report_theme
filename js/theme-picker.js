/* Theme picker: presets, fonts, custom colors, export/import theme.json.
 * Pure helpers are exported for Node tests; DOM wiring runs only in browser. */
(function (global) {
  'use strict';

  var PALETTE_KEYS = ['bg', 'sidebar', 'surface', 'surface2', 'line', 'text', 'muted',
    'accent', 'brand', 'green', 'blue', 'purple', 'amber', 'red',
    'chart1', 'chart2', 'chart3', 'chart4', 'chart5'];

  function palette(bg, sidebar, surface, surface2, line, text, muted, accent, brand,
    green, blue, purple, amber, red, charts) {
    return {
      bg: bg, sidebar: sidebar, surface: surface, surface2: surface2, line: line,
      text: text, muted: muted, accent: accent, brand: brand, green: green,
      blue: blue, purple: purple, amber: amber, red: red,
      chart1: charts[0], chart2: charts[1], chart3: charts[2], chart4: charts[3], chart5: charts[4]
    };
  }

  var PRESETS = [
    {
      id: 'current', name: 'Service Pulse (original)',
      dark: palette('#101820', '#0a1219', '#192630', '#202f3a', '#334754', '#edf4f8', '#c3d0da',
        '#4cd5c0', '#218e88', '#67dda9', '#79b7ff', '#b6a0ff', '#f2bb68', '#ff747c',
        ['#4dcbbb', '#b79cff', '#f2bd68', '#7bb9ff', '#8bd2a8']),
      light: palette('#eef3f6', '#152c3e', '#ffffff', '#f6f9fb', '#d4dfe6', '#172c3d', '#42596c',
        '#08645c', '#218e88', '#12684a', '#1c66ad', '#7258c5', '#87540f', '#b8333f',
        ['#149e8a', '#7a5fd0', '#d99a2b', '#2f7fd0', '#3da76a'])
    },
    {
      id: 'navy', name: 'Midnight Navy',
      dark: palette('#0b1220', '#080e1a', '#131e33', '#1a2942', '#2a3a56', '#eaf1fb', '#b3c3dc',
        '#5ea8ff', '#2563eb', '#4ade9e', '#79b7ff', '#b79cff', '#f2bb68', '#ff7a85',
        ['#5ea8ff', '#8b7bff', '#f2bb68', '#4cd5c0', '#8bd2a8']),
      light: palette('#eef3f8', '#0f1e38', '#ffffff', '#f2f6fb', '#d3dfee', '#14263f', '#46597a',
        '#1c5fb8', '#2563eb', '#177245', '#1c66ad', '#6a4fd0', '#9a6508', '#bd3340',
        ['#2f7fd0', '#7a5fd0', '#d99a2b', '#149e8a', '#3da76a'])
    },
    {
      id: 'violet', name: 'Royal Violet',
      dark: palette('#161222', '#100c1c', '#211a38', '#2a2144', '#3b2f58', '#f1ecff', '#c6bce3',
        '#b79cff', '#7c5cd6', '#67dda9', '#8fc3ff', '#c9b8ff', '#f2c14e', '#ff8a95',
        ['#a78bfa', '#5ea8ff', '#f2c14e', '#4cd5c0', '#8bd2a8']),
      light: palette('#f4f1fb', '#241a40', '#ffffff', '#f6f2fc', '#ded4f2', '#241a40', '#5c5178',
        '#6a4fd0', '#7c5cd6', '#177245', '#2f6fd0', '#7c5cd6', '#9a6508', '#bd3340',
        ['#7c5cd6', '#2f7fd0', '#d99a2b', '#149e8a', '#3da76a'])
    },
    {
      id: 'emerald', name: 'Emerald',
      dark: palette('#0c1a15', '#08130e', '#14291f', '#1b3529', '#2b4a3a', '#ecfdf5', '#b7d8c8',
        '#3ddc97', '#15965f', '#4ade80', '#6fc3df', '#b6a0ff', '#e8c468', '#ff8a7a',
        ['#3ddc97', '#7bb9ff', '#e8c468', '#b6a0ff', '#8bd2a8']),
      light: palette('#eef8f3', '#0f2b1f', '#ffffff', '#f2f9f5', '#d2e6da', '#14301f', '#47624f',
        '#0f7a4a', '#15965f', '#177245', '#1c66ad', '#6a4fd0', '#9a6508', '#bd3340',
        ['#15965f', '#2f7fd0', '#d99a2b', '#7a5fd0', '#3da76a'])
    },
    {
      id: 'sand', name: 'Warm Sand',
      dark: palette('#1d1710', '#150f09', '#2b2015', '#382b1d', '#54402a', '#fdf3e3', '#e3cdb0',
        '#f2b35c', '#b97e26', '#9bd67e', '#8fc3e8', '#d8a7d0', '#f2bb68', '#ff8a7a',
        ['#f2b35c', '#d8a7d0', '#9bd67e', '#8fc3e8', '#e8d8a8']),
      light: palette('#faf3e7', '#3a2a18', '#ffffff', '#fbf4e8', '#e8d9c3', '#3a2a14', '#6f5a3e',
        '#9a6508', '#b97e26', '#3e7a2e', '#2f6fae', '#9a4f8f', '#9a6508', '#b23a2e',
        ['#b97e26', '#9a4f8f', '#c97e1e', '#2f6fae', '#3e7a2e'])
    },
    {
      id: 'slate', name: 'Mono Slate',
      dark: palette('#121416', '#0d0f10', '#1b1f22', '#242a2e', '#394147', '#f2f4f5', '#b8c0c6',
        '#d7dee5', '#5b6b78', '#8fd0a8', '#9fc3e8', '#c3b8e8', '#e8c88a', '#f08a92',
        ['#aebbc5', '#9fc3e8', '#e8c88a', '#8fd0a8', '#c3b8e8']),
      light: palette('#f2f4f5', '#2b3338', '#ffffff', '#eef1f2', '#d8dee2', '#1c2429', '#52606a',
        '#43545f', '#5b6b78', '#2e7a4f', '#2f6fae', '#6a5fd0', '#9a6508', '#b23a2e',
        ['#5b6b78', '#2f6fae', '#c9971e', '#2e7a4f', '#6a5fd0'])
    }
  ];

  var FONTS = [
    { id: 'inter', label: 'Inter (default)', category: 'sans', family: "'Inter', ui-sans-serif, system-ui, sans-serif", googleFamily: 'Inter', weights: '300;400;500;600;700;800' },
    { id: 'poppins', label: 'Poppins', category: 'sans', family: "'Poppins', 'Inter', sans-serif", googleFamily: 'Poppins', weights: '300;400;500;600;700;800' },
    { id: 'manrope', label: 'Manrope', category: 'sans', family: "'Manrope', 'Inter', sans-serif", googleFamily: 'Manrope', weights: '300;400;500;600;700;800' },
    { id: 'plus-jakarta', label: 'Plus Jakarta Sans', category: 'sans', family: "'Plus Jakarta Sans', 'Inter', sans-serif", googleFamily: 'Plus Jakarta Sans', weights: '300;400;500;600;700;800' },
    { id: 'dm-sans', label: 'DM Sans', category: 'sans', family: "'DM Sans', 'Inter', sans-serif", googleFamily: 'DM Sans', weights: '300;400;500;600;700;800' },
    { id: 'roboto', label: 'Roboto', category: 'sans', family: "'Roboto', 'Inter', sans-serif", googleFamily: 'Roboto', weights: '300;400;500;700;900' },
    { id: 'open-sans', label: 'Open Sans', category: 'sans', family: "'Open Sans', 'Inter', sans-serif", googleFamily: 'Open Sans', weights: '300;400;500;600;700;800' },
    { id: 'lato', label: 'Lato', category: 'sans', family: "'Lato', 'Inter', sans-serif", googleFamily: 'Lato', weights: '300;400;700;900' },
    { id: 'montserrat', label: 'Montserrat', category: 'sans', family: "'Montserrat', 'Inter', sans-serif", googleFamily: 'Montserrat', weights: '300;400;500;600;700;800' },
    { id: 'nunito-sans', label: 'Nunito Sans', category: 'sans', family: "'Nunito Sans', 'Inter', sans-serif", googleFamily: 'Nunito Sans', weights: '300;400;500;600;700;800' },
    { id: 'work-sans', label: 'Work Sans', category: 'sans', family: "'Work Sans', 'Inter', sans-serif", googleFamily: 'Work Sans', weights: '300;400;500;600;700;800' },
    { id: 'public-sans', label: 'Public Sans', category: 'sans', family: "'Public Sans', 'Inter', sans-serif", googleFamily: 'Public Sans', weights: '300;400;500;600;700;800' },
    { id: 'barlow', label: 'Barlow', category: 'sans', family: "'Barlow', 'Inter', sans-serif", googleFamily: 'Barlow', weights: '300;400;500;600;700;800' },
    { id: 'rubik', label: 'Rubik', category: 'sans', family: "'Rubik', 'Inter', sans-serif", googleFamily: 'Rubik', weights: '300;400;500;600;700;800' },
    { id: 'outfit', label: 'Outfit', category: 'sans', family: "'Outfit', 'Inter', sans-serif", googleFamily: 'Outfit', weights: '300;400;500;600;700;800' },
    { id: 'sora', label: 'Sora', category: 'sans', family: "'Sora', 'Inter', sans-serif", googleFamily: 'Sora', weights: '300;400;500;600;700;800' },
    { id: 'space-grotesk', label: 'Space Grotesk', category: 'sans', family: "'Space Grotesk', 'Inter', sans-serif", googleFamily: 'Space Grotesk', weights: '300;400;500;600;700' },
    { id: 'archivo', label: 'Archivo', category: 'sans', family: "'Archivo', 'Inter', sans-serif", googleFamily: 'Archivo', weights: '300;400;500;600;700;800' },
    { id: 'ibm-plex-sans', label: 'IBM Plex Sans', category: 'sans', family: "'IBM Plex Sans', 'Inter', sans-serif", googleFamily: 'IBM Plex Sans', weights: '300;400;500;600;700' },
    { id: 'cairo', label: 'Cairo', category: 'arabic', family: "'Cairo', 'Inter', sans-serif", googleFamily: 'Cairo', weights: '300;400;500;600;700;800' },
    { id: 'tajawal', label: 'Tajawal', category: 'arabic', family: "'Tajawal', 'Inter', sans-serif", googleFamily: 'Tajawal', weights: '300;400;500;700;800' },
    { id: 'noto-sans-arabic', label: 'Noto Sans Arabic', category: 'arabic', family: "'Noto Sans Arabic', 'Inter', sans-serif", googleFamily: 'Noto Sans Arabic', weights: '300;400;500;600;700;800' },
    { id: 'almarai', label: 'Almarai', category: 'arabic', family: "'Almarai', 'Inter', sans-serif", googleFamily: 'Almarai', weights: '300;400;700;800' },
    { id: 'ibm-plex-sans-arabic', label: 'IBM Plex Sans Arabic', category: 'arabic', family: "'IBM Plex Sans Arabic', 'Inter', sans-serif", googleFamily: 'IBM Plex Sans Arabic', weights: '300;400;500;600;700' },
    { id: 'georgia', label: 'Georgia (offline)', category: 'serif', family: "Georgia, 'Times New Roman', serif", googleFamily: null, weights: '' },
    { id: 'lora', label: 'Lora', category: 'serif', family: "'Lora', Georgia, serif", googleFamily: 'Lora', weights: '400;500;600;700' },
    { id: 'playfair-display', label: 'Playfair Display', category: 'serif', family: "'Playfair Display', Georgia, serif", googleFamily: 'Playfair Display', weights: '400;500;600;700;800' },
    { id: 'source-serif', label: 'Source Serif 4', category: 'serif', family: "'Source Serif 4', Georgia, serif", googleFamily: 'Source Serif 4', weights: '300;400;500;600;700;800' },
    { id: 'jetbrains-mono', label: 'JetBrains Mono', category: 'mono', family: "'JetBrains Mono', ui-monospace, monospace", googleFamily: 'JetBrains Mono', weights: '300;400;500;600;700;800' },
    { id: 'system', label: 'System (Segoe UI, offline)', category: 'sans', family: "'Segoe UI', system-ui, sans-serif", googleFamily: null, weights: '' },
    { id: 'arial', label: 'Tahoma / Arial (offline)', category: 'sans', family: "Tahoma, Arial, sans-serif", googleFamily: null, weights: '' }
  ];

  function getFont(id) {
    return FONTS.find(function (f) { return f.id === id; }) || FONTS[0];
  }
  function googleFontsUrl(id) {
    var font = getFont(id);
    if (!font.googleFamily) return null;
    return 'https://fonts.googleapis.com/css2?family=' + font.googleFamily.replace(/ /g, '+') + ':wght@' + font.weights + '&display=swap';
  }
  function getPreset(id) {
    return PRESETS.find(function (p) { return p.id === id; }) || PRESETS[0];
  }

  function normalizeHex(value) {
    var v = String(value == null ? '' : value).trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    if (!/^#[0-9a-f]{6}$/.test(v)) throw new Error('Invalid color: ' + value);
    return v;
  }
  function hexToRgb(hex) {
    var v = normalizeHex(hex);
    return { r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16) };
  }
  function rgbToHex(r, g, b) {
    var part = function (n) { return Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0'); };
    return '#' + part(r) + part(g) + part(b);
  }
  function hexToRgba(hex, alpha) {
    var c = hexToRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha + ')';
  }
  function mixColors(a, b, weightOfB) {
    var ca = hexToRgb(a), cb = hexToRgb(b), w = weightOfB;
    return rgbToHex(ca.r + (cb.r - ca.r) * w, ca.g + (cb.g - ca.g) * w, ca.b + (cb.b - ca.b) * w);
  }
  function luminance(hex) {
    var c = hexToRgb(hex);
    var channel = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  }
  function contrastRatio(a, b) {
    var l1 = luminance(a), l2 = luminance(b);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  function completePalette(input, base) {
    var out = {};
    PALETTE_KEYS.forEach(function (key) {
      var val = input && input[key] != null ? input[key] : base[key];
      out[key] = normalizeHex(val);
    });
    return out;
  }

  function ensureChartsVisible(pal) {
    var out = Object.assign({}, pal);
    for (var i = 1; i <= 5; i++) {
      var key = 'chart' + i;
      var guard = 0;
      while (contrastRatio(out[key], out.surface) < 2.0 && guard < 5) {
        out[key] = mixColors(out[key], out.text, 0.3);
        guard++;
      }
    }
    return out;
  }

  function completeFromCore(core) {
    var charts = core.charts || [core.chart1, core.chart2, core.chart3, core.chart4, core.chart5];
    var isDark = luminance(core.bg) < 0.35;
    var assembled = {
      bg: core.bg,
      sidebar: core.sidebar || (isDark ? mixColors(core.bg, '#000000', 0.38) : mixColors(core.bg, core.text, 0.8)),
      surface: core.surface,
      surface2: core.surface2 || (isDark ? mixColors(core.surface, '#ffffff', 0.07) : mixColors(core.surface, core.bg, 0.45)),
      line: core.line || mixColors(core.text, core.bg, 0.68),
      text: core.text,
      muted: core.muted || mixColors(core.text, core.bg, 0.3),
      accent: core.accent,
      brand: core.brand || core.accent,
      green: core.green || charts[3],
      blue: core.blue || charts[0],
      purple: core.purple || charts[3] || charts[1],
      amber: core.amber || charts[2],
      red: core.red || charts[4],
      chart1: charts[0], chart2: charts[1], chart3: charts[2], chart4: charts[3], chart5: charts[4] || charts[0]
    };
    return ensureChartsVisible(completePalette(assembled, PRESETS[0].dark));
  }

  function base16ToPalette(colors, mode) {
    var arr = colors.map(function (c) { return normalizeHex(String(c).charAt(0) === '#' ? c : '#' + c); });
    var isDark = mode ? mode === 'dark' : luminance(arr[0]) < 0.35;
    return completeFromCore({
      bg: arr[0],
      surface: isDark ? mixColors(arr[0], arr[2], 0.38) : mixColors(arr[0], '#ffffff', 0.5),
      line: arr[3], text: arr[5], muted: arr[4],
      accent: arr[13], brand: arr[13], green: arr[11], blue: arr[13], purple: arr[14],
      amber: arr[9], red: arr[8],
      charts: [arr[12], arr[13], arr[14], arr[11], arr[10]]
    });
  }

  function deriveOpposite(p) {
    var src = completePalette(p, PRESETS[0].dark);
    var dark = luminance(src.bg) < 0.35;
    var out;
    if (dark) {
      var bg = mixColors(src.text, '#ffffff', 0.55);
      var text = mixColors(src.bg, src.text, 0.06);
      var shade = function (c) { return mixColors(c, '#000000', 0.16); };
      out = {
        bg: bg, sidebar: mixColors(src.bg, '#000000', 0.25),
        surface: mixColors(bg, '#ffffff', 0.45), surface2: mixColors(bg, text, 0.07),
        line: mixColors(text, bg, 0.65), text: text, muted: mixColors(text, bg, 0.28)
      };
    } else {
      var bg2 = mixColors(src.text, '#000000', 0.18);
      var text2 = mixColors(src.bg, '#ffffff', 0.1);
      var shade2 = function (c) { return mixColors(c, '#ffffff', 0.14); };
      out = {
        bg: bg2, sidebar: mixColors(bg2, '#000000', 0.3),
        surface: mixColors(bg2, '#ffffff', 0.07), surface2: mixColors(bg2, '#ffffff', 0.13),
        line: mixColors(text2, bg2, 0.68), text: text2, muted: mixColors(text2, bg2, 0.32)
      };
      shade = shade2;
    }
    ['accent', 'brand', 'green', 'blue', 'purple', 'amber', 'red', 'chart1', 'chart2', 'chart3', 'chart4', 'chart5']
      .forEach(function (k) { out[k] = shade(src[k]); });
    return ensureChartsVisible(completePalette(out, src));
  }

  function buildCssVars(p) {
    var isDark = luminance(p.bg) < 0.35;
    return {
      '--bg': normalizeHex(p.bg),
      '--sidebar': normalizeHex(p.sidebar),
      '--surface': normalizeHex(p.surface),
      '--surface-2': normalizeHex(p.surface2),
      '--surface-3': mixColors(p.surface2, isDark ? '#ffffff' : '#000000', 0.06),
      '--line': normalizeHex(p.line),
      '--text': normalizeHex(p.text),
      '--muted': normalizeHex(p.muted),
      '--soft': mixColors(p.muted, p.bg, 0.12),
      '--mint': normalizeHex(p.accent),
      '--brand': normalizeHex(p.brand),
      '--green': normalizeHex(p.green),
      '--blue': normalizeHex(p.blue),
      '--purple': normalizeHex(p.purple),
      '--violet': normalizeHex(p.purple),
      '--amber': normalizeHex(p.amber),
      '--red': normalizeHex(p.red),
      '--chart-1': normalizeHex(p.chart1),
      '--chart-2': normalizeHex(p.chart2),
      '--chart-3': normalizeHex(p.chart3),
      '--chart-4': normalizeHex(p.chart4),
      '--chart-5': normalizeHex(p.chart5),
      '--chart-label': normalizeHex(p.muted),
      '--grid': hexToRgba(p.muted, isDark ? 0.15 : 0.2),
      '--good-bg': hexToRgba(p.green, 0.12),
      '--warn-bg': hexToRgba(p.amber, 0.13),
      '--bad-bg': hexToRgba(p.red, 0.13)
    };
  }

  /* Font size + per-section weight tuning. Base sizes mirror css/styles.css defaults. */
  var TEXT_SIZES = [
    { id: 'compact', label: 'Compact', scale: 0.92 },
    { id: 'default', label: 'Default', scale: 1 },
    { id: 'large', label: 'Large', scale: 1.12 },
    { id: 'xlarge', label: 'Extra large', scale: 1.25 }
  ];
  var NUMBER_SIZES = [
    { id: 'compact', label: 'Compact', scale: 0.9 },
    { id: 'default', label: 'Default', scale: 1 },
    { id: 'large', label: 'Large', scale: 1.15 },
    { id: 'xlarge', label: 'Extra large', scale: 1.3 }
  ];
  var TEXT_SIZE_RULES = [
    ['body', '14px'], ['table', '13px'], ['.panel-heading p', '13px'], ['.section-heading p', '13px'],
    ['.section-subheading p', '13px'], ['.kpi-meta', '12px'], ['.kpi-label', '11px'],
    ['.legend-row', '12px'], ['.takeaway-copy', '13px'], ['.panel-insight', '13px'],
    ['.overview-ytd-line', '16px'],
    ['.button', '12px'], ['.nav-link', '16px'], ['.report-tab', '12px']
  ];
  var NUMBER_SIZE_RULES = [
    ['.kpi-value:not(.kpi-duration)', 'clamp(24px,2.1vw,31px)'], ['.compare-number', '21px'],
    ['.compare-change strong', '20px'], ['.latest-label strong', '14px'],
    ['.agent-state-number b', '20px'], ['.takeaway-value', '16px'], ['.overview-channel-count', '13px']
  ];
  var WEIGHT_OPTIONS = [
    { id: 'original', label: 'Original', weight: null },
    { id: 'light', label: 'Light', weight: 300 },
    { id: 'normal', label: 'Normal', weight: 400 },
    { id: 'medium', label: 'Medium', weight: 500 },
    { id: 'semibold', label: 'Semi-bold', weight: 600 },
    { id: 'bold', label: 'Bold', weight: 700 },
    { id: 'xbold', label: 'Extra bold', weight: 800 }
  ];
  var WEIGHT_GROUPS = [
    { key: 'heading', label: 'Headings & titles', selector: 'h1, h2, h3, .brand-name, .panel-heading h3, .section-heading h2, .section-subheading h3, .aht-card-title' },
    { key: 'kpiLabel', label: 'KPI labels', selector: '.kpi-label, .section-kicker, .eyebrow, .week-picker-label, .sidebar-label' },
    { key: 'kpiNumber', label: 'Big numbers', selector: '.kpi-value, .compare-number, .compare-change strong, .latest-label strong, .legend-value, .agent-state-number b' },
    { key: 'body', label: 'Body text & tables', selector: 'body, p, td, .kpi-meta, .panel-heading p, .section-heading p, .takeaway-copy, .panel-insight, .legend-row, .overview-ytd-line' },
    { key: 'tableHeader', label: 'Table headers', selector: 'th, .agent-table th .agent-sort' },
    { key: 'controls', label: 'Buttons & navigation', selector: '.button, .report-tab, .nav-link, .sidebar-template, .agent-filter, select, input, .week-picker' }
  ];
  function getTextSize(id) { return TEXT_SIZES.find(function (s) { return s.id === id; }) || TEXT_SIZES[1]; }
  function getNumberSize(id) { return NUMBER_SIZES.find(function (s) { return s.id === id; }) || NUMBER_SIZES[1]; }
  function getWeightOption(v) {
    return WEIGHT_OPTIONS.find(function (o) { return o.id === v; })
      || WEIGHT_OPTIONS.find(function (o) { return o.weight === Number(v); }) || null;
  }
  function normalizeFontWeights(input) {
    var out = {};
    if (!input || typeof input !== 'object') return out;
    WEIGHT_GROUPS.forEach(function (g) {
      if (input[g.key] == null) return;
      var opt = getWeightOption(input[g.key]);
      if (opt && opt.weight !== null) out[g.key] = opt.id;
    });
    return out;
  }
  function buildTuningCss(state) {
    state = state || {};
    var lines = [];
    var ts = getTextSize(state.textSize);
    if (ts.scale !== 1) TEXT_SIZE_RULES.forEach(function (r) { lines.push(r[0] + '{font-size:calc(' + r[1] + ' * ' + ts.scale + ') !important;}'); });
    var ns = getNumberSize(state.numberSize);
    if (ns.scale !== 1) NUMBER_SIZE_RULES.forEach(function (r) { lines.push(r[0] + '{font-size:calc(' + r[1] + ' * ' + ns.scale + ') !important;}'); });
    var fw = normalizeFontWeights(state.fontWeights || {});
    WEIGHT_GROUPS.forEach(function (g) {
      if (fw[g.key]) lines.push(g.selector + '{font-weight:' + getWeightOption(fw[g.key]).weight + ' !important;}');
    });
    return lines.join('\n');
  }

  /* Famous themes. Cores are compact: sidebar/surface2/line are derived by completeFromCore().
   * Sources: Dracula official spec (draculatheme.com/spec), Nord (nordtheme.com, MIT),
   * Catppuccin palette (MIT), Solarized/Gruvbox/Tokyo Night/One Dark/Monokai/GitHub published palettes,
   * Open Design dashboard DESIGN.md (Apache-2.0, nexu-io/open-design). Dashboard-adapted where noted. */
  var FAMOUS_THEMES = [
    { id: 'dracula', name: 'Dracula', mode: 'dark', description: 'The famous purple-pink dark theme', fontId: null, core: { bg: '#282a36', surface: '#44475a', line: '#6272a4', text: '#f8f8f2', muted: '#9aa3c7', accent: '#bd93f9', green: '#50fa7b', amber: '#ffb86c', red: '#ff5555', blue: '#8be9fd', purple: '#bd93f9', charts: ['#8be9fd', '#bd93f9', '#ff79c6', '#50fa7b', '#ffb86c'] } },
    { id: 'nord-dark', name: 'Nord', mode: 'dark', description: 'Arctic blue-grey, calm and clean', fontId: null, core: { bg: '#2e3440', surface: '#3b4252', line: '#4c566a', text: '#d8dee9', muted: '#aebacd', accent: '#88c0d0', green: '#a3be8c', amber: '#ebcb8b', red: '#bf616a', blue: '#81a1c1', purple: '#b48ead', charts: ['#88c0d0', '#81a1c1', '#b48ead', '#a3be8c', '#ebcb8b'] } },
    { id: 'nord-light', name: 'Nord Light', mode: 'light', description: 'Nord in bright snow tones', fontId: null, core: { bg: '#eceff4', surface: '#ffffff', line: '#d8dee9', text: '#2e3440', muted: '#5f6d82', accent: '#5e81ac', green: '#6a9444', amber: '#ad8311', red: '#a83a44', blue: '#5e81ac', purple: '#8a6d9e', charts: ['#5e81ac', '#81a1c1', '#8fbcbb', '#6a9444', '#d08770'] } },
    { id: 'catppuccin-latte', name: 'Catppuccin Latte', mode: 'light', description: 'Soft pastel light', fontId: null, core: { bg: '#eff1f5', surface: '#ffffff', line: '#ccd0da', text: '#4c4f69', muted: '#6c6f85', accent: '#8839ef', green: '#40a02b', amber: '#df8e1d', red: '#d20f39', blue: '#1e66f5', purple: '#8839ef', charts: ['#1e66f5', '#8839ef', '#fe640b', '#40a02b', '#df8e1d'] } },
    { id: 'catppuccin-frappe', name: 'Catppuccin Frappé', mode: 'dark', description: 'Muted pastel dark', fontId: null, core: { bg: '#303446', surface: '#414559', line: '#51576d', text: '#c6d0f5', muted: '#a5adce', accent: '#ca9ee6', green: '#a6d189', amber: '#ef9f76', red: '#e78284', blue: '#8caaee', purple: '#ca9ee6', charts: ['#8caaee', '#ca9ee6', '#ef9f76', '#a6d189', '#e5c890'] } },
    { id: 'catppuccin-macchiato', name: 'Catppuccin Macchiato', mode: 'dark', description: 'Gentle pastel dark, medium contrast', fontId: null, core: { bg: '#24273a', surface: '#363a4f', line: '#494d64', text: '#cad3f5', muted: '#a5adcb', accent: '#c6a0f6', green: '#a6da95', amber: '#f5a97f', red: '#ed8796', blue: '#8aadf4', purple: '#c6a0f6', charts: ['#8aadf4', '#c6a0f6', '#f5a97f', '#a6da95', '#eed49f'] } },
    { id: 'solarized-dark', name: 'Solarized Dark', mode: 'dark', description: 'Warm teal-grey classic', fontId: null, core: { bg: '#002b36', surface: '#073642', line: '#16404e', text: '#93a1a1', muted: '#839496', accent: '#268bd2', green: '#859900', amber: '#b58900', red: '#dc322f', blue: '#268bd2', purple: '#6c71c4', charts: ['#268bd2', '#2aa198', '#859900', '#b58900', '#d33682'] } },
    { id: 'solarized-light', name: 'Solarized Light', mode: 'light', description: 'Warm paper light (text darkened for dashboard readability)', fontId: null, core: { bg: '#fdf6e3', surface: '#eee8d5', line: '#d3cbb8', text: '#586e75', muted: '#7a8a90', accent: '#268bd2', green: '#859900', amber: '#b58900', red: '#dc322f', blue: '#268bd2', purple: '#6c71c4', charts: ['#268bd2', '#2aa198', '#859900', '#b58900', '#d33682'] } },
    { id: 'gruvbox-dark', name: 'Gruvbox Dark', mode: 'dark', description: 'Retro warm earthy dark', fontId: null, core: { bg: '#282828', surface: '#3c3836', line: '#504945', text: '#ebdbb2', muted: '#a89984', accent: '#fe8019', green: '#b8bb26', amber: '#fabd2f', red: '#fb4934', blue: '#83a598', purple: '#b16286', charts: ['#fe8019', '#b8bb26', '#83a598', '#fabd2f', '#d3869b'] } },
    { id: 'gruvbox-light', name: 'Gruvbox Light', mode: 'light', description: 'Retro warm cream light', fontId: null, core: { bg: '#fbf1c7', surface: '#f2e5bc', line: '#d5c4a1', text: '#3c3836', muted: '#7c6f64', accent: '#d65d0e', green: '#79740e', amber: '#b57614', red: '#9d0006', blue: '#458588', purple: '#8f3f71', charts: ['#d65d0e', '#79740e', '#458588', '#b57614', '#8f3f71'] } },
    { id: 'tokyo-night', name: 'Tokyo Night', mode: 'dark', description: 'Deep blue city-night dark', fontId: null, core: { bg: '#1a1b26', surface: '#24283b', line: '#414868', text: '#c0caf5', muted: '#9aa5ce', accent: '#7aa2f7', green: '#9ece6a', amber: '#e0af68', red: '#f7768e', blue: '#7aa2f7', purple: '#bb9af7', charts: ['#7aa2f7', '#bb9af7', '#9ece6a', '#e0af68', '#f7768e'] } },
    { id: 'one-dark', name: 'One Dark', mode: 'dark', description: 'Atom classic slate dark', fontId: null, core: { bg: '#282c34', surface: '#323842', line: '#3e4453', text: '#c8d0dc', muted: '#9aa3b2', accent: '#61afef', green: '#98c379', amber: '#e5c07b', red: '#e06c75', blue: '#61afef', purple: '#c678dd', charts: ['#61afef', '#c678dd', '#98c379', '#e5c07b', '#e06c75'] } },
    { id: 'monokai', name: 'Monokai', mode: 'dark', description: 'Bold classic - green, pink, orange', fontId: null, core: { bg: '#272822', surface: '#3e3d32', line: '#49483e', text: '#f8f8f2', muted: '#a79f8d', accent: '#a6e22e', green: '#a6e22e', amber: '#fd971f', red: '#f92672', blue: '#66d9ef', purple: '#ae81ff', charts: ['#a6e22e', '#f92672', '#fd971f', '#66d9ef', '#ae81ff'] } },
    { id: 'github-dark', name: 'GitHub Dark', mode: 'dark', description: 'GitHub interface dark', fontId: null, core: { bg: '#0d1117', surface: '#161b22', line: '#30363d', text: '#e6edf3', muted: '#8b949e', accent: '#58a6ff', green: '#3fb950', amber: '#d29922', red: '#f85149', blue: '#58a6ff', purple: '#bc8cff', charts: ['#58a6ff', '#bc8cff', '#3fb950', '#d29922', '#f85149'] } },
    { id: 'github-light', name: 'GitHub Light', mode: 'light', description: 'GitHub interface light', fontId: null, core: { bg: '#ffffff', surface: '#f6f8fa', line: '#d1d9e0', text: '#1f2328', muted: '#59636e', accent: '#0969da', green: '#1a7f37', amber: '#9a6700', red: '#d1242f', blue: '#0969da', purple: '#8250df', charts: ['#0969da', '#8250df', '#1a7f37', '#9a6700', '#d1242f'] } },
    { id: 'opendesign-dashboard', name: 'Dashboard (Open Design)', mode: 'dark', description: 'Professional dark dashboard from Open Design DESIGN.md', fontId: 'ibm-plex-sans', core: { bg: '#09090b', surface: '#17171c', line: '#26262c', text: '#fafafa', muted: '#a1a1aa', accent: '#0c5cab', green: '#10b981', amber: '#f59e0b', red: '#ef4444', blue: '#2f9be8', purple: '#a78bfa', charts: ['#2f9be8', '#10b981', '#f59e0b', '#ef4444', '#a78bfa'] } }
  ];

  var THEME_DATA = global.SPThemeData || { AWESOME_THEMES: [], BASE16_THEMES: [] };
  if (typeof require === 'function' && !global.SPThemeData) {
    try { THEME_DATA = require('./themes-data.js'); } catch (e) { /* data file optional in tests */ }
  }
  var FEATURED_DESCRIPTIONS = {
    current: 'Original Service Pulse teal', navy: 'Deep blue, calm and professional',
    violet: 'Purple accent, creative feel', emerald: 'Fresh green, friendly',
    sand: 'Warm sand and amber', slate: 'Quiet grey, minimal'
  };
  var THEMES = PRESETS.map(function (p) {
    return { id: p.id, name: p.name, group: 'Featured', description: FEATURED_DESCRIPTIONS[p.id] || '', fontId: null, dark: p.dark, light: p.light };
  }).concat((THEME_DATA.AWESOME_THEMES || []).map(function (t) {
    var pal = completeFromCore(t.core);
    return { id: t.id, name: t.name, group: 'Dashboard picks', description: t.description || '', fontId: t.fontId || null, dark: t.mode === 'dark' ? pal : null, light: t.mode === 'light' ? pal : null };
  })).concat(FAMOUS_THEMES.map(function (t) {
    var pal = completeFromCore(t.core);
    return { id: t.id, name: t.name, group: t.group || 'Famous themes', description: t.description || '', fontId: t.fontId || null, dark: t.mode === 'dark' ? pal : null, light: t.mode === 'light' ? pal : null };
  })).concat((THEME_DATA.BASE16_THEMES || []).map(function (t) {
    var tokens = t.colors.split(/\s+/).map(function (c) { return '#' + c; });
    var ordered = tokens.slice(8).concat(tokens.slice(0, 8));
    var pal = base16ToPalette(ordered, t.mode);
    return { id: t.id, name: t.name, group: 'More themes', description: '', fontId: null, dark: t.mode === 'dark' ? pal : null, light: t.mode === 'light' ? pal : null };
  }));
  var SHORTLIST_IDS = PRESETS.map(function (p) { return p.id; })
    .concat((THEME_DATA.AWESOME_THEMES || []).map(function (t) { return t.id; }));

  function getTheme(id) {
    return THEMES.find(function (t) { return t.id === id; }) || THEMES[0];
  }
  function paletteFor(theme, mode) {
    if (!theme) return PRESETS[0][mode];
    if (theme[mode]) return theme[mode];
    var base = theme.dark || theme.light;
    return base ? deriveOpposite(base) : PRESETS[0][mode];
  }

  function serializeTheme(state) {
    var theme = getTheme(state.themeId || state.presetId);
    var payload = {
      version: 3,
      app: 'service-pulse-weekly',
      presetId: theme.id,
      themeId: theme.id,
      fontId: getFont(state.fontId).id,
      mode: state.mode === 'light' ? 'light' : 'dark',
      textSize: getTextSize(state.textSize).id,
      numberSize: getNumberSize(state.numberSize).id,
      fontWeights: normalizeFontWeights(state.fontWeights || {}),
      custom: null
    };
    if (state.custom) {
      payload.custom = {
        dark: completePalette(state.custom.dark, paletteFor(theme, 'dark')),
        light: completePalette(state.custom.light, paletteFor(theme, 'light'))
      };
    }
    return JSON.stringify(payload, null, 2);
  }

  function parseTheme(input) {
    var obj = typeof input === 'string' ? JSON.parse(input) : input;
    if (!obj || typeof obj !== 'object') throw new Error('Theme file is not valid JSON.');
    var theme = getTheme(obj.themeId || obj.presetId);
    var out = {
      version: 3,
      presetId: theme.id,
      themeId: theme.id,
      fontId: getFont(obj.fontId).id,
      mode: obj.mode === 'light' ? 'light' : 'dark',
      textSize: getTextSize(obj.textSize).id,
      numberSize: getNumberSize(obj.numberSize).id,
      fontWeights: normalizeFontWeights(obj.fontWeights || {}),
      custom: null
    };
    if (obj.custom) {
      out.custom = {
        dark: completePalette(obj.custom.dark, paletteFor(theme, 'dark')),
        light: completePalette(obj.custom.light, paletteFor(theme, 'light'))
      };
    }
    return out;
  }

  function cssText(state) {
    var font = getFont(state.fontId);
    var theme = getTheme(state.themeId || state.presetId);
    var lines = [':root {', '  --font-family: ' + font.family + ';'];
    var dark = buildCssVars((state.custom && state.custom.dark) || paletteFor(theme, 'dark'));
    Object.keys(dark).forEach(function (k) { lines.push('  ' + k + ': ' + dark[k] + ';'); });
    lines.push('}', '[data-theme="light"] {');
    var light = buildCssVars((state.custom && state.custom.light) || paletteFor(theme, 'light'));
    Object.keys(light).forEach(function (k) { lines.push('  ' + k + ': ' + light[k] + ';'); });
    lines.push('}');
    var tuning = buildTuningCss(state);
    if (tuning) lines.push('', '/* Font size + section weights */', tuning);
    return lines.join('\n');
  }

  var api = {
    PALETTE_KEYS: PALETTE_KEYS, PRESETS: PRESETS, FONTS: FONTS,
    THEMES: THEMES, SHORTLIST_IDS: SHORTLIST_IDS, FAMOUS_THEMES: FAMOUS_THEMES,
    getFont: getFont, getPreset: getPreset, getTheme: getTheme, googleFontsUrl: googleFontsUrl,
    normalizeHex: normalizeHex, hexToRgba: hexToRgba, mixColors: mixColors,
    luminance: luminance, contrastRatio: contrastRatio,
    buildCssVars: buildCssVars, serializeTheme: serializeTheme,
    parseTheme: parseTheme, cssText: cssText, completePalette: completePalette,
    completeFromCore: completeFromCore, base16ToPalette: base16ToPalette,
    deriveOpposite: deriveOpposite, paletteFor: paletteFor,
    TEXT_SIZES: TEXT_SIZES, NUMBER_SIZES: NUMBER_SIZES, WEIGHT_OPTIONS: WEIGHT_OPTIONS, WEIGHT_GROUPS: WEIGHT_GROUPS,
    getTextSize: getTextSize, getNumberSize: getNumberSize, getWeightOption: getWeightOption,
    normalizeFontWeights: normalizeFontWeights, buildTuningCss: buildTuningCss
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SPThemeCore = api;

  /* ---------------- Browser wiring ---------------- */
  if (typeof document === 'undefined') return;

  var STORAGE_KEY = 'sp-report-theme-v1';
  var root = document.documentElement;
  var state = {
    presetId: 'current', fontId: 'inter',
    mode: root.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
    textSize: 'default', numberSize: 'default', fontWeights: {},
    custom: null
  };
  try {
    var saved = localStorage.getItem(STORAGE_KEY);
    if (saved) state = parseTheme(saved);
  } catch (e) { /* corrupted storage: keep defaults */ }

  function currentPalette() {
    if (state.custom) return state.custom[state.mode];
    return paletteFor(getTheme(state.presetId || state.themeId), state.mode);
  }
  var renderTimer = null;
  function notifyCharts(delay) {
    clearTimeout(renderTimer);
    var fire = function () { window.dispatchEvent(new CustomEvent('sp-theme-change', { detail: state })); };
    if (delay) renderTimer = setTimeout(fire, delay); else fire();
  }
  function loadFont(id) {
    var url = googleFontsUrl(id);
    var link = document.getElementById('sp-theme-font');
    if (!url) { if (link) link.remove(); return; }
    if (!link) {
      link = document.createElement('link');
      link.id = 'sp-theme-font'; link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== url) link.setAttribute('href', url);
  }
  function apply(options) {
    options = options || {};
    var vars = buildCssVars(currentPalette());
    Object.keys(vars).forEach(function (k) { root.style.setProperty(k, vars[k]); });
    root.style.setProperty('--font-family', getFont(state.fontId).family);
    if (state.mode === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    loadFont(state.fontId);
    var tuning = buildTuningCss(state);
    var tuningEl = document.getElementById('sp-font-tuning');
    if (!tuning) { if (tuningEl) tuningEl.remove(); }
    else {
      if (!tuningEl) { tuningEl = document.createElement('style'); tuningEl.id = 'sp-font-tuning'; document.head.appendChild(tuningEl); }
      tuningEl.textContent = tuning;
    }
    try { localStorage.setItem(STORAGE_KEY, serializeTheme(state)); } catch (e) {}
    if (options.render !== false) notifyCharts(options.delay || 0);
    if (panel) refreshPanel();
  }
  function setMode(mode, options) {
    state.mode = mode === 'light' ? 'light' : 'dark';
    apply(options);
  }
  function ensureCustom() {
    if (state.custom) return state.custom;
    var theme = getTheme(state.presetId || state.themeId);
    state.custom = JSON.parse(JSON.stringify({ dark: paletteFor(theme, 'dark'), light: paletteFor(theme, 'light') }));
    return state.custom;
  }
  function selectThemeById(id) {
    var theme = getTheme(id);
    state.presetId = theme.id; state.themeId = theme.id; state.custom = null;
    if (theme.dark && !theme.light) state.mode = 'dark';
    else if (theme.light && !theme.dark) state.mode = 'light';
    if (theme.fontId) state.fontId = theme.fontId;
    apply();
  }
  function clearTheme() {
    var vars = Object.keys(buildCssVars(currentPalette()));
    vars.forEach(function (k) { root.style.removeProperty(k); });
    root.style.removeProperty('--font-family');
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  /* Panel */
  var COLOR_FIELDS = [
    ['accent', 'Accent'], ['brand', 'Buttons'], ['bg', 'Background'], ['sidebar', 'Sidebar'],
    ['surface', 'Cards'], ['line', 'Borders'], ['text', 'Text'], ['muted', 'Muted text'],
    ['green', 'Success'], ['amber', 'Warning'], ['red', 'Danger'],
    ['chart1', 'Chart 1'], ['chart2', 'Chart 2'], ['chart3', 'Chart 3'], ['chart4', 'Chart 4'], ['chart5', 'Chart 5']
  ];
  var panel = null, panelRefs = {};

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function buildPanel() {
    panel = el('aside', 'theme-panel');
    panel.id = 'themePanel';
    panel.setAttribute('aria-label', 'Pick a theme: colors and font');
    panel.hidden = true;

    var head = el('div', 'theme-panel-head');
    head.appendChild(el('h2', null, 'Pick a theme'));
    var closeBtn = el('button', 'theme-close', '✕');
    closeBtn.type = 'button'; closeBtn.title = 'Close theme picker';
    closeBtn.addEventListener('click', closePanel);
    head.appendChild(closeBtn);
    panel.appendChild(head);
    panel.appendChild(el('p', 'theme-panel-note',
      'Start with a recommended design, or pick from all themes below — the report updates live. ' +
      'When happy, download theme.json and send it back.'));

    var presetWrap = el('div', 'theme-section');
    presetWrap.appendChild(el('h3', null, 'Recommended for this dashboard'));
    var presetGrid = el('div', 'theme-preset-grid');
    SHORTLIST_IDS.forEach(function (id) {
      var theme = getTheme(id);
      var pal = paletteFor(theme, state.mode);
      var btn = el('button', 'theme-preset');
      btn.type = 'button'; btn.dataset.themeId = theme.id;
      var swatches = el('span', 'theme-swatches');
      [pal.bg, pal.surface, pal.accent, pal.chart2, pal.chart3]
        .forEach(function (c) {
          var s = el('i'); s.style.background = c; swatches.appendChild(s);
        });
      btn.appendChild(swatches);
      btn.appendChild(el('span', 'theme-preset-name', theme.name));
      if (theme.description) btn.appendChild(el('span', 'theme-preset-desc', theme.description));
      btn.addEventListener('click', function () { selectThemeById(theme.id); });
      presetGrid.appendChild(btn);
    });
    presetWrap.appendChild(presetGrid);
    panel.appendChild(presetWrap);

    var allWrap = el('div', 'theme-section');
    allWrap.appendChild(el('h3', null, 'All themes'));
    var themeSelect = el('select', 'theme-select');
    themeSelect.setAttribute('aria-label', 'All themes');
    ['Featured', 'Dashboard picks', 'Famous themes', 'More themes'].forEach(function (group) {
      var inGroup = THEMES.filter(function (t) { return t.group === group; })
        .sort(function (a, b) { return a.name.localeCompare(b.name); });
      if (!inGroup.length) return;
      var optgroup = document.createElement('optgroup');
      optgroup.label = group + ' (' + inGroup.length + ')';
      inGroup.forEach(function (t) {
        var opt = document.createElement('option');
        opt.value = t.id;
        var suffix = t.dark && t.light ? '' : (t.dark ? ' 🌙' : ' ☀');
        opt.textContent = t.name + suffix;
        optgroup.appendChild(opt);
      });
      themeSelect.appendChild(optgroup);
    });
    themeSelect.addEventListener('change', function () { selectThemeById(themeSelect.value); });
    allWrap.appendChild(themeSelect);
    var preview = el('div', 'theme-swatch-preview');
    var previewDots = el('span', 'theme-preview-dots');
    for (var pi = 0; pi < 5; pi++) previewDots.appendChild(el('i'));
    preview.appendChild(previewDots);
    var previewName = el('span', 'theme-preview-name', '');
    preview.appendChild(previewName);
    allWrap.appendChild(preview);
    var customNote = el('p', 'theme-custom-note', '');
    customNote.hidden = true;
    allWrap.appendChild(customNote);
    panel.appendChild(allWrap);
    panelRefs.themeSelect = themeSelect;
    panelRefs.previewDots = previewDots.children;
    panelRefs.previewName = previewName;
    panelRefs.customNote = customNote;

    var modeWrap = el('div', 'theme-section');
    modeWrap.appendChild(el('h3', null, 'Mode'));
    var modeRow = el('div', 'theme-mode-row');
    ['dark', 'light'].forEach(function (m) {
      var b = el('button', 'theme-mode-btn', m === 'dark' ? '🌙 Dark' : '☀ Light');
      b.type = 'button'; b.dataset.mode = m;
      b.addEventListener('click', function () { setMode(m); });
      modeRow.appendChild(b);
    });
    modeWrap.appendChild(modeRow);
    panel.appendChild(modeWrap);

    var fontWrap = el('div', 'theme-section');
    fontWrap.appendChild(el('h3', null, 'Font'));
    var fontSelect = el('select', 'theme-font-select');
    fontSelect.setAttribute('aria-label', 'Font');
    [['sans', 'Sans'], ['arabic', 'Arabic'], ['serif', 'Serif'], ['mono', 'Mono']].forEach(function (cat) {
      var og = document.createElement('optgroup');
      og.label = cat[1];
      FONTS.filter(function (f) { return f.category === cat[0]; }).forEach(function (f) {
        var opt = document.createElement('option');
        opt.value = f.id; opt.textContent = f.label; opt.style.fontFamily = f.family;
        og.appendChild(opt);
      });
      fontSelect.appendChild(og);
    });
    fontSelect.addEventListener('change', function () { state.fontId = fontSelect.value; apply(); });
    fontWrap.appendChild(fontSelect);
    var fontPreview = el('p', 'theme-font-preview', 'Aa — Weekly report 1234567890');
    fontWrap.appendChild(fontPreview);

    function sizeField(labelText, sizes, get, set) {
      var wrap = el('div', 'theme-size-field');
      var lab = el('label', 'theme-field-label', labelText);
      var sel = el('select', 'theme-font-select');
      sel.setAttribute('aria-label', labelText);
      sizes.forEach(function (s) {
        var opt = document.createElement('option');
        opt.value = s.id; opt.textContent = s.label;
        sel.appendChild(opt);
      });
      sel.value = get();
      sel.addEventListener('change', function () { set(sel.value); apply(); });
      wrap.appendChild(lab); wrap.appendChild(sel);
      fontWrap.appendChild(wrap);
      return sel;
    }
    panelRefs.textSizeSelect = sizeField('Text size', TEXT_SIZES,
      function () { return getTextSize(state.textSize).id; },
      function (v) { state.textSize = v; });
    panelRefs.numberSizeSelect = sizeField('Number size (KPI big numbers)', NUMBER_SIZES,
      function () { return getNumberSize(state.numberSize).id; },
      function (v) { state.numberSize = v; });

    fontWrap.appendChild(el('h4', 'theme-subhead', 'Boldness by section'));
    panelRefs.weightSelects = [];
    WEIGHT_GROUPS.forEach(function (g) {
      var row = el('div', 'theme-weight-row');
      row.appendChild(el('span', 'theme-weight-label', g.label));
      var sel = el('select', 'theme-font-select theme-weight-select');
      sel.dataset.weightKey = g.key;
      sel.setAttribute('aria-label', g.label + ' weight');
      WEIGHT_OPTIONS.forEach(function (o) {
        var opt = document.createElement('option');
        opt.value = o.id; opt.textContent = o.label;
        sel.appendChild(opt);
      });
      sel.value = (state.fontWeights && state.fontWeights[g.key]) || 'original';
      sel.addEventListener('change', function () {
        state.fontWeights = normalizeFontWeights(state.fontWeights || {});
        if (sel.value === 'original') delete state.fontWeights[g.key];
        else state.fontWeights[g.key] = sel.value;
        apply();
      });
      row.appendChild(sel);
      fontWrap.appendChild(row);
      panelRefs.weightSelects.push(sel);
    });
    panel.appendChild(fontWrap);
    panelRefs.fontSelect = fontSelect; panelRefs.fontPreview = fontPreview;

    var colorWrap = el('div', 'theme-section');
    colorWrap.appendChild(el('h3', null, 'Custom colors (current mode)'));
    var colorGrid = el('div', 'theme-color-grid');
    COLOR_FIELDS.forEach(function (pair) {
      var key = pair[0];
      var label = el('label', 'theme-color-field');
      var input = document.createElement('input');
      input.type = 'color'; input.dataset.colorKey = key;
      input.setAttribute('aria-label', pair[1]);
      input.addEventListener('input', function () {
        ensureCustom()[state.mode][key] = input.value;
        apply({ delay: 250 });
      });
      label.appendChild(input);
      label.appendChild(el('span', null, pair[1]));
      colorGrid.appendChild(label);
    });
    colorWrap.appendChild(colorGrid);
    var contrastWarn = el('p', 'theme-contrast-warn');
    contrastWarn.hidden = true;
    colorWrap.appendChild(contrastWarn);
    panel.appendChild(colorWrap);
    panelRefs.colorInputs = colorGrid.querySelectorAll('input[type="color"]');
    panelRefs.contrastWarn = contrastWarn;

    var actions = el('div', 'theme-section theme-actions');
    var downloadBtn = el('button', 'button button-primary', '⬇ Download theme.json');
    downloadBtn.type = 'button';
    downloadBtn.addEventListener('click', function () {
      var blob = new Blob([serializeTheme(state)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'theme.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      setStatus('Downloaded theme.json — send this file back.');
    });
    actions.appendChild(downloadBtn);

    var copyBtn = el('button', 'button button-quiet', 'Copy CSS');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', function () {
      var text = cssText(state);
      var done = function () { setStatus('CSS variables copied to clipboard.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { setStatus('Copy failed — use Download theme.json.'); });
      } else { setStatus('Clipboard not available — use Download theme.json.'); }
    });
    actions.appendChild(copyBtn);

    var importLabel = el('label', 'button button-quiet theme-import-label', 'Import theme.json');
    var fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.accept = '.json,application/json'; fileInput.hidden = true;
    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      file.text().then(function (text) {
        try {
          state = parseTheme(text);
          apply();
          setStatus('Theme imported.');
        } catch (e) { setStatus('Could not read that file: ' + e.message); }
        fileInput.value = '';
      });
    });
    importLabel.appendChild(fileInput);
    actions.appendChild(importLabel);

    var resetBtn = el('button', 'button button-quiet', 'Reset');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', function () {
      state = { presetId: 'current', themeId: 'current', fontId: 'inter', mode: 'dark', textSize: 'default', numberSize: 'default', fontWeights: {}, custom: null };
      clearTheme();
      apply();
      setStatus('Back to the original theme.');
    });
    actions.appendChild(resetBtn);
    panel.appendChild(actions);

    var status = el('p', 'theme-status', '');
    panel.appendChild(status);
    panelRefs.status = status;

    document.body.appendChild(panel);
  }

  function setStatus(msg) { if (panelRefs.status) panelRefs.status.textContent = msg; }

  function refreshPanel() {
    if (!panel) return;
    panel.querySelectorAll('.theme-preset').forEach(function (btn) {
      btn.classList.toggle('is-active', !state.custom && btn.dataset.themeId === state.presetId);
      var pal = paletteFor(getTheme(btn.dataset.themeId), state.mode);
      var dots = btn.querySelectorAll('.theme-swatches i');
      [pal.bg, pal.surface, pal.accent, pal.chart2, pal.chart3].forEach(function (c, i) {
        if (dots[i]) dots[i].style.background = c;
      });
    });
    if (panelRefs.themeSelect) panelRefs.themeSelect.value = state.presetId;
    var cur = currentPalette();
    if (panelRefs.previewDots) {
      [cur.bg, cur.surface, cur.accent, cur.chart2, cur.chart3].forEach(function (c, i) {
        if (panelRefs.previewDots[i]) panelRefs.previewDots[i].style.background = c;
      });
    }
    if (panelRefs.previewName) {
      panelRefs.previewName.textContent = getTheme(state.presetId).name + (state.custom ? ' — customized below' : '');
    }
    if (panelRefs.customNote) {
      panelRefs.customNote.hidden = !state.custom;
      panelRefs.customNote.textContent = state.custom ? 'You tweaked the colors — Download theme.json saves your version.' : '';
    }
    panel.querySelectorAll('.theme-mode-btn').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
    });
    if (panelRefs.fontSelect) panelRefs.fontSelect.value = state.fontId;
    if (panelRefs.fontPreview) panelRefs.fontPreview.style.fontFamily = getFont(state.fontId).family;
    if (panelRefs.textSizeSelect) panelRefs.textSizeSelect.value = getTextSize(state.textSize).id;
    if (panelRefs.numberSizeSelect) panelRefs.numberSizeSelect.value = getNumberSize(state.numberSize).id;
    if (panelRefs.weightSelects) panelRefs.weightSelects.forEach(function (sel) {
      sel.value = (state.fontWeights && state.fontWeights[sel.dataset.weightKey]) || 'original';
    });
    var pal = currentPalette();
    if (panelRefs.colorInputs) {
      panelRefs.colorInputs.forEach(function (input) { input.value = pal[input.dataset.colorKey]; });
    }
    if (panelRefs.contrastWarn) {
      var bad = contrastRatio(pal.text, pal.bg) < 4.5 || contrastRatio(pal.text, pal.surface) < 4.5;
      panelRefs.contrastWarn.hidden = !bad;
      if (bad) panelRefs.contrastWarn.textContent = '⚠ Text may be hard to read on this background. Try lighter text or a darker/lighter background.';
    }
  }

  var panelOpen = false;
  var panelSidebarWasExpanded = false;
  function setSidebar(collapsed) {
    if (window.WeeklyTxUI && typeof window.WeeklyTxUI.setSidebarCollapsed === 'function') {
      window.WeeklyTxUI.setSidebarCollapsed(collapsed, false);
    } else {
      root.dataset.sidebar = collapsed ? 'rail' : 'expanded';
    }
  }
  function scheduleChartResize() {
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 220);
  }
  function openPanel() {
    if (!panel) buildPanel();
    refreshPanel();
    panel.hidden = false;
    requestAnimationFrame(function () { panel.classList.add('is-open'); });
    if (panelOpen) return;
    panelOpen = true;
    root.dataset.themePanel = 'open';
    if (root.dataset.sidebar !== 'rail') {
      panelSidebarWasExpanded = true;
      setSidebar(true);
    } else {
      panelSidebarWasExpanded = false;
    }
    scheduleChartResize();
  }
  function closePanel() {
    if (!panel) return;
    panel.classList.remove('is-open');
    setTimeout(function () { panel.hidden = true; }, 180);
    if (!panelOpen) return;
    panelOpen = false;
    root.removeAttribute('data-theme-panel');
    var narrow = window.matchMedia('(max-width: 980px)').matches;
    if (panelSidebarWasExpanded && !narrow) setSidebar(false);
    panelSidebarWasExpanded = false;
    scheduleChartResize();
  }

  function init() {
    var toggle = document.getElementById('theme-picker-toggle');
    if (!toggle) {
      toggle = document.createElement('button');
      toggle.className = 'button button-quiet sidebar-load-btn'; toggle.id = 'theme-picker-toggle';
      toggle.type = 'button'; toggle.title = 'Pick theme (colors & font)';
      toggle.setAttribute('aria-label', 'Pick theme: colors and font');
      toggle.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="14.5" r="1" fill="currentColor"/><path d="M12 21c4 0 7-2 7-5 0-2-2-3-4-3h-2a2 2 0 0 1-2-2c0-1.5 1-2 1-3.5C12 5 8 3 5.6 5.5 3 8.2 4 12.5 6 15c1.2 1.5 2 2.6 2 4 0 1.2 1 2 4 2z"/></svg><span class="sidebar-action-label">Pick Theme</span>';
      var bottom = document.querySelector('.sidebar-bottom');
      var load = document.querySelector('.sidebar-load');
      var themeToggle = document.getElementById('theme-toggle');
      if (bottom && load) bottom.insertBefore(toggle, load);
      else if (themeToggle && themeToggle.parentNode) themeToggle.parentNode.insertBefore(toggle, themeToggle);
    }
    toggle.addEventListener('click', function () {
      if (panelOpen) closePanel(); else openPanel();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panelOpen) closePanel();
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('#sidebarToggle')) panelSidebarWasExpanded = false;
    }, true);
    apply({ render: false });
    refreshPanel();
  }

  global.SPTheme = {
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    setMode: setMode,
    syncModeFromDocument: function () {
      state.mode = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      apply({ render: false });
    },
    apply: apply,
    selectTheme: selectThemeById,
    open: openPanel
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
