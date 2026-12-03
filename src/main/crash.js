// Crash explainer: reads the last game session's logs, groups problems by mod and
// explains each one in plain language with concrete next steps.
'use strict';

const fs = require('fs');
const path = require('path');

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const FRAMEWORK = /^(UnityEngine|System|Mono|MonoMod|HarmonyLib|BepInEx|Unity|TMPro|Steamworks|Facepunch|DunGen|GameNetcodeStuff|Netcode|Microsoft|Newtonsoft|\(wrapper)/;

/** Split a BepInEx log into entries (header line + continuation lines). */
function entries(text) {
  const out = [];
  let cur = null;
  text.split(/\r?\n/).forEach((line, i) => {
    const m = line.match(/^\[(\w+)\s*:\s*([^\]]*)\]\s?(.*)$/);
    if (m) { cur = { level: m[1].toLowerCase(), source: m[2].trim(), msg: m[3], more: [], line: i + 1 }; out.push(cur); }
    else if (cur && line.trim()) cur.more.push(line);
  });
  return out;
}

/** Build lookup keys → mod full_name from names, plugin names and DLL files. */
function modIndex(profile, pluginNames) {
  const keys = [];
  for (const m of profile.mods) {
    const short = m.full_name.split('-').slice(1).join('-');
    const add = (k, w) => { const n = norm(k); if (n.length >= 4) keys.push({ k: n, mod: m.full_name, w }); };
    add(short, 3); add(short.replace(/_?fixed$/i, ''), 2);
    for (const f of m.files || []) if (/\.dll(\.old)?$/i.test(f)) add(path.basename(f).replace(/\.dll(\.old)?$/i, ''), 4);
  }
  for (const p of pluginNames) {
    const hit = keys.find(x => norm(p).includes(x.k) || x.k.includes(norm(p)));
    if (hit) keys.push({ k: norm(p), mod: hit.mod, w: 5 });
  }
  return keys.sort((a, b) => b.k.length - a.k.length || b.w - a.w);
}
function findMod(text, keys) {
  const n = norm(text);
  if (!n) return null;
  const hit = keys.find(x => n.includes(x.k));
  return hit ? hit.mod : null;
}
/** First stack frame that isn't framework or game code → its namespace usually names the mod. */
function blame(e, keys) {
  if (e.source && !/^(BepInEx|Unity Log|Unity|HarmonyX|Preloader)$/i.test(e.source)) { const m = findMod(e.source, keys); if (m) return m; }
  const bracket = e.msg.match(/\[([^\]]+?)(?: \d[\d.]*)?\]/);
  if (bracket) { const m = findMod(bracket[1], keys); if (m) return m; }
  for (const l of e.more) {
    const f = l.trim().match(/^at\s+([\w.`<>+]+)/);
    if (!f || FRAMEWORK.test(f[1])) continue;
    const ns = f[1].split('.')[0];
    const m = findMod(ns, keys) || findMod(f[1], keys);
    if (m) return m;
    if (!f[1].includes('.')) continue;
  }
  return findMod(e.msg, keys);
}

const RULES = [
  { kind: 'missing-deps', re: /Could not load \[(.+?)\] because it has missing dependencies: (.+)/, sev: 'error',
    title: 'Didn’t start: something it needs is missing',
    explain: (m, mod) => `${mod || m[1]} needs ${m[2].trim()} to run, and that isn’t installed or is disabled. The mod was skipped entirely.`,
    actions: ['health', 'disable'] },
  { kind: 'incompatible', re: /Could not load \[(.+?)\] because it is incompatible with: (.+)/, sev: 'error',
    title: 'Didn’t start: refuses to run alongside another mod',
    explain: (m, mod) => `${mod || m[1]} says it can’t run together with ${m[2].trim()}. Disable one of the two.`, actions: ['disable'] },
  { kind: 'duplicate', re: /Skipping \[(.+?)\] because a newer version exists/, sev: 'warn',
    title: 'Installed twice', explain: (m) => `Two copies of ${m[1]} are installed, so BepInEx used the newer one. Remove the duplicate to avoid surprises.`, actions: ['health'] },
  { kind: 'assembly-missing', re: /Could not load file or assembly '([^',]+)/, sev: 'error',
    title: 'A file it needs is missing',
    explain: (m, mod) => `${mod || 'A mod'} tried to load ${m[1]}.dll, which isn’t there. This usually means a library mod is missing or failed to install.`, actions: ['health', 'update', 'edit'] },
  { kind: 'version-mismatch', re: /(MissingMethodException|MissingFieldException|TypeLoadException|Could not load type|EntryPointNotFoundException|TypeInitializationException)[:\s]*(.*)/, sev: 'error',
    title: 'Built for a different version',
    explain: (m, mod) => `${mod || 'A mod'} expects code that doesn’t exist in your game or in one of its libraries (${(m[2] || m[1]).trim().slice(0, 90)}). It was most likely made for another game version, or a library it relies on changed. Updating usually fixes it. If your game is on an older version, try an older release of the mod.`, actions: ['update', 'older', 'edit'] },
  { kind: 'patch-failed', re: /(HarmonyException|Patching exception|Error patching|Failed to patch|InvalidProgramException|Patch.*failed)/i, sev: 'error',
    title: 'Couldn’t change the game’s code',
    explain: (m, mod) => `${mod || 'A mod'} tried to hook into the game and failed. Often another mod changes the same part of the game, or the game updated since the mod was made.`, actions: ['update', 'bisect', 'edit'] },
  { kind: 'network', re: /(NetworkObject|ClientRpc|ServerRpc|NetworkVariable|Netcode|not spawned|RPC)/i, sev: 'warn',
    title: 'Multiplayer sync problem',
    explain: (m, mod) => `${mod ? mod + ' had' : 'There was'} a networking error. This often means players in the lobby have different mods or versions. Compare modpacks with the host.`, actions: ['compare', 'update'] },
  { kind: 'null-ref', re: /NullReferenceException/, sev: 'error',
    title: 'Bug: something it expected was missing',
    explain: (m, mod, n) => `${mod || 'A mod'} hit a bug: it used something that didn’t exist yet${n > 1 ? `, ${n} times this session` : ''}. Check for an update. If there isn’t one, export it for editing; the stack trace shows where it breaks.`, actions: ['update', 'edit', 'disable'] },
  { kind: 'bug', re: /(IndexOutOfRangeException|ArgumentOutOfRangeException|KeyNotFoundException|InvalidCastException|InvalidOperationException|ArgumentException|ArgumentNullException|DivideByZeroException|FormatException)/, sev: 'error',
    title: 'Bug in the mod',
    explain: (m, mod, n) => `${mod || 'A mod'} crashed on an unexpected value (${m[1]})${n > 1 ? `, ${n} times` : ''}. An update may fix it. Otherwise export it for editing.`, actions: ['update', 'edit', 'disable'] },
  { kind: 'memory', re: /OutOfMemoryException|Could not allocate memory/i, sev: 'error',
    title: 'Ran out of memory', explain: () => 'The game ran out of memory. Large content mods (moons, interiors, suits) add up, so try disabling a few big ones.', actions: ['bisect'] },
];

function analyze({ profile, profileDir, playerLog }) {
  const file = path.join(profileDir, 'BepInEx', 'LogOutput.log');
  if (!fs.existsSync(file)) return { session: null, groups: [] };
  const text = fs.readFileSync(file, 'utf8');
  const st = fs.statSync(file);
  const es = entries(text);
  const pluginNames = es.filter(e => /^Loading \[/.test(e.msg)).map(e => e.msg.match(/^Loading \[(.+?)(?: [\d.]+)?\]/)[1]);
  const keys = modIndex(profile, pluginNames);
  const groups = new Map();
  for (const e of es) {
    if (!['error', 'fatal', 'warning'].includes(e.level)) continue;
    const full = [e.msg, ...e.more].join('\n');
    let rule = null, m = null;
    for (const r of RULES) { m = full.match(r.re); if (m) { rule = r; break; } }
    if (!rule && e.level === 'warning') continue; // plain warnings are noise
    const mod = blame(e, keys);
    const kind = rule ? rule.kind : 'other';
    const key = `${mod || '?'}|${kind}|${rule ? '' : e.msg.slice(0, 60)}`;
    if (!groups.has(key)) groups.set(key, { mod, kind, rule, match: m, count: 0, lines: [], sample: [e.msg, ...e.more.slice(0, 8)].join('\n'), level: e.level });
    const g = groups.get(key);
    g.count++; if (g.lines.length < 20) g.lines.push(e.line);
  }
  const shortName = id => id ? id.split('-').slice(1).join('-').replace(/_/g, ' ') : null;
  const out = [...groups.values()].map(g => {
    const name = shortName(g.mod);
    const r = g.rule;
    return {
      mod: g.mod, label: !g.mod && g.match && ['missing-deps', 'incompatible', 'duplicate'].includes(g.kind) ? String(g.match[1]).replace(/ [\d.]+$/, '') : null, kind: g.kind, count: g.count, lines: g.lines, sample: g.sample,
      severity: r ? r.sev : (g.level === 'warning' ? 'warn' : 'error'),
      title: r ? r.title : 'Logged an error',
      explanation: r ? r.explain(g.match, name, g.count) : `${name || 'Something'} logged an error: “${g.sample.split('\n')[0].slice(0, 140)}”. It may be harmless, but if something breaks, this is a lead.`,
      actions: (r ? r.actions : ['update', 'edit']).filter(a => g.mod || !['update', 'older', 'edit', 'disable'].includes(a)),
    };
  });
  const order = { error: 0, warn: 1 };
  out.sort((a, b) => order[a.severity] - order[b.severity] || (b.mod ? 1 : 0) - (a.mod ? 1 : 0) || b.count - a.count);

  // Did the game actually crash? Unity writes "Crash!!!" to Player.log on a hard crash.
  let crashed = false, crashTail = '';
  if (playerLog && fs.existsSync(playerLog)) {
    const pl = fs.readFileSync(playerLog, 'utf8');
    const i = pl.lastIndexOf('Crash!!!');
    if (i >= 0 && fs.statSync(playerLog).mtimeMs >= st.mtimeMs - 3600e3) { crashed = true; crashTail = pl.slice(Math.max(0, i - 1500), i + 1500); }
  }
  return {
    session: {
      file, modified: st.mtimeMs, plugins: pluginNames.length,
      errors: es.filter(e => e.level === 'error' || e.level === 'fatal').length,
      warnings: es.filter(e => e.level === 'warning').length,
      finished: /Chainloader startup complete/.test(text), crashed, crashTail,
    },
    groups: out,
  };
}

module.exports = { analyze, entries, RULES };
