// App logger, live log tailing (BepInEx LogOutput.log / Unity Player.log),
// and BepInEx .cfg reading/writing.
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

class AppLog {
  constructor(file, getLevel) { this.file = file; this.getLevel = getLevel; this.buffer = []; this.listeners = new Set(); }
  _w(level, args) {
    const order = { debug: 0, info: 1, warn: 2, error: 3 };
    const line = { t: Date.now(), level, msg: args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ') };
    this.buffer.push(line); if (this.buffer.length > 2000) this.buffer.shift();
    this.listeners.forEach(l => l(line));
    if (order[level] < order[this.getLevel() || 'info']) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.appendFileSync(this.file, `${new Date(line.t).toISOString()} [${level.toUpperCase()}] ${line.msg}\n`);
    } catch { /* ignore */ }
  }
  debug(...a) { this._w('debug', a); } info(...a) { this._w('info', a); }
  warn(...a) { this._w('warn', a); } error(...a) { this._w('error', a); }
}

function playerLogPath() {
  if (process.platform === 'win32') return path.join(os.homedir(), 'AppData', 'LocalLow', 'ZeekerssRBLX', 'Lethal Company', 'Player.log');
  // Proton prefix
  return path.join(os.homedir(), '.steam/steam/steamapps/compatdata/1966720/pfx/drive_c/users/steamuser/AppData/LocalLow/ZeekerssRBLX/Lethal Company/Player.log');
}

class Tailer {
  constructor(emit) { this.emit = emit; this.file = null; this.pos = 0; this.timer = null; }
  start(file, fromStartBytes = 200_000) {
    this.stop();
    this.file = file;
    let content = '';
    try {
      const st = fs.statSync(file);
      const start = Math.max(0, st.size - fromStartBytes);
      const fd = fs.openSync(file, 'r');
      const buf = Buffer.alloc(st.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      fs.closeSync(fd);
      content = buf.toString('utf8');
      this.pos = st.size;
    } catch { this.pos = 0; }
    this.emit({ file, reset: true, text: content, exists: fs.existsSync(file) });
    this.timer = setInterval(() => this._poll(), 700);
  }
  _poll() {
    try {
      const st = fs.statSync(this.file);
      if (st.size < this.pos) { this.start(this.file); return; } // truncated = new session
      if (st.size === this.pos) return;
      const fd = fs.openSync(this.file, 'r');
      const buf = Buffer.alloc(st.size - this.pos);
      fs.readSync(fd, buf, 0, buf.length, this.pos);
      fs.closeSync(fd);
      this.pos = st.size;
      this.emit({ file: this.file, text: buf.toString('utf8') });
    } catch { /* not there yet */ }
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}

// ---------- BepInEx config files ----------
function listConfigs(profileDir) {
  const dir = path.join(profileDir, 'BepInEx', 'config');
  const out = [];
  const walk = (d, rel) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const a = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(a, r);
      else if (/\.(cfg|json|txt|yml|yaml|ini|xml)$/i.test(e.name)) out.push({ rel: r, size: fs.statSync(a).size, mtime: fs.statSync(a).mtimeMs });
    }
  };
  walk(dir, '');
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

/** Parse BepInEx .cfg into sections with typed entries (keeps line numbers for writing back). */
function parseCfg(text) {
  const lines = text.split(/\r?\n/);
  const sections = [];
  let cur = null, pending = { desc: [], type: '', def: '', acceptable: '' };
  lines.forEach((line, idx) => {
    const t = line.trim();
    const sec = t.match(/^\[(.+)\]$/);
    if (sec) { cur = { name: sec[1], entries: [] }; sections.push(cur); pending = { desc: [], type: '', def: '', acceptable: '' }; return; }
    if (t.startsWith('##')) { pending.desc.push(t.replace(/^##\s?/, '')); return; }
    if (t.startsWith('#')) {
      const m = t.match(/^#\s*(Setting type|Default value|Acceptable values|Acceptable value range):\s*(.*)$/i);
      if (m) {
        const k = m[1].toLowerCase();
        if (k === 'setting type') pending.type = m[2];
        else if (k === 'default value') pending.def = m[2];
        else pending.acceptable = m[2];
      }
      return;
    }
    const kv = line.match(/^\s*([^=]+?)\s*=\s?(.*)$/);
    if (kv && cur) {
      cur.entries.push({ key: kv[1], value: kv[2], line: idx, description: pending.desc.join('\n'), type: pending.type, default: pending.def, acceptable: pending.acceptable });
      pending = { desc: [], type: '', def: '', acceptable: '' };
    }
  });
  return sections;
}

function writeCfgValues(text, changes /* [{line, key, value}] */) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  for (const c of changes) {
    if (lines[c.line] !== undefined && lines[c.line].includes('=')) lines[c.line] = `${c.key} = ${c.value}`;
  }
  return lines.join(eol);
}

/** Toggle the BepInEx console window / disk log level in BepInEx.cfg. */
function setBepInExLogging(profileDir, { console: con, unityLog, diskLevel }) {
  const f = path.join(profileDir, 'BepInEx', 'config', 'BepInEx.cfg');
  if (!fs.existsSync(f)) return false;
  let text = fs.readFileSync(f, 'utf8');
  const secs = parseCfg(text);
  const changes = [];
  const set = (section, key, value) => {
    const s = secs.find(x => x.name === section); if (!s) return;
    const e = s.entries.find(x => x.key === key); if (e) changes.push({ line: e.line, key, value });
  };
  if (con !== undefined) set('Logging.Console', 'Enabled', String(con));
  if (unityLog !== undefined) set('Logging', 'UnityLogListening', String(unityLog));
  if (diskLevel) set('Logging.Disk', 'LogLevels', diskLevel);
  fs.writeFileSync(f, writeCfgValues(text, changes));
  return true;
}

function getBepInExLogging(profileDir) {
  const f = path.join(profileDir, 'BepInEx', 'config', 'BepInEx.cfg');
  if (!fs.existsSync(f)) return null;
  const secs = parseCfg(fs.readFileSync(f, 'utf8'));
  const g = (s, k) => { const x = secs.find(a => a.name === s); const e = x && x.entries.find(b => b.key === k); return e ? e.value : null; };
  return { console: g('Logging.Console', 'Enabled') === 'true', unityLog: g('Logging', 'UnityLogListening') === 'true', diskLevel: g('Logging.Disk', 'LogLevels') };
}

module.exports = { AppLog, Tailer, playerLogPath, listConfigs, parseCfg, writeCfgValues, setBepInExLogging, getBepInExLogging };
