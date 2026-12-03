// Config comparison (vs defaults, vs another modpack) and global config presets.
'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { parseCfg, writeCfgValues } = require('./logs');

const cfgDir = profileDir => path.join(profileDir, 'BepInEx', 'config');
const normVal = v => String(v ?? '').trim().replace(/^"(.*)"$/, '$1').toLowerCase();

function listFiles(dir) {
  const out = [];
  const walk = (d, rel) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const a = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(a, r); else out.push(r); } };
  walk(dir, '');
  return out;
}

/** Entries whose value differs from the default the mod declared. */
function changedFromDefaults(profileDir) {
  const out = [];
  for (const rel of listFiles(cfgDir(profileDir)).filter(f => /\.cfg$/i.test(f))) {
    const secs = parseCfg(fs.readFileSync(path.join(cfgDir(profileDir), rel), 'utf8'));
    for (const s of secs) for (const e of s.entries) {
      if (e.default === '' || e.default === undefined) continue;
      if (normVal(e.value) !== normVal(e.default)) out.push({ file: rel, section: s.name, key: e.key, value: e.value, default: e.default, line: e.line });
    }
  }
  return out;
}

/** Entry-level diff of two config folders. */
function compare(dirA, dirB) {
  const fa = new Set(listFiles(dirA)), fb = new Set(listFiles(dirB));
  const files = [...new Set([...fa, ...fb])].sort();
  const result = [];
  for (const rel of files) {
    if (!fa.has(rel)) { result.push({ file: rel, status: 'only-b' }); continue; }
    if (!fb.has(rel)) { result.push({ file: rel, status: 'only-a' }); continue; }
    const ta = fs.readFileSync(path.join(dirA, rel), 'utf8'), tb = fs.readFileSync(path.join(dirB, rel), 'utf8');
    if (ta === tb) continue;
    if (!/\.cfg$/i.test(rel)) { result.push({ file: rel, status: 'text-differs' }); continue; }
    const map = t => { const m = new Map(); for (const s of parseCfg(t)) for (const e of s.entries) m.set(`${s.name}\u0000${e.key}`, { section: s.name, key: e.key, value: e.value, line: e.line, default: e.default }); return m; };
    const ma = map(ta), mb = map(tb);
    const entries = [];
    for (const [k, a] of ma) { const b = mb.get(k); if (!b) entries.push({ section: a.section, key: a.key, a: a.value, b: null }); else if (normVal(a.value) !== normVal(b.value)) entries.push({ section: a.section, key: a.key, a: a.value, b: b.value, default: a.default || b.default }); }
    for (const [k, b] of mb) if (!ma.has(k)) entries.push({ section: b.section, key: b.key, a: null, b: b.value });
    if (entries.length) result.push({ file: rel, status: 'differs', entries });
  }
  return result;
}

/** Copy values (or whole files) from B into A. items: [{file, section?, key?}] — no key = whole file. */
function copyInto(dirA, dirB, items) {
  let n = 0;
  for (const it of items) {
    const src = path.join(dirB, it.file), dst = path.join(dirA, it.file);
    if (!src.startsWith(dirB) || !dst.startsWith(dirA)) continue;
    if (!it.key) { if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); n++; } continue; }
    if (!fs.existsSync(dst) || !fs.existsSync(src)) continue;
    const tb = parseCfg(fs.readFileSync(src, 'utf8'));
    const sb = tb.find(s => s.name === it.section); const eb = sb && sb.entries.find(e => e.key === it.key);
    const ta = fs.readFileSync(dst, 'utf8');
    const sa = parseCfg(ta).find(s => s.name === it.section); const ea = sa && sa.entries.find(e => e.key === it.key);
    if (eb && ea) { fs.writeFileSync(dst, writeCfgValues(ta, [{ line: ea.line, key: ea.key, value: eb.value }])); n++; }
  }
  return n;
}

/** Reset entries to their defaults. items: [{file, key, section}] */
function resetToDefault(profileDir, items) {
  const byFile = new Map();
  for (const it of items) { if (!byFile.has(it.file)) byFile.set(it.file, []); byFile.get(it.file).push(it); }
  for (const [rel, list] of byFile) {
    const f = path.join(cfgDir(profileDir), rel);
    const text = fs.readFileSync(f, 'utf8');
    const secs = parseCfg(text);
    const changes = [];
    for (const it of list) { const s = secs.find(x => x.name === it.section); const e = s && s.entries.find(x => x.key === it.key); if (e && e.default !== '') changes.push({ line: e.line, key: e.key, value: e.default }); }
    fs.writeFileSync(f, writeCfgValues(text, changes));
  }
}

// ---------- presets (global library, usable across modpacks) ----------
class Presets {
  constructor(getDir) { this.getDir = getDir; }
  root() { const d = this.getDir(); fs.mkdirSync(d, { recursive: true }); return d; }
  list() {
    return fs.readdirSync(this.root()).filter(f => f.endsWith('.zip')).map(f => {
      try { const z = new AdmZip(path.join(this.root(), f)); const meta = JSON.parse(z.getEntry('preset.json').getData().toString('utf8')); return { ...meta, file: f }; } catch { return null; }
    }).filter(Boolean).sort((a, b) => b.created - a.created);
  }
  save(profileDir, name, { files = null, from = '', description = '' } = {}) {
    const all = listFiles(cfgDir(profileDir));
    const pick = files && files.length ? all.filter(f => files.includes(f)) : all;
    const z = new AdmZip();
    for (const f of pick) z.addFile('config/' + f, fs.readFileSync(path.join(cfgDir(profileDir), f)));
    const id = String(Date.now());
    z.addFile('preset.json', Buffer.from(JSON.stringify({ id, name, from, description, files: pick, created: Date.now() }, null, 2)));
    z.writeZip(path.join(this.root(), `${id}.zip`));
    return { id, name, files: pick.length };
  }
  apply(profileDir, id) {
    const z = new AdmZip(path.join(this.root(), `${String(id).replace(/\D/g, '')}.zip`));
    let n = 0;
    for (const e of z.getEntries()) {
      if (e.isDirectory || !e.entryName.startsWith('config/')) continue;
      const dst = path.resolve(cfgDir(profileDir), e.entryName.slice(7));
      if (!dst.startsWith(path.resolve(cfgDir(profileDir)))) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, e.getData()); n++;
    }
    return n;
  }
  remove(id) { fs.rmSync(path.join(this.root(), `${String(id).replace(/\D/g, '')}.zip`), { force: true }); }
  exportTo(id, dest) { fs.copyFileSync(path.join(this.root(), `${String(id).replace(/\D/g, '')}.zip`), dest); }
  importFrom(file) {
    const z = new AdmZip(file);
    if (!z.getEntry('preset.json')) throw new Error('That isn’t a Quota config preset.');
    const meta = JSON.parse(z.getEntry('preset.json').getData().toString('utf8'));
    const id = String(Date.now()); meta.id = id;
    z.updateFile('preset.json', Buffer.from(JSON.stringify(meta, null, 2)));
    z.writeZip(path.join(this.root(), `${id}.zip`));
    return meta;
  }
}

module.exports = { changedFromDefaults, compare, copyInto, resetToDefault, Presets, cfgDir, listFiles };
