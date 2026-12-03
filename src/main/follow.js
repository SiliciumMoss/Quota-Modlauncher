// Follow a crew's modpack: a Thunderstore modpack or a link to a modpack file.
// Quota checks the source now and then and offers the host's changes.
'use strict';

const crypto = require('crypto');
const AdmZip = require('adm-zip');

/** Work out what the user pasted. */
function parseSource(input) {
  const s = String(input || '').trim();
  if (!s) throw new Error('Paste a Thunderstore modpack link or a link to a modpack file.');
  const ts = s.match(/thunderstore\.io\/(?:c\/[^/]+\/)?(?:package\/)?p\/([^/]+)\/([^/?#]+)/i) || s.match(/thunderstore\.io\/package\/([^/]+)\/([^/?#]+)/i);
  if (ts) return { kind: 'thunderstore', id: `${ts[1]}-${ts[2]}` };
  if (/^[A-Za-z0-9_]+-[A-Za-z0-9_]+(-\d+\.\d+\.\d+)?$/.test(s)) return { kind: 'thunderstore', id: s.replace(/-\d+\.\d+\.\d+$/, '') };
  if (/^https?:\/\//i.test(s)) return { kind: 'url', url: directLink(s) };
  throw new Error('That doesn’t look like a Thunderstore modpack or a link.');
}

/** Turn common "share" links into direct downloads. */
function directLink(url) {
  let u = url.trim();
  if (/dropbox\.com/i.test(u)) u = u.replace(/([?&])dl=0/, '$1dl=1').replace(/^(?!.*[?&]dl=1)(.*)$/, (m, a) => a + (a.includes('?') ? '&' : '?') + 'dl=1');
  const gd = u.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
  if (gd) u = `https://drive.google.com/uc?export=download&id=${gd[1]}`;
  const gh = u.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (gh) u = `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]}`;
  const gist = u.match(/^https:\/\/gist\.github\.com\/([^/]+)\/([0-9a-f]+)\/?$/i);
  if (gist) u = `https://gist.githubusercontent.com/${gist[1]}/${gist[2]}/raw`;
  return u;
}

/** Configs inside a Thunderstore modpack package (config/… or BepInEx/config/…). */
function packageConfigs(buf) {
  const zip = new AdmZip(buf);
  const out = [];
  let icon = null;
  for (const e of zip.getEntries()) {
    if (e.isDirectory) continue;
    const n = e.entryName.replace(/\\/g, '/');
    const m = n.match(/^(?:BepInEx\/)?config\/(.+)$/i);
    if (m) out.push({ path: `BepInEx/config/${m[1]}`, data: e.getData() });
    if (n.toLowerCase() === 'icon.png') icon = e.getData();
  }
  return { configs: out, icon };
}

/**
 * Fetch the current state of a source as a pack-like object:
 * { label, version, mods:[{id,version,enabled,source,library}], configs, cover, coverExt, notes, targetVersion }
 * deps: { catalog, profiles, getBuffer(url) }
 */
async function fetchSource(src, deps) {
  if (src.kind === 'thunderstore') {
    const pkg = deps.catalog.get(src.id);
    if (!pkg) throw new Error(`Couldn’t find ${src.id.replace('-', '/')} on Thunderstore. Check the link, or refresh the catalog.`);
    const v = pkg.versions[0];
    if (!v.deps || !v.deps.length) throw new Error(`${pkg.name.replace(/_/g, ' ')} isn’t a modpack: it doesn’t list any mods.`);
    let configs = [], icon = null;
    try { ({ configs, icon } = packageConfigs(await deps.getBuffer(v.url))); } catch { /* configs are a bonus */ }
    const mods = v.deps.map(d => { const parts = d.split('-'); const version = parts.pop(); return { id: parts.join('-'), version, enabled: true, source: 'thunderstore' }; });
    return { label: pkg.name.replace(/_/g, ' '), by: pkg.owner, version: v.v, mods, configs, cover: icon, coverExt: icon ? 'png' : null, notes: v.desc || '', targetVersion: '' };
  }
  const buf = await deps.getBuffer(src.url);
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  const name = isZip ? 'shared.quotapack' : 'shared.json';
  const pack = deps.profiles.readPack(buf, name);
  return { label: pack.name || 'Shared modpack', by: new URL(src.url).hostname.replace(/^www\./, ''), version: hash, mods: pack.mods, configs: pack.configs || [], cover: pack.cover, coverExt: pack.coverExt, notes: pack.notes, targetVersion: pack.targetVersion, bundled: pack.bundled };
}

/** Which of the source's config files differ from what this modpack has. */
function changedConfigs(configs, readLocal) {
  return configs.filter(c => { const mine = readLocal(c.path); return !mine || !mine.equals(c.data); }).map(c => c.path);
}

module.exports = { parseSource, directLink, fetchSource, packageConfigs, changedConfigs };
