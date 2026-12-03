// Find modpacks made with r2modman or the Thunderstore Mod Manager on this
// computer, and turn them into Quota modpacks (mods are downloaded again,
// config files are copied).
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const YAML = require('yaml');
const AdmZip = require('adm-zip');

function roots() {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const cfg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  const list = process.platform === 'win32'
    ? [['r2modman', path.join(appData, 'r2modmanPlus-local', 'LethalCompany', 'profiles')],
       ['Thunderstore Mod Manager', path.join(appData, 'Thunderstore Mod Manager', 'DataFolder', 'LethalCompany', 'profiles')]]
    : [['r2modman', path.join(cfg, 'r2modmanPlus-local', 'LethalCompany', 'profiles')],
       ['r2modman', path.join(home, '.var', 'app', 'com.thunderstore.r2modman', 'config', 'r2modmanPlus-local', 'LethalCompany', 'profiles')]];
  if (process.env.QUOTA_R2_DIR) list.unshift(['r2modman', process.env.QUOTA_R2_DIR]);
  return list;
}

function readMods(dir) {
  const f = path.join(dir, 'mods.yml');
  if (!fs.existsSync(f)) return [];
  const y = YAML.parse(fs.readFileSync(f, 'utf8')) || [];
  return (Array.isArray(y) ? y : []).filter(m => m && m.name).map(m => {
    const v = m.versionNumber || m.version || {};
    return { full_name: m.name, version: typeof v === 'string' ? v : `${v.major ?? 0}.${v.minor ?? 0}.${v.patch ?? 0}`, enabled: m.enabled !== false };
  });
}

/** Every modpack found, newest first: [{app, name, dir, mods, modified}] */
function find() {
  const out = [];
  const seen = new Set();
  for (const [app, root] of roots()) {
    if (!fs.existsSync(root) || seen.has(path.resolve(root))) continue;
    seen.add(path.resolve(root));
    for (const e of fs.readdirSync(root, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const dir = path.join(root, e.name);
      const mods = readMods(dir);
      if (!mods.length) continue;
      let modified = 0; try { modified = fs.statSync(path.join(dir, 'mods.yml')).mtimeMs; } catch { /* ignore */ }
      out.push({ app, name: e.name, dir, mods: mods.length, enabled: mods.filter(m => m.enabled).length, modified });
    }
  }
  return out.sort((a, b) => b.modified - a.modified);
}

/** Pack an r2modman profile folder as an .r2z buffer Quota can import. */
function toR2z(dir) {
  const mods = readMods(dir);
  const zip = new AdmZip();
  zip.addFile('export.r2x', Buffer.from(YAML.stringify({ profileName: path.basename(dir), mods: mods.map(m => {
    const [major, minor, patch] = m.version.split('.').map(Number);
    return { name: m.full_name, version: { major, minor, patch }, enabled: m.enabled };
  }) }), 'utf8'));
  const cfg = path.join(dir, 'BepInEx', 'config');
  const walk = (d, rel) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const a = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(a, r); else if (/\.(cfg|txt|json|ya?ml|ini|xml)$/i.test(e.name)) zip.addFile(`BepInEx/config/${r}`, fs.readFileSync(a));
    }
  };
  walk(cfg, '');
  return zip.toBuffer();
}

module.exports = { find, toR2z, readMods, roots };
