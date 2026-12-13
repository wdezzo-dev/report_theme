'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const theme = require('../js/theme-picker.js');

test('presets are unique and complete for dark and light', () => {
  assert.ok(theme.PRESETS.length >= 4);
  const ids = theme.PRESETS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const preset of theme.PRESETS) {
    assert.ok(preset.name);
    for (const mode of ['dark', 'light']) {
      assert.ok(preset[mode], `${preset.id} missing ${mode}`);
      for (const key of theme.PALETTE_KEYS) {
        assert.match(preset[mode][key], /^#[0-9a-f]{6}$/i, `${preset.id}.${mode}.${key}`);
      }
    }
  }
  assert.ok(ids.includes('current'), 'original theme must be a preset');
});

test('buildCssVars maps palette keys and derives aliases', () => {
  const vars = theme.buildCssVars(theme.PRESETS[0].dark);
  assert.equal(vars['--bg'], theme.PRESETS[0].dark.bg);
  assert.equal(vars['--mint'], theme.PRESETS[0].dark.accent);
  assert.equal(vars['--brand'], theme.PRESETS[0].dark.brand);
  assert.equal(vars['--violet'], theme.PRESETS[0].dark.purple);
  assert.equal(vars['--chart-3'], theme.PRESETS[0].dark.chart3);
  assert.match(vars['--good-bg'], /^rgba\(/);
  assert.match(vars['--surface-3'], /^#[0-9a-f]{6}$/i);
});

test('fonts include curated choices and fall back to Inter', () => {
  const ids = theme.FONTS.map((f) => f.id);
  for (const id of ['inter', 'poppins', 'manrope', 'ibm-plex-sans', 'cairo', 'tajawal']) {
    assert.ok(ids.includes(id), `missing font ${id}`);
  }
  assert.equal(theme.getFont('does-not-exist').id, 'inter');
  assert.equal(theme.getFont('poppins').label, 'Poppins');
});

test('googleFontsUrl builds a URL for web fonts and null for system fonts', () => {
  assert.match(theme.googleFontsUrl('poppins'), /family=Poppins/);
  assert.match(theme.googleFontsUrl('poppins'), /display=swap/);
  assert.equal(theme.googleFontsUrl('system'), null);
});

test('serialize/parse round-trips a theme', () => {
  const state = {
    presetId: 'current',
    fontId: 'poppins',
    mode: 'dark',
    custom: { dark: { ...theme.PRESETS[0].dark, accent: '#ff0000' }, light: { ...theme.PRESETS[0].light } },
  };
  const parsed = theme.parseTheme(theme.serializeTheme(state));
  assert.equal(parsed.fontId, 'poppins');
  assert.equal(parsed.custom.dark.accent, '#ff0000');
  assert.equal(parsed.version, 3);
});

test('parseTheme rejects invalid colors', () => {
  const bad = JSON.stringify({ version: 1, fontId: 'inter', mode: 'dark', custom: { dark: { accent: 'red' } } });
  assert.throws(() => theme.parseTheme(bad));
});

test('contrastRatio of black on white is 21', () => {
  assert.ok(Math.abs(theme.contrastRatio('#000000', '#ffffff') - 21) < 0.1);
});

test('normalizeHex expands shorthand and rejects junk', () => {
  assert.equal(theme.normalizeHex('#ABC'), '#aabbcc');
  assert.throws(() => theme.normalizeHex('blue'));
});

test('library has at least 50 themes with unique ids and groups', () => {
  assert.ok(theme.THEMES.length >= 50, `only ${theme.THEMES.length}`);
  const ids = theme.THEMES.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const t of theme.THEMES) {
    assert.ok(t.name && t.group, t.id);
    assert.ok(t.dark || t.light, t.id);
    for (const mode of ['dark', 'light']) {
      const pal = theme.paletteFor(t, mode);
      for (const key of theme.PALETTE_KEYS) {
        assert.match(pal[key], /^#[0-9a-f]{6}$/i, `${t.id}.${mode}.${key}`);
      }
      assert.ok(theme.contrastRatio(pal.text, pal.bg) >= 4.5, `${t.id}.${mode} text/bg contrast`);
    }
  }
});

test('shortlist is the featured 6 plus the 10 dashboard picks', () => {
  assert.equal(theme.SHORTLIST_IDS.length, 16);
  for (const id of theme.SHORTLIST_IDS) assert.ok(theme.getTheme(id), id);
  assert.ok(theme.SHORTLIST_IDS.includes('current'));
  assert.ok(theme.SHORTLIST_IDS.includes('dash-crisp'));
  assert.ok(theme.SHORTLIST_IDS.includes('dash-cockpit'));
});

test('Dracula theme uses the official spec colors', () => {
  const d = theme.getTheme('dracula');
  assert.ok(d);
  const pal = theme.paletteFor(d, 'dark');
  assert.equal(pal.bg, '#282a36');
  assert.ok([pal.chart1, pal.chart2, pal.chart3, pal.chart4, pal.chart5].includes('#bd93f9'));
  assert.ok([pal.chart1, pal.chart2, pal.chart3, pal.chart4, pal.chart5].includes('#ff79c6'));
});

test('deriveOpposite keeps text readable in the other mode', () => {
  const dark = theme.PRESETS[0].dark;
  const lightPal = theme.deriveOpposite(dark);
  assert.ok(theme.contrastRatio(lightPal.text, lightPal.bg) >= 4.5);
  assert.ok(theme.contrastRatio(lightPal.text, lightPal.surface) >= 4.5);
  const backDark = theme.deriveOpposite(theme.PRESETS[0].light);
  assert.ok(theme.contrastRatio(backDark.text, backDark.bg) >= 4.5);
});

test('base16ToPalette maps the 16 base16 slots', () => {
  const hexes = ['#101010', '#181818', '#202020', '#303030', '#808080', '#f0f0f0', '#ffffff', '#ffffff',
    '#ff0000', '#ff8000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#800000'];
  const pal = theme.base16ToPalette(hexes, 'dark');
  assert.equal(pal.bg, '#101010');
  assert.equal(pal.text, '#f0f0f0');
  assert.equal(pal.red, '#ff0000');
  assert.equal(pal.chart1, '#00ffff');
  assert.equal(pal.chart5, '#ffff00');
});

test('parseTheme still imports a v1 theme file', () => {
  const v1 = JSON.stringify({
    version: 1, presetId: 'current', fontId: 'inter', mode: 'dark',
    custom: { dark: { accent: '#123456' }, light: {} },
  });
  const parsed = theme.parseTheme(v1);
  assert.equal(parsed.presetId, 'current');
  assert.equal(parsed.custom.dark.accent, '#123456');
});

test('serialize/parse round-trips a library theme by themeId', () => {
  const pal = theme.paletteFor(theme.getTheme('dracula'), 'dark');
  const state = {
    presetId: 'dracula', fontId: 'inter', mode: 'dark',
    custom: { dark: { ...pal, accent: '#00ff00' }, light: { ...theme.paletteFor(theme.getTheme('dracula'), 'light') } },
  };
  const parsed = theme.parseTheme(theme.serializeTheme(state));
  assert.equal(parsed.presetId, 'dracula');
  assert.equal(parsed.themeId, 'dracula');
  assert.equal(parsed.custom.dark.accent, '#00ff00');
});

test('georgia font is available for serif dashboard picks', () => {
  assert.equal(theme.getFont('georgia').id, 'georgia');
});

test('font library has 28+ fonts across categories', () => {
  assert.ok(theme.FONTS.length >= 28, `only ${theme.FONTS.length}`);
  const ids = theme.FONTS.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['roboto', 'open-sans', 'plus-jakarta', 'dm-sans', 'rubik', 'noto-sans-arabic', 'almarai', 'lora', 'playfair-display', 'jetbrains-mono']) {
    assert.ok(ids.includes(id), `missing font ${id}`);
  }
  const cats = new Set(theme.FONTS.map((f) => f.category));
  for (const c of ['sans', 'arabic', 'serif', 'mono']) assert.ok(cats.has(c), `missing category ${c}`);
});

test('googleFontsUrl requests a weight range for web fonts only', () => {
  const url = theme.googleFontsUrl('plus-jakarta');
  assert.match(url, /family=Plus\+Jakarta\+Sans:wght@/);
  assert.match(url, /300/);
  assert.equal(theme.googleFontsUrl('georgia'), null);
  assert.doesNotMatch(theme.googleFontsUrl('ibm-plex-sans'), /800/);
});

test('text and number size scales have safe fallbacks', () => {
  assert.equal(theme.getTextSize('default').scale, 1);
  assert.equal(theme.getTextSize('bogus').id, 'default');
  assert.equal(theme.getNumberSize('xlarge').scale, 1.3);
  assert.ok(theme.TEXT_SIZES.length >= 4 && theme.NUMBER_SIZES.length >= 4);
});

test('weight groups cover headings, labels, numbers, body, tables, controls', () => {
  const keys = theme.WEIGHT_GROUPS.map((g) => g.key);
  for (const k of ['heading', 'kpiLabel', 'kpiNumber', 'body', 'tableHeader', 'controls']) {
    assert.ok(keys.includes(k), k);
  }
  for (const g of theme.WEIGHT_GROUPS) assert.ok(g.selector && g.label, g.key);
});

test('buildTuningCss is empty for defaults and emits overrides when changed', () => {
  const base = { fontId: 'inter', textSize: 'default', numberSize: 'default', fontWeights: {} };
  assert.equal(theme.buildTuningCss(base), '');
  const css = theme.buildTuningCss({ ...base, textSize: 'large', numberSize: 'xlarge', fontWeights: { heading: 'xbold', kpiNumber: 'light' } });
  assert.match(css, /font-weight:\s*800/);
  assert.match(css, /font-weight:\s*300/);
  assert.match(css, /1\.12/);
  assert.match(css, /\.kpi-value/);
  assert.match(css, /1\.3/);
});

test('serialize/parse round-trips text size, number size, and section weights', () => {
  const state = {
    presetId: 'current', fontId: 'roboto', mode: 'dark', custom: null,
    textSize: 'large', numberSize: 'xlarge', fontWeights: { heading: 'bold', kpiLabel: 'normal' },
  };
  const parsed = theme.parseTheme(theme.serializeTheme(state));
  assert.equal(parsed.textSize, 'large');
  assert.equal(parsed.numberSize, 'xlarge');
  assert.deepEqual(parsed.fontWeights, { heading: 'bold', kpiLabel: 'normal' });
});

test('parseTheme defaults font tuning for legacy files without the fields', () => {
  const parsed = theme.parseTheme(JSON.stringify({ version: 2, presetId: 'current', fontId: 'inter', mode: 'dark', custom: null }));
  assert.equal(parsed.textSize, 'default');
  assert.equal(parsed.numberSize, 'default');
  assert.deepEqual(parsed.fontWeights, {});
});
