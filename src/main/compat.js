// Mod compatibility checker. Thunderstore has no formal "incompatible with"
// field, so this combines several signals, each with a severity:
//   error   – will almost certainly break (missing dependency, load errors)
//   warn    – likely problem (dep too old, file conflict, stated incompatibility)
//   info    – worth knowing (deprecated, predates target game version)
'use strict';

const fs = require('fs');
const path = require('path');
const { splitDep, cmpVer } = require('./thunderstore');
const dupes = require('./dupes');

function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }

function check({ profile, profileDir, catalog, versions, versionWindow, communityRules = [] }) {
  const issues = [];
  const add = (severity, kind, mod, message, extra = {}) => issues.push({ severity, kind, mod, message, ...extra });
  const mods = profile.mods.filter(m => m.source !== 'tool');
  const byName = new Map(mods.map(m => [m.full_name, m]));
  const enabled = mods.filter(m => m.enabled !== false);

  // 1. Dependencies: missing, disabled, too old
  for (const m of enabled) {
    for (const d of m.deps || []) {
      const { fullName, version } = splitDep(d);
      const have = byName.get(fullName);
      if (!have) add('error', 'missing-dep', m.full_name, `Requires ${fullName} ${version}, which is not installed.`, { fix: { install: fullName, version } });
      else if (have.enabled === false) add('error', 'disabled-dep', m.full_name, `Requires ${fullName}, but it is disabled.`, { fix: { enable: fullName } });
      else if (cmpVer(have.version, version) < 0) add('warn', 'old-dep', m.full_name, `Wants ${fullName} ≥ ${version}, installed ${have.version}.`, { fix: { install: fullName, version } });
    }
  }

  // 2. BepInEx itself
  if (mods.length && !byName.has('BepInEx-BepInExPack')) {
    add('error', 'no-bepinex', null, 'BepInExPack is not installed — no mods will load.', { fix: { install: 'BepInEx-BepInExPack' } });
  }

  // 3. Deprecated + game-version age
  const win = versionWindow;
  for (const m of mods) {
    const pkg = catalog.get(m.full_name);
    if (!pkg) { if (m.source === 'thunderstore') add('info', 'unknown', m.full_name, 'Not found in the Thunderstore catalog (removed or renamed?).'); continue; }
    if (pkg.deprecated) add('warn', 'deprecated', m.full_name, 'Marked deprecated by its author — it may be broken or replaced.');
    const ver = pkg.versions.find(v => v.v === m.version);
    if (win && ver && Date.parse(ver.date) < win.start && !(pkg.categories || []).includes('Libraries')) {
      add('info', 'predates', m.full_name, `This version predates ${profile.targetVersion}; it may not support that game version.`);
    }
    if (win && win.end && ver && Date.parse(ver.date) >= win.end) {
      add('warn', 'too-new', m.full_name, `This version was released after ${profile.targetVersion} was superseded — it may need a newer game.`);
    }
  }

  // 4. File conflicts — two mods shipping the same file name into plugins (often duplicate libraries)
  const owners = new Map();
  for (const m of enabled) {
    for (const f of m.files || []) {
      if (!/\.dll$/i.test(f)) continue;
      const base = path.basename(f).toLowerCase();
      if (!owners.has(base)) owners.set(base, new Set());
      owners.get(base).add(m.full_name);
    }
  }
  // Same mod installed twice (fork next to the original, same plugin DLL): say which one to keep
  const sn = n => n.split('-').slice(1).join('-');
  const dupGroups = dupes.find(mods, catalog).filter(g => g.enabled.length > 1);
  for (const g of dupGroups) {
    const off = g.others.filter(o => g.enabled.includes(o));
    add('warn', 'duplicate', g.keep, `${[g.keep, ...g.others].map(sn).join(' and ')} look like the same mod (${g.reason}). BepInEx loads only one. Keep ${sn(g.keep)} (${g.keepReason}) and turn off ${off.map(sn).join(', ')}.`, { mods: [g.keep, ...g.others], fix: { keep: g.keep, disable: off } });
  }
  const inDup = new Set(dupGroups.flatMap(g => [g.keep, ...g.others]));
  for (const [file, set] of owners) {
    if (set.size > 1 && [...set].every(n => inDup.has(n))) continue;
    if (set.size > 1) add('warn', 'file-conflict', [...set][0], `${file} is shipped by ${[...set].join(', ')} — BepInEx loads only one copy.`, { mods: [...set] });
  }

  // 5. Stated incompatibilities in descriptions ("incompatible with X", "do not use with X")
  const nameIndex = enabled.map(m => ({ m, key: norm(m.full_name.split('-').slice(1).join('-')) })).filter(x => x.key.length >= 4);
  for (const m of enabled) {
    const pkg = catalog.get(m.full_name);
    const text = ((pkg && pkg.versions[0] && pkg.versions[0].desc) || m.description || '');
    const re = /(incompatible with|not compatible with|conflicts? with|do not use with|don't use with|breaks with)\s+([^.;!\n]+)/gi;
    let mt;
    while ((mt = re.exec(text))) {
      const tail = norm(mt[2]);
      for (const other of nameIndex) {
        if (other.m === m) continue;
        if (tail.includes(other.key)) add('warn', 'stated-incompat', m.full_name, `Its description says it is incompatible with ${other.m.full_name}.`, { mods: [m.full_name, other.m.full_name] });
      }
    }
  }

  // 6. Community / user rules: [{ a: "Owner-Name", b: "Owner-Name", reason }]
  for (const r of communityRules) {
    const A = byName.get(r.a), B = byName.get(r.b);
    if (A && B && A.enabled !== false && B.enabled !== false) add('warn', 'rule', r.a, `Known conflict with ${r.b}: ${r.reason || 'reported incompatible'}.`, { mods: [r.a, r.b] });
  }

  // 7. Last game session's BepInEx log
  const logFile = path.join(profileDir, 'BepInEx', 'LogOutput.log');
  if (fs.existsSync(logFile)) {
    const log = fs.readFileSync(logFile, 'utf8');
    const seen = new Set();
    const pats = [
      [/Could not load \[(.+?)\] because it has missing dependencies: (.+)/g, (a, b) => `Plugin "${a}" failed to load — missing: ${b}`],
      [/Could not load \[(.+?)\] because it is incompatible with: (.+)/g, (a, b) => `Plugin "${a}" refused to load — incompatible with: ${b}`],
      [/Skipping \[(.+?)\] because a newer version exists/g, a => `Duplicate plugin "${a}" skipped (another version is installed).`],
      [/Error loading \[(.+?)\]/g, a => `Plugin "${a}" threw while loading.`],
    ];
    for (const [re, fmt] of pats) {
      let mt;
      while ((mt = re.exec(log))) {
        const msg = fmt(mt[1], mt[2]);
        if (seen.has(msg)) continue;
        seen.add(msg);
        add('error', 'log', guessMod(mt[1], mods), msg + ' (from last game session)');
      }
    }
    const exCount = (log.match(/\[Error\s*:/g) || []).length;
    if (exCount > 20) add('info', 'log-noise', null, `Last session logged ${exCount} errors — open Logs for details.`);
  }

  // Collapse many "predates" notes into one line
  const pre = issues.filter(i => i.kind === 'predates');
  if (pre.length > 3) {
    for (const i of pre) issues.splice(issues.indexOf(i), 1);
    add('info', 'predates', null, `${pre.length} mods have no release since ${profile.targetVersion} came out: ${pre.map(i => i.mod.split('-').slice(1).join('-')).join(', ')}. Most still work — check them if something breaks.`, { mods: pre.map(i => i.mod) });
  }

  const order = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return { issues, counts: { error: issues.filter(i => i.severity === 'error').length, warn: issues.filter(i => i.severity === 'warn').length, info: issues.filter(i => i.severity === 'info').length }, checkedAt: Date.now() };
}

function guessMod(pluginName, mods) {
  const k = norm(pluginName.split(' ')[0]);
  const hit = mods.find(m => norm(m.full_name).includes(k) || k.includes(norm(m.full_name.split('-').slice(1).join('-'))));
  return hit ? hit.full_name : null;
}

module.exports = { check };
