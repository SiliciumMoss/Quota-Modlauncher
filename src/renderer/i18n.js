// Interface translation. English is written directly in the markup; this
// module translates text as it appears on screen, using a dictionary per
// language. Keys can hold placeholders:
//   {0} {1}  numbers (counts, versions, sizes)
//   {s}      any text, such as a modpack or mod name
//   <0> <1>  inline elements (bold names, links) that keep their own content
// Elements marked data-notr (mod names, notes, paths, readmes, logs) are left alone.

export const LANGS = [
  ['auto', 'Match my system', ''],
  ['en', 'English', ''],
  ['de', 'Deutsch', 'German'],
  ['fr', 'Français', 'French'],
  ['es', 'Español', 'Spanish'],
  ['pt-BR', 'Português (Brasil)', 'Portuguese'],
  ['pl', 'Polski', 'Polish'],
  ['ru', 'Русский', 'Russian'],
];
const LOADERS = {
  de: () => import('./locales/de.js'), fr: () => import('./locales/fr.js'), es: () => import('./locales/es.js'),
  'pt-BR': () => import('./locales/pt-BR.js'), pl: () => import('./locales/pl.js'), ru: () => import('./locales/ru.js'),
};

// Content that belongs to mods, players or files, never translated
const SKIP = '[data-notr], .md, #console-root, .console, script, style, textarea, pre, code, .code, .path, .logbox, .filelist, #cf-edit h3, #cf-edit .k, #cf-edit .d, #cf-edit select, .r-desc, .r-name strong, .r-name em, .blurb, .tile h3, .tile .by, .pack h3, .pack .note, .tbp-name, .launch-sub, .cmp-row strong, .cmp-row em, .d-hero h2';
const INLINE = new Set(['B', 'STRONG', 'I', 'EM', 'A', 'CODE', 'KBD', 'U']);
const ATTRS = ['title', 'placeholder', 'aria-label'];
// numbers that stand alone (not inside a word like r2modman), with an optional v as in v73
const NUM = /(?<![<\w])v?\d+(?:[.,:]\d+)*/g;
const LETTER = /\p{L}/u;

let exact = null;      // Map key -> translation (keys without {s})
let wild = [];         // [{re, out, prefix}] keys containing {s}
let collecting = null; // Set of keys seen, when collecting strings for translators
let observer = null;
let mine = new WeakSet(); // text nodes this module produced
// What the markup said before translation, so the language can be switched in place
const origText = new WeakMap();   // text node -> English text
const origMixed = new WeakMap();  // element -> its original child nodes
const origAttr = new WeakMap();   // element -> { attribute: English value }

export function resolve(code) {
  if (code && code !== 'auto') return LOADERS[code] || code === 'en' ? code : 'en';
  const nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
  if (/^pt/i.test(nav)) return 'pt-BR';
  const base = nav.split('-')[0].toLowerCase();
  return LOADERS[base] ? base : 'en';
}

export function useDictionary(dict) {
  exact = new Map(); wild = [];
  for (const [k, v] of Object.entries(dict)) {
    if (!v) continue;
    if (!k.includes('{s}')) { exact.set(k, v); continue; }
    // {s} matches any text; {0}.. match numbers
    let n = 0;
    const order = [];
    const src = k.split(/(\{s\}|\{\d+\})/).map(part => {
      if (part === '{s}') { order.push('s' + n++); return '(.+?)'; }
      if (/^\{\d+\}$/.test(part)) { order.push(part); return '(v?\\d+(?:[.,:]\\d+)*)'; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    wild.push({ re: new RegExp('^' + src + '$'), out: v, order, prefix: k.split(/\{s\}|\{\d+\}/)[0], weight: k.replace(/\{s\}|\{\d+\}/g, '').length });
  }
  wild.sort((a, b) => b.weight - a.weight); // most specific pattern first
}

/** Translate one string. Returns null if there's no translation. */
export function tr(text, depth = 0) {
  if (!exact) return null;
  const hit = exact.get(text);
  if (hit) return hit;
  const nums = [];
  const key = text.replace(NUM, m => `{${nums.push(m) - 1}}`);
  if (nums.length) { const t = exact.get(key); if (t) return t.replace(/\{(\d+)\}/g, (m, i) => nums[+i] ?? m); }
  for (const w of wild) {
    if (w.prefix && !text.startsWith(w.prefix)) continue;
    const m = text.match(w.re);
    if (!m) continue;
    let si = 0;
    const vals = {};
    // text captured by {s} may itself be translatable, like "5 min ago" inside "Edited 5 min ago"
    w.order.forEach((o, i) => { vals[o.startsWith('s') ? 's' + si++ : o] = o.startsWith('s') && depth < 1 ? (tr(m[i + 1], depth + 1) || m[i + 1]) : m[i + 1]; });
    let sj = 0;
    return w.out.replace(/\{s\}|\{\d+\}/g, ph => ph === '{s}' ? (vals['s' + sj++] ?? '') : (vals[ph] ?? ph));
  }
  return null;
}

function numKey(s) { let i = 0; return s.replace(NUM, () => `{${i++}}`); }
function note(text) { if (collecting && LETTER.test(text)) collecting.add(numKey(text)); }

function translateText(node) {
  if (mine.has(node)) return;
  const raw = node.nodeValue;
  const core = raw.trim();
  if (!core || !LETTER.test(core)) return;
  note(core);
  const t = tr(core);
  if (t && t !== core) { if (!origText.has(node)) origText.set(node, raw); node.nodeValue = raw.replace(core, t); mine.add(node); }
}

function translateAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute && el.getAttribute(a);
    if (!v || !LETTER.test(v)) continue;
    note(v.trim());
    const t = tr(v.trim());
    if (t && t !== v) { const o = origAttr.get(el) || {}; if (!(a in o)) { o[a] = v; origAttr.set(el, o); } el.setAttribute(a, t); }
  }
}

/** An element with its own text and inline elements is translated as one sentence. */
function mixedKey(el) {
  let hasText = false, hasInline = false, k = 0;
  const parts = [];
  for (const c of el.childNodes) {
    if (c.nodeType === 3) { if (c.nodeValue.trim()) hasText = true; parts.push(c.nodeValue); }
    else if (c.nodeType === 1 && INLINE.has(c.tagName)) { hasInline = true; parts.push(`<${k++}>`); }
    else if (c.nodeType === 1 && (c.tagName === 'svg' || c.tagName === 'BR') && !parts.join('').trim()) continue; // a leading icon
    else return null;
  }
  if (!hasText || !hasInline) return null;
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function translateMixed(el, key) {
  const nums = [];
  const nkey = key.replace(NUM, m => `{${nums.push(m) - 1}}`);
  note(key);
  let t = exact && (exact.get(key) || exact.get(nkey));
  if (t && exact.get(nkey) && !exact.get(key)) t = t.replace(/\{(\d+)\}/g, (m, i) => nums[+i] ?? m);
  if (!t) { const w = tr(key); if (w) t = w; }
  if (!t) return false;
  if (!origMixed.has(el)) origMixed.set(el, [...el.childNodes]);
  const inl = [...el.childNodes].filter(c => c.nodeType === 1 && INLINE.has(c.tagName));
  const keep = [...el.childNodes].filter(c => c.nodeType === 1 && !INLINE.has(c.tagName));
  for (const c of [...el.childNodes]) if (!keep.includes(c)) c.remove();
  for (const tok of t.split(/(<\d+>)/)) {
    const m = tok.match(/^<(\d+)>$/);
    if (m) { if (inl[+m[1]]) el.appendChild(inl[+m[1]]); }
    else if (tok) { const tn = document.createTextNode(tok); mine.add(tn); el.appendChild(tn); }
  }
  return true;
}

function walk(el) {
  if (el.nodeType === 3) { if (!el.parentElement || !el.parentElement.closest(SKIP)) translateText(el); return; }
  if (el.nodeType !== 1 || el.closest(SKIP)) return;
  translateAttrs(el);
  const key = mixedKey(el);
  if (key && translateMixed(el, key)) { for (const c of el.children) if (INLINE.has(c.tagName)) walk(c); return; }
  for (const c of [...el.childNodes]) walk(c);
}

export async function initI18n(code, { collect = false } = {}) {
  if (collect) { collecting = new Set(); window.__i18nKeys = collecting; }
  const lang = resolve(code);
  document.documentElement.lang = lang;
  if (lang !== 'en' && LOADERS[lang]) {
    try { useDictionary((await LOADERS[lang]()).default); } catch (e) { console.warn('Translation failed to load', e); exact = null; }
  }
  walk(document.body);
  observer = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(n => walk(n));
      else if (m.type === 'characterData') { if (!mine.has(m.target) && m.target.parentElement && !m.target.parentElement.closest(SKIP)) translateText(m.target); }
      else if (m.type === 'attributes' && !m.target.closest(SKIP)) translateAttrs(m.target);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** Put every translated text back to the English it came from. */
function restore(root) {
  const els = [root, ...root.querySelectorAll('*')];
  for (const el of els) {
    const kids = origMixed.get(el);
    if (kids) { origMixed.delete(el); el.replaceChildren(...kids); }
  }
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const o = origAttr.get(el);
    if (o) { for (const [a, v] of Object.entries(o)) el.setAttribute(a, v); origAttr.delete(el); }
  }
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { const o = origText.get(n); if (o !== undefined) { n.nodeValue = o; origText.delete(n); } }
}

/** Switch language in place, without reloading, so open screens like the setup stay open. */
export async function setLanguage(code) {
  const lang = resolve(code);
  let dict = null;
  if (lang !== 'en' && LOADERS[lang]) { try { dict = (await LOADERS[lang]()).default; } catch (e) { console.warn('Translation failed to load', e); } }
  observer && observer.disconnect();
  restore(document.body);
  mine = new WeakSet();
  if (dict) useDictionary(dict); else { exact = null; wild = []; }
  document.documentElement.lang = dict ? lang : 'en';
  walk(document.body);
  observer && observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  return lang;
}
