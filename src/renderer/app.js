// Quota renderer — vanilla JS.
import { mountConsole } from './console.js';
import { initGamepad } from './gamepad.js';
import * as sfx from './sounds.js';
import { LANGS, initI18n, setLanguage } from './i18n.js';
const api = (ch, ...a) => window.quota.call(ch, ...a);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);
const bytes = b => b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' KB' : b + ' B';
const ago = d => { const s = (Date.now() - new Date(d).getTime()) / 1000; if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; if (s < 86400 * 45) return Math.round(s / 86400) + ' days ago'; if (s < 86400 * 600) return Math.round(s / 86400 / 30.4) + ' months ago'; return (s / 86400 / 365).toFixed(1).replace(/\.0$/, '') + ' years ago'; };
const agoShort = d => { const s = (Date.now() - new Date(d).getTime()) / 86400e3; return s < 1 ? 'today' : s < 45 ? Math.round(s) + 'd' : s < 600 ? Math.round(s / 30.4) + 'mo' : (s / 365).toFixed(1).replace(/\.0$/, '') + 'y'; };
const LOC = () => document.documentElement.lang || undefined;
const date = d => new Date(d).toLocaleDateString(LOC(), { year: 'numeric', month: 'short', day: 'numeric' });
const short = full => full.split('-').slice(1).join('-').replace(/_/g, ' ');
const owner = full => full.split('-')[0];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : w.endsWith('y') ? '' : 's'}`.replace(/(\d+ )(\w+)y$/, (m, a, b) => n === 1 ? m : `${a}${b}ies`);

// ---------- icons (drawn for Quota, 24px grid, stroke) ----------
const P = {
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  hex: '<path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><circle cx="12" cy="12" r="2.6"/>',
  layers: '<path d="M12 3.5 2.8 8.3 12 13l9.2-4.7z"/><path d="m2.8 12.6 9.2 4.7 9.2-4.7"/><path d="m2.8 16.6 9.2 4.7 9.2-4.7"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h7"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  up: '<path d="M12 19V5.5M6 11.5l6-6 6 6"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.2"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  external: '<path d="M14 4h6v6M20 4l-8.5 8.5M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  warn: '<path d="M12 3.8 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17h.01"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
  download: '<path d="M12 4v11M6.5 10 12 15.5 17.5 10M4.5 20h15"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.3 10.8 7.4-3.6M8.3 13.2l7.4 3.6"/>',
  file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  rows: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  pad: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7.5 10.5v4M5.5 12.5h4M15.5 12h.01M18 14h.01"/>',
  shortcut: '<rect x="3" y="4" width="18" height="13" rx="1.5"/><path d="M8 20.5h8"/><path d="m10 13 4.5-4.5M11 8.5h3.5V12"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  upload: '<path d="M12 20V9M6.5 14 12 8.5l5.5 5.5M4.5 4h15"/>',
  image: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5"/>',
  power: '<path d="M12 3v8"/><path d="M6.5 6.8a7.5 7.5 0 1 0 11 0"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  cube: '<path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9.2"/><path d="m7.7 5.2 8.5 4.6" opacity=".55"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4.5h4.5"/><path d="M12 7.5V12l3 2"/>',
  bug: '<rect x="7" y="8" width="10" height="12" rx="5"/><path d="M12 8v12M9 5.5 10.5 8M15 5.5 13.5 8M3.5 13h3.5M17 13h3.5M4.5 8.5 7.5 10M19.5 8.5 16.5 10M4.5 18l3-1.5M19.5 18l-3-1.5"/>',
  split: '<path d="M12 3v6M12 9 6 15v6M12 9l6 6v6"/><circle cx="12" cy="3" r="1.2"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  broom: '<path d="M14 4 9 13M6.5 13h7l2.5 7H4z"/><path d="M8 17v3M11.5 17v3"/>',
  deck: '<rect x="2" y="7" width="20" height="10" rx="3"/><rect x="8" y="8.5" width="8" height="7" rx="1"/><path d="M4.5 11v2M3.5 12h2M19 11h.01M20 12.5h.01"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0 5.2 5.2l-8.4 8.4a2.1 2.1 0 0 1-3-3l8.4-8.4a4 4 0 0 0-5.2-5.2l2.6 2.6-.6 2.4-2.4.6z"/>',
  kit: '<rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M8.5 7V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v2M3 12.5h18M10.5 12.5v2h3v-2"/>',
  compare: '<path d="M8 4v16M16 4v16"/><path d="M4 8h4M16 16h4M4 14h4M16 10h4"/>',
  minus: '<path d="M5 12h14"/>',
  down: '<path d="M12 5v13.5M6 12.5l6 6 6-6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  doc: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
};
const ic = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
const img = (url, cls = 'thumb') => url ? `<img class="${cls}" src="${esc(url)}" loading="lazy" alt="" data-fallback="${cls}">` : `<div class="${cls} ph"></div>`;
// Broken images become a neutral placeholder (inline handlers are blocked by the page's security policy)
document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.dataset.fallback !== undefined) { const d = document.createElement('div'); d.className = (t.dataset.fallback + ' ph').trim(); t.replaceWith(d); } }, true);

const S = {
  settings: null, info: null, detect: null, profile: null, versions: [], catalog: null, categories: [],
  view: 'installed', online: { query: '', sort: 'downloads', category: '', page: 0, deprecated: false },
  installedFilter: '', selected: null, nexusKind: 'trending', gameRunning: false,
  logSource: 'bepinex', logText: '', logFilter: '', logLevels: { fatal: true, error: true, warning: true, message: true, info: true, debug: true },
  cfg: { file: null, data: null, changes: new Map(), raw: false }, osDark: matchMedia('(prefers-color-scheme: dark)').matches,
};

// ---------- feedback primitives ----------
function toast(msg, kind = 'info') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  sfx.play(kind === 'err' ? 'error' : kind === 'ok' ? 'success' : 'click');
  t.innerHTML = `${ic(kind === 'err' ? 'error' : kind === 'ok' ? 'check' : 'info')}<div>${esc(msg)}</div>`;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), kind === 'err' ? 7000 : 3800);
}
function modal({ title, body, buttons = [{ label: 'OK', value: true, primary: true }], onMount, wide }) {
  return new Promise(resolve => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-label="${esc(title)}" ${wide ? 'style="width:min(640px,92vw)"' : ''}><div class="mh">${esc(title)}</div><div class="mb">${body}</div><div class="mf">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : b.danger ? 'danger' : b.quiet ? 'quiet' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    $('#modal-root').appendChild(bg);
    sfx.play('open');
    const close = v => { bg.remove(); document.removeEventListener('keydown', onKey); if (v === null || v === false) sfx.play('close'); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('mousedown', e => { if (e.target === bg) close(null); });
    $$('.mf button', bg).forEach(btn => btn.onclick = () => { const b = buttons[+btn.dataset.i]; close(typeof b.value === 'function' ? b.value(bg) : b.value); });
    onMount && onMount(bg, close);
    const first = $('input:not([type=checkbox]):not([type=radio]),textarea', bg); first && first.focus();
  });
}
const confirmBox = (title, html, label, danger) => modal({ title, body: `<p>${html}</p>`, buttons: [{ label: 'Cancel', value: false, quiet: true }, { label, value: true, primary: !danger, danger }] });
const ask = (title, label, value = '', hint = '') => modal({ title, body: `<label class="field"><span>${esc(label)}</span><input type="text" id="pv" value="${esc(value)}">${hint ? `<small>${esc(hint)}</small>` : ''}</label>`,
  buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Continue', primary: true, value: bg => $('#pv', bg).value.trim() || null }],
  onMount: (bg, close) => $('#pv', bg).addEventListener('keydown', e => e.key === 'Enter' && close($('#pv', bg).value.trim() || null)) });

/** Dropdown menu anchored to an element. items: [{label, icon, run, danger, sub, on}] | 'sep' */
function menu(anchor, items, align = 'right') {
  $$('.menu').forEach(m => m.remove());
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = items.map((it, i) => it === 'sep' ? '<hr>' : `<button data-i="${i}" class="${it.danger ? 'danger' : ''} ${it.on ? 'on' : ''}">${ic(it.icon || 'chev')}<span>${esc(it.label)}</span>${it.sub ? `<span class="mi-sub">${esc(it.sub)}</span>` : ''}</button>`).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.min(innerWidth - w - 8, Math.max(8, align === 'left' ? r.left : r.right - w)) + 'px';
  m.style.top = (r.bottom + h + 6 > innerHeight ? r.top - h - 4 : r.bottom + 4) + 'px';
  const close = () => { m.remove(); document.removeEventListener('mousedown', out, true); };
  const out = e => { if (!m.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('mousedown', out, true));
  $$('button', m).forEach(b => b.onclick = () => { close(); items[+b.dataset.i].run(); });
}

// The progress bar shows how long the current task has been running.
let pgStart = 0, pgTick = null;
const clock = ms => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function progress(text, pct) {
  const p = $('#progress');
  if (text === null) { p.classList.add('hidden'); clearInterval(pgTick); pgTick = null; pgStart = 0; return; }
  if (!pgStart) { pgStart = Date.now(); $('#pg-time').textContent = '0:00'; clearInterval(pgTick); pgTick = setInterval(() => { $('#pg-time').textContent = clock(Date.now() - pgStart); }, 1000); }
  p.classList.remove('hidden');
  $('#pg-text').textContent = text;
  $('#pg-fill').style.width = Math.max(3, Math.min(100, pct ?? 0)) + '%';
}
async function busy(label, fn) {
  progress(label, 4);
  try { return await fn(); }
  catch (e) { toast(e.message, 'err'); throw e; }
  finally { setTimeout(() => progress(null), 500); }
}

// ---------- theme ----------
const THEMES = [
  ['system', 'System', 'linear-gradient(90deg,#1b1f24 50%,#f3f4f6 50%)', 'linear-gradient(90deg,#232830 50%,#fff 50%)'],
  ['dark', 'Steel', '#15181c', '#232830'], ['light', 'Concrete', '#dde0e4', '#ffffff'],
  ['midnight', 'Midnight', '#0d1220', '#19223a'], ['rust', 'Rust', '#1a1411', '#2a201b'],
  ['facility', 'Facility', '#121714', '#1e2721'], ['abyss', 'Abyss', '#071416', '#10262a'], ['twilight', 'Twilight', '#16121f', '#241e33'],
  ['ember', 'Ember', '#170f0e', '#261917'], ['graphite', 'Graphite', '#1c1c1c', '#2c2c2c'],
  ['company', 'Company', '#14150f', '#24261b'], ['dim', 'Dim', '#22262c', '#30353d'],
  ['paper', 'Paper', '#e9e4da', '#fffdf8'], ['snow', 'Snow', '#e4e9ef', '#ffffff'], ['mint', 'Mint', '#dce5df', '#f7fbf8'], ['contrast', 'High contrast', '#000', '#141414'],
];
const LIGHT_THEMES = new Set(['light', 'paper', 'snow', 'mint']);
const ACCENTS = [['#f2c12e', 'Hazard yellow'], ['#ff7a2f', 'Safety orange'], ['#ef4b4b', 'Signal red'], ['#e04f9a', 'Flare pink'], ['#9b7bff', 'Ultraviolet'], ['#4aa8ff', 'Ice blue'], ['#2fc4b2', 'Coolant'], ['#5ed16a', 'Terminal green']];
function hexRgb(h) { const m = h.replace('#', '').match(/.{2}/g); return m ? m.map(x => parseInt(x, 16)) : [242, 193, 46]; }
function mix([r, g, b], [r2, g2, b2], t) { return `rgb(${Math.round(r + (r2 - r) * t)},${Math.round(g + (g2 - g) * t)},${Math.round(b + (b2 - b) * t)})`; }
function lum([r, g, b]) { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); }
function applyAccent(hex, lightTheme) {
  const c = hexRgb(hex), root = document.documentElement.style;
  const ink = lum(c) > 0.35 ? '#1d1700' : '#ffffff';
  root.setProperty('--accent', hex);
  root.setProperty('--accent-hover', mix(c, lum(c) > .35 ? [255, 255, 255] : [255, 255, 255], .14));
  root.setProperty('--accent-deep', mix(c, [0, 0, 0], .32));
  root.setProperty('--accent-ink', ink);
  root.setProperty('--stripe-dark', lum(c) > .35 ? '#1d1700' : 'rgba(0,0,0,.55)');
  root.setProperty('--accent-soft', `rgba(${c.join(',')},${lightTheme ? .2 : .13})`);
  // readable accent text on the background
  root.setProperty('--accent-text', lightTheme ? (lum(c) > .3 ? mix(c, [0, 0, 0], .45) : hex) : (lum(c) < .12 ? mix(c, [255, 255, 255], .35) : hex));
}
function applyTheme() {
  const t = S.settings.theme || 'system';
  const resolved = t === 'system' ? (S.osDark ? 'dark' : 'light') : t;
  const dark = !LIGHT_THEMES.has(resolved);
  document.documentElement.dataset.theme = resolved;
  applyAccent(S.settings.accent || '#f2c12e', !dark);
  $('#theme-toggle').innerHTML = ic(dark ? 'sun' : 'moon');
  $('#theme-toggle').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
  document.documentElement.style.setProperty('--scale', S.settings.uiScale || 1);
  document.body.classList.toggle('compact', S.settings.density === 'compact');
  if (S.info) applyDeck();
  const cn = $('[data-view=content]'); if (cn) cn.classList.toggle('hidden', S.settings.contentTab === false);
  sfx.setEnabled(S.settings.sounds !== false); sfx.setVolume(S.settings.volume ?? 0.35);
}
async function setSetting(patch) { S.settings = await api('settings:set', patch); applyTheme(); }

// ---------- data ----------
async function refreshProfile() {
  S.profile = await api('profiles:active');
  const p = S.profile;
  const updates = p.mods.filter(m => m.update).length;
  $('#pc-name').textContent = p.name;
  $('#pc-meta').innerHTML = `<span>${p.targetVersion ? 'Game ' + esc(p.targetVersion) : 'Any game version'}</span><span>${plural(p.mods.filter(m => !m.isDependency && m.source !== 'tool').length, 'mod')}</span>${updates ? `<span class="w">${plural(updates, 'update')}</span>` : ''}`;
  $('#nav-installed-count').textContent = p.mods.filter(m => m.source !== 'tool').length || '';
  $('#launch-sub').textContent = p.name;
  renderDock();
}

async function refreshDetect() { S.detect = await api('game:detect'); renderDock(); }

function renderDock() {
  const d = S.detect, g = $('#game-status');
  if (!d) { g.innerHTML = ''; return; }
  const tv = S.profile && S.profile.targetVersion;
  let dot = '', title, line;
  if (!d.steamFound) { dot = 'bad'; title = 'Steam not found'; line = 'Set the Steam folder in Settings.'; }
  else if (!d.gameFound) { dot = 'bad'; title = 'Lethal Company not found'; line = 'Install it through Steam, or set the game folder in Settings.'; }
  else {
    const mismatch = tv && d.installedVersion && tv !== d.installedVersion;
    title = `Lethal Company <span class="pill">${esc(d.installedVersion || 'unknown version')}</span>`;
    line = mismatch ? `<span class="w">This modpack targets ${esc(tv)}, but your game looks like ${esc(d.installedVersion)}</span>` : esc(d.game.installDir);
  }
  if (S.gameRunning) { dot = 'run'; line = 'Running now'; }
  g.innerHTML = `<div class="gi">${ic('pad')}<span class="dot ${dot}"></span></div><div style="min-width:0"><div class="gt">${title}</div><div class="gs">${line}</div></div>`;
}

async function loadCatalog(force = false) {
  try {
    S.catalog = await api('catalog:load', force);
    S.categories = await api('catalog:categories');
    if (S.catalog.offline) toast(`Thunderstore is unreachable, so the saved catalog is shown (${S.catalog.error}).`, 'err');
  } catch (e) { toast('Couldn’t load Thunderstore: ' + e.message, 'err'); }
  finally { progress(null); }
}

async function refreshCompatBadge() {
  const c = await api('compat:check').catch(() => null);
  if (c) $('#nav-compat-count').textContent = (c.counts.error + c.counts.warn) || '';
}

// ---------- navigation ----------
const VIEWS = {};
function go(view) {
  if (S.view !== view && S.booted) sfx.play('nav');
  S.view = view;
  const navView = view === 'compare' ? 'profiles' : view;
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === navView));
  if (view !== 'logs') api('logs:stopTail').catch(() => {});
  if (activeViewer && view !== 'content') { activeViewer.dispose(); activeViewer = null; }
  if (view === 'content' && S.view !== 'content') S.content.detail = null;
  closeDrawer();
  VIEWS[view]();
}
const header = (title, desc, actions = '') => `<div class="vh"><div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div><div class="actions">${actions}</div></div>`;
const searchBox = (id, ph, val) => `<div class="search">${ic('search')}<input type="search" id="${id}" placeholder="${esc(ph)}" value="${esc(val)}"></div>`;
const emptyState = (title, text, action = '') => `<div class="empty"><div class="tape"></div><h2>${title}</h2><p>${text}</p>${action}</div>`;

// ================= WHO NEEDS IT =================
const SIDES = {
  everyone: { label: 'Everyone', long: 'Everyone needs it', icon: 'share' },
  host: { label: 'Host only', long: 'Only the host needs it', icon: 'shield' },
  client: { label: 'Just you', long: 'Only changes your game', icon: 'eye' },
  unknown: { label: 'Not labelled', long: 'Not labelled', icon: 'info' },
};
const sideChip = (side, why) => side && side !== 'unknown' ? `<span class="side s-${side}" title="${esc(why || SIDES[side].long)}">${esc(SIDES[side].label)}</span>` : '';

// ================= INSTALLED =================
VIEWS.installed = async () => {
  await refreshProfile();
  const p = S.profile;
  const updates = p.mods.filter(m => m.update);
  const mods = p.mods.filter(m => !m.isDependency && m.source !== 'tool'), deps = p.mods.filter(m => m.isDependency && m.source !== 'tool');
  $('#main').innerHTML = header('Installed', '',
    `${updates.length ? `<button class="btn primary" id="upd-all">${ic('up')}Update ${updates.length === 1 ? '1 mod' : 'all ' + updates.length}</button>` : ''}
     <button class="btn" id="btn-local">${ic('file')}Install from file</button>
     <button class="btn icon" id="btn-more" title="More">${ic('more')}</button>`) +
    (p.mods.length ? `<div class="bar">${searchBox('inst-q', 'Filter installed mods', S.installedFilter)}
      <div class="side-filter" role="group" aria-label="Who needs it">${['everyone', 'host', 'client'].map(k => { const n = p.mods.filter(m => m.source !== 'tool' && !m.isDependency && m.side === k).length; return `<button data-sf="${k}" class="side s-${k} ${S.sideFilter === k ? 'on' : ''}" title="${esc(SIDES[k].long)}. Click to show only these.">${esc(SIDES[k].label)} <b>${n}</b></button>`; }).join('')}</div>
      <div class="grow"></div>
      <div class="summary"><div><b>${mods.length}</b><span>mods</span></div><div><b>${deps.length}</b><span>libraries</span></div><div class="${updates.length ? 'warn' : ''}"><b>${updates.length}</b><span>outdated</span></div><div><b>${p.mods.filter(m => !m.enabled).length}</b><span>disabled</span></div></div></div>` : '') +
    `<div class="body" id="inst-body"></div>`;
  $('#btn-local').onclick = async () => { const r = await busy('Installing from file…', () => api('mods:importLocal')); if (r) { toast(`Installed ${short(r)}`, 'ok'); VIEWS.installed(); } };
  $('#btn-more').onclick = e => menu(e.currentTarget, [
    { label: 'Export modlist', icon: 'doc', run: () => exportModlistDialog(p.name) },
    { label: 'History and rollback', icon: 'history', run: () => go('history') },
    { label: 'Compare with another list', icon: 'compare', run: () => { S.compareRef = null; go('compare'); } },
    { label: 'Open modpack folder', icon: 'folder', run: () => api('profiles:openFolder', p.name) },
  ]);
  if ($('#upd-all')) $('#upd-all').onclick = () => whatsNewDialog(updates.map(m => ({ full_name: m.full_name, from: m.version, to: m.update })));
  if ($('#inst-q')) $('#inst-q').oninput = e => { S.installedFilter = e.target.value; drawInstalled(); };
  $$('[data-sf]').forEach(b => b.onclick = () => { S.sideFilter = S.sideFilter === b.dataset.sf ? '' : b.dataset.sf; $$('[data-sf]').forEach(x => x.classList.toggle('on', x.dataset.sf === S.sideFilter)); drawInstalled(); });
  drawInstalled();
};

function modRow(m) {
  return `<div class="row ${m.enabled ? '' : 'off'} ${S.selected === m.full_name ? 'selected' : ''}" data-full="${esc(m.full_name)}" tabindex="0">
    ${m.source === 'custom' && !m.icon ? `<div class="thumb ph cu-ph">${ic('wrench')}</div>` : img(m.icon)}
    <div class="r-main">
      <div class="r-name"><strong>${esc(short(m.full_name))}</strong><em>${esc(owner(m.full_name))}</em>
        ${m.deprecated ? '<span class="pill bad">Deprecated</span>' : ''}${m.source === 'nexus' ? '<span class="pill">Nexus</span>' : m.source === 'local' ? '<span class="pill">Local file</span>' : m.source === 'custom' ? `<span class="pill custom" title="${m.basedOn ? 'Based on ' + esc(m.basedOn.id) + ' ' + esc(m.basedOn.version) : 'Custom mod'}">Custom</span>` : ''}${!m.enabled ? '<span class="pill">Disabled</span>' : ''}${m.isDependency ? '' : sideChip(m.side, m.sideWhy)}</div>
      <div class="r-desc">${esc(m.description || '')}</div>
      ${m.note ? `<div class="r-note" title="Your note">${ic('edit')}<span data-notr>${esc(m.note)}</span></div>` : ''}
    </div>
    <div class="r-ver">${m.update ? `<button class="upd" data-upd="${esc(m.full_name)}" title="Update to ${esc(m.update)}">${ic('up')}${esc(m.update)}</button><div class="faint">${esc(m.version)} installed</div>` : m.pinned ? `<span class="pinned" title="${m.pinnedUpdate ? `${esc(m.pinnedUpdate)} is available, but you chose to keep this version` : 'You chose to keep this version'}">${ic('lock')}${esc(m.version)}</span><div class="faint">${m.pinnedUpdate ? `${esc(m.pinnedUpdate)} skipped` : 'Kept at this version'}</div>` : esc(m.version)}</div>
    <input type="checkbox" class="toggle" data-tog="${esc(m.full_name)}" ${m.enabled ? 'checked' : ''} title="${m.enabled ? 'Disable' : 'Enable'}" aria-label="Enabled">
    <button class="btn sm icon quiet r-menu" data-menu="${esc(m.full_name)}" title="More">${ic('more')}</button>
  </div>`;
}

function drawInstalled() {
  const body = $('#inst-body');
  if (!body) return;
  if (!S.profile.mods.length) {
    body.innerHTML = emptyState('Nothing installed yet', `${esc(S.profile.name)} is empty. Find mods on Thunderstore, or import a modpack code from a friend.`,
      `<button class="btn primary" id="e-browse">${ic('compass')}Browse mods</button> <button class="btn" id="e-code">${ic('download')}Import code</button>`);
    $('#e-browse').onclick = () => go('online'); $('#e-code').onclick = importCodeDialog;
    return;
  }
  const q = S.installedFilter.toLowerCase();
  const match = m => (!q || m.full_name.toLowerCase().includes(q) || (m.description || '').toLowerCase().includes(q) || (m.note || '').toLowerCase().includes(q)) && (!S.sideFilter || (m.side === S.sideFilter && !m.isDependency));
  const sorter = (a, b) => (!!b.update - !!a.update) || short(a.full_name).localeCompare(short(b.full_name));
  const mods = S.profile.mods.filter(m => !m.isDependency && m.source !== 'tool' && match(m)).sort(sorter);
  const deps = S.profile.mods.filter(m => m.isDependency && m.source !== 'tool' && match(m)).sort(sorter);
  const pend = S.profile.pendingCustom || [];
  body.innerHTML = (pend.length ? `<div class="callout warn">${ic('warn')}<div><b>${pend.length === 1 ? 'One custom mod is' : pend.length + ' custom mods are'} missing</b><span>${pend.map(c => esc(short(c.id)) + (c.version ? ' ' + esc(c.version) : '')).join(', ')}. Get the ${pend.length === 1 ? 'file' : 'files'} from whoever shared this modpack and add ${pend.length === 1 ? 'it' : 'them'} under Custom mods.</span></div><button class="btn sm" id="go-custom">Add custom mods</button></div>` : '') +
    (mods.length ? `<div class="group-h">Mods <span>${mods.length}</span></div><div class="manifest">${mods.map(modRow).join('')}</div>` : '') +
    (deps.length ? `<div class="group-h">Libraries <span>${deps.length}, installed automatically because other mods need them</span></div><div class="manifest">${deps.map(modRow).join('')}</div>` : '') +
    (!mods.length && !deps.length ? `<p class="muted">No installed mod matches “${esc(S.installedFilter)}”.</p>` : '');
  if ($('#go-custom')) $('#go-custom').onclick = () => go('custom');
  $$('.row', body).forEach(r => {
    r.onclick = e => { if (e.target.closest('button,input')) return; openDetail(r.dataset.full); };
    r.onkeydown = e => { if (e.key === 'Enter') openDetail(r.dataset.full); };
  });
  $$('[data-tog]', body).forEach(cb => cb.onchange = async () => { await api('mods:toggle', cb.dataset.tog, cb.checked); await refreshProfile(); drawInstalled(); });
  $$('[data-upd]', body).forEach(b => b.onclick = () => { const m = S.profile.mods.find(x => x.full_name === b.dataset.upd); whatsNewDialog([{ full_name: m.full_name, from: m.version, to: m.update }]); });
  $$('[data-menu]', body).forEach(b => b.onclick = () => {
    const m = S.profile.mods.find(x => x.full_name === b.dataset.menu);
    menu(b, [
      { label: 'Details', icon: 'info', run: () => openDetail(m.full_name) },
      ...(m.update ? [{ label: `Update to ${m.update}`, icon: 'up', run: () => whatsNewDialog([{ full_name: m.full_name, from: m.version, to: m.update }]) }] : []),
      ...(m.url ? [{ label: 'Open mod page', icon: 'external', run: () => api('app:openExternal', m.url) }] : []),
      { label: m.pinned ? 'Allow updates again' : 'Don’t update this mod', icon: 'lock', run: () => setPin(m, !m.pinned) },
      { label: m.note ? 'Edit note' : 'Add a note', icon: 'edit', run: () => noteDialog(m) },
      { label: 'Export for editing', icon: 'kit', run: () => exportForEdit(m.full_name) },
      { label: 'Edit config', icon: 'sliders', run: () => { S.cfg.file = null; S.cfg.hint = owner(m.full_name) + '.' + m.full_name.split('-').slice(1).join('-'); go('config'); } },
      'sep',
      { label: 'Uninstall', icon: 'trash', danger: true, run: () => uninstall(m.full_name) },
    ]);
  });
}

async function uninstall(full) {
  const dependents = S.profile.mods.filter(m => m.full_name !== full && (m.deps || []).some(d => d.startsWith(full + '-')));
  const r = await modal({ title: `Uninstall ${short(full)}?`, body:
    `${dependents.length ? `<p><b>${dependents.map(d => esc(short(d.full_name))).join(', ')}</b> ${dependents.length === 1 ? 'needs' : 'need'} this mod and may stop working.</p>` : ''}
     <p><label class="check"><input type="checkbox" id="rm-deps" checked> Also remove libraries that nothing else uses</label></p>
     <p class="faint">Its config files are kept, so your settings come back if you reinstall.</p>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Uninstall', danger: true, value: bg => ({ withUnusedDeps: $('#rm-deps', bg).checked }) }] });
  if (!r) return;
  await api('mods:uninstall', full, r);
  toast(`Uninstalled ${short(full)}`, 'ok');
  closeDrawer();
  if (S.view === 'installed') VIEWS.installed(); else { await refreshProfile(); if (S.view === 'online') drawOnline(); }
}

// ================= BROWSE (Thunderstore) =================
VIEWS.online = async () => {
  const o = S.online;
  const lock = S.profile.versionLock && S.profile.targetVersion;
  $('#main').innerHTML = header('Browse', S.catalog ? `${num(S.catalog.count)} mods on Thunderstore, updated ${ago(S.catalog.fetchedAt)}.` : 'Loading Thunderstore…',
    `${lock ? `<span class="lock-note" title="Mod versions are picked from before the game update that followed ${esc(S.profile.targetVersion)}">${ic('lock')}Versions for ${esc(S.profile.targetVersion)}</span>` : ''}
     <button class="btn icon" id="cat-refresh" title="Refresh catalog">${ic('refresh')}</button>`) +
    `<div class="bar">${searchBox('on-q', 'Search mods, authors and descriptions', o.query)}
      <select id="on-sort" aria-label="Sort">${[['downloads', 'Most downloaded'], ['rating', 'Top rated'], ['updated', 'Recently updated'], ['created', 'Newest'], ['name', 'Name']].map(([v, l]) => `<option value="${v}" ${o.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select id="on-cat" aria-label="Category"><option value="">All categories</option>${S.categories.map(c => `<option ${o.category === c.name ? 'selected' : ''} value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" id="on-dep" ${o.deprecated ? 'checked' : ''}> Show deprecated</label>
      <div class="grow"></div>
      <div class="seg" role="group" aria-label="Layout"><button data-bv="grid" class="${S.settings.browseView !== 'list' ? 'on' : ''}" title="Grid">${ic('grid')}</button><button data-bv="list" class="${S.settings.browseView === 'list' ? 'on' : ''}" title="List">${ic('rows')}</button></div>
    </div>
    <div class="body" id="on-body"><div class="boot">Loading…</div></div>`;
  let t;
  $('#on-q').oninput = e => { clearTimeout(t); t = setTimeout(() => { o.query = e.target.value; o.page = 0; drawOnline(); }, 160); };
  $('#on-sort').onchange = e => { o.sort = e.target.value; o.page = 0; drawOnline(); };
  $('#on-cat').onchange = e => { o.category = e.target.value; o.page = 0; drawOnline(); };
  $('#on-dep').onchange = e => { o.deprecated = e.target.checked; o.page = 0; drawOnline(); };
  $$('[data-bv]').forEach(b => b.onclick = async () => { await setSetting({ browseView: b.dataset.bv }); $$('[data-bv]').forEach(x => x.classList.toggle('on', x === b)); drawOnline(); });
  $('#cat-refresh').onclick = async () => { await busy('Refreshing catalog…', () => loadCatalog(true)); VIEWS.online(); };
  if (!S.catalog) { await loadCatalog(); if (S.catalog) return VIEWS.online(); }
  drawOnline();
};

async function drawOnline() {
  const o = S.online, body = $('#on-body');
  if (!body) return;
  const res = await api('catalog:search', { query: o.query, sort: o.sort, category: o.category, page: o.page, pageSize: 48, deprecated: o.deprecated });
  const inst = new Map(S.profile.mods.map(m => [m.full_name, m]));
  if (!res.items.length) { body.innerHTML = emptyState('No matches', 'Try fewer words, another category, or include deprecated mods.'); return; }
  const state = m => { const h = inst.get(m.full_name); const target = m.lockedVersion || m.latest; return { h, target, upd: h && h.version !== target }; };
  const action = (m, cls = 'quick') => { const { h, upd } = state(m); return h && !upd ? '' : `<button class="btn ${upd ? '' : 'primary'} sm ${cls}" data-inst="${esc(m.full_name)}">${ic(upd ? 'up' : 'download')}${upd ? 'Update' : 'Install'}</button>`; };
  if (S.settings.browseView === 'list') {
    body.innerHTML = `<div class="manifest listview">${res.items.map(m => { const { h, target, upd } = state(m); return `
      <div class="row ${S.selected === m.full_name ? 'selected' : ''}" data-full="${esc(m.full_name)}" tabindex="0">${img(m.icon)}
        <div class="r-main"><div class="r-name"><strong>${esc(m.name.replace(/_/g, ' '))}</strong><em>${esc(m.owner)}</em>${m.deprecated ? '<span class="pill bad">Deprecated</span>' : ''}${h ? `<span class="pill ${upd ? 'warn' : ''}">${upd ? 'Update available' : 'Installed'}</span>` : ''}</div><div class="r-desc">${esc(m.description)}</div></div>
        <div class="r-ver">${num(m.downloads)} downloads<div class="faint">${esc(target)}, ${ago(m.date_updated)}</div></div>
        <div style="text-align:right">${action(m, '')}</div></div>`; }).join('')}</div>`;
  } else {
    body.innerHTML = `<div class="tiles">${res.items.map(m => { const { h, upd } = state(m); return `
      <div class="tile ${S.selected === m.full_name ? 'selected' : ''}" data-full="${esc(m.full_name)}" tabindex="0">
        <div class="art">${img(m.icon, '')}
          <div class="flag">${h ? `<span class="pill ${upd ? 'upd' : 'have'}">${upd ? 'Update' : 'Installed'}</span>` : ''}${m.deprecated ? '<span class="pill dep">Deprecated</span>' : ''}${m.pinned && !h ? '<span class="pill">Pinned</span>' : ''}</div>
          ${action(m)}</div>
        <h3 title="${esc(m.name)}">${esc(m.name.replace(/_/g, ' '))}</h3>
        <div class="by">${esc(m.owner)}</div>
        <div class="blurb">${esc(m.description)}</div>
        <div class="facts"><span title="Downloads">${ic('download')}${num(m.downloads)}</span><span title="Rating">${ic('star')}${num(m.rating)}</span><span title="Updated ${ago(m.date_updated)}">${ic('clock')}${agoShort(m.date_updated)}</span></div>
      </div>`; }).join('')}</div>`;
  }
  const pages = Math.ceil(res.total / res.pageSize);
  if (pages > 1) {
    body.insertAdjacentHTML('beforeend', `<div class="pager"><button class="btn sm" id="pg-prev" ${o.page ? '' : 'disabled'}>Previous</button><span>Page ${o.page + 1} of ${pages}</span><button class="btn sm" id="pg-next" ${o.page + 1 < pages ? '' : 'disabled'}>Next</button></div>`);
    $('#pg-prev').onclick = () => { o.page--; drawOnline(); body.scrollTop = 0; };
    $('#pg-next').onclick = () => { o.page++; drawOnline(); body.scrollTop = 0; };
  }
  $$('[data-full]', body).forEach(r => {
    r.onclick = e => { if (e.target.closest('button')) return; openDetail(r.dataset.full); };
    r.onkeydown = e => { if (e.key === 'Enter') openDetail(r.dataset.full); };
  });
  $$('[data-inst]', body).forEach(b => b.onclick = () => installFlow([{ full_name: b.dataset.inst }]));
}

/** Resolve → show plan → install. */
async function installFlow(requests, { silent = false } = {}) {
  if (!S.catalog) await loadCatalog();
  const { plan, missing, lookalikes = [] } = await api('mods:plan', requests);
  if (!plan.length) { toast('Already installed and up to date.', 'ok'); return; }
  if (lookalikes.length) {
    const l = lookalikes[0];
    const pick = await modal({ title: `You already have ${short(l.installed[0])}`, body:
      `<p><b>${esc(short(l.mod))}</b> looks like the same mod as <b>${esc(l.installed.map(short).join(', '))}</b>, which is already in ${esc(S.profile.name)}. BepInEx loads only one copy, so having both usually means one does nothing, or they fight.</p>
       <p class="faint">Replacing turns the old one off. You can switch it back on under Installed.</p>`,
      buttons: [{ label: 'Cancel', value: false, quiet: true }, { label: 'Install both', value: 'both' }, { label: 'Replace it', primary: true, value: 'replace' }] });
    if (!pick) return;
    if (pick === 'replace') for (const x of lookalikes) for (const old of x.installed) await api('mods:toggle', old, false);
  }
  if (!silent && (plan.length > 1 || missing.length)) {
    const total = plan.reduce((a, p) => a + (p.size || 0), 0);
    const main = plan.filter(p => !p.isDependency), deps = plan.filter(p => p.isDependency);
    const ok = await modal({ title: `Install ${main.length === 1 ? short(main[0].full_name) : plural(main.length, 'mod')}?`, body:
      `<p>${deps.length ? `${deps.length === 1 ? 'One library is' : deps.length + ' libraries are'} needed too. ` : ''}This adds ${bytes(total)} to <b>${esc(S.profile.name)}</b>.</p>
       <div class="plan">${[...main, ...deps].map(p => `<div class="${p.isDependency ? 'dep' : ''}">${img(p.icon, '')}<span>${esc(short(p.full_name))}</span>${p.isDependency ? `<small>for ${esc(short(p.requiredBy))}</small>` : ''}<span class="v">${esc(p.version)}</span></div>`).join('')}</div>
       ${missing.length ? `<p style="color:var(--warn)">Not on Thunderstore, so skipped: ${missing.map(m => esc(m.full_name)).join(', ')}</p>` : ''}`,
      buttons: [{ label: 'Cancel', value: false, quiet: true }, { label: plan.length > 1 ? `Install ${plan.length} packages` : 'Install', primary: true, value: true }] });
    if (!ok) return;
  }
  await busy(`Installing ${plan.length === 1 ? short(plan[0].full_name) : plan.length + ' packages'}…`, () => api('mods:install', requests));
  const names = plan.filter(p => !p.isDependency).map(p => short(p.full_name));
  toast(`Installed ${(names.length ? names : plan.map(p => short(p.full_name))).join(', ')}`, 'ok');
  await refreshProfile();
  if (S.view === 'online') drawOnline(); else if (S.view === 'installed') drawInstalled();
  if (S.selected) openDetail(S.selected);
  refreshCompatBadge();
}

// ================= Detail pane =================
function closeDrawer() { $('#drawer').classList.add('hidden'); S.selected = null; $$('.selected').forEach(m => m.classList.remove('selected')); }
async function openDetail(full) {
  S.selected = full;
  $$('[data-full]').forEach(m => m.classList.toggle('selected', m.dataset.full === full));
  const dr = $('#drawer');
  const inst = S.profile.mods.find(m => m.full_name === full);
  let d = null;
  try { d = await api('catalog:details', full); } catch { /* local or nexus */ }
  if (S.selected !== full) return;
  dr.classList.remove('hidden');
  const instNames = new Map(S.profile.mods.map(m => [m.full_name, m]));
  const vSel = inst ? inst.version : d && d.lockedVersion;
  const deps = d ? d.versions[0].deps : (inst && inst.deps) || [];
  let status = '';
  if (inst && inst.pinned) status = `<div class="d-status">${ic('lock')}<span>You’re keeping version ${esc(inst.version)}${inst.pinnedUpdate ? `. ${esc(inst.pinnedUpdate)} is available, but Quota won’t update it until you allow updates again` : ''}.</span></div>`;
  else if (inst && inst.update) status = `<div class="d-status upd">${ic('up')}<span>Version ${esc(inst.update)} is available. You have ${esc(inst.version)}.</span></div>`;
  else if (inst) status = `<div class="d-status ok">${ic('check')}<span>Installed${inst.enabled ? '' : ' but disabled'}, version ${esc(inst.version)}.</span></div>`;
  else if (d && d.lockedVersion !== d.latest) status = `<div class="d-status">${ic('lock')}<span>${esc(d.lockedVersion)} is the newest release for game ${esc(S.profile.targetVersion)}. The latest is ${esc(d.latest)}.</span></div>`;
  dr.innerHTML = `
    <div class="d-hero">${img((d && d.icon) || (inst && inst.icon), '')}
      <div style="min-width:0"><h2>${esc(short(full))}</h2><div class="by">by ${esc(owner(full))}</div>
        <div class="cats">${d ? d.categories.map(c => `<span class="pill">${esc(c)}</span>`).join('') : ''}${d && d.deprecated ? '<span class="pill bad">Deprecated</span>' : ''}</div></div>
      <button class="btn sm icon quiet d-close" id="dr-x" title="Close">${ic('x')}</button></div>
    <div class="d-act">
      ${d ? `<select id="dr-ver" aria-label="Version">${d.versions.map(v => `<option value="${esc(v.v)}" ${vSel === v.v ? 'selected' : ''}>${esc(v.v)} (${new Date(v.date).toLocaleDateString(LOC(), { month: 'short', year: 'numeric' })})</option>`).join('')}</select>
        <button class="btn primary" id="dr-install">${inst ? 'Switch version' : `${ic('download')}Install`}</button>` : ''}
      ${inst ? `<button class="btn icon" id="dr-kit" title="Export for editing">${ic('kit')}</button><button class="btn icon danger" id="dr-remove" title="Uninstall">${ic('trash')}</button>` : ''}
      ${d && d.url ? `<button class="btn icon" id="dr-web" title="Open on Thunderstore">${ic('external')}</button>` : ''}
    </div>
    <div class="d-body">
      ${status}
      ${(inst || d) && ((inst && inst.side) || (d && d.side)) !== 'unknown' ? `<div class="d-side">${sideChip((inst && inst.side) || d.side)}<span>${esc((inst && inst.sideWhy) || d.sideWhy)}</span></div>` : ''}
      ${inst ? `<div class="d-mine">
        <label class="field"><span>Your note</span><textarea id="dr-note" rows="2" placeholder="Why it’s here, which version works, anything to remember" data-notr>${esc(inst.note || '')}</textarea></label>
        <label class="check"><input type="checkbox" id="dr-pin" ${inst.pinned ? 'checked' : ''}> Don’t update this mod, keep version ${esc(inst.version)}</label>
      </div>` : ''}
      ${d ? `<div class="facts-grid"><div><b>${num(d.downloads)}</b><span>downloads</span></div><div><b>${num(d.rating)}</b><span>rating</span></div><div><b>${bytes(d.size)}</b><span>size</span></div></div>` : ''}
      ${deps.length ? `<div class="d-sec">Needs</div><ul class="deps">${deps.map(dep => { const n = dep.split('-').slice(0, -1).join('-'); const have = instNames.get(n); return `<li class="${have ? 'have' : 'miss'}">${ic(have ? 'check' : 'download')}<span>${esc(short(n))}</span><small>${have ? esc(have.version) : esc(dep.split('-').pop()) + ' or newer'}</small></li>`; }).join('')}</ul>` : ''}
      <div class="tabs"><button class="on" data-tab="readme">Readme</button><button data-tab="changelog">Changelog</button><button data-tab="versions">Versions</button></div>
      <div id="dr-tab" class="md"><span class="faint">Loading…</span></div>
    </div>`;
  $('#dr-x').onclick = closeDrawer;
  if ($('#dr-install')) $('#dr-install').onclick = () => installFlow([{ full_name: full, version: $('#dr-ver').value }]);
  if ($('#dr-remove')) $('#dr-remove').onclick = () => uninstall(full);
  if ($('#dr-kit')) $('#dr-kit').onclick = () => exportForEdit(full);
  if ($('#dr-web')) $('#dr-web').onclick = () => api('app:openExternal', d.url);
  if ($('#dr-note')) $('#dr-note').onchange = async e => { await api('mods:setMeta', full, { note: e.target.value }); await refreshProfile(); if (S.view === 'installed') drawInstalled(); toast('Note saved', 'ok'); };
  if ($('#dr-pin')) $('#dr-pin').onchange = e => setPin(inst, e.target.checked, true);
  const tab = async name => {
    $$('.tabs button', dr).forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    const box = $('#dr-tab');
    if (!d) { box.innerHTML = `<p>${esc((inst && inst.description) || 'This mod didn’t come from Thunderstore, so there’s no page to show.')}</p>`; return; }
    if (name === 'versions') { box.innerHTML = `<table class="vt"><tr><th>Version</th><th>Released</th><th>Downloads</th></tr>${d.versions.map(v => `<tr><td>${esc(v.v)}${inst && inst.version === v.v ? ' <span class="pill">installed</span>' : ''}</td><td>${date(v.date)}</td><td>${num(v.dl)}</td></tr>`).join('')}</table>`; return; }
    box.innerHTML = '<span class="faint">Loading…</span>';
    const md = await api(name === 'readme' ? 'catalog:readme' : 'catalog:changelog', full, d.latest);
    if (S.selected === full) box.innerHTML = md ? markdown(md) : `<p class="faint">This mod has no ${name}.</p>`;
  };
  $$('.tabs button', dr).forEach(b => b.onclick = () => tab(b.dataset.tab));
  tab('readme');
}

/** Small safe markdown renderer (escapes first). */
function markdown(src) {
  const blocks = [];
  let s = esc(src).replace(/```[\w-]*\n([\s\S]*?)```/g, (_, c) => { blocks.push(`<pre><code>${c}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  s = s.replace(/^#{4,6} (.*)$/gm, '<h4>$1</h4>').replace(/^### (.*)$/gm, '<h3>$1</h3>').replace(/^## (.*)$/gm, '<h2>$1</h2>').replace(/^# (.*)$/gm, '<h1>$1</h1>')
    .replace(/!\[([^\]]*)\]\((https:[^)\s]+)\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>').replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul>$1</ul>')
    .replace(/\n*(<\/?(?:h\d|ul|li|pre)[^>]*>)\n*/g, '$1').replace(/\n{2,}/g, '<br><br>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
}

// ================= NEXUS =================
VIEWS.nexus = async () => {
  const key = S.settings.nexusApiKey;
  if (!key) {
    $('#main').innerHTML = header('Nexus Mods', '') + `<div class="body">${emptyState('Connect your Nexus account',
      'Nexus Mods hosts texture, audio and model replacers. To browse it here, paste your personal API key from nexusmods.com → Site preferences → API keys into Settings.<br><br>Premium accounts download straight into your modpack. Free accounts click “Mod manager download” on the website and Quota picks it up.',
      `<button class="btn primary" id="nx-set">${ic('gear')}Open settings</button> <button class="btn" id="nx-site">${ic('external')}Get an API key</button>`)}</div>`;
    $('#nx-set').onclick = () => go('settings');
    $('#nx-site').onclick = () => api('app:openExternal', 'https://www.nexusmods.com/users/myaccount?tab=api');
    return;
  }
  $('#main').innerHTML = header('Nexus Mods', '<span id="nx-user">Connecting…</span>', `<button class="btn" id="nx-site">${ic('external')}nexusmods.com</button>`) +
    `<div class="bar"><div class="seg">${[['trending', 'Trending'], ['latest', 'New'], ['updated', 'Updated']].map(([k, l]) => `<button data-k="${k}" class="${S.nexusKind === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
     <div class="body" id="nx-body"><div class="boot">Loading…</div></div>`;
  $('#nx-site').onclick = () => api('app:openExternal', 'https://www.nexusmods.com/lethalcompany');
  $$('[data-k]').forEach(c => c.onclick = () => { S.nexusKind = c.dataset.k; VIEWS.nexus(); });
  try {
    const u = await api('nexus:validate');
    $('#nx-user').innerHTML = `Signed in as <b>${esc(u.name)}</b>. ${u.premium ? 'Premium downloads go straight into your modpack.' : 'With a free account, downloads open on the website first.'}`;
    const mods = await api('nexus:list', S.nexusKind);
    const installed = new Set(S.profile.mods.filter(m => m.nexus).map(m => m.nexus.modId));
    $('#nx-body').innerHTML = `<div class="tiles">${mods.filter(m => !m.nsfw || S.settings.showNsfw).map(m => `
      <div class="tile" data-nx-open="${esc(m.url)}" tabindex="0">
        <div class="art" style="aspect-ratio:16/10">${m.picture ? img(m.picture, '') : `<div style="height:100%;display:grid;place-items:center;color:var(--ink-3)">${ic('hex')}</div>`}
          <div class="flag">${installed.has(m.id) ? '<span class="pill have">Installed</span>' : ''}</div>
          ${installed.has(m.id) ? '' : `<button class="btn primary sm quick" data-nx="${m.id}">${ic('download')}Install</button>`}</div>
        <h3>${esc(m.name)}</h3><div class="by">${esc(m.author)}, version ${esc(m.version)}</div>
        <div class="blurb">${esc(m.summary)}</div>
        <div class="facts"><span title="Endorsements">${ic('heart')}${num(m.endorsements)}</span><span title="Downloads">${ic('download')}${num(m.downloads)}</span>${m.updated ? `<span title="Updated ${ago(m.updated * 1000)}">${ic('clock')}${agoShort(m.updated * 1000)}</span>` : ''}</div>
      </div>`).join('')}</div>`;
    $$('[data-nx-open]').forEach(t => t.onclick = e => { if (!e.target.closest('button')) api('app:openExternal', t.dataset.nxOpen); });
    $$('[data-nx]').forEach(b => b.onclick = () => nexusInstall(+b.dataset.nx));
  } catch (e) {
    $('#nx-body').innerHTML = emptyState('Couldn’t reach Nexus Mods', esc(e.message) + '<br>Check the API key in Settings.');
  }
};
async function nexusInstall(modId, link = {}) {
  const files = await api('nexus:files', modId);
  let fileId = link.fileId;
  if (!fileId) {
    if (files.length > 1) {
      fileId = await modal({ title: 'Choose a file', body: `<div class="plan">${files.map((f, i) => `<div class="pick"><label class="check" style="flex:1"><input type="radio" name="nf" value="${f.id}" ${i ? '' : 'checked'}> <span>${esc(f.name)} <small>${esc(f.version)}, ${esc(f.category.toLowerCase())}</small></span></label><span class="v">${bytes(f.size)}</span></div>`).join('')}</div>`,
        buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Install', primary: true, value: bg => +$('input[name=nf]:checked', bg).value }] });
      if (!fileId) return;
    } else fileId = files[0] && files[0].id;
  }
  const r = await busy('Downloading from Nexus Mods…', () => api('nexus:install', { modId, fileId, key: link.key, expires: link.expires }));
  if (r.needsBrowser) { toast('Nexus opened in your browser. Click “Mod manager download” there and Quota will install it.'); return; }
  toast(`Installed ${short(r.name)}`, 'ok');
  await refreshProfile();
}

// ================= MODPACKS =================
VIEWS.profiles = async () => {
  const list = await api('profiles:list');
  $('#main').innerHTML = header('Modpacks', 'Each modpack is its own set of mods, configs and cover. Share one with your crew as a file or a code, and compare two to see what differs.',
    `<button class="btn" id="pf-compare">${ic('compare')}Compare</button><button class="btn" id="pf-follow" title="Stay in sync with a modpack your crew keeps on Thunderstore or behind a link">${ic('refresh')}Follow a modpack</button><button class="btn" id="pf-code">${ic('download')}Import code</button><button class="btn" id="pf-file">${ic('file')}Import file</button>`) +
    `<div class="body"><div class="packs">${list.map(p => `
      <div class="pack ${p.name === S.profile.name ? 'active' : ''} ${p.cover ? 'has-cover' : ''}">
        ${p.cover ? `<div class="pack-cover" style="background-image:url('${p.cover}')"></div>` : ''}
        <div class="pack-top">
          <div style="min-width:0;flex:1"><h3>${esc(p.name)}</h3>
            <div class="sub"><span>${plural(p.modCount, 'mod')}${p.depCount ? ` and ${plural(p.depCount, 'library')}` : ''}, for ${p.targetVersion ? 'game ' + esc(p.targetVersion) + (p.versionLock ? ' (version-locked)' : '') : 'any game version'}</span><span>Edited ${ago(p.updated)}</span></div></div>
          ${p.icons.length && !p.cover ? `<div class="mosaic">${p.icons.slice(0, 6).map(u => u ? `<img src="${esc(u)}" alt="">` : '<span></span>').join('')}</div>` : ''}
        </div>
        ${p.notes ? `<div class="note">${esc(p.notes)}</div>` : ''}
        ${p.follow ? `<div class="follow-line ${p.follow.available ? 'has-upd' : ''}">${ic(p.follow.available ? 'up' : 'refresh')}<span>${p.follow.available
          ? `<b>${p.follow.available.changes ? plural(p.follow.available.changes, 'change') : 'New settings'}${p.follow.available.configs && p.follow.available.changes ? ` and ${plural(p.follow.available.configs, 'settings file')}` : ''}</b> from ${esc(p.follow.label)}`
          : `Following <b>${esc(p.follow.label)}</b>${p.follow.by ? ` by ${esc(p.follow.by)}` : ''}, checked ${ago(p.follow.checkedAt)}`}</span>${p.follow.available ? `<button class="btn sm primary" data-fupd="${esc(p.name)}">Review</button>` : `<button class="btn sm quiet" data-fchk="${esc(p.name)}">Check now</button>`}</div>` : ''}
        ${p.published ? `<div class="pub-line">${ic('upload')}<span>On Thunderstore as <b>${esc(p.published.team)}/${esc(p.published.name)}</b> ${esc(p.published.version)}</span><button class="btn sm quiet" data-pub-open="${esc(p.published.url)}" title="Open on Thunderstore">${ic('external')}</button></div>` : ''}
        <div class="row-act">
          ${p.name === S.profile.name ? '<span class="pill accent">In use</span>' : `<button class="btn sm primary" data-sel="${esc(p.name)}">Use this modpack</button>`}
          <button class="btn sm" data-share="${esc(p.name)}">${ic('share')}Share</button>
          <button class="btn sm" data-lnk="${esc(p.name)}" title="Desktop shortcut that starts the game with this modpack">${ic('shortcut')}Shortcut</button>
          <button class="btn sm icon quiet push" data-dir="${esc(p.name)}" title="Open modpack folder">${ic('folder')}</button>
          <button class="btn sm icon quiet" data-pm="${esc(p.name)}" title="More">${ic('more')}</button>
        </div>
      </div>`).join('')}
      <button class="pack new" id="pf-new">${ic('plus')}<span style="font:600 20px var(--cond)">New modpack</span><span class="faint" style="font-size:13px">Start empty, with BepInEx ready to go</span></button>
    </div></div>`;
  const withPack = async (name, fn) => { if (name !== S.profile.name) { await api('profiles:select', name); await refreshProfile(); } return fn(); };
  $('#pf-new').onclick = newProfileDialog;
  $('#pf-compare').onclick = () => { S.compareRef = null; go('compare'); };
  $('#pf-follow').onclick = () => followDialog();
  $$('[data-fupd]').forEach(b => b.onclick = () => followReview(b.dataset.fupd));
  $$('[data-fchk]').forEach(b => b.onclick = async () => { const r = await busy('Checking for changes…', () => api('follow:check', b.dataset.fchk, { force: true })); const a = r[0] && r[0].available; if (a) followReview(b.dataset.fchk); else { toast('Already up to date with the crew', 'ok'); VIEWS.profiles(); } refreshFollowBadge(); });
  $$('[data-pub-open]').forEach(b => b.onclick = () => api('app:openExternal', b.dataset.pubOpen));
  $('#pf-code').onclick = importCodeDialog;
  $('#pf-file').onclick = async () => { const prev = await api('pack:pickFile'); if (prev) importPreview(prev); };
  $$('[data-sel]').forEach(b => b.onclick = async () => { await api('profiles:select', b.dataset.sel); await refreshProfile(); refreshCompatBadge(); VIEWS.profiles(); toast(`Now using ${b.dataset.sel}`); });
  $$('[data-share]').forEach(b => b.onclick = () => shareDialog(b.dataset.share, withPack));
  $$('[data-lnk]').forEach(b => b.onclick = () => createShortcut(b.dataset.lnk));
  $$('[data-dir]').forEach(b => b.onclick = () => api('profiles:openFolder', b.dataset.dir));
  $$('[data-pm]').forEach(b => b.onclick = () => {
    const name = b.dataset.pm;
    menu(b, [
      { label: 'Edit details', icon: 'edit', run: () => editProfileDialog(name) },
      { label: 'Set cover image', icon: 'image', run: async () => { if (await api('profiles:setCover', name)) { toast('Cover updated', 'ok'); VIEWS.profiles(); } } },
      ...(list.find(x => x.name === name).cover ? [{ label: 'Remove cover', icon: 'x', run: async () => { await api('profiles:removeCover', name); VIEWS.profiles(); } }] : []),
      'sep',
      { label: 'Publish to Thunderstore', icon: 'upload', run: () => publishDialog(name) },
      ...(list.find(x => x.name === name).published ? [{ label: 'Copy Thunderstore link', icon: 'copy', run: () => { navigator.clipboard.writeText(list.find(x => x.name === name).published.url); toast('Link copied. Friends can paste it into Follow a modpack.', 'ok'); } }] : []),
      ...(list.find(x => x.name === name).follow ? [{ label: 'Check the crew’s modpack now', icon: 'refresh', run: () => $(`[data-fchk="${CSS.escape(name)}"],[data-fupd="${CSS.escape(name)}"]`)?.click() }, { label: 'Stop following', icon: 'x', run: async () => { if (await confirmBox(`Stop following ${list.find(x => x.name === name).follow.label}?`, 'Your modpack stays as it is. Quota just stops checking for the crew’s changes.', 'Stop following')) { await api('follow:stop', name); refreshFollowBadge(); VIEWS.profiles(); } } }] : []),
      'sep',
      { label: 'Save as modpack file', icon: 'upload', run: async () => { const f = await api('pack:exportQuota', name); if (f) toast(`Saved ${f.split(/[\\/]/).pop()}`, 'ok'); } },
      { label: 'Export modlist', icon: 'doc', run: () => exportModlistDialog(name) },
      ...(name !== S.profile.name ? [{ label: `Compare with ${S.profile.name}`, icon: 'compare', run: async () => { S.compareRef = await api('modlist:fromProfile', name); go('compare'); } }] : []),
      { label: 'Export as .r2z (r2modman)', icon: 'upload', run: () => withPack(name, async () => { const f = await api('pack:exportFile'); if (f) toast(`Saved ${f}`, 'ok'); VIEWS.profiles(); }) },
      { label: 'Duplicate', icon: 'copy', run: async () => { const n = await ask('Duplicate modpack', 'Name for the copy', name + ' copy'); if (n) { await busy('Copying…', () => api('profiles:clone', name, n)); VIEWS.profiles(); } } },
      { label: 'Open folder', icon: 'folder', run: () => api('profiles:openFolder', name) },
      'sep',
      { label: 'Delete', icon: 'trash', danger: true, run: async () => { if (await confirmBox(`Delete ${name}?`, 'Its mods and config files will be removed from this computer. Share codes you already sent keep working.', 'Delete modpack', true)) { await api('profiles:delete', name); await refreshProfile(); VIEWS.profiles(); } } },
    ]);
  });
};

async function createShortcut(name) {
  try {
    await api('profiles:shortcut', name);
    toast(`Added “${name}” to your desktop. It starts Lethal Company with this modpack.`, 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

async function shareDialog(name, withPack) {
  const how = await modal({ title: `Share ${name}`, body: `
    <div class="share-opts">
      <button class="share-opt" data-how="file">${ic('file')}<span><b>Modpack file</b><small>One .quotapack file with every mod version, your configs, the cover image and notes. It never expires. Send it on Discord; your friends open it and Quota downloads everything.</small></span></button>
      <button class="share-opt" data-how="code">${ic('share')}<span><b>Share code</b><small>A short code hosted by Thunderstore. It also works in r2modman, but has no cover and expires after a while.</small></span></button>
    </div>`, buttons: [{ label: 'Cancel', value: null, quiet: true }],
    onMount: (bg, close) => bg.querySelectorAll('[data-how]').forEach(b => b.onclick = () => close(b.dataset.how)) });
  if (how === 'file') {
    const prof = (await api('profiles:list')).find(x => x.name === name);
    let opts = {};
    const hasCustom = await api('modlist:fromProfile', name).then(l => l.mods.some(m => m.source === 'custom'));
    if (hasCustom) {
      const b = await modal({ title: 'Include custom mods?', body: `<p>This modpack uses custom mods. You can put their files in the modpack file so friends get everything at once, or leave them out and send the mods separately.</p><p class="faint">Only include mods you’re allowed to share. Edited versions of other people’s mods may need the author’s permission.</p>`,
        buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Leave them out', value: 'no' }, { label: 'Include them', primary: true, value: 'yes' }] });
      if (!b) return;
      opts = { bundleCustom: b === 'yes' };
    }
    const f = await api('pack:exportQuota', name, opts); if (f) toast(`Saved ${f.split(/[\\/]/).pop()}. Send this file to your crew.`, 'ok'); return;
  }
  if (how !== 'code') return;
  await withPack(name, async () => {
    const code = await busy('Uploading modpack…', () => api('pack:shareCode'));
    await modal({ title: `Share code for ${name}`, body: `<p>Your crew pastes this into <b>Import code</b> in Quota, r2modman or the Thunderstore Mod Manager.</p><div class="code">${esc(code)}</div><p class="faint">Configs are included. Thunderstore deletes codes after a while, so make a new one if it stops working.</p>`,
      buttons: [{ label: 'Close', value: null, quiet: true }, { label: 'Copy code', primary: true, value: () => { navigator.clipboard.writeText(code); toast('Code copied', 'ok'); } }] });
  });
  if (S.view === 'profiles') VIEWS.profiles();
}

async function importPreview(prev) {
  const ts = prev.mods.filter(m => (m.source || 'thunderstore') === 'thunderstore');
  const manual = prev.mods.filter(m => !['thunderstore', 'custom'].includes(m.source || 'thunderstore'));
  const customs = prev.mods.filter(m => m.source === 'custom');
  const customMissing = customs.filter(m => !m.inLibrary && !m.bundledHere);
  const unknown = ts.filter(m => !m.known);
  const r = await modal({ title: 'Import modpack', wide: true, body: `
    ${prev.cover ? `<div class="imp-cover" style="background-image:url('${prev.cover}')"></div>` : ''}
    <label class="field"><span>Save as</span><input type="text" id="ip-name" value="${esc(prev.name)}"></label>
    <p>${plural(ts.length, 'package')} will be downloaded from Thunderstore${prev.targetVersion ? `, made for game ${esc(prev.targetVersion)}` : ''}${prev.configs ? `, with ${plural(prev.configs, 'config file')}` : ''}.${prev.notes ? `<br><span class="faint">${esc(prev.notes)}</span>` : ''}</p>
    <div class="plan">${prev.mods.map(m => `<div>${img(m.icon, '')}<span>${esc(short(m.id))}</span>${m.enabled === false ? '<small>disabled</small>' : ''}${m.library ? '<small>library</small>' : ''}${m.source === 'custom' ? `<span class="pill custom">Custom</span>${m.bundledHere ? '<small>included in file</small>' : m.inLibrary ? `<small>${m.mismatch ? '<span style="color:var(--warn)">different build on this computer</span>' : 'already on this computer'}</small>` : '<small style="color:var(--warn)">add under Custom mods</small>'}` : (m.source || 'thunderstore') !== 'thunderstore' ? `<small style="color:var(--warn)">${esc(m.source)}, add by hand</small>` : !m.known ? '<small style="color:var(--warn)">not on Thunderstore</small>' : ''}<span class="v">${esc(m.version)}</span></div>`).join('')}</div>
    ${customMissing.length ? `<p style="color:var(--warn)">${customMissing.length === 1 ? 'One custom mod isn’t' : customMissing.length + ' custom mods aren’t'} on this computer. The modpack is still imported; add ${customMissing.length === 1 ? 'it' : 'them'} under Custom mods afterwards and Quota installs ${customMissing.length === 1 ? 'it' : 'them'} automatically.</p>` : ''}
    ${manual.length || unknown.length ? `<p style="color:var(--warn)">${manual.length + unknown.length === 1 ? 'One mod needs' : (manual.length + unknown.length) + ' mods need'} to be added by hand afterwards.</p>` : ''}`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: `Import and download ${ts.length - unknown.length}`, primary: true, value: bg => $('#ip-name', bg).value.trim() }] });
  if (r === null || r === undefined) return;
  const res = await busy('Importing modpack…', () => api('pack:importPath', prev.file, r));
  toast(`Imported ${res.name}${res.pendingCustom.length ? `. ${plural(res.pendingCustom.length, 'custom mod')} still needed` : ''}`, res.pendingCustom.length ? 'info' : 'ok');
  refreshCustomBadge();
  if (res.manual.length) {
    await modal({ title: 'A few mods need you', body: `<p>These came from outside Thunderstore, so Quota can’t download them automatically:</p><div class="plan">${res.manual.map(m => `<div><span>${esc(short(m.id))}</span><span class="v">${m.nexus && m.nexus.url ? `<a href="${esc(m.nexus.url)}" target="_blank">Open on Nexus</a>` : esc(m.source)}</span></div>`).join('')}</div>` });
  }
  await refreshProfile(); refreshCompatBadge(); go('installed');
}

const versionOptions = sel => `<option value="">Any version</option>` + [...S.versions].reverse().map(v => `<option value="${esc(v.id)}" ${sel === v.id ? 'selected' : ''}>${esc(v.id)}, ${esc(v.name)}</option>`).join('');

async function newProfileDialog() {
  const r = await modal({ title: 'New modpack', body: `
    <label class="field"><span>Name</span><input type="text" id="np-name" placeholder="Friday night crew"></label>
    <label class="field"><span>Game version</span><select id="np-ver">${versionOptions((S.detect && S.detect.installedVersion) || '')}</select><small>Quota warns you before launch if your game doesn’t match.</small></label>
    <p><label class="check"><input type="checkbox" id="np-lock"> Only install mod versions made for this game version</label></p>
    <p><label class="check"><input type="checkbox" id="np-bep" checked> Install BepInEx now (every mod needs it)</label></p>
    <p><label class="check"><input type="checkbox" id="np-lnk"> Add a desktop shortcut that starts the game with this modpack</label></p>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Create modpack', primary: true, value: bg => ({ name: $('#np-name', bg).value.trim(), ver: $('#np-ver', bg).value, lock: $('#np-lock', bg).checked, bep: $('#np-bep', bg).checked, lnk: $('#np-lnk', bg).checked }) }] });
  if (!r) return;
  if (!r.name) { toast('Give the modpack a name.', 'err'); return; }
  try { await api('profiles:create', r.name, r.ver); } catch (e) { toast(e.message, 'err'); return; }
  if (r.lock) await api('profiles:update', r.name, { versionLock: true });
  await refreshProfile();
  if (r.bep) await installFlow([{ full_name: 'BepInEx-BepInExPack' }], { silent: true }).catch(() => {});
  if (r.lnk) await createShortcut(r.name);
  toast(`Created ${r.name}`, 'ok');
  if (S.view === 'profiles') VIEWS.profiles(); else go('installed');
}

async function editProfileDialog(name) {
  if (name !== S.profile.name) { await api('profiles:select', name); await refreshProfile(); }
  const p = S.profile;
  const cover = ((await api('profiles:list')).find(x => x.name === p.name) || {}).cover;
  const r = await modal({ title: 'Edit modpack', body: `
    <div class="ep-cover">${cover ? `<div class="imp-cover" style="background-image:url('${cover}')"></div>` : '<div class="imp-cover empty">No cover image</div>'}<button class="btn sm" id="ep-cov">${ic('image')}${cover ? 'Change cover' : 'Add cover'}</button></div>
    <label class="field"><span>Name</span><input type="text" id="ep-name" value="${esc(p.name)}"></label>
    <label class="field"><span>Game version</span><select id="ep-ver">${versionOptions(p.targetVersion)}</select></label>
    <p><label class="check"><input type="checkbox" id="ep-lock" ${p.versionLock ? 'checked' : ''}> Only install mod versions made for this game version</label></p>
    <label class="field"><span>Notes</span><textarea id="ep-notes" rows="3" placeholder="Who it’s for, server rules, anything worth remembering">${esc(p.notes || '')}</textarea></label>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Save', primary: true, value: bg => ({ name: $('#ep-name', bg).value.trim(), targetVersion: $('#ep-ver', bg).value, versionLock: $('#ep-lock', bg).checked, notes: $('#ep-notes', bg).value }) }],
    onMount: bg => { $('#ep-cov', bg).onclick = async () => { const url = await api('profiles:setCover', p.name); if (url) bg.querySelector('.imp-cover').outerHTML = `<div class="imp-cover" style="background-image:url('${url}')"></div>`; }; } });
  if (!r) return;
  await api('profiles:update', p.name, { targetVersion: r.targetVersion, versionLock: r.versionLock, notes: r.notes });
  if (r.name && r.name !== p.name) await api('profiles:rename', p.name, r.name);
  await refreshProfile();
  if (S.view === 'profiles') VIEWS.profiles();
}

async function importCodeDialog() {
  const code = await ask('Import a modpack', 'Modpack code', '', 'Codes from Quota, r2modman and the Thunderstore Mod Manager all work.');
  if (!code) return;
  if (!S.catalog) await loadCatalog();
  const prev = await busy('Looking up code…', () => api('pack:previewCode', code));
  const r = await modal({ title: `Import ${prev.profileName}?`, body: `
    <label class="field"><span>Save as</span><input type="text" id="ic-name" value="${esc(prev.profileName)}"></label>
    <p>${plural(prev.mods.length, 'mod')}${prev.meta.targetVersion ? `, made for game ${esc(prev.meta.targetVersion)}` : ''}.</p>
    <div class="plan">${prev.mods.map(m => `<div><span>${esc(short(m.full_name))}</span>${m.enabled ? '' : '<small>disabled</small>'}<span class="v">${esc(m.version)}</span></div>`).join('')}</div>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Import and use', primary: true, value: bg => $('#ic-name', bg).value.trim() }] });
  if (!r) return;
  const n = await busy('Importing modpack…', () => api('pack:importCode', code, r));
  toast(`Imported ${n}`, 'ok');
  await refreshProfile();
  go('installed');
}

// ================= MODLIST EXPORT =================
async function exportModlistDialog(name) {
  const formats = [
    ['md', 'Markdown table', 'Readable on Discord, GitHub and in most notes apps.'],
    ['csv', 'Spreadsheet (CSV)', 'Opens in Excel or Google Sheets, with every column.'],
    ['txt', 'Plain text', 'A simple aligned list for pasting anywhere.'],
    ['json', 'JSON', 'Complete data. Best for comparing later.'],
  ];
  const r = await modal({ title: `Export the ${name} modlist`, body: `
    <p>Lists every mod with its name, author, version, latest version, enabled state, source and link.</p>
    <div class="plan">${formats.map(([v, l, d], i) => `<div class="pick"><label class="check" style="flex:1;align-items:flex-start"><input type="radio" name="fmt" value="${v}" ${i ? '' : 'checked'} style="margin-top:3px"><span><span style="color:var(--ink);font-weight:500">${l}</span><br><small>${d}</small></span></label></div>`).join('')}</div>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Copy to clipboard', value: bg => ({ fmt: $('input[name=fmt]:checked', bg).value, copy: true }) }, { label: 'Save file', primary: true, value: bg => ({ fmt: $('input[name=fmt]:checked', bg).value }) }] });
  if (!r) return;
  if (r.copy) { navigator.clipboard.writeText(await api('modlist:copy', name, r.fmt)); toast('Modlist copied', 'ok'); return; }
  const f = await api('modlist:export', name, r.fmt);
  if (f) toast(`Saved ${f.split(/[\\/]/).pop()}`, 'ok');
}

// ================= COMPARE =================
const KIND = {
  add: { icon: 'plus', label: 'Missing here', verb: c => `Install ${c.to || 'latest'}` },
  remove: { icon: 'minus', label: 'Only in this modpack', verb: () => 'Remove' },
  version: { icon: 'compare', label: 'Different version', verb: c => `${c.direction === 'up' ? 'Update' : 'Downgrade'} ${c.from} → ${c.to}` },
  state: { icon: 'power', label: 'Enabled differently', verb: c => (c.to ? 'Enable' : 'Disable') },
};
VIEWS.compare = async () => {
  const packs = (await api('profiles:list')).filter(p => p.name !== S.profile.name);
  const ref = S.compareRef;
  $('#main').innerHTML = header('Compare', `See how <b>${esc(S.profile.name)}</b> differs from another modpack, an exported modlist or a share code, then make it match.`,
    `<button class="btn quiet" id="cm-back">Back to modpacks</button>`) +
    `<div class="bar">
      <select id="cm-pack" aria-label="Modpack"><option value="">Compare with a modpack…</option>${packs.map(p => `<option ${ref && ref.label === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <button class="btn" id="cm-file">${ic('file')}Open modlist file</button>
      <button class="btn" id="cm-code">${ic('download')}Use a share code</button>
    </div>
    <div class="body" id="cm-body"></div>`;
  $('#cm-back').onclick = () => go('profiles');
  $('#cm-pack').onchange = async e => { if (!e.target.value) return; S.compareRef = await api('modlist:fromProfile', e.target.value); VIEWS.compare(); };
  $('#cm-file').onclick = async () => { const r = await busy('Reading modlist…', () => api('modlist:fromFile')); if (r) { S.compareRef = r; VIEWS.compare(); } };
  $('#cm-code').onclick = async () => { const code = await ask('Compare with a share code', 'Modpack code'); if (!code) return; S.compareRef = await busy('Looking up code…', () => api('modlist:fromCode', code)); VIEWS.compare(); };
  const body = $('#cm-body');
  if (!ref) { body.innerHTML = emptyState('Pick something to compare', 'Choose another modpack, open a modlist you exported (JSON, CSV, text or Markdown), an r2modman export or .r2z file, or paste a share code.'); return; }
  if (!S.catalog) await loadCatalog();
  const d = await api('modlist:diff', ref);
  const counts = k => d.changes.filter(c => c.kind === k).length;
  if (!d.changes.length) {
    body.innerHTML = `<div class="verdict ok"><div class="sig">${ic('check')}</div><div><h2>Identical</h2><p>${esc(S.profile.name)} and ${esc(d.label)} have the same ${plural(d.same, 'package')}, versions and enabled states.</p></div></div>`;
    return;
  }
  const versionNote = ref.targetVersion && S.profile.targetVersion && ref.targetVersion !== S.profile.targetVersion
    ? `<p class="cmp-note">${ic('warn')}${esc(d.label)} was made for game ${esc(ref.targetVersion)}, this modpack for ${esc(S.profile.targetVersion)}.</p>` : '';
  const row = (c, i) => `<label class="cmp-row ${c.kind}">
      <input type="checkbox" data-ci="${i}" ${c.kind === 'remove' && c.stillNeeded ? '' : 'checked'}>
      <span class="cmp-sign">${ic(KIND[c.kind].icon)}</span>
      ${img(c.icon)}
      <span class="r-main"><span class="r-name"><strong>${esc(short(c.id))}</strong><em>${esc(owner(c.id))}</em>${c.library ? '<span class="pill">Library</span>' : sideChip(c.side)}${c.custom ? `<span class="pill custom">Custom</span>${c.kind !== 'remove' && !c.inLibrary ? '<span class="pill warn">Not on this computer</span>' : ''}${c.mismatch ? '<span class="pill warn">Different build</span>' : ''}` : c.kind === 'add' && !c.known ? '<span class="pill warn">Not on Thunderstore</span>' : ''}</span></span>
      <span class="cmp-what">${esc(KIND[c.kind].verb(c))}</span>
    </label>`;
  const groups = ['add', 'remove', 'version', 'state'].map(k => {
    const items = d.changes.map((c, i) => [c, i]).filter(([c]) => c.kind === k);
    if (!items.length) return '';
    const hint = { add: `in ${esc(d.label)} but not here`, remove: `here but not in ${esc(d.label)}`, version: 'installed in both at different versions', state: 'installed in both, enabled in only one' }[k];
    return `<div class="group-h">${KIND[k].label} <span>${items.length}, ${hint}</span></div><div class="manifest">${items.map(([c, i]) => row(c, i)).join('')}</div>`;
  }).join('');
  body.innerHTML = `
    <div class="cmp-head">
      <div class="cmp-side"><span class="faint">This modpack</span><b>${esc(S.profile.name)}</b><span class="faint">${plural(d.hereCount, 'package')}</span></div>
      <div class="cmp-mid">${ic('compare')}</div>
      <div class="cmp-side"><span class="faint">Compared with</span><b>${esc(d.label)}</b><span class="faint">${plural(d.thereCount, 'package')}</span></div>
      <div class="cmp-stats"><div><b>${counts('add')}</b><span>missing</span></div><div><b>${counts('remove')}</b><span>extra</span></div><div><b>${counts('version')}</b><span>versions</span></div><div><b>${counts('state')}</b><span>on/off</span></div><div><b>${d.same}</b><span>identical</span></div></div>
    </div>
    ${versionNote}
    ${d.blocking ? `<div class="callout warn">${ic('warn')}<div><b>${d.blocking === 1 ? 'One difference is' : d.blocking + ' differences are'} in mods everyone needs</b><span>Until these match, you probably can’t play together. Differences in host-only and client-side mods are fine.</span></div></div>` : d.changes.length ? `<div class="callout">${ic('check')}<div><b>Nothing here should stop you playing together</b><span>None of the differences are in mods marked as needed by everyone. Mods that aren’t labelled can still matter.</span></div></div>` : ''}
    ${groups}`;
  $('#main').insertAdjacentHTML('beforeend', `<div class="cmp-apply"><div><b id="cm-n"></b><span class="faint" id="cm-sub">Libraries that another mod still needs are left unticked.</span></div>
      <button class="btn quiet" id="cm-none">Untick all</button><button class="btn" id="cm-copy">${ic('copy')}Copy differences</button><button class="btn primary" id="cm-apply">Make ${esc(S.profile.name)} match</button></div>`);
  const ticked = () => $$('[data-ci]', body).filter(c => c.checked).map(c => d.changes[+c.dataset.ci]);
  const upd = () => { const n = ticked().length; $('#cm-n').textContent = n ? `${plural(n, 'change')} selected` : 'Nothing selected'; $('#cm-apply').disabled = !n; };
  $$('[data-ci]', body).forEach(c => c.onchange = upd); upd();
  $('#cm-none').onclick = () => { const all = $$('[data-ci]', body); const on = all.some(c => c.checked); all.forEach(c => c.checked = !on); $('#cm-none').textContent = on ? 'Tick all' : 'Untick all'; upd(); };
  $('#cm-copy').onclick = () => {
    const txt = `${S.profile.name} compared with ${d.label}\n` + d.changes.map(c => `${{ add: '+', remove: '-', version: '~', state: '!' }[c.kind]} ${c.id}  ${KIND[c.kind].verb(c)}`).join('\n');
    navigator.clipboard.writeText(txt); toast('Differences copied', 'ok');
  };
  $('#cm-apply').onclick = async () => {
    const list = ticked();
    const rm = list.filter(c => c.kind === 'remove').length, add = list.filter(c => c.kind === 'add').length, ver = list.filter(c => c.kind === 'version').length, st = list.filter(c => c.kind === 'state').length;
    const parts = [add && `install ${plural(add, 'mod')}`, rm && `remove ${plural(rm, 'mod')}`, ver && `change ${plural(ver, 'version')}`, st && `switch ${st} on or off`].filter(Boolean);
    if (!await confirmBox(`Update ${S.profile.name}?`, `This will ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}. Config files are kept.`, 'Apply changes')) return;
    const r = await busy('Applying changes…', () => api('modlist:apply', list));
    toast(`${S.profile.name} updated${r.missing.length ? `. Not on Thunderstore: ${r.missing.map(m => m.full_name).join(', ')}` : ''}${r.waiting.length ? `. Waiting for custom mods: ${r.waiting.map(short).join(', ')} (add them under Custom mods)` : ''}`, r.missing.length || r.waiting.length ? 'err' : 'ok');
    await refreshProfile(); refreshCompatBadge(); VIEWS.compare();
  };
};

// ================= CUSTOM MODS =================
async function refreshCustomBadge() {
  const pend = await api('custom:pending').catch(() => []);
  $('#nav-custom-count').textContent = pend.length || '';
}
async function exportForEdit(full) {
  const f = await api('mods:exportForEdit', full);
  if (!f) return;
  await modal({ title: 'Edit kit saved', body: `<p><b>${esc(f.split(/[\\/]/).pop())}</b> holds ${esc(short(full))} as installed, its config, the relevant log lines and a README that explains how to change and repackage it.</p>
    <p>Give the zip to an AI agent or open it yourself. When the fixed version is ready, add the zip under <b>Custom mods</b>. Quota recognises it and offers to swap it in for the original.</p>`,
    buttons: [{ label: 'Show in folder', value: 'open', quiet: true }, { label: 'Done', primary: true, value: null }] }).then(v => v === 'open' && api('app:openPath', f.replace(/[\\/][^\\/]*$/, '')));
}
async function addCustomDialog(kind = 'file') {
  const picked = await api('custom:pick', kind).catch(e => { toast(e.message, 'err'); return null; });
  if (!picked) return;
  const m = picked.meta;
  const waiting = m.matchesPending || [];
  const r = await modal({ title: 'Add custom mod', wide: true, body: `
    ${m.basedOn ? `<div class="callout">${ic('kit')}<div><b>Edited version of ${esc(short(m.basedOn.id))} ${esc(m.basedOn.version)}</b><span>Recognised from a Quota edit kit.</span></div></div>` : ''}
    ${waiting.length ? `<div class="callout ok">${ic('check')}<div><b>${waiting.map(w => esc(w.profile)).join(', ')} ${waiting.length === 1 ? 'is' : 'are'} waiting for this mod</b><span>It will be installed there automatically.</span></div></div>` : ''}
    <div class="grid2">
      <label class="field"><span>Name</span><input type="text" id="cm-name" value="${esc(m.name)}"></label>
      <label class="field"><span>Author</span><input type="text" id="cm-author" value="${esc(m.author)}"><small>Together with the name this forms the id other people match against.</small></label>
      <label class="field"><span>Version</span><input type="text" id="cm-ver" value="${esc(m.version)}"></label>
      <label class="field"><span>Needs (Thunderstore ids)</span><input type="text" id="cm-deps" value="${esc((m.deps || []).join(', '))}" placeholder="BepInEx-BepInExPack-5.4.2100"></label>
    </div>
    <label class="field"><span>What it does or what you changed</span><textarea id="cm-desc" rows="2">${esc(m.description)}</textarea></label>
    <p class="faint">${plural(m.files, 'file')} in the package.</p>
    <p><label class="check"><input type="checkbox" id="cm-here" ${waiting.length ? '' : 'checked'}> Install into ${esc(S.profile.name)} now</label></p>
    ${m.basedOn ? `<p><label class="check"><input type="checkbox" id="cm-replace" checked> Replace ${esc(short(m.basedOn.id))} with this version where it’s installed</label></p>` : ''}`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Add to library', primary: true, value: bg => ({
      meta: { ...m, name: $('#cm-name', bg).value.trim(), author: $('#cm-author', bg).value.trim() || 'Custom', version: $('#cm-ver', bg).value.trim() || '1.0.0', description: $('#cm-desc', bg).value.trim(), deps: $('#cm-deps', bg).value.split(/[\s,]+/).filter(Boolean) },
      here: $('#cm-here', bg).checked, replace: $('#cm-replace', bg) ? $('#cm-replace', bg).checked : false }) }] });
  if (!r) return;
  const into = new Set(waiting.map(w => w.profile));
  if (r.here) into.add(S.profile.name);
  try {
    const saved = await busy('Adding custom mod…', () => api('custom:save', picked.token, r.meta, { installInto: [...into], replaceOriginal: r.replace }));
    toast(`Added ${saved.name}${saved.installedInto.length ? ` and installed it in ${saved.installedInto.join(', ')}` : ''}`, 'ok');
  } catch (e) { return; }
  await refreshProfile(); refreshCustomBadge(); refreshCompatBadge();
  if (S.view === 'custom') VIEWS.custom();
}
VIEWS.custom = async () => {
  const [lib, pend] = await Promise.all([api('custom:list'), api('custom:pending')]);
  $('#nav-custom-count').textContent = pend.length || '';
  $('#main').innerHTML = header('Custom mods', 'Your own or edited mods that aren’t on Thunderstore. Modlists and modpack files mark them as custom, so friends know to add the same file here.',
    `<button class="btn" id="cu-folder">${ic('folder')}Add folder</button><button class="btn primary" id="cu-add">${ic('plus')}Add custom mod</button>`) +
    `<div class="body" id="cu-body"></div>`;
  $('#cu-add').onclick = () => addCustomDialog('file');
  $('#cu-folder').onclick = () => addCustomDialog('folder');
  const body = $('#cu-body');
  const pendHtml = pend.length ? `<div class="group-h">Waiting for files <span>${pend.length}, modpacks you imported expect these</span></div><div class="manifest">${pend.map(c => `
    <div class="row cu-row"><div class="thumb ph cu-ph">${ic('wrench')}</div><div class="r-main"><div class="r-name"><strong>${esc(short(c.id))}</strong><em>${esc(owner(c.id))}</em><span class="pill warn">Missing</span></div>
      <div class="r-desc">Needed by ${esc(c.profile)}${c.basedOn ? `, edited from ${esc(short(c.basedOn.id))} ${esc(c.basedOn.version)}` : ''}${c.hash ? `, build ${esc(c.hash.slice(0, 10))}` : ''}</div></div>
      <div class="r-ver">${esc(c.version || '')}</div><button class="btn sm" data-addfor="1">${ic('plus')}Add file</button><span></span></div>`).join('')}</div>` : '';
  if (!lib.length) {
    body.innerHTML = pendHtml + emptyState('No custom mods yet', 'Add a mod zip, a single plugin DLL or a folder. To fix a broken mod, open its menu on the Installed page and choose <b>Export for editing</b>. Edit it yourself or with an AI agent, then add the result here.',
      `<button class="btn primary" id="cu-add2">${ic('plus')}Add custom mod</button>`);
    $('#cu-add2').onclick = () => addCustomDialog('file');
  } else {
    body.innerHTML = pendHtml + `<div class="group-h">Library <span>${plural(lib.length, 'mod')} on this computer</span></div><div class="manifest">${lib.map(m => {
      const here = m.installedIn.find(x => x.name === S.profile.name);
      return `<div class="row cu-row" data-id="${esc(m.id)}"><div class="thumb ph cu-ph">${ic('wrench')}</div>
        <div class="r-main"><div class="r-name"><strong>${esc(m.name.replace(/_/g, ' '))}</strong><em>${esc(m.author)}</em>${m.basedOn ? `<span class="pill custom">Edit of ${esc(short(m.basedOn.id))} ${esc(m.basedOn.version)}</span>` : '<span class="pill custom">Custom</span>'}${m.bundled ? '<span class="pill">From a modpack file</span>' : ''}</div>
          <div class="r-desc">${esc(m.description || 'No description')}${m.installedIn.length ? `. Installed in ${m.installedIn.map(x => esc(x.name)).join(', ')}` : ''}</div></div>
        <div class="r-ver">${esc(m.version)}<div class="faint" title="SHA-256 ${esc(m.hash)}">build ${esc(m.hash.slice(0, 10))}</div></div>
        <div>${here ? (here.same ? '<span class="pill">Installed</span>' : `<button class="btn sm" data-inst="${esc(m.id)}">Update</button>`) : `<button class="btn sm primary" data-inst="${esc(m.id)}">Install</button>`}</div>
        <button class="btn sm icon quiet" data-cm="${esc(m.id)}" title="More">${ic('more')}</button></div>`;
    }).join('')}</div>
    <p class="checks">The build is a fingerprint of the exact files. When a modpack lists a custom mod, Quota only treats yours as the same if the build matches, and warns you if it doesn’t.</p>`;
  }
  $$('[data-addfor]', body).forEach(b => b.onclick = () => addCustomDialog('file'));
  $$('[data-inst]', body).forEach(b => b.onclick = async () => {
    const m = lib.find(x => x.id === b.dataset.inst);
    let replace = false;
    if (m.basedOn && S.profile.mods.some(x => x.full_name === m.basedOn.id)) replace = await confirmBox('Replace the original?', `${esc(S.profile.name)} has ${esc(short(m.basedOn.id))} installed. Replace it with this edited version?`, 'Replace it');
    await busy('Installing…', () => api('custom:install', m.id, { replaceOriginal: replace }));
    toast(`Installed ${m.name} in ${S.profile.name}`, 'ok'); await refreshProfile(); refreshCustomBadge(); VIEWS.custom();
  });
  $$('[data-cm]', body).forEach(b => b.onclick = () => {
    const m = lib.find(x => x.id === b.dataset.cm);
    menu(b, [
      { label: 'Export zip to share', icon: 'upload', run: async () => { const f = await api('custom:exportZip', m.id); if (f) toast(`Saved ${f.split(/[\\/]/).pop()}`, 'ok'); } },
      ...(m.installedIn.some(x => x.name === S.profile.name) ? [{ label: 'Export for editing', icon: 'kit', run: () => exportForEdit(m.id) }] : []),
      { label: 'Copy id', icon: 'copy', run: () => { navigator.clipboard.writeText(m.id); toast('Copied ' + m.id, 'ok'); } },
      'sep',
      { label: 'Remove from library', icon: 'trash', danger: true, run: async () => { if (await confirmBox(`Remove ${m.name}?`, `It stays installed in modpacks that already have it${m.installedIn.length ? ` (${m.installedIn.map(x => esc(x.name)).join(', ')})` : ''}, but you can’t install it anywhere else until you add it again.`, 'Remove', true)) { await api('custom:remove', m.id); VIEWS.custom(); } } },
    ]);
  });
};

// ================= CONTENT =================
const CKINDS = [['creatures', 'Bestiary', 'creature'], ['moons', 'Moons', 'moon'], ['items', 'Items', 'item'], ['cosmetics', 'Cosmetics', 'cosmetic']];
S.content = { tab: 'creatures', q: '', src: '', detail: null };
const rarityWord = r => r >= 40 ? 'Common' : r >= 15 ? 'Uncommon' : 'Rare';
const whereWord = w => ({ inside: 'Inside the facility', outside: 'Outside at night', daytime: 'Outside in daytime' }[w] || w);
VIEWS.content = async () => {
  const c = S.contentData = await api('content:get');
  // The scan time is part of every URL, so models and pictures from an older scan are never reused.
  const stamp = c.data && c.data.scannedAt ? '~' + String(Date.parse(c.data.scannedAt) || 0).slice(-10) + '/' : '';
  const base = `quota-content://p/${encodeURIComponent(c.profile)}/${stamp}`;
  S.contentBase = base;
  if (c.state !== 'ready') {
    $('#main').innerHTML = header('Content', `What’s inside ${esc(c.profile)}: creatures, moons, items and cosmetics.`) + `<div class="body"><div class="ct-intro">
      <div class="ct-art">${['creature', 'moon', 'item', 'cosmetic'].map((k, i) => `<div class="ct-art-tile" style="--d:${i}">${ic(['bug', 'compass', 'box', 'layers'][i])}</div>`).join('')}</div>
      ${c.state === 'off' ? `<h2>See everything this modpack adds</h2>
        <p>Turn this on and Quota adds a small helper mod, Quota Content Scanner, to <b>${esc(c.profile)}</b>. The next time you’re on the ship, it lists every creature, moon, item and cosmetic the game has loaded, base game and mods alike, with stats and 3D models from your own game files.</p>
        <ul class="ct-points"><li>${ic('check')}Only for this modpack, and only if you turn it on</li><li>${ic('check')}Nothing is uploaded, and the helper is left out of anything you share</li><li>${ic('check')}You can turn it off again here at any time</li></ul>
        ${c.available ? `<button class="btn primary" id="ct-on">${ic('plus')}Turn on for ${esc(c.profile)}</button>` : '<p class="faint">This build of Quota doesn’t include the content scanner.</p>'}`
      : `<h2>Start the game once</h2>
        <p>The helper is installed in <b>${esc(c.profile)}</b>. Start the game with this modpack and load into the ship. After a few seconds everything is listed here. It only scans again when your mods change.</p>
        <div style="display:flex;gap:8px;justify-content:center"><button class="btn primary" id="ct-play">${ic('play')}Play modded</button><button class="btn quiet" id="ct-off">Turn off</button></div>`}
    </div></div>`;
    if ($('#ct-on')) $('#ct-on').onclick = async () => { await busy('Adding the helper…', () => api('content:enable')); await refreshProfile(); toast('Content scanning is on for ' + c.profile, 'ok'); VIEWS.content(); };
    if ($('#ct-play')) $('#ct-play').onclick = () => launch(false);
    if ($('#ct-off')) $('#ct-off').onclick = contentOff;
    return;
  }
  if (S.content.detail) return contentDetail(S.content.detail.kind, S.content.detail.id);
  const d = c.data, st = S.content;
  const sources = [...new Set(CKINDS.flatMap(([k]) => (d[k] || []).map(e => e.source || '')))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
  $('#main').innerHTML = header('Content', `${esc(c.profile)}, scanned ${ago(d.scannedAt)}.`,
    `<button class="btn icon" id="ct-menu" title="More">${ic('more')}</button>`) +
    (c.stale ? `<div class="callout warn" style="margin:0 28px 14px">${ic('warn')}<div><b>Your mods changed since the last scan</b><span>${plural(c.changedMods, 'mod')} added or updated. Start the game and load into the ship to refresh this list.</span></div></div>` : '') +
    `<div class="bar"><div class="seg">${CKINDS.map(([k, l]) => `<button data-ck="${k}" class="${st.tab === k ? 'on' : ''}">${l} <span class="faint">${(d[k] || []).length}</span></button>`).join('')}</div>
      ${searchBox('ct-q', 'Search ' + CKINDS.find(x => x[0] === st.tab)[1].toLowerCase(), st.q)}
      <select id="ct-src"><option value="">Base game and all mods</option><option value="__mods" ${st.src === '__mods' ? 'selected' : ''}>Only from mods</option>${sources.filter(Boolean).map(s => `<option ${st.src === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}${sources.includes('') ? `<option value="__base" ${st.src === '__base' ? 'selected' : ''}>Base game only</option>` : ''}</select></div>
    <div class="body" id="ct-body"></div>`;
  $$('[data-ck]').forEach(b => b.onclick = () => { st.tab = b.dataset.ck; st.q = ''; VIEWS.content(); });
  $('#ct-q').oninput = e => { st.q = e.target.value; drawContentGrid(); };
  $('#ct-src').onchange = e => { st.src = e.target.value; drawContentGrid(); };
  $('#ct-menu').onclick = e => menu(e.currentTarget, [
    { label: 'Scan again on next launch', icon: 'refresh', run: async () => { await api('content:rescan'); toast('The list refreshes the next time you load into the ship', 'ok'); } },
    { label: 'Turn off for this modpack', icon: 'x', danger: true, run: contentOff },
  ]);
  drawContentGrid();
};
async function contentOff() {
  const r = await modal({ title: 'Turn off content scanning?', body: `<p>The helper mod is removed from ${esc(S.profile.name)}.</p><p><label class="check"><input type="checkbox" id="ko-keep"> Keep the list I already have</label></p>`, buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Turn off', danger: true, value: bg => ({ keepData: $('#ko-keep', bg).checked }) }] });
  if (!r) return;
  await api('content:disable', r); await refreshProfile(); toast('Content scanning turned off', 'ok'); VIEWS.content();
}
/** What the 3D viewer shows for an entry: its model, a suit on the crewmate, or a generated planet. */
function contentSrc(e) {
  const base = S.contentBase, d = S.contentData.data;
  // Scanner 1.1 saved the crewmate lying down; later versions save it standing (playerUpright).
  if (e.type === 'suit') return e.image && d.playerModel ? { url: base + d.playerModel, texture: base + e.image, standUp: !d.playerUpright } : null;
  if (e.model) return base + e.model;
  if (e.risk !== undefined || (d.moons || []).includes(e)) return { planet: e.name, risk: e.risk };
  return null;
}
/** A ready picture for the grid: a rendered thumbnail, or the entry's own image when there's nothing to render. */
function contentThumbUrl(e) {
  if (S.contentData.thumbs.includes(e.id)) return S.contentBase + 'thumbs/' + e.id + '.png';
  if (contentSrc(e)) return null;
  if (e.image) return S.contentBase + e.image;
  return null;
}
function sourceChip(src) {
  if (!src) return '<span class="src-chip base">Base game</span>';
  const m = S.contentData.sourceMap[src];
  return `<span class="src-chip" title="${esc(src)}">${m && m.icon ? `<img src="${esc(m.icon)}" alt="">` : ''}${esc(m ? short(m.id) : src.replace(/^.*?-/, ''))}</span>`;
}
function contentFacts(kind, e) {
  if (kind === 'creatures') return [e.canDie === false ? 'Can’t be killed' : e.hp != null ? `${e.hp} HP` : '', whereWord(e.where).replace(' the facility', '').replace(' at night', '')];
  if (kind === 'moons') return [e.risk ? `Risk ${e.risk}` : '', e.price ? `${e.price} credits` : 'Free'];
  if (kind === 'items') return [e.value ? `${e.value.min}–${e.value.max} value` : e.store ? `${e.store.price} credits` : '', `${e.weight} lb`];
  return [e.type === 'suit' ? 'Suit' : e.type === 'furniture' ? 'Furniture' : 'Upgrade', e.price != null ? `${e.price} credits` : ''];
}
function drawContentGrid() {
  const st = S.content, d = S.contentData.data, body = $('#ct-body');
  const q = st.q.toLowerCase();
  const list = (d[st.tab] || []).filter(e => (!q || (e.name + ' ' + (e.source || '')).toLowerCase().includes(q))
    && (!st.src || (st.src === '__mods' ? !!e.source : st.src === '__base' ? !e.source : e.source === st.src)))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) { body.innerHTML = emptyState('Nothing here', q || st.src ? 'Nothing matches your search or filter.' : 'This modpack has nothing in this category.'); return; }
  const kind = CKINDS.find(x => x[0] === st.tab)[2];
  body.innerHTML = `<div class="ct-grid ${st.tab}">${list.map(e => { const t = contentThumbUrl(e); return `
    <button class="ct-card" data-cid="${esc(e.id)}">
      <div class="ct-pic ${kind}" data-render="${!t && contentSrc(e) ? '1' : ''}">${t ? `<img src="${esc(t)}" alt="" loading="lazy">` : contentSrc(e) ? '<div class="ct-spin"></div>' : `<div class="ct-none">${ic(kind === 'moon' ? 'compass' : kind === 'creature' ? 'bug' : 'box')}</div>`}</div>
      <div class="ct-name">${esc(e.name)}</div>
      <div class="ct-facts">${contentFacts(st.tab, e).filter(Boolean).map(f => `<span>${esc(f)}</span>`).join('')}</div>
      <div class="ct-src">${sourceChip(e.source)}</div>
    </button>`; }).join('')}</div>`;
  $$('.ct-card', body).forEach(b => b.onclick = () => { S.content.detail = { kind: st.tab, id: b.dataset.cid }; contentDetail(st.tab, b.dataset.cid); });
  // lazy thumbnails for model-only entries
  const io = new IntersectionObserver(async entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      const pic = en.target, id = pic.closest('.ct-card').dataset.cid;
      const entry = list.find(x => x.id === id);
      const viewer = await import('./viewer.js');
      const url = await viewer.thumbnail(contentSrc(entry), { accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), kind });
      if (!url) { pic.innerHTML = entry.image ? `<img src="${esc(S.contentBase + entry.image)}" alt="">` : `<div class="ct-none">${ic('box')}</div>`; continue; }
      pic.innerHTML = `<img src="${url}" alt="">`;
      S.contentData.thumbs.push(id);
      api('content:saveThumb', id, url).catch(() => {});
    }
  }, { root: body, rootMargin: '200px' });
  $$('.ct-pic[data-render="1"]', body).forEach(p => io.observe(p));
}

let activeViewer = null;
async function contentDetail(kind, id) {
  const d = S.contentData.data;
  const e = (d[kind] || []).find(x => x.id === id);
  if (!e) { S.content.detail = null; return VIEWS.content(); }
  const k = CKINDS.find(x => x[0] === kind)[2];
  const find = (kk, name) => (d[kk] || []).find(x => x.name === name);
  const link = (kk, name, extra = '') => { const t = find(kk, name); return t ? `<button class="ct-link" data-go="${kk}|${esc(t.id)}">${esc(name)}</button>${extra}` : `<span>${esc(name)}</span>${extra}`; };
  const bar = r => `<span class="rar" title="Spawn weight ${r}"><i style="width:${Math.min(100, r)}%"></i></span><small>${rarityWord(r)}</small>`;
  let stats = [], sections = '';
  if (kind === 'creatures') {
    stats = [['Where', whereWord(e.where)], ['Health', e.canDie === false ? 'Can’t be killed' : e.hp != null ? `${e.hp} HP` : 'Unknown'], ['Danger', e.power ? `${e.power} power` : '–'], ['At once', e.maxCount ? `Up to ${e.maxCount}` : '–'], ['Stun', e.stunnable ? 'Can be stunned' : 'Not stunnable']];
    if (e.bestiary) sections += `<div class="d-sec">Bestiary entry</div><blockquote class="ct-quote">${esc(e.bestiary)}</blockquote>`;
    if (e.spawns && e.spawns.length) sections += `<div class="d-sec">Shows up on</div><div class="ct-rows">${e.spawns.sort((a, b) => b.rarity - a.rarity).map(s => `<div>${link('moons', s.moon)}<span class="ct-where">${esc(whereWord(s.where || e.where))}</span>${bar(s.rarity)}</div>`).join('')}</div>`;
  } else if (kind === 'moons') {
    stats = [['Risk', e.risk || '–'], ['Route', e.price ? `${e.price} credits` : 'Free'], ['Scrap', e.scrap ? `${e.scrap.min}–${e.scrap.max} items` : '–'], ['Total value', e.scrap && e.scrap.maxValue ? `${e.scrap.minValue}–${e.scrap.maxValue}` : '–'], ['Day cycle', e.hasTime === false ? 'No clock' : 'Normal']];
    if (e.description) sections += `<div class="d-sec">Description</div><p class="ct-text">${esc(e.description)}</p>`;
    if (e.weathers && e.weathers.length) sections += `<div class="d-sec">Possible weather</div><div class="ct-chips">${e.weathers.map(w => `<span class="pill">${esc(w)}</span>`).join('')}</div>`;
    if (e.interiors && e.interiors.length) sections += `<div class="d-sec">Interiors</div><div class="ct-rows">${e.interiors.map(x => `<div><span>${esc(x.name)}</span><span></span>${bar(Math.round(100 * x.rarity / Math.max(...e.interiors.map(y => y.rarity))))}</div>`).join('')}</div>`;
    if (e.creatures && e.creatures.length) sections += `<div class="d-sec">Creatures</div><div class="ct-rows">${e.creatures.sort((a, b) => b.rarity - a.rarity).map(x => `<div>${link('creatures', x.name)}<span class="ct-where">${esc(whereWord(x.where))}</span>${bar(x.rarity)}</div>`).join('')}</div>`;
    if (e.items && e.items.length) sections += `<div class="d-sec">Scrap you’ll find</div><div class="ct-rows">${e.items.sort((a, b) => b.rarity - a.rarity).map(x => `<div>${link('items', x.name)}<span></span>${bar(x.rarity)}</div>`).join('')}</div>`;
  } else if (kind === 'items') {
    stats = [['Value', e.value ? `${e.value.min}–${e.value.max}` : '–'], ['Weight', `${e.weight} lb`], ['Hands', e.twoHanded ? 'Two-handed' : 'One hand'], ['Metal', e.conductive ? 'Conducts lightning' : 'No'], ['Store', e.store ? `${e.store.price} credits` : 'Not sold']];
    if (e.battery) stats.push(['Battery', 'Needs charging']);
    if (e.tooltips && e.tooltips.length) sections += `<div class="d-sec">Controls</div><div class="ct-chips">${e.tooltips.map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>`;
    if (e.spawns && e.spawns.length) sections += `<div class="d-sec">Found on</div><div class="ct-rows">${e.spawns.sort((a, b) => b.rarity - a.rarity).map(s => `<div>${link('moons', s.moon)}<span></span>${bar(s.rarity)}</div>`).join('')}</div>`;
  } else {
    stats = [['Type', e.type === 'suit' ? 'Suit' : e.type === 'furniture' ? 'Ship furniture' : 'Ship upgrade'], ['Price', e.price != null ? `${e.price} credits` : 'Not sold'], ['In stock', e.alwaysInStock ? 'Always' : 'Rotates'], ['Placeable', e.placeable ? 'Yes' : 'No']];
  }
  const src = contentSrc(e), pic = src ? null : e.image ? S.contentBase + e.image : null;
  $('#main').innerHTML = `<div class="ct-detail">
    <div class="ct-stage ${k}"><button class="btn quiet ct-back" id="ct-back">${ic('chev', 'back')}Back to ${CKINDS.find(x => x[0] === kind)[1].toLowerCase()}</button>
      <div class="ct-view" id="ct-view">${src ? '<div class="ct-spin"></div>' : pic ? `<img src="${esc(pic)}" alt="" class="${e.type === 'suit' ? 'swatch' : ''}">` : `<div class="ct-none big">${ic('box')}</div>`}</div>
      ${src ? '<div class="ct-hint">Drag to turn, scroll to zoom</div>' : ''}</div>
    <div class="ct-info">
      <div class="ct-kind">${{ creatures: 'Creature', moons: 'Moon', items: e.scrap ? 'Scrap item' : 'Item', cosmetics: 'Cosmetic' }[kind]}</div>
      <h1>${esc(e.name)}</h1>
      <div class="ct-from">Added by ${sourceChip(e.source)}</div>
      <div class="ct-stats">${stats.map(([l, v]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}</div>
      ${sections}
    </div></div>`;
  $('#ct-back').onclick = () => { if (activeViewer) activeViewer.dispose(); activeViewer = null; S.content.detail = null; VIEWS.content(); };
  $$('[data-go]').forEach(b => b.onclick = () => { const [kk, iid] = b.dataset.go.split('|'); if (activeViewer) activeViewer.dispose(); activeViewer = null; S.content.detail = { kind: kk, id: iid }; S.content.tab = kk; contentDetail(kk, iid); });
  if (src) {
    if (activeViewer) activeViewer.dispose();
    const viewer = await import('./viewer.js');
    activeViewer = await viewer.mountViewer($('#ct-view'), src, { accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), kind: k });
  }
}

// ================= HISTORY (snapshots) =================
VIEWS.history = async () => {
  const list = await api('snap:list');
  $('#main').innerHTML = header('History', `Quota saves a snapshot of ${esc(S.profile.name)} before every install, update, uninstall and import. If something breaks, go back to how it was.`,
    `<button class="btn primary" id="sn-now">${ic('plus')}Save snapshot now</button>`) + `<div class="body" id="sn-body"></div>`;
  $('#sn-now').onclick = async () => { const name = await ask('Save snapshot', 'What is this point?', 'Before the weekend session'); if (name === null) return; await api('snap:create', name); toast('Snapshot saved', 'ok'); VIEWS.history(); };
  const body = $('#sn-body');
  if (!list.length) { body.innerHTML = emptyState('No snapshots yet', 'The first one is saved automatically the next time you change this modpack. You can also save one now.'); return; }
  body.innerHTML = `<div class="timeline">${list.map((s, i) => {
    const since = s.sinceThen; const changes = since.added + since.removed + since.changed;
    return `<div class="tl-item ${i === 0 ? 'latest' : ''}">
      <div class="tl-dot"></div>
      <div class="tl-card">
        <div class="tl-top"><div><div class="tl-title">${esc(s.reason)}</div><div class="faint">${new Date(s.at).toLocaleString(LOC(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, ${ago(s.at)}</div></div>
          <div class="mosaic sm">${s.icons.map(u => u ? `<img src="${esc(u)}" alt="">` : '<span></span>').join('')}</div></div>
        <div class="tl-meta"><span>${plural(s.modCount, 'mod')}${s.total > s.modCount ? ` and ${plural(s.total - s.modCount, 'library')}` : ''}</span>${s.hasConfig ? '<span>configs saved</span>' : ''}
          <span class="${changes ? 'w' : ''}">${changes ? `Since then: ${[since.added && `${since.added} added`, since.removed && `${since.removed} removed`, since.changed && `${since.changed} changed`].filter(Boolean).join(', ')}` : 'Same as now'}</span></div>
        <div class="tl-act">${changes ? `<button class="btn sm" data-sd="${s.id}">${ic('compare')}See differences</button><button class="btn sm primary" data-sr="${s.id}">${ic('history')}Restore</button>` : ''}<button class="btn sm icon quiet" data-sx="${s.id}" title="Delete snapshot">${ic('trash')}</button></div>
      </div></div>`;
  }).join('')}</div>`;
  $$('[data-sd]', body).forEach(b => b.onclick = () => snapshotDiff(b.dataset.sd));
  $$('[data-sr]', body).forEach(b => b.onclick = () => restoreSnapshot(b.dataset.sr));
  $$('[data-sx]', body).forEach(b => b.onclick = async () => { await api('snap:delete', b.dataset.sx); VIEWS.history(); });
};
async function snapshotDiff(id) {
  const d = await api('snap:detail', id);
  const r = await modal({ title: d.reason, wide: true, body: `<p>How ${esc(S.profile.name)} differs from this snapshot (${ago(d.at)}).</p>
    <div class="plan">${d.rows.map(r => `<div><span>${esc(short(r.id))}</span>${r.library ? '<small>library</small>' : ''}<span class="v">${r.then === null ? `<span style="color:var(--ok)">added since</span> ${esc(r.now)}` : r.now === null ? `<span style="color:var(--bad)">removed since</span> ${esc(r.then)}` : r.then !== r.now ? `${esc(r.then)} → ${esc(r.now)}` : r.thenEnabled ? 'disabled since' : 'enabled since'}</span></div>`).join('')}</div>`,
    buttons: [{ label: 'Close', value: null, quiet: true }, { label: 'Restore this snapshot', primary: true, value: 'restore' }] });
  if (r === 'restore') restoreSnapshot(id);
}
async function restoreSnapshot(id) {
  const r = await modal({ title: 'Restore this snapshot?', body: `<p>${esc(S.profile.name)} goes back to the mods, versions and enabled states it had then. Quota saves a snapshot of the current state first, so you can undo this.</p>
    <p><label class="check"><input type="checkbox" id="rs-cfg" checked> Restore config files too</label></p>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Restore', primary: true, value: bg => ({ configs: $('#rs-cfg', bg).checked }) }] });
  if (!r) return;
  const res = await busy('Restoring…', () => api('snap:restore', id, r));
  toast(`Restored${res.unavailable.length ? `. Custom mods to add again: ${res.unavailable.map(short).join(', ')}` : ''}`, res.unavailable.length ? 'info' : 'ok');
  await refreshProfile(); refreshCompatBadge(); if (S.view === 'history') VIEWS.history();
}

// ================= TROUBLESHOOT =================
S.tsTab = 'session';
VIEWS.troubleshoot = async () => {
  const bis = await api('bisect:state');
  if (bis && !bis.finished) S.tsTab = 'bisect';
  $('#main').innerHTML = header('Troubleshoot', 'Work out what went wrong in your last game, or let Quota find the mod that breaks it.',
    `<div class="seg"><button data-ts="session" class="${S.tsTab === 'session' ? 'on' : ''}">${ic('bug')}What went wrong</button><button data-ts="bisect" class="${S.tsTab === 'bisect' ? 'on' : ''}">${ic('split')}Find the broken mod</button></div><button class="btn" id="ts-report">${ic('upload')}Report a problem</button>`) + `<div class="body" id="ts-body"><div class="boot">Reading the log…</div></div>`;
  $$('[data-ts]').forEach(b => b.onclick = () => { S.tsTab = b.dataset.ts; VIEWS.troubleshoot(); });
  $('#ts-report').onclick = reportDialog;
  if (S.tsTab === 'bisect') return drawBisect(bis);
  const r = await api('crash:analyze');
  const body = $('#ts-body');
  if (!r.session) { body.innerHTML = emptyState('No game session yet', 'Start the game with this modpack. After you quit or it crashes, come back here for a plain-language explanation of anything that went wrong.'); return; }
  const s = r.session;
  const errs = r.groups.filter(g => g.severity === 'error');
  $('#nav-trouble-count').textContent = errs.length || '';
  const modsById = new Map(S.profile.mods.map(m => [m.full_name, m]));
  const verdict = s.crashed ? ['bad', 'error', 'The game crashed', 'Unity reported a hard crash. The problems below are the most likely causes, top first.']
    : errs.length ? ['warn', 'warn', `${errs.length === 1 ? 'One mod' : errs.length + ' mods'} had problems`, `In the session ${ago(s.modified)}. ${s.plugins} plugins loaded${s.finished ? '' : ', but loading didn’t finish'}.`]
    : ['ok', 'check', 'Nothing serious', `In the session ${ago(s.modified)}, ${s.plugins} plugins loaded without errors that point to a mod.`];
  const actionBtn = (a, g) => {
    const m = g.mod && modsById.get(g.mod);
    if (a === 'update') return m && m.update ? `<button class="btn sm primary" data-act="update" data-mod="${esc(g.mod)}">${ic('up')}Update to ${esc(m.update)}</button>` : '';
    if (a === 'older') return m && m.source !== 'custom' ? `<button class="btn sm" data-act="older" data-mod="${esc(g.mod)}">Try another version</button>` : '';
    if (a === 'edit') return m ? `<button class="btn sm" data-act="edit" data-mod="${esc(g.mod)}">${ic('kit')}Export for editing</button>` : '';
    if (a === 'disable') return m && m.enabled !== false ? `<button class="btn sm" data-act="disable" data-mod="${esc(g.mod)}">Disable</button>` : '';
    if (a === 'health') return `<button class="btn sm" data-act="health">${ic('shield')}Health check</button>`;
    if (a === 'compare') return `<button class="btn sm" data-act="compare">${ic('compare')}Compare with the host</button>`;
    if (a === 'bisect') return `<button class="btn sm" data-act="bisect">${ic('split')}Find the broken mod</button>`;
    return '';
  };
  body.innerHTML = `
    <div class="verdict ${verdict[0]}"><div class="sig">${ic(verdict[1])}</div><div><h2>${verdict[2]}</h2><p>${verdict[3]}</p></div>
      <div class="vd-stats"><span><b>${s.errors}</b> errors</span><span><b>${s.warnings}</b> warnings</span></div><button class="btn" id="ts-log">${ic('file')}Open log</button></div>
    ${r.groups.length ? `<div class="explain">${r.groups.map((g, i) => { const m = g.mod && modsById.get(g.mod); return `
      <div class="ex-card ${g.severity}">
        <div class="ex-head">${m ? (m.source === 'custom' && !m.icon ? `<div class="thumb ph cu-ph">${ic('wrench')}</div>` : img(m.icon)) : `<div class="thumb ph cu-ph">${ic('bug')}</div>`}
          <div><div class="ex-mod">${g.mod ? esc(short(g.mod)) : esc(g.label || 'Unknown source')}${g.count > 1 ? ` <span class="pill">${g.count}×</span>` : ''}</div><div class="ex-title">${esc(g.title)}</div></div></div>
        <p class="ex-text">${esc(g.explanation)}</p>
        <div class="ex-act">${g.actions.map(a => actionBtn(a, g)).join('')}<button class="btn sm quiet" data-raw="${i}">Show log lines</button></div>
        <pre class="ex-raw hidden" id="raw-${i}">${esc(g.sample)}${g.lines.length ? `\n\n(log line${g.lines.length > 1 ? 's' : ''} ${g.lines.slice(0, 8).join(', ')}${g.lines.length > 8 ? '…' : ''})` : ''}</pre>
      </div>`; }).join('')}</div>` : ''}
    ${s.crashed && s.crashTail ? `<div class="group-h">Unity crash report <span>last lines before the crash</span></div><pre class="ex-raw">${esc(s.crashTail)}</pre>` : ''}`;
  $('#ts-log').onclick = () => api('crash:openLog');
  $$('[data-raw]', body).forEach(b => b.onclick = () => { $('#raw-' + b.dataset.raw).classList.toggle('hidden'); b.textContent = $('#raw-' + b.dataset.raw).classList.contains('hidden') ? 'Show log lines' : 'Hide log lines'; });
  $$('[data-act]', body).forEach(b => b.onclick = async () => {
    const a = b.dataset.act, mod = b.dataset.mod;
    if (a === 'update') { const m = modsById.get(mod); await installFlow([{ full_name: mod, version: m.update }]); VIEWS.troubleshoot(); }
    else if (a === 'older') openDetail(mod);
    else if (a === 'edit') exportForEdit(mod);
    else if (a === 'disable') { await api('mods:toggle', mod, false); toast(`Disabled ${short(mod)}`, 'ok'); await refreshProfile(); VIEWS.troubleshoot(); }
    else if (a === 'health') go('compat');
    else if (a === 'compare') { S.compareRef = null; go('compare'); }
    else if (a === 'bisect') { S.tsTab = 'bisect'; VIEWS.troubleshoot(); }
  });
};

async function drawBisect(st) {
  const body = $('#ts-body');
  const byId = new Map(S.profile.mods.map(m => [m.full_name, m]));
  const chip = id => { const m = byId.get(id); return `<span class="bs-chip">${m && m.icon ? `<img src="${esc(m.icon)}" alt="">` : ''}${esc(short(id))}</span>`; };
  if (!st) {
    const cands = S.profile.mods.filter(m => m.enabled !== false && !m.isDependency && m.full_name !== 'BepInEx-BepInExPack');
    body.innerHTML = `<div class="bs-intro">
      <div class="steps3"><div><b>1</b><span>Quota switches off half of your mods.</span></div><div><b>2</b><span>You start the game and check whether the problem happens.</span></div><div><b>3</b><span>You tell Quota, and it narrows things down. Repeat until one mod is left.</span></div></div>
      <p class="muted">With ${cands.length} mods this takes about <b>${Math.max(1, Math.ceil(Math.log2(Math.max(2, cands.length))))} launches</b>. Libraries stay on, a snapshot is saved first, and everything is switched back afterwards.</p></div>
      <div class="group-h">Mods to search through <span>untick any you’re sure are fine</span></div>
      <div class="manifest bs-pick">${cands.map(m => `<label class="cmp-row"><input type="checkbox" data-bc="${esc(m.full_name)}" checked><span></span>${img(m.icon)}<span class="r-main"><span class="r-name"><strong>${esc(short(m.full_name))}</strong><em>${esc(owner(m.full_name))}</em></span></span><span></span></label>`).join('')}</div>
      <div style="margin-top:16px"><button class="btn primary" id="bs-start">${ic('split')}Start searching</button></div>`;
    $('#bs-start').onclick = async () => {
      const ids = $$('[data-bc]', body).filter(c => c.checked).map(c => c.dataset.bc);
      try { await busy('Setting up the first round…', () => api('bisect:start', ids)); } catch { return; }
      await refreshProfile(); VIEWS.troubleshoot();
    };
    return;
  }
  if (st.finished || st.done) {
    const id = st.suspects[0]; const m = byId.get(id);
    body.innerHTML = `<div class="verdict bad"><div class="sig">${ic('bug')}</div><div><h2>Found it: ${esc(short(id))}</h2><p>After ${plural(st.history.length, 'round')}, this is the mod that causes the problem. All your mods are switched back to how they were.</p></div></div>
      <div class="ex-card error"><div class="ex-head">${img(m && m.icon)}<div><div class="ex-mod">${esc(short(id))}</div><div class="ex-title">by ${esc(owner(id))}${m ? `, version ${esc(m.version)}` : ''}</div></div></div>
        <p class="ex-text">What now? Update it if there’s a newer version, try an older one, disable it for now, or export it for editing to get it fixed.</p>
        <div class="ex-act">${m && m.update ? `<button class="btn sm primary" id="bf-upd">${ic('up')}Update to ${esc(m.update)}</button>` : ''}<button class="btn sm" id="bf-ver">Try another version</button><button class="btn sm" id="bf-off">Disable it</button><button class="btn sm" id="bf-kit">${ic('kit')}Export for editing</button></div></div>
      <div style="margin-top:16px"><button class="btn" id="bf-done">Done</button></div>`;
    const finish = async () => { await api('bisect:clear'); await refreshProfile(); };
    if ($('#bf-upd')) $('#bf-upd').onclick = async () => { await finish(); installFlow([{ full_name: id, version: m.update }]); };
    $('#bf-ver').onclick = async () => { await finish(); openDetail(id); };
    $('#bf-off').onclick = async () => { await finish(); await api('mods:toggle', id, false); await refreshProfile(); toast(`Disabled ${short(id)}`, 'ok'); VIEWS.troubleshoot(); };
    $('#bf-kit').onclick = async () => { await finish(); exportForEdit(id); };
    $('#bf-done').onclick = async () => { await finish(); S.tsTab = 'session'; VIEWS.troubleshoot(); };
    return;
  }
  const others = st.suspects.filter(id => !st.testing.includes(id));
  body.innerHTML = `<div class="bs-round">
      <div class="bs-progress"><div style="width:${Math.round(100 * st.history.length / (st.history.length + st.roundsLeft))}%"></div></div>
      <div class="bs-head"><div><div class="bs-step">Round ${st.round}</div><h2>${st.remaining} suspects left, about ${st.roundsLeft} more launch${st.roundsLeft === 1 ? '' : 'es'}</h2></div><button class="btn quiet" id="bs-stop">Stop and switch everything back</button></div>
      <div class="bs-cols"><div><div class="group-h">On for this test <span>${st.testing.length}</span></div><div class="bs-chips">${st.testing.map(chip).join('')}</div></div>
        <div><div class="group-h">Off for this test <span>${others.length}</span></div><div class="bs-chips off">${others.map(chip).join('')}</div></div></div>
      <div class="bs-ask">
        <div class="bs-play"><span>1</span><div><b>Play</b><p>Start the game and do whatever made the problem show up.</p></div><button class="btn primary" id="bs-play">${ic('play')}Play modded</button></div>
        <div class="bs-play"><span>2</span><div><b>Did it happen?</b><p>Close the game, then answer.</p></div>
          <button class="btn" id="bs-yes">${ic('error')}Yes, still broken</button><button class="btn" id="bs-no">${ic('check')}No, it works</button></div>
      </div></div>`;
  $('#bs-play').onclick = () => launch(false, { skipCheck: true });
  $('#bs-yes').onclick = async () => { await busy('Next round…', () => api('bisect:answer', true)); await refreshProfile(); VIEWS.troubleshoot(); };
  $('#bs-no').onclick = async () => { await busy('Next round…', () => api('bisect:answer', false)); await refreshProfile(); VIEWS.troubleshoot(); };
  $('#bs-stop').onclick = async () => { if (!await confirmBox('Stop searching?', 'Your mods are switched back to how they were before the search.', 'Stop')) return; await api('bisect:cancel'); await refreshProfile(); VIEWS.troubleshoot(); };
}

// ================= WHAT'S NEW (before updating) =================
async function whatsNewDialog(items) {
  const list = await busy('Fetching changelogs…', () => api('mods:whatsNew', items));
  const byId = new Map(S.profile.mods.map(m => [m.full_name, m]));
  const r = await modal({ title: list.length === 1 ? `Update ${short(list[0].full_name)}?` : `What’s new in ${plural(list.length, 'update')}`, wide: true, body: `
    <p>Untick anything you don’t want yet. Quota saves a snapshot first, so you can go back from History.</p>
    <div class="wn">${list.map((u, i) => `<div class="wn-item">
      <label class="wn-head"><input type="checkbox" data-wn="${i}" checked>${img(byId.get(u.full_name) && byId.get(u.full_name).icon)}<span class="wn-name"><b>${esc(short(u.full_name))}</b><span>${esc(u.from)} → ${esc(u.to)}${u.versions.length > 1 ? `, ${u.versions.length} releases` : ''}${u.versions.length ? `, ${ago(u.versions[0].date)}` : ''}</span></span></label>
      <div class="wn-notes md">${u.notes ? markdown(u.notes) : `<p class="faint">${u.hasChangelog ? 'The changelog doesn’t mention these versions.' : 'This mod doesn’t publish a changelog.'}</p>`}</div></div>`).join('')}</div>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Update selected', primary: true, value: bg => $$('[data-wn]', bg).filter(c => c.checked).map(c => list[+c.dataset.wn]) }] });
  if (!r || !r.length) return;
  await busy(`Updating ${plural(r.length, 'mod')}…`, () => api('mods:updateAll', r.map(u => u.full_name)));
  toast(`Updated ${r.map(u => short(u.full_name)).join(', ')}`, 'ok');
  await refreshProfile(); if (S.view === 'installed') VIEWS.installed();
}

// ================= DISK CLEANUP =================
async function cleanupDialog() {
  const sc = await busy('Looking for space to free…', () => api('cleanup:scan'));
  if (!sc.categories.length) { toast('Nothing to clean up', 'ok'); return; }
  const r = await modal({ title: 'Free up space', wide: true, body: `
    <p>Modpacks use ${bytes(sc.totals.profiles)}, the download cache ${bytes(sc.totals.downloads)}.</p>
    <div class="cl">${sc.categories.map((c, i) => `<div class="cl-cat"><label class="cl-head"><input type="checkbox" data-cl="${i}" ${c.checked ? 'checked' : ''}><span><b>${esc(c.title)}</b><small>${esc(c.hint)}</small></span><span class="cl-size">${bytes(c.bytes)}</span></label>
      <details><summary>${plural(c.items.length, 'item')}</summary><div class="cl-items">${c.items.slice(0, 200).map(it => `<div><span>${esc(it.name)}</span><span>${bytes(it.bytes)}</span></div>`).join('')}</div></details></div>`).join('')}</div>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Delete selected', danger: true, value: bg => $$('[data-cl]', bg).filter(c => c.checked).flatMap(c => sc.categories[+c.dataset.cl].items.map(it => it.id)) }],
    onMount: bg => { const upd = () => { const n = $$('[data-cl]', bg).filter(c => c.checked).reduce((a, c) => a + sc.categories[+c.dataset.cl].bytes, 0); $('.mf .btn.danger', bg).textContent = n ? `Free ${bytes(n)}` : 'Delete selected'; }; $$('[data-cl]', bg).forEach(c => c.onchange = upd); upd(); } });
  if (!r || !r.length) return;
  const res = await busy('Cleaning up…', () => api('cleanup:run', r));
  toast(`Freed ${bytes(res.freed)}`, 'ok');
  if (S.view === 'settings') VIEWS.settings();
}

// ================= UPDATES =================
async function checkForUpdate(manual = false) {
  try {
    const u = await api('update:check');
    S.update = u;
    const pill = $('#update-pill');
    if (u.newer) { pill.classList.remove('hidden'); pill.innerHTML = `${ic('up')}Quota ${esc(u.latest)}`; pill.onclick = updateDialog; if (!manual) toast(`Quota ${u.latest} is available`, 'info'); }
    else if (manual) toast(u.demo ? 'Update checks are off in demo mode' : `You have the latest version (${u.current})`, 'ok');
    return u;
  } catch (e) { if (manual) toast('Couldn’t check for updates: ' + e.message, 'err'); return null; }
}
async function updateDialog() {
  const u = S.update; if (!u) return;
  const r = await modal({ title: `Quota ${u.latest}`, wide: true, body: `<p>You have ${esc(u.current)}. ${u.published ? `Released ${ago(u.published)}.` : ''}</p><div class="md wn-notes" style="max-height:320px">${u.notes ? markdown(u.notes) : '<p class="faint">No release notes.</p>'}</div>
    ${u.canInstall ? '<p class="faint">Quota closes, installs the update and opens again. Your modpacks and settings stay as they are.</p>' : '<p>There’s no automatic installer for your system in this release. Download it from the releases page.</p>'}`,
    buttons: [{ label: 'Later', value: null, quiet: true }, u.canInstall ? { label: 'Update and restart', primary: true, value: 'go' } : { label: 'Open releases page', primary: true, value: 'web' }] });
  if (r === 'web') api('app:openExternal', u.url);
  if (r === 'go') { progress('Downloading Quota ' + u.latest + '…', 3); try { await api('update:install'); progress('Installing…', 100); } catch (e) { progress(null); toast(e.message, 'err'); } }
}
window.quota.on('update-progress', p => progress(`Downloading Quota ${S.update ? S.update.latest : ''}… ${bytes(p.received)}`, p.total ? (p.received / p.total) * 100 : 30));

// ================= HEALTH CHECK =================

VIEWS.compat = async () => {
  $('#main').innerHTML = header('Health check', `Finds problems in ${esc(S.profile.name)} before they crash your game.`, `<button class="btn" id="cp-run">${ic('refresh')}Check again</button>`) +
    `<div class="body" id="cp-body"><div class="boot">Checking…</div></div>`;
  $('#cp-run').onclick = VIEWS.compat;
  if (!S.catalog) await loadCatalog();
  const res = await api('compat:check');
  $('#nav-compat-count').textContent = (res.counts.error + res.counts.warn) || '';
  const fixable = res.issues.filter(i => i.fix);
  const kind = res.counts.error ? 'bad' : res.counts.warn ? 'warn' : 'ok';
  const headline = res.counts.error ? `${res.counts.error === 1 ? 'One problem' : res.counts.error + ' problems'} will likely break this modpack` : res.counts.warn ? `${res.counts.warn === 1 ? 'One thing' : res.counts.warn + ' things'} worth a look` : 'Ready to play';
  const sub = res.counts.error || res.counts.warn ? `${plural(S.profile.mods.length, 'package')} checked.` : `All ${S.profile.mods.length} packages and their dependencies check out.`;
  $('#cp-body').innerHTML = `
    <div class="verdict ${kind}"><div class="sig">${ic(kind === 'ok' ? 'check' : kind === 'bad' ? 'error' : 'warn')}</div><div><h2>${headline}</h2><p>${sub}</p></div>
      ${fixable.length ? `<button class="btn primary" id="cp-fixall">Fix ${fixable.length === 1 ? 'it' : 'all ' + fixable.length}</button>` : ''}</div>
    ${res.issues.length ? `<div class="issues">${res.issues.map((i, n) => `<div class="issue ${i.severity}">${ic(i.severity === 'error' ? 'error' : i.severity === 'warn' ? 'warn' : 'info')}<div>${i.mod ? `<div class="who">${esc(short(i.mod))}</div>` : ''}<div class="msg">${esc(i.message)}</div></div><div>${i.fix ? `<button class="btn sm" data-fix="${n}">${i.fix.keep ? `Keep ${esc(short(i.fix.keep))}` : i.fix.enable ? 'Enable' : i.fix.custom ? 'Add file' : 'Install'}</button>` : ''}</div></div>`).join('')}</div>` : ''}
    <p class="checks">Quota looks for missing, disabled or outdated dependencies, a missing BepInEx, deprecated mods, mods built for a different game version, two mods shipping the same DLL, incompatibilities that mods mention in their descriptions, conflict rules from Settings, and plugin load errors from your last game session.</p>`;
  const applyFix = async i => i.fix.keep ? (await i.fix.disable.reduce((pr, d) => pr.then(() => api('mods:toggle', d, false)), Promise.resolve()), toast(`Kept ${short(i.fix.keep)}, turned off ${i.fix.disable.map(short).join(', ')}`, 'ok')) : i.fix.custom ? addCustomDialog('file') : i.fix.enable ? api('mods:toggle', i.fix.enable, true) : installFlow([{ full_name: i.fix.install }], { silent: true });
  $$('[data-fix]').forEach(b => b.onclick = async () => { await applyFix(res.issues[+b.dataset.fix]); await refreshProfile(); VIEWS.compat(); });
  fixable.splice(0, fixable.length, ...fixable.filter(i => !i.fix.custom));
  if ($('#cp-fixall')) $('#cp-fixall').onclick = async () => { for (const i of fixable) await applyFix(i); await refreshProfile(); VIEWS.compat(); };
};

// ================= CONFIG =================
S.cfgMode = 'edit';
VIEWS.config = async () => {
  const modeSeg = `<div class="seg"><button data-cm="edit" class="${S.cfgMode === 'edit' ? 'on' : ''}">Edit</button><button data-cm="changed" class="${S.cfgMode === 'changed' ? 'on' : ''}">Changed from defaults</button><button data-cm="compare" class="${S.cfgMode === 'compare' ? 'on' : ''}">Compare</button></div>`;
  const act = S.cfgMode === 'edit' ? `<div class="seg"><button data-raw="0" class="${S.cfg.raw ? '' : 'on'}">Form</button><button data-raw="1" class="${S.cfg.raw ? 'on' : ''}">Text</button></div><button class="btn primary" id="cf-save" disabled>Save changes</button>` : '';
  $('#main').innerHTML = header('Config', `Settings files for ${esc(S.profile.name)}. Changes apply the next time you start the game.`, `<button class="btn" id="cf-presets">${ic('layers')}Presets</button>${act}`) +
    `<div class="bar">${modeSeg}</div><div id="cf-area" class="cf-area"></div>`;
  $$('[data-cm]').forEach(b => b.onclick = () => { S.cfgMode = b.dataset.cm; VIEWS.config(); });
  $('#cf-presets').onclick = presetsDialog;
  if (S.cfgMode === 'changed') return drawChanged();
  if (S.cfgMode === 'compare') return drawConfigCompare();
  const files = await api('config:list');
  $('#cf-area').innerHTML = `<div class="split"><div class="filelist">${searchBox('cf-q', 'Filter files', '')}${files.map(f => { const base = f.rel.replace(/\.cfg$/, ''); const dot = base.indexOf('.'); return `<div class="f ${S.cfg.file === f.rel ? 'on' : ''}" data-f="${esc(f.rel)}" title="${esc(f.rel)}">${dot > 0 ? `${esc(base.slice(0, dot + 1))}<b>${esc(base.slice(dot + 1))}</b>` : `<b>${esc(base)}</b>`}</div>`; }).join('') || '<p class="faint" style="padding:6px">No config files yet. Mods create them the first time the game runs.</p>'}</div>
      <div class="cfg" id="cf-edit">${emptyState('Pick a file', 'Choose a mod on the left to change its settings.')}</div></div>`;
  $('#cf-q').oninput = e => $$('.filelist [data-f]').forEach(d => d.classList.toggle('hidden', !d.dataset.f.toLowerCase().includes(e.target.value.toLowerCase())));
  $$('.filelist [data-f]').forEach(d => d.onclick = () => openCfg(d.dataset.f));
  $$('[data-raw]').forEach(b => b.onclick = () => { S.cfg.raw = b.dataset.raw === '1'; $$('[data-raw]').forEach(x => x.classList.toggle('on', x === b)); if (S.cfg.file) openCfg(S.cfg.file); });
  $('#cf-save').onclick = saveCfg;
  const want = S.cfg.file || (S.cfg.hint && (files.find(f => f.rel.toLowerCase().startsWith(S.cfg.hint.toLowerCase())) || {}).rel);
  S.cfg.hint = null;
  if (want && files.find(f => f.rel === want)) openCfg(want);
};

async function drawChanged() {
  const list = await api('config:changed');
  const area = $('#cf-area');
  if (!list.length) { area.innerHTML = `<div class="body">${emptyState('Everything is on defaults', 'No setting in this modpack differs from what its mod ships with.')}</div>`; return; }
  const byFile = new Map(); list.forEach((e, i) => { if (!byFile.has(e.file)) byFile.set(e.file, []); byFile.get(e.file).push({ ...e, i }); });
  area.innerHTML = `<div class="body"><p class="muted" style="margin-top:0">${plural(list.length, 'setting')} in ${plural(byFile.size, 'file')} differ from their defaults. These are what make this modpack yours, and what a preset would carry.</p>
    ${[...byFile].map(([f, es]) => `<div class="group-h">${esc(f.replace(/\.cfg$/, ''))} <span>${es.length}</span></div><div class="manifest">${es.map(e => `
      <label class="cfgd-row"><input type="checkbox" data-ch="${e.i}"><span class="cfgd-key"><b>${esc(e.key.replace(/([a-z])([A-Z])/g, '$1 $2'))}</b><small>${esc(e.section)}</small></span><span class="cfgd-val"><s>${esc(e.default)}</s>${ic('chev', 'rot')}<b>${esc(e.value)}</b></span></label>`).join('')}</div>`).join('')}</div>
    <div class="cmp-apply"><div><b id="ch-n">Nothing selected</b><span class="faint">Ticked settings go back to the mod’s default. A snapshot is saved first.</span></div><button class="btn" id="ch-save">${ic('layers')}Save these as a preset</button><button class="btn danger" id="ch-reset" disabled>Reset to default</button></div>`;
  const sel = () => $$('[data-ch]', area).filter(c => c.checked).map(c => list[+c.dataset.ch]);
  $$('[data-ch]', area).forEach(c => c.onchange = () => { const n = sel().length; $('#ch-n').textContent = n ? `${plural(n, 'setting')} selected` : 'Nothing selected'; $('#ch-reset').disabled = !n; });
  $('#ch-reset').onclick = async () => { await api('config:resetDefaults', sel()); toast('Settings reset', 'ok'); drawChanged(); };
  $('#ch-save').onclick = () => savePresetDialog([...byFile.keys()]);
}

async function drawConfigCompare() {
  const packs = (await api('profiles:list')).filter(p => p.name !== S.profile.name);
  const area = $('#cf-area');
  area.innerHTML = `<div class="bar"><select id="cc-pack"><option value="">Compare settings with…</option>${packs.map(p => `<option ${S.cfgCompare === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div><div class="body" id="cc-body"></div>`;
  $('#cc-pack').onchange = e => { S.cfgCompare = e.target.value; drawConfigCompare(); };
  const body = $('#cc-body');
  if (!S.cfgCompare) { body.innerHTML = emptyState('Pick a modpack', 'See every setting that differs between this modpack and another one, then copy the ones you want over.'); return; }
  const diff = await api('config:compare', S.cfgCompare);
  if (!diff.length) { body.innerHTML = emptyState('Same settings', `${esc(S.profile.name)} and ${esc(S.cfgCompare)} have identical config files.`); return; }
  const rows = []; // flat list for selection
  body.innerHTML = `<div class="cc-legend"><span>${esc(S.profile.name)}</span><span>${esc(S.cfgCompare)}</span></div>` + diff.map(d => {
    if (d.status !== 'differs') { const i = rows.push({ file: d.file }) - 1; return `<div class="manifest cc-file"><label class="cfgd-row"><input type="checkbox" data-cc="${i}" ${d.status === 'only-b' ? 'checked' : ''}><span class="cfgd-key"><b>${esc(d.file)}</b><small>${d.status === 'only-a' ? `only in ${esc(S.profile.name)}` : d.status === 'only-b' ? `only in ${esc(S.cfgCompare)}; tick to copy it here` : 'contents differ'}</small></span><span></span></label></div>`; }
    return `<div class="group-h">${esc(d.file.replace(/\.cfg$/, ''))} <span>${plural(d.entries.length, 'difference')}</span></div><div class="manifest">${d.entries.map(e => { const i = rows.push({ file: d.file, section: e.section, key: e.key }) - 1; return `
      <label class="cfgd-row cc"><input type="checkbox" data-cc="${i}" ${e.b !== null && e.a !== null ? 'checked' : ''} ${e.b === null || e.a === null ? 'disabled' : ''}><span class="cfgd-key"><b>${esc(e.key.replace(/([a-z])([A-Z])/g, '$1 $2'))}</b><small>${esc(e.section)}${e.default ? `, default ${esc(e.default)}` : ''}</small></span><span class="cc-a">${e.a === null ? '<i>missing</i>' : esc(e.a)}</span><span class="cc-b">${e.b === null ? '<i>missing</i>' : esc(e.b)}</span></label>`; }).join('')}</div>`;
  }).join('');
  area.insertAdjacentHTML('beforeend', `<div class="cmp-apply"><div><b id="cc-n"></b><span class="faint">Ticked values are copied from ${esc(S.cfgCompare)} into ${esc(S.profile.name)}. A snapshot is saved first.</span></div><button class="btn primary" id="cc-copy">Copy selected here</button></div>`);
  const sel = () => $$('[data-cc]', body).filter(c => c.checked && !c.disabled).map(c => rows[+c.dataset.cc]);
  const upd = () => { const n = sel().length; $('#cc-n').textContent = n ? `${plural(n, 'change')} selected` : 'Nothing selected'; $('#cc-copy').disabled = !n; };
  $$('[data-cc]', body).forEach(c => c.onchange = upd); upd();
  $('#cc-copy').onclick = async () => { const n = await api('config:copyFrom', S.cfgCompare, sel()); toast(`Copied ${plural(n, 'setting')}`, 'ok'); drawConfigCompare(); };
}

async function savePresetDialog(changedFiles) {
  const files = await api('config:list');
  const changed = changedFiles || [...new Set((await api('config:changed')).map(c => c.file))];
  const r = await modal({ title: 'Save settings as a preset', body: `
    <label class="field"><span>Name</span><input type="text" id="ps-name" placeholder="Hard mode"></label>
    <label class="field"><span>Description</span><input type="text" id="ps-desc" placeholder="What these settings are for"></label>
    <div class="seg" style="margin-bottom:10px"><button data-pw="changed" class="on">Files I changed (${changed.length})</button><button data-pw="all">All files (${files.length})</button></div>
    <p class="faint">Presets live outside your modpacks, so you can apply them to any modpack or send them to friends.</p>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Save preset', primary: true, value: bg => ({ name: $('#ps-name', bg).value.trim(), description: $('#ps-desc', bg).value.trim(), which: $('[data-pw].on', bg).dataset.pw }) }],
    onMount: bg => $$('[data-pw]', bg).forEach(b => b.onclick = () => $$('[data-pw]', bg).forEach(x => x.classList.toggle('on', x === b))) });
  if (!r) return;
  if (!r.name) { toast('Give the preset a name.', 'err'); return; }
  const res = await api('presets:save', r.name, { description: r.description, files: r.which === 'changed' ? changed : null });
  toast(`Saved preset “${r.name}” with ${plural(res.files, 'file')}`, 'ok');
}

async function presetsDialog() {
  const list = await api('presets:list');
  const r = await modal({ title: 'Config presets', wide: true, body: list.length ? `<p>Apply a saved set of settings to <b>${esc(S.profile.name)}</b>. Files in the preset replace the matching ones here, and a snapshot is saved first.</p>
    <div class="plan presets">${list.map(p => `<div><span><b>${esc(p.name)}</b><br><small>${esc(p.description || `${plural(p.files.length, 'file')}, from ${p.from || 'another modpack'}`)}, saved ${ago(p.created)}</small></span><span class="v"><button class="btn sm primary" data-pa="${p.id}">Apply</button> <button class="btn sm icon quiet" data-pe="${p.id}" title="Export">${ic('upload')}</button> <button class="btn sm icon quiet" data-pd="${p.id}" title="Delete">${ic('trash')}</button></span></div>`).join('')}</div>`
    : `<p>No presets yet. Save the settings you like as a preset, like “Hard mode” or “Chill night”, and switch between them or share them.</p>`,
    buttons: [{ label: 'Import preset', value: 'import', quiet: true }, { label: 'Close', value: null }, { label: 'Save current settings…', primary: true, value: 'save' }],
    onMount: (bg, close) => {
      $$('[data-pa]', bg).forEach(b => b.onclick = async () => { const n = await api('presets:apply', b.dataset.pa); close(null); toast(`Applied preset (${plural(n, 'file')})`, 'ok'); if (S.view === 'config') VIEWS.config(); });
      $$('[data-pe]', bg).forEach(b => b.onclick = async () => { const f = await api('presets:export', b.dataset.pe); if (f) toast('Preset exported', 'ok'); });
      $$('[data-pd]', bg).forEach(b => b.onclick = async () => { await api('presets:remove', b.dataset.pd); close(null); presetsDialog(); });
    } });
  if (r === 'save') savePresetDialog();
  if (r === 'import') { const m = await api('presets:import'); if (m) { toast(`Imported “${m.name}”`, 'ok'); presetsDialog(); } }
}

async function openCfg(rel) {
  S.cfg.file = rel; S.cfg.changes = new Map();
  $$('.filelist [data-f]').forEach(d => d.classList.toggle('on', d.dataset.f === rel));
  $('#cf-save').disabled = true;
  const data = S.cfg.data = await api('config:read', rel);
  const box = $('#cf-edit');
  if (S.cfg.raw || !data.sections) {
    box.style.padding = '0';
    box.innerHTML = `<textarea class="rawedit" id="cf-text" spellcheck="false">${esc(data.text)}</textarea>`;
    $('#cf-text').oninput = () => { $('#cf-save').disabled = false; };
    return;
  }
  box.style.padding = '';
  box.innerHTML = data.sections.map(s => `<h3>${esc(s.name)}</h3>${s.entries.map(e => {
    const id = `cfe-${e.line}`;
    const acc = e.acceptable && !/range|from .* to/i.test(e.acceptable) ? e.acceptable.split(',').map(x => x.trim()) : null;
    let ctl;
    if (/^bool/i.test(e.type) || /^(true|false)$/i.test(e.value.trim())) ctl = `<input type="checkbox" class="toggle" id="${id}" ${e.value.trim().toLowerCase() === 'true' ? 'checked' : ''}>`;
    else if (acc && acc.length > 1 && !/,/.test(e.value)) ctl = `<select id="${id}">${acc.map(a => `<option ${a === e.value.trim() ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>`;
    else ctl = `<input type="text" id="${id}" value="${esc(e.value)}">`;
    const range = e.acceptable && /from .* to/i.test(e.acceptable) ? e.acceptable.replace(/^From/i, 'allowed').replace(/ to /i, ' to ') : '';
    return `<div class="entry" data-line="${e.line}" data-key="${esc(e.key)}"><div><div class="k">${esc(e.key.replace(/([a-z])([A-Z])/g, '$1 $2'))}</div>${e.description ? `<div class="d">${esc(e.description)}</div>` : ''}<div class="def">${e.default ? `Default ${esc(e.default)}` : ''}${range ? `, ${esc(range)}` : ''}</div></div><div class="ctl">${ctl}</div></div>`;
  }).join('')}`).join('');
  $$('.entry', box).forEach(row => {
    const c = $('input,select', row);
    c.addEventListener(c.type === 'checkbox' ? 'change' : 'input', () => {
      S.cfg.changes.set(+row.dataset.line, { line: +row.dataset.line, key: row.dataset.key, value: c.type === 'checkbox' ? String(c.checked) : c.value });
      row.classList.add('changed');
      $('#cf-save').disabled = false;
    });
  });
}
async function saveCfg() {
  if (S.cfg.raw || !S.cfg.data.sections) await api('config:writeRaw', S.cfg.file, $('#cf-text').value);
  else await api('config:writeValues', S.cfg.file, [...S.cfg.changes.values()]);
  toast(`Saved ${S.cfg.file}`, 'ok');
  openCfg(S.cfg.file);
}

// ================= LOGS =================
VIEWS.logs = async () => {
  const bep = await api('logs:bepinexSettings').catch(() => null);
  const lvls = ['fatal', 'error', 'warning', 'message', 'info', 'debug'];
  $('#main').innerHTML = header('Logs', 'The game log streams here live while you play.',
    `<button class="btn" id="lg-copy">${ic('copy')}Copy</button><button class="btn" id="lg-save">${ic('download')}Save</button><button class="btn quiet" id="lg-clear">Clear</button>`) +
    `<div class="bar"><div class="seg">${[['bepinex', 'Mod loader'], ['player', 'Unity'], ['app', 'Quota']].map(([k, l]) => `<button data-src="${k}" class="${S.logSource === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${searchBox('lg-q', 'Filter and highlight', S.logFilter)}
      <div class="lv">${lvls.map(l => `<button data-lv="${l}" class="${S.logLevels[l] ? 'on' : ''}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div></div>
    ${bep && S.logSource === 'bepinex' ? `<div class="bx"><span>BepInEx for this modpack</span>
      <label><input type="checkbox" class="toggle" id="bx-con" ${bep.console ? 'checked' : ''}>Console window</label>
      <label><input type="checkbox" class="toggle" id="bx-unity" ${bep.unityLog ? 'checked' : ''}>Include Unity messages</label>
      <label>Save to disk <select id="bx-disk">${[['Fatal, Error, Warning', 'Problems only'], ['Fatal, Error, Warning, Message, Info', 'Normal'], ['All', 'Everything']].map(([v, l]) => `<option value="${v}" ${bep.diskLevel === v ? 'selected' : ''}>${l}</option>`).join('')}${['Fatal, Error, Warning', 'Fatal, Error, Warning, Message, Info', 'All'].includes(bep.diskLevel) ? '' : `<option selected>${esc(bep.diskLevel)}</option>`}</select></label></div>` : ''}
    <div class="logwrap"><div class="logbox" id="lg-box"></div><div class="logfoot"><code id="lg-file"></code></div></div>`;
  $$('[data-src]').forEach(c => c.onclick = () => { S.logSource = c.dataset.src; VIEWS.logs(); });
  $$('[data-lv]').forEach(c => c.onclick = () => { S.logLevels[c.dataset.lv] = !S.logLevels[c.dataset.lv]; c.classList.toggle('on'); drawLog(); });
  $('#lg-q').oninput = e => { S.logFilter = e.target.value; drawLog(); };
  $('#lg-copy').onclick = () => { navigator.clipboard.writeText(S.logText); toast('Log copied', 'ok'); };
  $('#lg-save').onclick = async () => { const f = await api('logs:export', S.logText); if (f) toast(`Saved ${f}`, 'ok'); };
  $('#lg-clear').onclick = () => { S.logText = ''; drawLog(); };
  if ($('#bx-con')) {
    $('#bx-con').onchange = e => api('logs:setBepinex', { console: e.target.checked }).then(() => toast(`BepInEx console ${e.target.checked ? 'on' : 'off'} from the next launch`));
    $('#bx-unity').onchange = e => api('logs:setBepinex', { unityLog: e.target.checked });
    $('#bx-disk').onchange = e => api('logs:setBepinex', { diskLevel: e.target.value });
  }
  S.logText = '';
  if (S.logSource === 'app') {
    const lines = await api('logs:app');
    S.logText = lines.map(fmtAppLine).join('\n');
    $('#lg-file').textContent = S.settings.resolved.logs;
    drawLog();
  } else {
    $('#lg-file').textContent = await api('logs:tail', S.logSource);
  }
};
const fmtAppLine = l => `[${l.level === 'warn' ? 'Warning' : l.level[0].toUpperCase() + l.level.slice(1)}: Quota] ${new Date(l.t).toLocaleTimeString()} ${l.msg}`;
function drawLog() {
  const box = $('#lg-box'); if (!box) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const q = S.logFilter.toLowerCase();
  const out = [];
  for (const line of S.logText.split(/\r?\n/).slice(-6000)) {
    const m = line.match(/^\[(\w+)\s*:\s*([^\]]*)\]/);
    const lv = m ? m[1].toLowerCase() : 'info';
    if (S.logLevels[lv] === false) continue;
    if (q && !line.toLowerCase().includes(q)) continue;
    let html = esc(line);
    if (m) html = html.replace(/^\[([^\]]*)\]/, '<span class="src">[$1]</span>');
    if (q) html = html.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), s => `<mark>${s}</mark>`);
    out.push(`<div class="l-${lv}">${html}</div>`);
  }
  box.innerHTML = out.join('') || `<div class="faint">${S.logSource === 'bepinex' ? 'No log yet. Start the game with mods and it shows up here.' : 'Nothing logged yet.'}</div>`;
  if (atBottom) box.scrollTop = box.scrollHeight;
}

// ================= SETTINGS =================
VIEWS.settings = async () => {
  S.settings = await api('settings:get');
  const s = S.settings, st = await api('folders:stats'), d = S.detect || {};
  const row = (t, h, c) => `<div class="s-row"><div><div class="t">${t}</div>${h ? `<div class="h">${h}</div>` : ''}</div><div class="c">${c}</div></div>`;
  const tg = k => `<input type="checkbox" class="toggle" data-set="${k}" ${s[k] ? 'checked' : ''}>`;
  const folder = (k, t, h) => row(t, h, `<div class="folder"><span class="path" title="${esc(st[k].path)}">${esc(st[k].path)}</span><span class="size">${bytes(st[k].bytes)}</span>
      ${k !== 'logs' ? `<button class="btn sm" data-move="${k}">Change</button>` : ''}<button class="btn sm icon quiet" data-open="${esc(st[k].path)}" title="Open">${ic('folder')}</button>${k !== 'profiles' ? `<button class="btn sm icon quiet" data-clear="${k}" title="Empty this folder">${ic('trash')}</button>` : ''}</div>`);
  const themeBtn = (v, label, a, b) => `<button data-tp="${v}" class="${(s.theme || 'system') === v ? 'on' : ''}"><div class="sw"><i style="background:${a}"></i><i style="background:${b}"></i><i style="background:var(--accent);flex:.35"></i></div>${label}</button>`;
  $('#main').innerHTML = header('Settings', '') + `<div class="body"><div class="settings">
    <section class="s-sec"><h2>Appearance</h2>
      ${row('Language', 'Mod names and descriptions stay as their authors wrote them.', `<select id="lang-sel" data-notr>${LANGS.map(([c, n, en]) => `<option value="${c}" ${(s.language || 'en') === c ? 'selected' : ''}>${esc(n)}${en ? ` (${esc(en)})` : ''}</option>`).join('')}</select>`)}
      ${row('Theme', 'System switches between Steel and Concrete with your Windows setting.', `<div class="theme-pick">${THEMES.map(t => themeBtn(...t)).join('')}</div>`)}
      ${row('Highlight color', 'Used for buttons, selection and the Play button.', `<div class="accent-pick">${ACCENTS.map(([c, n]) => `<button data-ac="${c}" title="${n}" style="background:${c}" class="${(s.accent || '#f2c12e').toLowerCase() === c ? 'on' : ''}"></button>`).join('')}<input type="color" id="ac-custom" value="${esc(s.accent || '#f2c12e')}" title="Pick any color"></div>`)}
      ${row('Mod list density', '', `<div class="seg"><button data-dens="comfortable" class="${s.density !== 'compact' ? 'on' : ''}">Comfortable</button><button data-dens="compact" class="${s.density === 'compact' ? 'on' : ''}">Compact</button></div>`)}
      ${row('Interface sounds', 'Soft clicks and chimes as you use Quota.', `${tg('sounds')}<input type="range" id="vol" min="0" max="100" value="${Math.round((s.volume ?? 0.35) * 100)}" ${s.sounds === false ? 'disabled' : ''}><span class="faint" id="vol-n">${Math.round((s.volume ?? 0.35) * 100)}%</span>`)}
      ${row('Startup animation', '', tg('startupAnimation'))}
      ${row('Content tab', 'Shows the creatures, moons, items and cosmetics in a modpack. The helper mod is only added to a modpack when you turn it on there.', tg('contentTab'))}
      ${row('Setup and tour', 'Go through the first-time setup again, or see the quick introduction.', `<button class="btn sm" id="setup-again">Run setup</button><button class="btn sm quiet" id="tour-again">Show the tour</button>`)}
      ${row('Text size', '', `<select data-sel="uiScale">${[[0.9, 'Small'], [1, 'Default'], [1.1, 'Large'], [1.2, 'Larger']].map(([v, l]) => `<option value="${v}" ${+s.uiScale === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
    </section>
    <section class="s-sec"><h2>Game</h2>
      ${row('Steam folder', d.steamRoot ? `Found at ${esc(d.steamRoot)}` : 'Not found automatically', `<input type="text" data-text="steamPath" placeholder="Detect automatically" value="${esc(s.steamPath)}"><button class="btn sm" data-pick="steamPath">Browse</button>`)}
      ${row('Game folder', d.game ? `Found in ${esc(d.game.library || 'a folder you chose')}` : 'Not found automatically', `<input type="text" data-text="gamePath" placeholder="Detect automatically" value="${esc(s.gamePath)}"><button class="btn sm" data-pick="gamePath">Browse</button><button class="btn sm icon quiet" id="redetect" title="Scan again">${ic('refresh')}</button>`)}
      ${row('Installed version', d.installedVersion ? `${esc(d.installedVersion)}, worked out from the ${esc(d.versionSource)}. The newest known version is ${esc(d.latestVersion)}.` : 'Unknown', `<button class="btn sm" id="steam-betas">${ic('external')}Change version in Steam</button><button class="btn sm quiet" id="steam-verify">Verify game files</button>`)}
      ${row('Start the game', 'Through Steam is the most reliable. Starting the exe directly needs Steam to be running.', `<div class="seg"><button data-lm="steam" class="${s.launchMode !== 'direct' ? 'on' : ''}">Through Steam</button><button data-lm="direct" class="${s.launchMode === 'direct' ? 'on' : ''}">Run the exe</button></div>`)}
      ${row('Launch options', 'Extra arguments for the game, such as -screen-fullscreen 0', `<input type="text" data-text="extraLaunchArgs" value="${esc(s.extraLaunchArgs)}">`)}
      ${row('Minimize Quota when the game starts', '', tg('closeOnLaunch'))}
    </section>
    ${S.info.platform === 'linux' || S.info.deck ? await linuxSection(row) : ''}
    <section class="s-sec"><h2>Controller and Steam Deck</h2>
      ${row('Deck mode', 'Bigger text and buttons for handheld screens. Auto turns it on when Quota runs on a Steam Deck.', `<div class="seg">${[['auto', 'Auto'], ['on', 'On'], ['off', 'Off']].map(([v, l]) => `<button data-deck="${v}" class="${(s.deckMode || 'auto') === v ? 'on' : ''}">${l}</button>`).join('')}</div>`)}
      ${row('Controller navigation', 'D-pad or stick to move, A to select, B to go back, LB/RB to switch pages, Start to play, View for the console.', tg('gamepad'))}
    </section>
    <section class="s-sec"><h2>Updates</h2>
      ${row('Quota version', `${esc(S.info.version)}${S.update && S.update.newer ? `. Version ${esc(S.update.latest)} is available.` : ''}`, `<button class="btn sm" id="up-check">${ic('refresh')}Check for updates</button><button class="btn sm quiet" id="up-rel">${ic('external')}Release notes</button>`)}
      ${row('Check automatically when Quota starts', '', tg('autoCheckUpdates'))}
    </section>
    <section class="s-sec"><h2>Storage</h2><p>Move downloads or modpacks to another drive if space is tight. Quota asks whether to bring the existing files along.</p>
      ${row('Free up space', 'Removes downloads no modpack uses, unfinished downloads, old logs and, if you want, old snapshots.', `<button class="btn sm" id="st-clean">${ic('broom')}Find space to free</button>`)}
      ${row('Snapshots to keep per modpack', 'Older ones are deleted automatically.', `<select data-sel="snapshotsKeep">${[10, 25, 50, 100].map(v => `<option value="${v}" ${(+s.snapshotsKeep || 25) === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
      ${folder('profiles', 'Modpacks', 'Installed mods and configs')}
      ${folder('downloads', 'Download cache', 'Saved archives make reinstalls instant')}
      ${folder('custom', 'Custom mods', 'Your library of custom and edited mods')}
      ${folder('cache', 'Catalog cache', 'The Thunderstore mod list')}
      ${folder('logs', 'Quota logs', '')}
    </section>
    <section class="s-sec"><h2>Backup</h2><p>Keep a copy of your modpacks, custom mods and settings, or move them to another computer.</p>
      ${row('Back up everything', 'One small file. Mods are downloaded again when you restore.', `<button class="btn sm" id="bk-make">${ic('download')}Save a backup</button>`)}
      ${row('Restore a backup', '', `<button class="btn sm" id="bk-restore">${ic('history')}Choose a backup file</button>`)}
    </section>
    <section class="s-sec"><h2>Thunderstore</h2>
      ${row('Show adult content', '', tg('showNsfw'))}
      ${row('Show deprecated mods', 'Mods their authors no longer support', tg('showDeprecated'))}
      ${row('Publishing', s.thunderstoreTokenSet ? `Publishing as ${esc(s.thunderstoreTeam || 'your team')}. The token is stored encrypted on this computer.` : 'To publish modpacks, add a service account token from your Thunderstore team.', `<input type="text" id="ts-team" placeholder="Team" value="${esc(s.thunderstoreTeam || '')}" style="width:130px"><input type="password" id="ts-token" placeholder="${s.thunderstoreTokenSet ? 'Token saved' : 'Paste token'}" autocomplete="off" style="width:170px"><button class="btn sm" id="ts-save">Save</button>${s.thunderstoreTokenSet ? `<button class="btn sm quiet" id="ts-forget">Forget</button>` : ''}`)}
      ${row('Catalog', S.catalog ? `${num(S.catalog.count)} mods, updated ${ago(S.catalog.fetchedAt)}` : 'Not loaded yet', `<button class="btn sm" id="cat-sync">${ic('refresh')}Update now</button>`)}
    </section>
    <section class="s-sec"><h2>Nexus Mods</h2>
      ${row('API key', 'From nexusmods.com → Site preferences → API keys', `<input type="password" data-text="nexusApiKey" value="${esc(s.nexusApiKey)}" placeholder="Paste your personal key"><button class="btn sm" id="nx-test">Test</button>`)}
      ${row('Open “Mod manager download” links in Quota', '', tg('handleNxm'))}
    </section>
    <section class="s-sec"><h2>Health check</h2>
      ${row('Shared conflict list', 'A JSON link your group maintains, e.g. [{"a":"Author-ModA","b":"Author-ModB","reason":"…"}]', `<input type="text" data-text="compatRulesUrl" value="${esc(s.compatRulesUrl)}" placeholder="https://">`)}
      ${row('Your conflict rules', plural((s.compatRules || []).length, 'rule'), `<button class="btn sm" id="rules-edit">${ic('edit')}Edit</button>`)}
    </section>
    <section class="s-sec"><h2>Logging</h2>
      ${row('Quota log detail', '', `<select data-sel="appLogLevel">${[['debug', 'Everything'], ['info', 'Normal'], ['warn', 'Warnings and errors'], ['error', 'Errors only']].map(([v, l]) => `<option value="${v}" ${s.appLogLevel === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
      ${row('Open the game console when the game starts', 'A live log inside Quota, instead of BepInEx’s separate console window', tg('showConsoleOnLaunch'))}
      ${row('Switch to Logs when the game starts', '', tg('logPanelOnLaunch'))}
    </section>
    <section class="s-sec"><h2>Game versions</h2><p>Quota uses these release dates to work out your game version and to match mod versions to it. Add new updates as they come out.</p>
      <table class="vt" id="vt"><tr><th style="width:80px">Version</th><th>Name</th><th style="width:130px">Released</th><th style="width:110px">Steam branch</th><th style="width:36px"></th></tr>
      ${S.versions.map((v, i) => `<tr><td><input value="${esc(v.id)}" data-vi="${i}" data-vk="id"></td><td><input value="${esc(v.name)}" data-vi="${i}" data-vk="name"></td><td><input value="${esc(v.date)}" data-vi="${i}" data-vk="date"></td><td><input value="${esc(v.branch || '')}" data-vi="${i}" data-vk="branch"></td><td><button class="btn sm icon quiet" data-vdel="${i}" title="Remove">${ic('x')}</button></td></tr>`).join('')}</table>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" id="vt-add">${ic('plus')}Add version</button><button class="btn sm primary" id="vt-save">Save versions</button><button class="btn sm quiet" id="vt-reset">Restore defaults</button></div>
    </section>
    <section class="s-sec"><h2>Help</h2>
      ${row('Report a problem', 'Saves the logs and details someone needs to help you, in one file.', `<button class="btn sm" id="rp-open">${ic('bug')}Report a problem</button>`)}
    </section>
    <p class="faint">Quota ${esc(S.info.version)}. Not affiliated with Zeekerss, Thunderstore, Nexus Mods or Valve.</p>
  </div></div>`;
  const save = setSetting;
  $$('[data-tp]').forEach(b => b.onclick = async () => { await save({ theme: b.dataset.tp }); $$('[data-tp]').forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-ac]').forEach(b => b.onclick = async () => { await save({ accent: b.dataset.ac }); $$('[data-ac]').forEach(x => x.classList.toggle('on', x === b)); $('#ac-custom').value = b.dataset.ac; });
  if ($('#ac-custom')) { $('#ac-custom').oninput = e => applyAccent(e.target.value, LIGHT_THEMES.has(document.documentElement.dataset.theme)); $('#ac-custom').onchange = async e => { await save({ accent: e.target.value }); $$('[data-ac]').forEach(x => x.classList.toggle('on', x.dataset.ac === e.target.value)); }; }
  $$('[data-dens]').forEach(b => b.onclick = async () => { await save({ density: b.dataset.dens }); $$('[data-dens]').forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-lm]').forEach(b => b.onclick = async () => { await save({ launchMode: b.dataset.lm }); $$('[data-lm]').forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-set]').forEach(c => c.onchange = () => save({ [c.dataset.set]: c.checked }));
  $$('[data-text]').forEach(c => c.onchange = () => save({ [c.dataset.text]: c.value.trim() }));
  $$('[data-sel]').forEach(c => c.onchange = () => save({ [c.dataset.sel]: ['uiScale', 'snapshotsKeep'].includes(c.dataset.sel) ? +c.value : c.value }));
  if ($('#st-clean')) $('#st-clean').onclick = cleanupDialog;
  const vol = $('#vol');
  if (vol) { vol.oninput = () => { $('#vol-n').textContent = vol.value + '%'; sfx.setVolume(vol.value / 100); }; vol.onchange = async () => { await save({ volume: vol.value / 100 }); sfx.play('success'); }; }
  $$('[data-set="sounds"]').forEach(c => c.addEventListener('change', () => { if (vol) vol.disabled = !c.checked; }));
  if ($('#tour-again')) $('#tour-again').onclick = () => { go('installed'); setTimeout(() => startTour(0), 200); };
  $('#setup-again').onclick = () => setupWizard();
  $('#lang-sel').onchange = async e => { await save({ language: e.target.value }); await applyLanguage(); VIEWS.settings(); };
  $('#bk-make').onclick = backupDialog;
  $('#bk-restore').onclick = () => restoreDialog();
  $('#rp-open').onclick = reportDialog;
  $('#ts-save').onclick = async () => { await api('ts:setToken', $('#ts-token').value.trim() || undefined, $('#ts-team').value.trim()); toast('Thunderstore account saved', 'ok'); VIEWS.settings(); };
  if ($('#ts-forget')) $('#ts-forget').onclick = async () => { await api('ts:setToken', '', undefined); toast('Token removed from this computer'); VIEWS.settings(); };
  if ($('#up-check')) $('#up-check').onclick = async () => { const u = await checkForUpdate(true); if (u && u.newer) updateDialog(); };
  if ($('#up-rel')) $('#up-rel').onclick = () => api('app:openExternal', `https://github.com/${S.info.repo}/releases`);
  $$('[data-deck]').forEach(b => b.onclick = async () => { await save({ deckMode: b.dataset.deck }); $$('[data-deck]').forEach(x => x.classList.toggle('on', x === b)); });
  if ($('#lx-fix')) $('#lx-fix').onclick = fixProtonOptions;
  $$('[data-pick]').forEach(b => b.onclick = async () => { const f = await api('app:pickFolder', 'Choose folder'); if (f) { await save({ [b.dataset.pick]: f }); await refreshDetect(); VIEWS.settings(); } });
  $$('[data-open]').forEach(b => b.onclick = () => api('app:openPath', b.dataset.open));
  $$('[data-clear]').forEach(b => b.onclick = async () => { if (await confirmBox('Empty this folder?', `Everything in <b>${esc(st[b.dataset.clear].path)}</b> will be deleted. Quota downloads it again when needed.`, 'Empty folder', true)) { await api('folders:clear', b.dataset.clear); if (b.dataset.clear === 'cache') S.catalog = null; VIEWS.settings(); } });
  $$('[data-move]').forEach(b => b.onclick = async () => {
    const f = await api('app:pickFolder', 'Choose a new folder'); if (!f) return;
    const mv = await modal({ title: 'Use this folder?', body: `<p><b>${esc(f)}</b></p><p>Move the ${bytes(st[b.dataset.move].bytes)} already in the current folder there too?</p>`, buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Leave files', value: 'switch' }, { label: 'Move files', primary: true, value: 'move' }] });
    if (!mv) return;
    await busy('Moving files…', () => api('folders:relocate', b.dataset.move, f, mv === 'move'));
    if (b.dataset.move === 'cache') S.catalog = null;
    await refreshProfile(); VIEWS.settings(); toast('Folder changed', 'ok');
  });
  $('#redetect').onclick = async () => { await refreshDetect(); VIEWS.settings(); toast('Scanned Steam libraries again'); };
  $('#steam-betas').onclick = () => api('game:openSteamBetas');
  $('#steam-verify').onclick = () => api('game:verifyFiles');
  $('#cat-sync').onclick = async () => { await busy('Updating catalog…', () => loadCatalog(true)); VIEWS.settings(); };
  $('#nx-test').onclick = async () => { try { const u = await api('nexus:validate'); toast(`Connected as ${u.name}${u.premium ? ' (premium)' : ''}`, 'ok'); } catch (e) { toast(e.message, 'err'); } };
  $('#rules-edit').onclick = async () => {
    const r = await modal({ title: 'Conflict rules', wide: true, body: `<p>Mod pairs listed here are flagged in the health check when both are enabled.</p><textarea id="rj" rows="12" spellcheck="false" style="font-family:var(--mono);font-size:12.5px">${esc(JSON.stringify(s.compatRules || [], null, 2))}</textarea>`, buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Save rules', primary: true, value: bg => $('#rj', bg).value }] });
    if (r === null) return;
    try { await save({ compatRules: JSON.parse(r) }); toast('Rules saved', 'ok'); VIEWS.settings(); } catch { toast('That isn’t valid JSON. Check the brackets and quotes.', 'err'); }
  };
  const vt = () => S.versions.map((v, i) => ({ id: $(`[data-vi="${i}"][data-vk=id]`).value.trim(), name: $(`[data-vi="${i}"][data-vk=name]`).value.trim(), date: $(`[data-vi="${i}"][data-vk=date]`).value.trim(), branch: $(`[data-vi="${i}"][data-vk=branch]`).value.trim() }));
  $('#vt-add').onclick = () => { S.versions = [...vt(), { id: 'v', name: '', date: new Date().toISOString().slice(0, 10), branch: '' }]; VIEWS.settings(); };
  $$('[data-vdel]').forEach(b => b.onclick = () => { const l = vt(); l.splice(+b.dataset.vdel, 1); S.versions = l; VIEWS.settings(); });
  $('#vt-save').onclick = async () => { S.versions = await api('game:setVersions', vt().filter(v => v.id && /^\d{4}-\d{2}-\d{2}$/.test(v.date))); await refreshDetect(); toast('Versions saved', 'ok'); };
  $('#vt-reset').onclick = async () => { S.versions = await api('game:setVersions', null); VIEWS.settings(); };
};

// ================= Linux & Steam Deck =================
async function linuxSection(row) {
  const st = await api('linux:status').catch(() => ({ linux: false }));
  if (!st.linux) return '';
  const flavor = { native: 'Native Steam', flatpak: 'Flatpak Steam', snap: 'Snap Steam' }[st.flavor] || 'Steam';
  return `<section class="s-sec"><h2>Linux and Steam Deck</h2>
    <p>${st.deck ? 'Running on a Steam Deck. ' : ''}${flavor}${st.proton ? ', game runs through Proton' : ''}. Quota launches through the right Steam automatically.</p>
    ${row('Mod loader launch option', st.overrideSet ? '<span style="color:var(--ok)">Set.</span> Proton loads BepInEx through winhttp.dll.' : 'Proton needs <code>WINEDLLOVERRIDES="winhttp=n,b" %command%</code> in the game’s launch options, or mods won’t load.',
      st.overrideSet ? `<span class="pill">${ic('check')}Ready</span>` : `<button class="btn sm primary" id="lx-fix">Set it for me</button>`)}
  </section>`;
}
async function fixProtonOptions() {
  try { const r = await api('linux:fixLaunchOptions'); toast(`Launch option set for ${plural(r.length, 'Steam account')}`, 'ok'); if (S.view === 'settings') VIEWS.settings(); renderLinuxCallout(); }
  catch (e) { toast(e.message, 'err'); }
}
async function renderLinuxCallout() {
  const st = await api('linux:status').catch(() => null);
  const el = $('#linux-callout'); if (el) el.remove();
  if (!st || !st.linux || st.overrideSet || !st.proton) return;
  $('#main').insertAdjacentHTML('afterbegin', `<div id="linux-callout" class="callout warn" style="margin:16px 28px 0">${ic('warn')}<div><b>Mods won’t load under Proton yet</b><span>The game needs one Steam launch option. Close Steam, then let Quota add it.</span></div><button class="btn sm primary" id="lx-fix2">Set it for me</button></div>`);
  $('#lx-fix2').onclick = fixProtonOptions;
}
function applyDeck() {
  const m = S.settings.deckMode || 'auto';
  const on = m === 'on' || (m === 'auto' && S.info.deck);
  document.body.classList.toggle('deck', on);
}

// ================= launching =================
async function launch(vanilla, { skipCheck = false } = {}) {
  if (!vanilla && !skipCheck) {
    const res = await api('compat:check').catch(() => null);
    if (res && res.counts.error) {
      const r = await modal({ title: 'This modpack has problems', body: `<p>${res.counts.error === 1 ? 'This issue' : 'These issues'} will probably stop the game or some mods from loading:</p><div class="plan">${res.issues.filter(i => i.severity === 'error').map(i => `<div><span>${esc(i.message)}</span></div>`).join('')}</div>`,
        buttons: [{ label: 'Play anyway', value: 'go', quiet: true }, { label: 'Fix problems', primary: true, value: 'review' }] });
      if (r !== 'go') { if (r === 'review') go('compat'); return; }
    }
  }
  try {
    await api('game:launch', { vanilla });
    sfx.play('launch');
    toast(vanilla ? 'Starting Lethal Company without mods' : `Starting Lethal Company with ${S.profile.name}`, 'ok');
    setRunning(true);
    if (!vanilla && S.settings.logPanelOnLaunch) { S.logSource = 'bepinex'; go('logs'); }
  } catch (e) { toast(e.message, 'err'); }
}
function setRunning(r) {
  S.gameRunning = r;
  $('#btn-launch').classList.toggle('running', r);
  $('.launch-label').textContent = r ? 'Game running' : 'Play modded';
  renderDock();
}

// ================= game console (docked) =================
let gconsole = null;
function showConsole(show = true) {
  const dock = $('#console-dock');
  if (show && !gconsole) {
    gconsole = mountConsole($('#console-root'), { onClose: () => showConsole(false), onPopout: async () => { await api('console:popout'); S.consolePopped = true; showConsole(false); } });
    $('#console-root').addEventListener('gc-stats', e => { $('#console-badge').textContent = e.detail.errors || ''; });
  }
  dock.classList.toggle('hidden', !show);
  $('#btn-console').classList.toggle('on', show);
  if (show && gconsole) gconsole.setName(S.profile.name);
}
function initConsoleResize() {
  document.documentElement.style.setProperty('--console-h', (S.settings.consoleHeight || 300) + 'px');
  $('#cd-grip').onmousedown = e => {
    const startY = e.clientY, startH = $('#console-dock').offsetHeight;
    const mv = ev => { const h = Math.max(140, Math.min(innerHeight - 260, startH + startY - ev.clientY)); document.documentElement.style.setProperty('--console-h', h + 'px'); };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); api('settings:set', { consoleHeight: $('#console-dock').offsetHeight }); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  };
}
window.quota.on('console-open', o => { if (!o.show) return; if (S.consolePopped) { api('console:popout'); return; } showConsole(true); gconsole && gconsole.start(); });

// ================= events =================
window.quota.on('install-progress', p => {
  if (p.stage === 'done') { progress(null); return; }
  if (p.stage === 'error') { toast(`${short(p.mod)}: ${p.error}`, 'err'); return; }
  const base = p.total ? ((p.index - 1) / p.total) * 100 : 0;
  const within = p.received && p.bytes ? Math.min(1, p.received / p.bytes) : 0;
  if (p.version) S.dlVersion = p.version;
  progress(`Installing ${short(p.mod)}${S.dlVersion && p.received == null ? ' ' + S.dlVersion : ''} (${p.index} of ${p.total})${p.received ? ` · ${bytes(p.received)}${p.bytes ? ` of ${bytes(p.bytes)}` : ''}` : ''}`, base + (within * 100) / (p.total || 1));
});
window.quota.on('catalog-progress', p => progress(p.stage, p.pct ?? 30));
window.quota.on('game-log', chunk => {
  if (S.view !== 'logs' || S.logSource === 'app') return;
  S.logText = chunk.reset ? chunk.text : S.logText + chunk.text;
  if (S.logText.length > 3e6) S.logText = S.logText.slice(-2e6);
  drawLog();
});
window.quota.on('app-log', l => { if (S.view === 'logs' && S.logSource === 'app') { S.logText += '\n' + fmtAppLine(l); drawLog(); } });
window.quota.on('game-state', async s => {
  const was = S.gameRunning;
  setRunning(s.running);
  if (was && !s.running) {
    const r = await api('crash:analyze').catch(() => null);
    const errs = r ? r.groups.filter(g => g.severity === 'error').length : 0;
    $('#nav-trouble-count').textContent = errs || '';
    const bis = await api('bisect:state').catch(() => null);
    if (bis && !bis.finished) { S.tsTab = 'bisect'; go('troubleshoot'); toast('Game closed. Did the problem happen?', 'info'); return; }
    if (r && (r.session.crashed || errs)) { const t = document.createElement('div'); toast(r.session.crashed ? 'The game crashed. Open Troubleshoot to see why.' : `${errs === 1 ? 'One mod' : errs + ' mods'} had problems last session. See Troubleshoot.`, 'err'); void t; }
  }
});
window.quota.on('os-theme', t => { S.osDark = t.dark; applyTheme(); });
window.quota.on('goto', async g => { await refreshProfile(); go(g.view); if (g.message) toast(g.message, 'err'); });
window.quota.on('profile-changed', async () => { await refreshProfile(); if (S.view === 'installed') drawInstalled(); });
window.quota.on('nxm', async url => {
  try { const link = await api('nexus:handleNxm', url); await nexusInstall(link.modId, link); }
  catch (e) { toast(e.message, 'err'); }
});
window.quota.on('open-r2z', async file => { try { importPreview(await api('pack:previewPath', file)); } catch (e) { toast(e.message, 'err'); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { S.osDark = e.matches; applyTheme(); });

// ================= interface sounds =================
document.addEventListener('click', e => {
  const b = e.target.closest('button, .tile, .row[data-full], .chip, label.check, .seg button');
  if (!b || b.closest('#nav') || b.id === 'btn-launch' || b.closest('.mf')) return;
  sfx.play('click');
}, true);
document.addEventListener('change', e => { if (e.target.matches('input.toggle, input[type=checkbox]')) sfx.play(e.target.checked ? 'on' : 'off'); }, true);

// ================= NOTES AND PINS =================
async function setPin(m, on) {
  await api('mods:setMeta', m.full_name, { pinned: on });
  await refreshProfile();
  if (S.view === 'installed') VIEWS.installed();
  if (S.selected === m.full_name) openDetail(m.full_name);
  toast(on ? `Keeping ${short(m.full_name)} at ${m.version}. Update all will skip it.` : `${short(m.full_name)} will update again`, 'ok');
}
async function noteDialog(m) {
  const r = await modal({ title: `Note for ${short(m.full_name)}`, body: `
    <label class="field"><span>Note</span><textarea id="nd" rows="4" maxlength="500" placeholder="For example: 1.8.0 breaks with TerminalPlus, keep this version" data-notr>${esc(m.note || '')}</textarea><small>Notes travel with modpack files and backups, so your crew sees them too.</small></label>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, ...(m.note ? [{ label: 'Remove note', value: '' }] : []), { label: 'Save note', primary: true, value: bg => $('#nd', bg).value }] });
  if (r === null) return;
  await api('mods:setMeta', m.full_name, { note: r });
  await refreshProfile();
  if (S.view === 'installed') drawInstalled();
  toast(r.trim() ? 'Note saved' : 'Note removed', 'ok');
}

// ================= FOLLOW A CREW'S MODPACK =================
async function refreshFollowBadge() {
  const list = await api('profiles:list').catch(() => []);
  const n = list.filter(p => p.follow && p.follow.available).length;
  $('#nav-profiles-count').textContent = n || '';
  return n;
}
async function followDialog(prefill = '') {
  const input = await modal({ title: 'Follow a modpack', body: `
    <p>Paste the link your crew shared. Quota sets up the modpack, then checks it now and then. When the host changes something, you see what changed and update with one click.</p>
    <label class="field"><span>Link</span><input type="text" id="fl-in" value="${esc(prefill)}" placeholder="https://thunderstore.io/c/lethal-company/p/Team/Modpack/"></label>
    <div class="hint-grid">
      <div>${ic('upload')}<span><b>A Thunderstore modpack</b><small>The page link, or its name like Team-Modpack. Updates arrive when the host publishes a new version.</small></span></div>
      <div>${ic('file')}<span><b>A modpack file online</b><small>A link to a .quotapack, .r2z or modlist file. Dropbox, Google Drive and GitHub links work. Updates arrive when the file changes.</small></span></div>
    </div>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Look it up', primary: true, value: bg => $('#fl-in', bg).value.trim() || null }],
    onMount: (bg, close) => $('#fl-in', bg).addEventListener('keydown', e => e.key === 'Enter' && close($('#fl-in', bg).value.trim() || null)) });
  if (!input) return;
  let prev;
  try { prev = await busy('Looking up the modpack…', () => api('follow:preview', input)); } catch { return followDialog(input); }
  const known = prev.mods.filter(m => m.known), unknown = prev.mods.filter(m => !m.known);
  const everyone = prev.mods.filter(m => m.side === 'everyone').length;
  const name = await modal({ title: `Follow ${prev.label}?`, wide: true, body: `
    ${prev.cover ? `<div class="imp-cover" style="background-image:url('${prev.cover}')"></div>` : ''}
    <label class="field"><span>Save as</span><input type="text" id="fl-name" value="${esc(prev.label)}"></label>
    <p>${prev.by ? `From <b>${esc(prev.by)}</b>. ` : ''}${plural(prev.mods.length, 'mod')}${prev.version ? `, version ${esc(prev.version)}` : ''}${prev.configs ? `, with the host’s settings for ${plural(prev.configs, 'mod')}` : ''}.${everyone ? ` ${everyone} of them every player needs.` : ''}</p>
    <div class="plan">${prev.mods.map(m => `<div>${img(m.icon, '')}<span>${esc(short(m.id))}</span>${sideChip(m.side)}${!m.known ? '<small style="color:var(--warn)">not on Thunderstore</small>' : ''}<span class="v">${esc(m.version)}</span></div>`).join('')}</div>
    ${unknown.length ? `<p style="color:var(--warn)">${unknown.length === 1 ? 'One mod isn’t' : unknown.length + ' mods aren’t'} on Thunderstore and will need to be added by hand.</p>` : ''}`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: `Follow and download ${known.length}`, primary: true, value: bg => $('#fl-name', bg).value.trim() || prev.label }] });
  if (!name) return;
  const res = await busy('Setting up the modpack…', () => api('follow:create', prev.src, name));
  toast(`Following ${prev.label}. Quota will let you know when it changes.`, 'ok');
  await refreshProfile(); refreshCompatBadge(); refreshCustomBadge();
  if (res.manual.length) await modal({ title: 'A few mods need you', body: `<p>These came from outside Thunderstore, so Quota can’t download them:</p><div class="plan">${res.manual.map(m => `<div><span>${esc(short(m.id))}</span><span class="v">${esc(m.source)}</span></div>`).join('')}</div>` });
  go('installed');
}
async function followReview(name) {
  let r;
  try { r = (await busy('Checking the crew’s modpack…', () => api('follow:check', name, { force: true })))[0]; } catch { return; }
  if (!r || (!r.diff.changes.length && !r.configs.length)) { toast('Already up to date with the crew', 'ok'); refreshFollowBadge(); if (S.view === 'profiles') VIEWS.profiles(); return; }
  const d = r.diff;
  const row = (c, i) => `<label class="cmp-row ${c.kind}"><input type="checkbox" data-fc="${i}" ${c.kind === 'remove' && c.library ? '' : 'checked'}><span class="cmp-sign">${ic(KIND[c.kind].icon)}</span>${img(c.icon)}
    <span class="r-main"><span class="r-name"><strong>${esc(short(c.id))}</strong><em>${esc(owner(c.id))}</em>${c.library ? '<span class="pill">Library</span>' : sideChip(c.side)}</span></span><span class="cmp-what">${esc(KIND[c.kind].verb(c))}</span></label>`;
  const res = await modal({ title: `What changed in ${r.label}`, wide: true, body: `
    <p>The host changed the modpack since you last updated <b>${esc(name)}</b>. Untick anything you want to keep as it is.</p>
    ${d.blocking ? `<div class="callout warn">${ic('warn')}<div><b>${d.blocking === 1 ? 'One change is' : d.blocking + ' changes are'} in mods everyone needs</b><span>Take these, or you may not be able to join the crew’s lobby.</span></div></div>` : ''}
    ${d.changes.length ? `<div class="manifest follow-list">${d.changes.map(row).join('')}</div>` : '<p class="faint">No mod changes, only settings.</p>'}
    ${r.configs.length ? `<p><label class="check"><input type="checkbox" id="fr-cfg" checked> Also take the host’s settings (${plural(r.configs.length, 'file')}). Your other settings files stay as they are.</label></p>` : ''}
    <p class="faint">Quota saves a snapshot first, so you can undo this under History.</p>`,
    buttons: [{ label: 'Not now', value: null, quiet: true }, { label: 'Update my modpack', primary: true, value: bg => ({ changes: $$('[data-fc]', bg).filter(c => c.checked).map(c => d.changes[+c.dataset.fc]), configs: $('#fr-cfg', bg) ? $('#fr-cfg', bg).checked : false }) }] });
  if (!res) return;
  const out = await busy('Updating your modpack…', () => api('follow:apply', name, res.changes, { configs: res.configs }));
  toast(`${name} matches the crew again${out.missing.length ? `. Not on Thunderstore: ${out.missing.map(m => m.full_name).join(', ')}` : ''}`, out.missing.length ? 'err' : 'ok');
  await refreshProfile(); refreshCompatBadge(); refreshFollowBadge();
  if (S.view === 'profiles') VIEWS.profiles(); else if (S.view === 'installed') VIEWS.installed();
}

// ================= PUBLISH TO THUNDERSTORE =================
async function publishDialog(name, vals = null) {
  const plan = await busy('Getting the modpack ready…', () => api('ts:plan', name));
  const v = vals || { name: plan.name, version: plan.version, description: plan.description, website: plan.website, team: plan.team, categories: plan.suggested, includeConfigs: true };
  const catOpts = plan.categories.filter(c => /modpack|client|server|misc|tweak|quality/i.test(c.name));
  const r = await modal({ title: plan.published ? `Publish a new version of ${plan.published.name}` : `Publish ${name} to Thunderstore`, wide: true, body: `
    <p>Thunderstore gets a package that lists this modpack’s ${plural(plan.deps, 'mod')}. Anyone can install it from Quota, r2modman or the Thunderstore Mod Manager, and your crew can follow it to get your changes.</p>
    <div class="pub-acct ${plan.tokenSet ? 'ok' : ''}">
      <label class="field"><span>Thunderstore team</span><input type="text" id="pb-team" value="${esc(v.team)}" placeholder="YourTeam"><small>The team the package is published under. Create one on thunderstore.io if you don’t have one.</small></label>
      <label class="field"><span>Service account token</span><input type="password" id="pb-token" placeholder="${plan.tokenSet ? 'Saved. Paste a new one to replace it' : 'tss_…'}" autocomplete="off"><small>${plan.tokenSet ? 'Quota keeps it encrypted on this computer.' : 'In your team’s settings on thunderstore.io, add a service account and paste its token here. Quota keeps it encrypted on this computer.'} <a href="#" id="pb-teams">Open team settings</a></small></label>
    </div>
    <div class="pub-grid">
      <label class="field"><span>Package name</span><input type="text" id="pb-name" value="${esc(v.name)}"><small>Letters, numbers and underscores. It becomes part of the link.</small></label>
      <label class="field"><span>Version</span><input type="text" id="pb-ver" value="${esc(v.version)}"><small>${plan.published ? `Last published ${esc(plan.published.version)}.` : 'Raise it each time you publish.'}</small></label>
    </div>
    <label class="field"><span>Description <em class="faint" id="pb-count"></em></span><input type="text" id="pb-desc" maxlength="250" value="${esc(v.description)}"></label>
    <label class="field"><span>Website, optional</span><input type="text" id="pb-web" value="${esc(v.website)}" placeholder="https://discord.gg/…"></label>
    <div class="field"><span>Categories</span><div class="pub-cats">${catOpts.map(c => `<label class="check"><input type="checkbox" data-cat="${esc(c.slug)}" ${v.categories.includes(c.slug) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div></div>
    <p><label class="check"><input type="checkbox" id="pb-cfg" ${v.includeConfigs ? 'checked' : ''}> Include this modpack’s settings, so everyone plays with the same config</label></p>
    <p class="faint">${plan.hasCover ? 'Your cover image becomes the package icon.' : 'There’s no cover image, so the package gets the Quota logo as its icon. Add a cover under Edit details to use your own.'}</p>
    ${plan.skipped.length ? `<div class="callout warn">${ic('warn')}<div><b>Left out: ${plan.skipped.length === 1 ? 'one mod' : plan.skipped.length + ' mods'}</b><span>Thunderstore packages can only list enabled Thunderstore mods.</span><span class="skipped">${plan.skipped.map(x => `<span class="pill"><span data-notr>${esc(short(x.id))}</span><span>${esc(x.why)}</span></span>`).join('')}</span></div></div>` : ''}
    <p class="faint">Published packages are public. You can upload new versions, but a version can’t be removed once it’s out.</p>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: `Publish ${v.version}`, primary: true, value: bg => ({
      team: $('#pb-team', bg).value.trim(), token: $('#pb-token', bg).value.trim(), name: $('#pb-name', bg).value.trim(), version: $('#pb-ver', bg).value.trim(),
      description: $('#pb-desc', bg).value.trim(), website: $('#pb-web', bg).value.trim(), categories: $$('[data-cat]', bg).filter(c => c.checked).map(c => c.dataset.cat), includeConfigs: $('#pb-cfg', bg).checked }) }],
    onMount: bg => {
      const cnt = () => { $('#pb-count', bg).textContent = `${$('#pb-desc', bg).value.length}/250`; }; cnt(); $('#pb-desc', bg).oninput = cnt;
      $('#pb-ver', bg).oninput = e => { $$('.mf .btn.primary', bg)[0].textContent = `Publish ${e.target.value}`; };
      $('#pb-teams', bg).onclick = e => { e.preventDefault(); api('app:openExternal', 'https://thunderstore.io/settings/teams/'); };
    } });
  if (!r) return;
  const bad = !r.team ? 'Enter your Thunderstore team.' : !plan.tokenSet && !r.token ? 'Paste a service account token for the team.' : !/^[A-Za-z0-9_]+$/.test(r.name) ? 'The package name can only use letters, numbers and underscores.' : !/^\d+\.\d+\.\d+$/.test(r.version) ? 'The version must look like 1.0.0.' : !r.description ? 'Add a short description.' : '';
  if (bad) { toast(bad, 'err'); return publishDialog(name, r); }
  await api('ts:setToken', r.token || undefined, r.team);
  let res;
  try { res = await busy('Publishing to Thunderstore…', () => api('ts:publish', name, r)); } catch { return publishDialog(name, { ...r, token: '' }); }
  sfx.play('success');
  await modal({ title: 'Published', body: `<p><b>${esc(r.team)}/${esc(r.name)} ${esc(r.version)}</b> is on its way to Thunderstore with ${plural(res.mods, 'mod')}${res.configs ? ` and ${plural(res.configs, 'settings file')}` : ''}. It can take a minute before it shows up.</p>
    <div class="code" data-notr>${esc(res.url)}</div><p class="faint">Share this link. Friends paste it into <b>Follow a modpack</b> and get your future changes automatically.</p>`,
    buttons: [{ label: 'Open on Thunderstore', value: () => api('app:openExternal', res.url) }, { label: 'Copy link', primary: true, value: () => { navigator.clipboard.writeText(res.url); toast('Link copied', 'ok'); } }] });
  if (S.view === 'profiles') VIEWS.profiles();
}

// ================= REPORT A PROBLEM =================
async function reportDialog() {
  const parts = await api('report:parts');
  const r = await modal({ title: 'Report a problem', wide: true, body: `
    <p>Quota puts the logs and details a helper needs into one zip file. Post it in your crew’s Discord, send it to a mod author, or attach it to an issue on GitHub.</p>
    <label class="field"><span>What happened?</span><textarea id="rp-what" rows="4" placeholder="What you did, what you expected, and what happened instead. For example: the game freezes when we land on a modded moon, every time." data-notr></textarea></label>
    <div class="field"><span>What to include</span><div class="plan rp-parts">${parts.map(p => `<div class="pick ${p.available ? '' : 'off'}"><label class="check" style="flex:1;align-items:flex-start"><input type="checkbox" data-rp="${p.id}" ${p.always ? 'checked disabled' : p.available && p.on ? 'checked' : ''} ${p.available ? '' : 'disabled'} style="margin-top:3px"><span><span class="rp-l">${esc(p.label)}</span><br><small>${esc(p.detail || '')}</small></span></label>${p.size ? `<span class="v">${bytes(p.size)}</span>` : ''}</div>`).join('')}</div></div>
    <p class="faint">Your user folder is replaced with ~ in every file, and keys and tokens are left out. Logs can still mention your Steam name, so have a look before posting somewhere public.</p>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Save report', primary: true, value: bg => ({ what: $('#rp-what', bg).value, ids: $$('[data-rp]', bg).filter(c => c.checked && !c.disabled).map(c => c.dataset.rp) }) }] });
  if (!r) return;
  const f = await api('report:save', r.what, r.ids);
  if (!f) return;
  const next = await modal({ title: 'Report saved', body: `<p><b data-notr>${esc(f.split(/[\\/]/).pop())}</b> is ready, and its folder is open.</p><p>If the problem is with Quota itself, open an issue on GitHub and attach the file. For a mod, the mod’s page usually links to where its author takes reports.</p>`,
    buttons: [{ label: 'Done', value: null, quiet: true }, { label: 'Open GitHub issues', primary: true, value: 'gh' }] });
  if (next === 'gh') api('app:openExternal', `https://github.com/${S.info.repo}/issues/new`);
}

// ================= BACKUP =================
async function backupDialog() {
  const list = await api('profiles:list');
  const ok = await modal({ title: 'Back up everything', body: `
    <p>One file with all ${plural(list.length, 'modpack')}, their settings and covers, your custom mods, settings presets and Quota’s own settings. Mods are downloaded again when you restore, which keeps the file small.</p>
    <p class="faint">Your Nexus key and Thunderstore token aren’t included. Keep the file somewhere safe, like a USB stick or cloud folder.</p>`,
    buttons: [{ label: 'Cancel', value: false, quiet: true }, { label: 'Save backup', primary: true, value: true }] });
  if (!ok) return;
  const r = await busy('Backing up…', () => api('backup:create'));
  if (r) toast(`Backup saved (${bytes(r.size)})`, 'ok');
}
async function restoreDialog(file) {
  const prev = await api('backup:pick', file).catch(e => { toast(e.message, 'err'); return null; });
  if (!prev) return;
  const r = await modal({ title: 'Restore a backup', wide: true, body: `
    <p>Made ${date(prev.createdAt)} with Quota ${esc(prev.appVersion)}. Choose what to bring back.</p>
    <div class="plan">${prev.packs.map(p => `<div class="pick"><label class="check" style="flex:1"><input type="checkbox" data-rb="${esc(p.name)}" checked> <span data-notr>${esc(p.name)}</span></label><small>${p.exists ? 'Already here, ' : ''}${plural(p.mods, 'package')}</small></div>`).join('')}</div>
    ${prev.packs.some(p => p.exists) ? '<p class="faint">Modpacks you already have are added as copies, so nothing gets overwritten.</p>' : ''}
    <p><label class="check"><input type="checkbox" id="rb-set" ${prev.settings ? 'checked' : 'disabled'}> Quota settings (theme, sounds and so on)</label></p>
    <p><label class="check"><input type="checkbox" id="rb-cu" ${prev.customCount ? 'checked' : 'disabled'}> ${plural(prev.customCount, 'custom mod')}</label></p>
    <p><label class="check"><input type="checkbox" id="rb-pr" ${prev.presetCount ? 'checked' : 'disabled'}> ${plural(prev.presetCount, 'settings preset')}</label></p>`,
    buttons: [{ label: 'Cancel', value: null, quiet: true }, { label: 'Restore', primary: true, value: bg => ({ packs: $$('[data-rb]', bg).filter(c => c.checked).map(c => c.dataset.rb), settings: $('#rb-set', bg).checked, custom: $('#rb-cu', bg).checked, presets: $('#rb-pr', bg).checked }) }] });
  if (!r) return;
  const out = await busy('Restoring…', () => api('backup:restore', prev.file, r));
  if (out.settings) { S.settings = await api('settings:get'); applyTheme(); await applyLanguage(); }
  toast(`Restored ${plural(out.packs.length, 'modpack')}${out.pendingCustom.length ? `. ${plural(out.pendingCustom.length, 'custom mod')} still needed` : ''}`, 'ok');
  await refreshProfile(); refreshCompatBadge(); refreshCustomBadge();
  go(S.view);
}

// ================= SETUP =================
async function setupWizard({ first = false } = {}) {
  $('#setup')?.remove();
  const W = { step: 0, r2: null, r2pick: new Set(), backup: null, bep: true };
  const STEPS = [
    { id: 'hello', title: 'Language' }, { id: 'game', title: 'Your game' }, { id: 'look', title: 'Look and feel' },
    { id: 'storage', title: 'Storage' }, { id: 'comfort', title: 'Comfort' }, { id: 'mods', title: 'Your modpacks' }, { id: 'done', title: 'Ready' },
  ];
  const el = document.createElement('div');
  el.id = 'setup';
  document.body.appendChild(el);
  sfx.play('open');
  const s = () => S.settings;
  const toggle = (k, label, hint) => `<label class="su-opt"><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" class="toggle" data-su="${k}" ${s()[k] !== false ? 'checked' : ''}></label>`;
  const body = {
    async hello() {
      return `<h1>Welcome to Quota</h1><p class="su-lead">Let’s get you set up. It takes about a minute, and you can skip any step.</p>
        <div class="su-label">Language</div>
        <div class="lang-pick">${LANGS.map(([c, n, en]) => `<button data-lang="${c}" class="${(s().language || 'en') === c ? 'on' : ''}"><b data-notr>${esc(n)}</b>${en ? `<small data-notr>${esc(en)}</small>` : ''}</button>`).join('')}</div>`;
    },
    async game() {
      await refreshDetect();
      const d = S.detect || {};
      const lin = S.info.platform === 'linux' ? await api('linux:status').catch(() => null) : null;
      return `<h1>Your game</h1><p class="su-lead">Quota starts Lethal Company through Steam and keeps mods in their own folders, so your game files stay untouched.</p>
        ${d.gameFound ? `<div class="su-found ok">${ic('check')}<div><b>Found Lethal Company${d.installedVersion ? ` ${esc(d.installedVersion)}` : ''}</b><span data-notr>${esc(d.game.installDir)}</span></div><button class="btn sm quiet" id="su-gpick">Use another folder</button></div>`
          : `<div class="su-found warn">${ic('warn')}<div><b>Couldn’t find Lethal Company</b><span>If it’s installed, show Quota the folder. It’s usually in Steam, under steamapps, common, Lethal Company.</span></div><button class="btn sm primary" id="su-gpick">Choose the game folder</button></div>`}
        ${d.steamRoot ? `<p class="faint">Steam: <span data-notr>${esc(d.steamRoot)}</span></p>` : ''}
        ${lin && lin.linux && lin.proton && !lin.overrideSet ? `<div class="su-found warn">${ic('deck')}<div><b>One Steam setting is needed for mods under Proton</b><span>Quota can add the launch option for you. Steam has to be closed while it does.</span></div><button class="btn sm primary" id="su-proton">Add it</button></div>` : ''}`;
    },
    async look() {
      return `<h1>Look and feel</h1><p class="su-lead">Pick a theme and a highlight color. You see the change straight away.</p>
        <div class="su-label">Theme</div>
        <div class="theme-pick su-themes">${THEMES.map(([v, label, a, b]) => `<button data-tp="${v}" class="${(s().theme || 'system') === v ? 'on' : ''}"><div class="sw"><i style="background:${a}"></i><i style="background:${b}"></i><i style="background:var(--accent);flex:.35"></i></div>${label}</button>`).join('')}</div>
        <div class="su-label">Highlight color</div>
        <div class="accent-pick">${ACCENTS.map(([c, n]) => `<button data-ac="${c}" title="${n}" style="background:${c}" class="${(s().accent || '#f2c12e').toLowerCase() === c ? 'on' : ''}"></button>`).join('')}<input type="color" id="su-ac" value="${esc(s().accent || '#f2c12e')}" title="Pick any color"></div>`;
    },
    async storage() {
      const st = await api('folders:stats');
      const f = (k, t, h) => `<div class="su-folder"><div><b>${t}</b><small>${h}</small><span class="path" data-notr title="${esc(st[k].path)}">${esc(st[k].path)}</span></div><button class="btn sm" data-sumove="${k}">Change</button></div>`;
      return `<h1>Storage</h1><p class="su-lead">Modpacks and downloads can grow to a few gigabytes. If your main drive is small, put them somewhere else.</p>
        ${f('profiles', 'Modpacks', 'Installed mods and their settings')}${f('downloads', 'Downloads', 'Saved mod files, so reinstalling is instant')}${f('custom', 'Custom mods', 'Mods you add or edit yourself')}`;
    },
    async comfort() {
      return `<h1>Comfort</h1><p class="su-lead">A few things people like to set right away.</p>
        <label class="su-opt"><span><b>Interface sounds</b><small>Soft clicks and chimes as you use Quota.</small></span><span class="su-vol"><input type="range" id="su-vol" min="0" max="100" value="${Math.round((s().volume ?? 0.35) * 100)}"><input type="checkbox" class="toggle" data-su="sounds" ${s().sounds !== false ? 'checked' : ''}></span></label>
        <div class="su-opt"><span><b>Steam Deck mode</b><small>Bigger text and buttons for handheld screens.${S.info.deck ? ' This looks like a Steam Deck, so Auto turns it on.' : ''}</small></span><div class="seg">${[['auto', 'Auto'], ['on', 'On'], ['off', 'Off']].map(([v, l]) => `<button data-sudeck="${v}" class="${(s().deckMode || 'auto') === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        ${toggle('gamepad', 'Controller navigation', 'Move around Quota with a gamepad.')}
        ${toggle('contentTab', 'Content tab', 'Browse the creatures, moons, items and cosmetics in a modpack. Turned on per modpack when you want it.')}
        ${toggle('autoCheckUpdates', 'Keep Quota up to date', 'Check for a new version when Quota starts.')}`;
    },
    async mods() {
      if (!W.r2) W.r2 = await api('r2:find').catch(() => []);
      const empty = S.profile && !S.profile.mods.length;
      return `<h1>Your modpacks</h1><p class="su-lead">Bring over what you already have, or start fresh.</p>
        <div class="su-label">From r2modman or the Thunderstore Mod Manager</div>
        ${W.r2.length ? `<div class="plan su-r2">${W.r2.map((p, i) => `<div class="pick"><label class="check" style="flex:1"><input type="checkbox" data-r2="${i}" ${W.r2pick.has(i) ? 'checked' : ''}> <span data-notr>${esc(p.name)}</span></label><small>${plural(p.mods, 'mod')}, ${esc(p.app)}${p.modified ? `, used ${ago(p.modified)}` : ''}</small></div>`).join('')}</div><p class="faint">Quota downloads the same mod versions and copies the settings. Your r2modman files aren’t changed.</p>`
          : `<p class="faint su-none">No r2modman or Thunderstore Mod Manager modpacks on this computer.</p>`}
        <div class="su-label">From a Quota backup</div>
        <div class="su-found ${W.backup ? 'ok' : ''}">${ic(W.backup ? 'check' : 'history')}<div>${W.backup ? `<b>${plural(W.backup.packs.length, 'modpack')} from ${date(W.backup.createdAt)}</b><span>Restored with your settings, custom mods and presets when you finish.</span>` : `<b>Moving from another computer?</b><span>Pick the .quotabackup file you saved there.</span>`}</div><button class="btn sm" id="su-backup">${W.backup ? 'Choose another' : 'Choose backup'}</button></div>
        ${empty ? `<div class="su-label">Starting fresh</div><label class="su-opt"><span><b>Get the Default modpack ready</b><small>Installs BepInEx, the loader every mod needs.</small></span><input type="checkbox" class="toggle" id="su-bep" ${W.bep ? 'checked' : ''}></label>` : ''}`;
    },
    async done() {
      const todo = [];
      if (W.r2pick.size) todo.push(`Bring over ${plural(W.r2pick.size, 'modpack')} from r2modman`);
      if (W.backup) todo.push(`Restore ${plural(W.backup.packs.length, 'modpack')} from your backup`);
      if (W.bep && S.profile && !S.profile.mods.length && !W.r2pick.size && !W.backup) todo.push('Install BepInEx into Default');
      return `<h1>All set</h1><p class="su-lead">${todo.length ? 'When you finish, Quota will:' : 'Everything is ready. Find mods under Browse, or follow a modpack your crew shared.'}</p>
        ${todo.length ? `<ul class="su-todo">${todo.map(t => `<li>${ic('check')}<span>${t}</span></li>`).join('')}</ul>` : ''}
        <p class="faint">You can run this setup again from Settings.</p>
        <label class="check su-tour"><input type="checkbox" id="su-tour" ${first ? 'checked' : ''}> Show me around with a short tour</label>`;
    },
  };
  const finish = async (skip) => {
    const tour = !skip && $('#su-tour', el) && $('#su-tour', el).checked;
    el.classList.add('out'); setTimeout(() => el.remove(), 300);
    await api('settings:set', { firstRun: false, setupDone: true });
    S.settings.firstRun = false;
    if (skip) return;
    try {
      if (W.r2pick.size) { const names = await busy('Bringing over your modpacks…', () => api('r2:import', [...W.r2pick].map(i => W.r2[i]))); toast(`Brought over ${names.join(', ')}`, 'ok'); }
      if (W.backup) await busy('Restoring your backup…', () => api('backup:restore', W.backup.file, { packs: W.backup.packs.map(p => p.name), settings: true, custom: true, presets: true }));
      if (W.bep && S.profile && !S.profile.mods.length && !W.r2pick.size && !W.backup) { await loadCatalog(); await installFlow([{ full_name: 'BepInEx-BepInExPack' }], { silent: true }); }
    } catch { /* busy() already showed the error */ }
    S.settings = await api('settings:get'); applyTheme();
    await refreshProfile(); refreshCompatBadge(); refreshCustomBadge();
    go('installed');
    if (tour) setTimeout(() => startTour(0), 400);
  };
  const render = async () => {
    const st = STEPS[W.step];
    el.innerHTML = `<div class="su-card" role="dialog" aria-label="Set up Quota">
      <aside class="su-rail">
        <div class="su-brand"><svg class="logo" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="3"/><path d="M7 16 L17 6" /><path d="M11 18 L19 10"/><path d="M5 12 L13 4"/></svg><span>Quota setup</span></div>
        <ol>${STEPS.map((x, i) => `<li class="${i === W.step ? 'on' : i < W.step ? 'done' : ''}" data-sujump="${i}"><i>${i < W.step ? ic('check') : i + 1}</i><span>${x.title}</span></li>`).join('')}</ol>
        <p class="su-rail-foot">Everything here can be changed later in Settings.</p>
      </aside>
      <section class="su-main"><div class="su-body" data-step="${st.id}">${await body[st.id]()}</div>
        <footer class="su-foot">${W.step < STEPS.length - 1 ? `<button class="btn quiet" id="su-skipall">${first ? 'Skip setup' : 'Close'}</button>` : ''}<span class="grow"></span>
          ${W.step ? '<button class="btn" id="su-back">Back</button>' : ''}
          ${W.step < STEPS.length - 1 && W.step ? '<button class="btn quiet" id="su-skip">Skip this step</button>' : ''}
          <button class="btn primary" id="su-next">${W.step === 0 ? 'Get started' : W.step === STEPS.length - 1 ? 'Finish' : 'Continue'}</button></footer>
      </section></div>`;
    const nav = d => { W.step = Math.max(0, Math.min(STEPS.length - 1, W.step + d)); sfx.play('nav'); render(); };
    $('#su-next', el).onclick = () => W.step === STEPS.length - 1 ? finish(false) : nav(1);
    if ($('#su-back', el)) $('#su-back', el).onclick = () => nav(-1);
    if ($('#su-skip', el)) $('#su-skip', el).onclick = () => nav(1);
    if ($('#su-skipall', el)) $('#su-skipall', el).onclick = () => finish(true);
    $$('[data-sujump]', el).forEach(li => li.onclick = () => { const i = +li.dataset.sujump; if (i < W.step) { W.step = i; render(); } });
    // step wiring
    $$('[data-lang]', el).forEach(b => b.onclick = async () => { await setSetting({ language: b.dataset.lang }); await applyLanguage(); render(); });
    if ($('#su-gpick', el)) $('#su-gpick', el).onclick = async () => { const f = await api('app:pickFolder', 'Choose the Lethal Company folder'); if (f) { await setSetting({ gamePath: f }); render(); } };
    if ($('#su-proton', el)) $('#su-proton', el).onclick = async () => { await fixProtonOptions(); render(); };
    $$('[data-tp]', el).forEach(b => b.onclick = async () => { await setSetting({ theme: b.dataset.tp }); $$('[data-tp]', el).forEach(x => x.classList.toggle('on', x === b)); });
    $$('[data-ac]', el).forEach(b => b.onclick = async () => { await setSetting({ accent: b.dataset.ac }); $$('[data-ac]', el).forEach(x => x.classList.toggle('on', x === b)); $('#su-ac', el).value = b.dataset.ac; });
    if ($('#su-ac', el)) { $('#su-ac', el).oninput = e => applyAccent(e.target.value, LIGHT_THEMES.has(document.documentElement.dataset.theme)); $('#su-ac', el).onchange = e => setSetting({ accent: e.target.value }); }
    $$('[data-sumove]', el).forEach(b => b.onclick = async () => { const f = await api('app:pickFolder', 'Choose a new folder'); if (!f) return; await busy('Moving files…', () => api('folders:relocate', b.dataset.sumove, f, true)); if (b.dataset.sumove === 'cache') S.catalog = null; render(); });
    $$('[data-su]', el).forEach(c => c.onchange = () => setSetting({ [c.dataset.su]: c.checked }));
    if ($('#su-vol', el)) { const v = $('#su-vol', el); v.oninput = () => sfx.setVolume(v.value / 100); v.onchange = async () => { await setSetting({ volume: v.value / 100 }); sfx.play('success'); }; }
    $$('[data-sudeck]', el).forEach(b => b.onclick = async () => { await setSetting({ deckMode: b.dataset.sudeck }); applyDeck(); $$('[data-sudeck]', el).forEach(x => x.classList.toggle('on', x === b)); });
    $$('[data-r2]', el).forEach(c => c.onchange = () => { c.checked ? W.r2pick.add(+c.dataset.r2) : W.r2pick.delete(+c.dataset.r2); });
    if ($('#su-backup', el)) $('#su-backup', el).onclick = async () => { const p = await api('backup:pick').catch(e => { toast(e.message, 'err'); return null; }); if (p) { W.backup = p; render(); } };
    if ($('#su-bep', el)) $('#su-bep', el).onchange = e => { W.bep = e.target.checked; };
    $('#su-next', el).focus();
  };
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('.modal-bg')) finish(true); });
  W.render = render;
  window.__setup = W;
  await render();
}

// ================= startup screen =================
const splash = {
  t0: performance.now(),
  step(text, pct) { const st = $('#sp-status'); if (st) { st.textContent = text; $('#sp-fill').style.width = pct + '%'; } },
  async done() {
    const el = $('#splash'); if (!el) return;
    const quick = (() => { try { const q = sessionStorage.getItem('quota-quick-start'); sessionStorage.removeItem('quota-quick-start'); return !!q; } catch { return false; } })();
    const wait = Math.max(0, (quick || (S.settings && S.settings.startupAnimation === false) ? 0 : 1400) - (performance.now() - splash.t0));
    await new Promise(r => setTimeout(r, wait));
    this.step('Ready', 100);
    el.classList.add('out'); setTimeout(() => el.remove(), 650);
  },
};

// ================= first-run tour =================
const TOUR = [
  { title: 'Welcome to Quota', text: 'Quota installs and manages Lethal Company mods. This quick tour shows where things are. It takes under a minute.', target: null },
  { title: 'Modpacks', text: 'Each modpack is its own set of mods and settings, like one for your Friday crew and one for solo runs. Switch, create and import them here.', target: '#profile-switch', place: 'bottom' },
  { title: 'Find mods', text: 'Browse everything on Thunderstore. Quota installs whatever a mod needs automatically and shows you the plan first.', target: '[data-view=online]', place: 'right' },
  { title: 'Your mods', text: 'Installed shows what’s in the current modpack. An orange arrow means an update is waiting. Toggles switch mods on and off without uninstalling.', target: '[data-view=installed]', place: 'right' },
  { title: 'When something breaks', text: 'The Health check warns you before you play, Troubleshoot explains crashes in plain language, and History lets you undo any change.', target: '[data-view=troubleshoot]', place: 'right' },
  { title: 'Share with your crew', text: 'Send a modpack as a file or a code. Friends open it and Quota downloads everything for them.', target: '[data-view=profiles]', place: 'right' },
  { title: 'Ready when you are', text: 'Play modded starts the game with this modpack. A live console opens down here so you can see mods load.', target: '#btn-launch', place: 'top' },
];
function startTour(i = 0) {
  $('#tour')?.remove();
  if (i >= TOUR.length) { api('settings:set', { tourDone: true }); S.settings.tourDone = true; sfx.play('success'); return afterTour(); }
  const step = TOUR[i];
  const el = step.target && $(step.target);
  const wrap = document.createElement('div');
  wrap.id = 'tour';
  wrap.innerHTML = `<div class="tour-spot ${el ? '' : 'none'}"></div>
    <div class="tour-card" role="dialog" aria-label="${esc(step.title)}">
      <div class="tour-dots">${TOUR.map((_, j) => `<i class="${j === i ? 'on' : j < i ? 'past' : ''}"></i>`).join('')}</div>
      <h3>${esc(step.title)}</h3><p>${esc(step.text)}</p>
      <div class="tour-act">${i === 0 ? '<button class="btn quiet" data-t="skip">Skip tour</button>' : '<button class="btn quiet" data-t="back">Back</button>'}<span></span><button class="btn primary" data-t="next">${i === 0 ? 'Show me' : i === TOUR.length - 1 ? 'Finish' : 'Next'}</button></div>
    </div>`;
  document.body.appendChild(wrap);
  const card = $('.tour-card', wrap), spot = $('.tour-spot', wrap);
  if (el) {
    const r = el.getBoundingClientRect(), pad = 6;
    Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    const cw = 340, ch = card.offsetHeight;
    let x, y;
    if (step.place === 'right') { x = r.right + 18; y = r.top + r.height / 2 - ch / 2; }
    else if (step.place === 'bottom') { x = r.left; y = r.bottom + 16; }
    else { x = r.right - cw; y = r.top - ch - 18; }
    card.style.left = Math.max(12, Math.min(innerWidth - cw - 12, x)) + 'px';
    card.style.top = Math.max(12, Math.min(innerHeight - ch - 12, y)) + 'px';
    card.classList.add('arrow-' + step.place);
  } else card.classList.add('center');
  sfx.play(i === 0 ? 'open' : 'nav');
  wrap.querySelector('[data-t=next]').focus();
  wrap.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    if (b.dataset.t === 'skip') { api('settings:set', { tourDone: true }); S.settings.tourDone = true; wrap.remove(); return afterTour(); }
    startTour(b.dataset.t === 'back' ? i - 1 : i + 1);
  });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') wrap.querySelector('[data-t=skip],[data-t=back]').click(); if (e.key === 'ArrowRight') wrap.querySelector('[data-t=next]').click(); });
}
let afterTour = () => {};

// ================= boot =================
async function boot() {
  $$('i[data-icon]').forEach(i => i.outerHTML = ic(i.dataset.icon));
  $$('[data-win]').forEach(b => b.onclick = () => api('win:' + b.dataset.win));
  $$('#nav a').forEach(a => a.onclick = () => go(a.dataset.view));
  $('#btn-launch').onclick = () => !S.gameRunning && launch(false);
  $('#btn-vanilla').onclick = () => launch(true);
  // While the console is in its own window, this button brings it back into Quota
  $('#btn-console').onclick = () => S.consolePopped ? api('console:dock') : showConsole($('#console-dock').classList.contains('hidden'));
  window.quota.on('console-docked', p => { S.consolePopped = false; if (p && p.show) showConsole(true); });
  $('#theme-toggle').onclick = () => setSetting({ theme: LIGHT_THEMES.has(document.documentElement.dataset.theme) ? 'dark' : 'light' }).then(() => S.view === 'settings' && VIEWS.settings());
  $('#profile-switch').onclick = async () => {
    const list = await api('profiles:list');
    menu($('#profile-switch'), [
      ...list.map(p => ({ label: p.name, icon: p.name === S.profile.name ? 'check' : 'layers', on: p.name === S.profile.name, sub: plural(p.modCount, 'mod'),
        run: async () => { await api('profiles:select', p.name); await refreshProfile(); refreshCompatBadge(); go(S.view); } })),
      'sep',
      { label: 'New modpack', icon: 'plus', run: newProfileDialog },
      { label: 'Import code', icon: 'download', run: importCodeDialog },
      { label: 'Manage modpacks', icon: 'gear', run: () => go('profiles') },
    ], 'left');
  };
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'f') { const s = $('#main input[type=search]'); if (s) { e.preventDefault(); s.focus(); } }
    if (e.key === 'Escape' && !$('.modal-bg')) closeDrawer();
  });
  $('#main').innerHTML = '';
  splash.step('Loading settings', 15);
  [S.info, S.settings, S.versions] = await Promise.all([api('app:info'), api('settings:get'), api('game:versions')]);
  const quickStart = (() => { try { return !!sessionStorage.getItem('quota-quick-start'); } catch { return false; } })();
  if (S.settings.startupAnimation !== false && !quickStart) setTimeout(() => sfx.play('startup'), 150);
  if (S.info.demo) $('#demo-badge').classList.remove('hidden');
  applyTheme();
  await initI18n(S.settings.language || 'en', { collect: S.info.i18nCollect });
  initConsoleResize();
  splash.step('Reading your modpacks', 40);
  await refreshProfile();
  splash.step('Looking for Lethal Company', 70);
  await refreshDetect();
  splash.step(S.detect && S.detect.gameFound ? `Found Lethal Company ${S.detect.installedVersion || ''}` : 'Lethal Company not found yet', 90);
  go(new URLSearchParams(location.search).get('view') || 'installed');
  S.booted = true;
  await splash.done();
  const navOrder = () => $$('#nav a').map(a => a.dataset.view);
  initGamepad({
    enabled: () => S.settings.gamepad !== false,
    onBack: () => { const m = $('.menu'); if (m) { m.remove(); return; } const bg = $('.modal-bg:last-child'); if (bg) { bg.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return; } if (!$('#drawer').classList.contains('hidden')) { closeDrawer(); return; } if (S.view !== 'installed') go('installed'); },
    onPrevPage: () => { const o = navOrder(); go(o[(o.indexOf(S.view === 'compare' ? 'profiles' : S.view) - 1 + o.length) % o.length]); },
    onNextPage: () => { const o = navOrder(); go(o[(o.indexOf(S.view === 'compare' ? 'profiles' : S.view) + 1) % o.length]); },
    onStart: () => !S.gameRunning && launch(false),
    onView: () => showConsole($('#console-dock').classList.contains('hidden')),
  });
  if (S.settings.autoCheckUpdates !== false && !S.info.demo) setTimeout(() => checkForUpdate(false), 4000);
  if (S.info.platform === 'linux') setTimeout(renderLinuxCallout, 1500);
  api('crash:analyze').then(r => { if (r && r.session) $('#nav-trouble-count').textContent = r.groups.filter(g => g.severity === 'error').length || ''; }).catch(() => {});
  loadCatalog().then(async () => {
    await refreshProfile(); if (S.view === 'installed') drawInstalled(); refreshCompatBadge(); refreshCustomBadge();
    await api('follow:check').catch(() => []);
    const n = await refreshFollowBadge();
    if (n) toast(n === 1 ? 'A modpack you follow has changed. Review it under Modpacks.' : `${n} modpacks you follow have changed. Review them under Modpacks.`);
    if (S.view === 'profiles') VIEWS.profiles();
  });
  window.quota.on('task-progress', p => progress(p.n ? `${p.label} (${p.i + 1} of ${p.n})` : p.label, p.fraction != null ? p.fraction * 100 : p.n ? 5 + (p.i / p.n) * 90 : 30));
  const firstRunPrompt = async () => {
    if (!S.profile.mods.length) {
      const found = S.detect.gameFound;
      const ok = await modal({ title: found ? 'Lethal Company found' : 'Welcome to Quota', body: found
        ? `<p>Version <b>${esc(S.detect.installedVersion || 'unknown')}</b> in <b>${esc(S.detect.game.installDir)}</b>.</p><p>Your first modpack, <b>Default</b>, is ready. Mods need the BepInEx loader, so install it now?</p>`
        : `<p>Quota couldn’t find Lethal Company. You can choose the game folder in Settings.</p><p>Install the BepInEx loader into your first modpack anyway?</p>`,
        buttons: [{ label: 'Not now', value: false, quiet: true }, { label: 'Install BepInEx', primary: true, value: true }] });
      if (ok) { await loadCatalog(); await installFlow([{ full_name: 'BepInEx-BepInExPack' }], { silent: true }); }
    }
  };
  const reopen = (() => { try { const v = sessionStorage.getItem('quota-setup-open'); sessionStorage.removeItem('quota-setup-open'); return v; } catch { return null; } })();
  if (reopen && !S.settings.firstRun) setTimeout(() => setupWizard({ first: reopen === 'first' }), 300);
  if (!S.settings.setupDone && !S.settings.firstRun && !reopen && !new URLSearchParams(location.search).get('notour')) setTimeout(() => setupWizard({ first: true }), 300);
  if (S.settings.firstRun) {
    if (!new URLSearchParams(location.search).get('notour')) setTimeout(() => setupWizard({ first: true }), 300);
    else { api('settings:set', { firstRun: false }); afterTour = firstRunPrompt; firstRunPrompt(); }
  }
}
boot();

async function applyLanguage() { await setLanguage(S.settings.language || 'en'); if (S.view && !$('#setup')) go(S.view); }
window.__quota = { progress, setupWizard, reportDialog, publishDialog, followDialog, followReview, backupDialog, restoreDialog, noteDialog, setPin, applyLanguage, contentDetail, applyTheme, startTour, sfx, whatsNewDialog, cleanupDialog, presetsDialog, savePresetDialog, restoreSnapshot, snapshotDiff, updateDialog, addCustomDialog, exportForEdit, importPreview, shareDialog, showConsole, exportModlistDialog, go, S, installFlow, openDetail, refreshProfile, modal, menu, setSetting };
