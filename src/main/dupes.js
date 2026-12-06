// Finds mods that are really the same mod installed twice: a fork or rebuild
// next to the original ("LethalElementsThetaV81" next to "LethalElementsTheta"),
// the same name from two uploaders, or two packages shipping the same plugin DLL.
// BepInEx loads only one copy of a plugin, so the other is dead weight at best.
'use strict';

const path = require('path');

// Words forks tack on to the original name.
const SUFFIX = /(unofficial|compatibility|compat|fixed|fixes|fix|updated|update|rebuild|rebuilt|continued|reborn|revived|patched|patch|port|lts|remastered|community|v\d+|\d+)$/;

/** "Owner-Lethal_Elements_Theta_V81" -> "lethalelementstheta" */
function baseKey(fullName) {
  let k = String(fullName).split('-').slice(1).join('-').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (let i = 0; i < 4; i++) { const n = k.replace(SUFFIX, ''); if (n === k || n.length < 4) break; k = n; }
  return k;
}

// DLLs too generic to say anything (several unrelated mods ship them).
const GENERIC_DLL = /^(0harmony|mmhook_.*|assembly-csharp.*|unity\..*|system\..*|newtonsoft\.json)\.dll$/;
const pluginDlls = m => new Set((m.files || []).filter(f => /\.dll$/i.test(f) && /plugins/i.test(f)).map(f => path.basename(f).toLowerCase()).filter(f => !GENERIC_DLL.test(f)));

const depNames = m => (m.deps || []).map(d => String(d).split('-').slice(0, -1).join('-'));

/** Groups of installed mods (2+) that look like the same mod, with the one to keep first. */
function find(mods, catalog) {
  const list = mods.filter(m => m.source !== 'tool' && m.full_name !== 'BepInEx-BepInExPack');
  const parent = new Map(list.map(m => [m.full_name, m.full_name]));
  const root = x => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  const join = (a, b) => { const ra = root(a), rb = root(b); if (ra !== rb) parent.set(rb, ra); };
  // a mod that depends on the other one (an addon, or a pack bundling it) is not a duplicate
  const related = (a, b) => depNames(a).includes(b.full_name) || depNames(b).includes(a.full_name);

  const byKey = new Map(); const byDll = new Map();
  for (const m of list) {
    const k = baseKey(m.full_name);
    if (k.length >= 4) { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(m); }
    for (const d of pluginDlls(m)) { if (!byDll.has(d)) byDll.set(d, []); byDll.get(d).push(m); }
  }
  const why = new Map();
  for (const groupOf of [byKey, byDll]) for (const [key, ms] of groupOf) {
    for (let i = 1; i < ms.length; i++) if (!related(ms[0], ms[i])) {
      join(ms[0].full_name, ms[i].full_name);
      why.set(ms[i].full_name, groupOf === byDll ? `both ship ${key}` : 'same name');
    }
  }
  const groups = new Map();
  for (const m of list) { const r = root(m.full_name); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(m); }

  return [...groups.values()].filter(g => g.length > 1).map(g => {
    const ranked = g.map(m => ({ m, ...score(m, list, catalog) })).sort((a, b) => b.score - a.score || b.date - a.date);
    const keep = ranked[0];
    return {
      keep: keep.m.full_name, keepReason: keep.reason,
      others: ranked.slice(1).map(r => r.m.full_name),
      reason: g.map(m => why.get(m.full_name)).find(Boolean) || 'same name',
      enabled: g.filter(m => m.enabled !== false).map(m => m.full_name),
    };
  });
}

function score(m, all, catalog) {
  const pkg = catalog && catalog.get(m.full_name);
  const latest = pkg && pkg.versions[0];
  const date = latest ? Date.parse(latest.date) || 0 : 0;
  let s = 0, reason = 'updated most recently';
  // your own edited copy of a mod wins over the original it is based on
  if (m.source === 'custom' && m.basedOn) { s += 100; reason = 'your edited copy'; }
  if (pkg && pkg.deprecated) s -= 50;
  if (all.some(o => o !== m && depNames(o).includes(m.full_name))) { s += 20; if (reason === 'updated most recently') reason = 'other mods need it'; }
  if (m.enabled !== false) s += 5;
  return { score: s, date, reason };
}

/** For an install: which already-installed mods look like the same mod as these new ones. */
function lookalikes(newNames, installed) {
  const out = [];
  for (const n of newNames) {
    if (installed.some(m => m.full_name === n)) continue;
    const k = baseKey(n); if (k.length < 4) continue;
    const hit = installed.filter(m => m.source !== 'tool' && m.full_name !== n && baseKey(m.full_name) === k && !depNames(m).includes(n));
    if (hit.length) out.push({ mod: n, installed: hit.map(m => m.full_name) });
  }
  return out;
}

module.exports = { baseKey, find, lookalikes };
