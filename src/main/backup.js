// Back up everything (modpacks, custom mods, presets, settings) into one
// .quotabackup file and bring it back on another computer. Mods themselves
// are downloaded again on restore, which keeps the file small.
'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

// Settings that only make sense on this computer, or are secret
const LOCAL_ONLY = new Set(['steamPath', 'gamePath', 'cacheDir', 'downloadsDir', 'profilesDir', 'customDir', 'firstRun', 'tourDone',
  'nexusApiKey', 'thunderstoreToken', 'compatRules', 'gameVersions', 'resolved', 'demoOverrideSet']);

const safe = s => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) || 'modpack';

function addDir(zip, dir, prefix) {
  if (!dir || !fs.existsSync(dir)) return 0;
  let n = 0;
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const a = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(a, r); else { zip.addFile(`${prefix}/${r}`, fs.readFileSync(a)); n++; }
    }
  };
  walk(dir, '');
  return n;
}

/** ctx: { profiles, settings: object, customDir, presetsDir, appVersion } */
function create(ctx) {
  const zip = new AdmZip();
  const packs = [];
  for (const p of ctx.profiles.list()) {
    const file = `packs/${safe(p.name)}.quotapack`;
    zip.addFile(file, ctx.profiles.buildQuotaPack(p.name, ctx.appVersion, { bundleCustom: true }));
    packs.push({ name: p.name, file, mods: p.modCount + (p.depCount || 0), active: p.name === ctx.settings.activeProfile });
  }
  const settings = Object.fromEntries(Object.entries(ctx.settings || {}).filter(([k]) => !LOCAL_ONLY.has(k)));
  const custom = addDir(zip, ctx.customDir, 'custom-mods');
  const presets = addDir(zip, ctx.presetsDir, 'config-presets');
  zip.addFile('quota-backup.json', Buffer.from(JSON.stringify({ format: 'quota-backup', version: 1, createdAt: new Date().toISOString(), appVersion: ctx.appVersion, packs, settings, customFiles: custom, presetFiles: presets }, null, 2)));
  return zip.toBuffer();
}

function read(buf) {
  const zip = new AdmZip(buf);
  const e = zip.getEntry('quota-backup.json');
  if (!e) throw new Error('This isn’t a Quota backup file.');
  const meta = JSON.parse(e.getData().toString('utf8'));
  const customIds = new Set(zip.getEntries().map(x => x.entryName.match(/^custom-mods\/([^/]+)\//)).filter(Boolean).map(m => m[1]));
  const presetIds = new Set(zip.getEntries().map(x => x.entryName.match(/^config-presets\/([^/]+)/)).filter(Boolean).map(m => m[1]));
  return { zip, meta, customCount: customIds.size, presetCount: presetIds.size };
}

function preview(buf, profiles) {
  const { meta, customCount, presetCount } = read(buf);
  const have = new Set(profiles.list().map(p => p.name));
  return { createdAt: meta.createdAt, appVersion: meta.appVersion, packs: meta.packs.map(p => ({ ...p, exists: have.has(p.name) })),
    settings: Object.keys(meta.settings || {}).length > 0, customCount, presetCount };
}

/**
 * opts: { packs: [names], settings: bool, custom: bool, presets: bool }
 * onPack(name, i, total) is called before each modpack is imported.
 */
async function restore(buf, opts, ctx, onPack = () => {}) {
  const { zip, meta } = read(buf);
  const out = { packs: [], settings: false, custom: 0, presets: 0, manual: [], pendingCustom: [] };
  const extract = (prefix, destDir) => {
    let n = 0;
    for (const e of zip.getEntries()) {
      if (e.isDirectory || !e.entryName.startsWith(prefix + '/')) continue;
      const dest = path.resolve(destDir, e.entryName.slice(prefix.length + 1));
      if (!dest.startsWith(path.resolve(destDir) + path.sep) || fs.existsSync(dest)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.getData()); n++;
    }
    return n;
  };
  // custom mods first, so modpacks that use them install straight away
  if (opts.custom) out.custom = extract('custom-mods', ctx.customDir);
  if (opts.presets) out.presets = extract('config-presets', ctx.presetsDir);
  if (opts.settings && meta.settings) { ctx.applySettings(meta.settings); out.settings = true; }
  const chosen = meta.packs.filter(p => (opts.packs || []).includes(p.name));
  for (let i = 0; i < chosen.length; i++) {
    const p = chosen[i];
    onPack(p.name, i, chosen.length);
    const entry = zip.getEntry(p.file);
    if (!entry) continue;
    const res = await ctx.profiles.importPack(ctx.profiles.readPack(entry.getData(), p.file), p.name);
    out.packs.push(res.profile.name);
    out.manual.push(...res.manual.map(m => ({ pack: res.profile.name, id: m.id, source: m.source })));
    out.pendingCustom.push(...res.pendingCustom.map(c => c.id));
  }
  return out;
}

module.exports = { create, preview, restore, LOCAL_ONLY };
