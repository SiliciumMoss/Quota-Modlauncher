// Publish a modpack to Thunderstore as a package whose dependencies are the
// modpack's mods, so it installs in Quota, r2modman and the Thunderstore Mod
// Manager. Uses Thunderstore's upload API with a team service-account token.
'use strict';

const crypto = require('crypto');
const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');

const BASE = 'https://thunderstore.io';
const COMMUNITY = 'lethal-company';
const NAME_RE = /^[A-Za-z0-9_]{1,128}$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

const pageUrl = (team, name) => `${BASE}/c/${COMMUNITY}/p/${team}/${name}/`;
const toPackageName = s => String(s || '').trim().replace(/[\s-]+/g, '_').replace(/[^A-Za-z0-9_]/g, '').slice(0, 128) || 'Modpack';
function bump(v) { const [a, b, c] = String(v || '0.0.0').split('.').map(n => parseInt(n, 10) || 0); return `${a}.${b}.${c + 1}`; }

/** What will go into the package, and what can't. */
function plan(profile, catalog) {
  const deps = [], skipped = [];
  for (const m of profile.mods) {
    if (m.source === 'tool') continue;
    if ((m.source || 'thunderstore') !== 'thunderstore' || !catalog.get(m.full_name)) { skipped.push({ id: m.full_name, why: m.source === 'custom' ? 'custom mod' : m.source === 'nexus' ? 'from Nexus Mods' : m.source === 'local' ? 'installed from a file' : 'not on Thunderstore' }); continue; }
    if (m.enabled === false) { skipped.push({ id: m.full_name, why: 'disabled' }); continue; }
    deps.push(`${m.full_name}-${m.version}`);
  }
  for (const c of profile.pendingCustom || []) skipped.push({ id: c.id, why: 'custom mod' });
  deps.sort((a, b) => (b.startsWith('BepInEx-BepInExPack-') - a.startsWith('BepInEx-BepInExPack-')) || a.localeCompare(b));
  return { deps, skipped };
}

function readme({ title, description, notes, deps, profile, appVersion }) {
  const rows = deps.map(d => { const parts = d.split('-'); const v = parts.pop(); const owner = parts.shift(); const name = parts.join('-');
    return `| [${name.replace(/_/g, ' ')}](${pageUrl(owner, name)}) | ${owner} | ${v} |`; });
  return `# ${title}\n\n${description}\n\n${notes ? notes.trim() + '\n\n' : ''}${profile.targetVersion ? `Made for game version ${profile.targetVersion}.\n\n` : ''}## Mods\n\n| Mod | Author | Version |\n|---|---|---|\n${rows.join('\n')}\n\n---\nPublished with Quota ${appVersion}.\n`;
}

/**
 * Build the package zip. opts: { profile, profileDir, catalog, name, version, description, website, icon (PNG 256x256 Buffer), includeConfigs, appVersion }
 */
function buildPackage(opts) {
  if (!NAME_RE.test(opts.name)) throw new Error('The package name can only use letters, numbers and underscores.');
  if (!VERSION_RE.test(opts.version)) throw new Error('The version must look like 1.0.0.');
  const desc = String(opts.description || '').trim();
  if (!desc) throw new Error('Add a short description.');
  if (desc.length > 250) throw new Error('The description can be at most 250 characters.');
  const { deps, skipped } = plan(opts.profile, opts.catalog);
  if (!deps.length) throw new Error('This modpack has no Thunderstore mods to publish.');
  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify({ name: opts.name, version_number: opts.version, website_url: opts.website || '', description: desc, dependencies: deps }, null, 2)));
  zip.addFile('icon.png', opts.icon);
  zip.addFile('README.md', Buffer.from(readme({ title: opts.name.replace(/_/g, ' '), description: desc, notes: opts.profile.notes, deps, profile: opts.profile, appVersion: opts.appVersion })));
  let configs = 0;
  if (opts.includeConfigs) {
    const cfg = path.join(opts.profileDir, 'BepInEx', 'config');
    const walk = (d, rel) => {
      if (!fs.existsSync(d)) return;
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const a = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) walk(a, r); else if (/\.(cfg|txt|json|ya?ml|ini|xml)$/i.test(e.name)) { zip.addFile(`config/${r}`, fs.readFileSync(a)); configs++; }
      }
    };
    walk(cfg, '');
  }
  return { buf: zip.toBuffer(), deps, skipped, configs };
}

async function api(method, url, token, body) {
  const res = await fetch(url.startsWith('http') ? url : BASE + url, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error('Thunderstore didn’t accept the token. Check that it’s a service account token for this team, and that it hasn’t been removed.');
    const flat = v => Array.isArray(v) ? v.map(flat).join(' ') : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => (k === 'non_field_errors' || k === 'detail' ? '' : k + ': ') + flat(x)).join(' ') : String(v);
    throw new Error(`Thunderstore said: ${data ? flat(data) : `HTTP ${res.status}`}`.slice(0, 600));
  }
  return data;
}

async function categories() {
  const res = await fetch(`${BASE}/api/experimental/community/${COMMUNITY}/category/`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  return (j.results || j || []).map(c => ({ name: c.name, slug: c.slug }));
}

/**
 * Upload and submit. opts: { token, team, buf, filename, categorySlugs, onProgress(fraction, label) }
 * Returns { url, version, fullName }.
 */
async function publish({ token, team, buf, filename, categorySlugs = [], onProgress = () => {} }) {
  if (!token) throw new Error('Add your Thunderstore token first.');
  if (!team) throw new Error('Enter the Thunderstore team to publish under.');
  onProgress(0.02, 'Starting upload');
  const init = await api('POST', '/api/experimental/usermedia/initiate-upload/', token, { filename, file_size_bytes: buf.length });
  const uuid = init.user_media.uuid;
  try {
    const parts = [];
    const urls = init.upload_urls || [];
    for (let i = 0; i < urls.length; i++) {
      const p = urls[i];
      const chunk = buf.subarray(p.offset, p.offset + p.length);
      const res = await fetch(p.url, { method: 'PUT', body: chunk, headers: { 'Content-MD5': crypto.createHash('md5').update(chunk).digest('base64') } });
      if (!res.ok) throw new Error(`Upload failed (HTTP ${res.status}).`);
      const etag = res.headers.get('etag');
      if (!etag) throw new Error('Upload failed: Thunderstore’s storage didn’t confirm the file.');
      parts.push({ ETag: etag, PartNumber: p.part_number });
      onProgress(0.1 + 0.7 * (i + 1) / urls.length, 'Uploading');
    }
    await api('POST', `/api/experimental/usermedia/${uuid}/finish-upload/`, token, { parts });
    onProgress(0.85, 'Submitting');
    const sub = await api('POST', '/api/experimental/submission/submit/', token, {
      author_name: team, categories: [], communities: [COMMUNITY], community_categories: { [COMMUNITY]: categorySlugs },
      has_nsfw_content: false, upload_uuid: uuid,
    });
    onProgress(1, 'Done');
    const pv = (sub && sub.package_version) || {};
    const fullName = pv.full_name || '';
    const name = pv.name || filename.replace(/\.zip$/, '').split('-')[1];
    return { url: pageUrl(team, name), version: pv.version_number || '', fullName };
  } catch (e) {
    await api('POST', `/api/experimental/usermedia/${uuid}/abort-upload/`, token).catch(() => {});
    throw e;
  }
}

module.exports = { plan, buildPackage, publish, categories, toPackageName, bump, pageUrl, NAME_RE, VERSION_RE, COMMUNITY };
