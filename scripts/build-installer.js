// Builds dist/Quota-Setup-<version>.exe from dist/win-unpacked using NSIS.
// Works on Windows (makensis from NSIS install / PATH) and Linux/macOS
// (makensis from electron-builder's cache or your package manager). No Wine needed.
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const version = require('../package.json').version;
if (!fs.existsSync(path.join(root, 'dist/win-unpacked/Quota.exe'))) {
  console.error('dist/win-unpacked missing — run: npx electron-builder --win dir'); process.exit(1);
}
function findMakensis() {
  const cands = [];
  if (process.env.MAKENSIS) cands.push(process.env.MAKENSIS);
  if (process.platform === 'win32') cands.push('C:\\Program Files (x86)\\NSIS\\makensis.exe', 'C:\\Program Files\\NSIS\\makensis.exe');
  const cache = process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Caches/electron-builder') : path.join(os.homedir(), '.cache/electron-builder');
  const walk = (d, depth) => { if (depth > 4 || !fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, depth + 1); else if (process.platform === 'win32' ? /^makensis\.exe$/i.test(e.name) && !/Bin/i.test(d) : e.name === 'makensis' && d.endsWith(process.platform === 'darwin' ? 'mac' : 'linux')) cands.push(p); } };
  walk(cache, 0);
  cands.push('makensis');
  const envFor = c => (path.isAbsolute(c) && process.platform !== 'win32' ? { ...process.env, NSISDIR: path.dirname(path.dirname(c)) } : process.env);
  for (const c of cands) { try { execFileSync(c, ['-VERSION'], { stdio: 'ignore', env: envFor(c) }); return c; } catch { /* next */ } }
  throw new Error('makensis not found. Install NSIS or set MAKENSIS=/path/to/makensis');
}
const mk = findMakensis();
const env = { ...process.env };
if (!/^makensis(\.exe)?$/.test(mk) && process.platform !== 'win32') env.NSISDIR = path.dirname(path.dirname(mk));
console.log('Using', mk);
execFileSync(mk, ['-V2', `-DVERSION=${version}`, path.join(root, 'build/installer.nsi')], { stdio: 'inherit', env });
console.log('Built', path.join(root, `dist/Quota-Setup-${version}.exe`));
