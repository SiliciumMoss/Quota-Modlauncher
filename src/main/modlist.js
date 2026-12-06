// Modlists: export a modpack's contents in readable formats, read modlists back
// from many sources, and diff two lists into actionable changes.
'use strict';

const path = require('path');
const YAML = require('yaml');
const { cmpVer } = require('./thunderstore');
const sides = require('./sides');

const split = full => { const [owner, ...rest] = full.split('-'); return { author: owner, name: rest.join('-') }; };

/** Flat, human-meaningful rows for a profile. */
function build(profile, catalog) {
  return profile.mods.filter(m => m.source !== 'tool').map(m => {
    const pkg = catalog.get(m.full_name);
    const { author, name } = split(m.full_name);
    return {
      id: m.full_name, name: name.replace(/_/g, ' '), author, version: m.version,
      latest: pkg ? pkg.versions[0].v : '', enabled: m.enabled !== false,
      type: m.isDependency ? 'library' : 'mod', source: m.source || 'thunderstore',
      categories: pkg ? pkg.categories.join(', ') : '',
      link: pkg ? pkg.url : (m.nexus ? m.nexus.url : ''),
      description: (pkg && pkg.versions[0].desc) || m.description || '',
      needs: sides.LABEL[sides.forMod(m, catalog).side], note: m.note || '', pinned: !!m.pinned,
      ...(m.source === 'custom' ? { hash: m.hash || '', basedOn: m.basedOn ? `${m.basedOn.id} ${m.basedOn.version}` : '' } : {}),
    };
  }).concat((profile.pendingCustom || []).map(c => ({ id: c.id, name: split(c.id).name.replace(/_/g, ' '), author: split(c.id).author, version: c.version, latest: '', enabled: c.enabled !== false, type: 'mod', source: 'custom', categories: '', link: '', description: 'Custom mod not added to this computer yet', hash: c.hash || '', basedOn: c.basedOn ? `${c.basedOn.id} ${c.basedOn.version}` : '' }))).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'mod' ? -1 : 1));
}

const csvCell = v => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const mdCell = v => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function serialize(rows, meta, format) {
  const head = `${meta.profile} — exported ${new Date(meta.exportedAt).toLocaleString('en-GB')} with Quota ${meta.appVersion}`;
  switch (format) {
    case 'json':
      return JSON.stringify({ format: 'quota-modlist', version: 1, ...meta, mods: rows }, null, 2);
    case 'csv': {
      const cols = ['name', 'author', 'version', 'latest', 'enabled', 'type', 'needs', 'pinned', 'note', 'source', 'categories', 'id', 'link', 'basedOn', 'hash', 'description'];
      return '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\r\n');
    }
    case 'md': {
      const mods = rows.filter(r => r.type === 'mod'), libs = rows.filter(r => r.type === 'library');
      const table = list => ['| Mod | Author | Version | Enabled | Who needs it | Link |', '|---|---|---|---|---|---|',
        ...list.map(r => `| ${mdCell(r.name)}${r.source === 'custom' ? ' *(custom)*' : ''}${r.note ? `<br>*${mdCell(r.note)}*` : ''} | ${mdCell(r.author)} | ${r.version}${r.pinned ? ' (pinned)' : r.latest && r.latest !== r.version ? ` (latest ${r.latest})` : ''} | ${r.enabled ? 'yes' : 'no'} | ${r.needs || ''} | ${r.link ? `[page](${r.link})` : ''} |`)].join('\n');
      const cust = rows.filter(r => r.source === 'custom');
      return `# ${meta.profile}\n\n${meta.targetVersion ? `Game version: ${meta.targetVersion}  \n` : ''}${mods.length} mods, ${libs.length} libraries. Exported ${new Date(meta.exportedAt).toISOString().slice(0, 10)} with Quota ${meta.appVersion}.\n\n## Mods\n\n${table(mods)}\n${libs.length ? `\n## Libraries\n\n${table(libs)}\n` : ''}${cust.length ? `\n## Custom mods\n\nThese aren't on Thunderstore. Get the files from whoever shared this modpack and add them in Quota under **Custom mods**.\n\n${cust.map(r => `- ${mdCell(r.name)} ${r.version}${r.basedOn ? `, based on ${r.basedOn}` : ''}${r.hash ? ` (sha256 ${r.hash.slice(0, 12)})` : ''}`).join('\n')}\n` : ''}`;
    }
    default: {
      const w = Math.max(...rows.map(r => r.name.length), 4) + 2;
      const line = r => `${r.enabled ? ' ' : '-'} ${r.name.padEnd(w)}${r.version.padEnd(12)}${r.author.padEnd(20)}${r.id}${r.source === 'custom' ? '  [custom]' : ''}`;
      return [head, `${meta.targetVersion ? 'Game ' + meta.targetVersion + '. ' : ''}A "-" marks disabled mods.`, '',
        'MODS', ...rows.filter(r => r.type === 'mod').map(line), '', 'LIBRARIES', ...rows.filter(r => r.type === 'library').map(line), ''].join('\r\n');
    }
  }
}

/** Normalise anything list-like into [{id, version, enabled}]. */
function normalize(list) {
  return list.filter(x => x && x.id).map(x => ({ id: x.id, version: x.version || '', enabled: x.enabled !== false, type: x.type || '', ...(x.source && x.source !== 'thunderstore' ? { source: x.source } : {}), ...(x.hash ? { hash: x.hash } : {}) }));
}

/** Parse a modlist from a file buffer. Supports Quota JSON/CSV/TXT, r2modman mods.yml and .r2z/export.r2x. */
function parse(buf, filename, profiles) {
  const ext = path.extname(filename).toLowerCase();
  const text = () => buf.toString('utf8').replace(/^﻿/, '');
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (ext === '.quotapack' || (isZip && new (require('adm-zip'))(buf).getEntry('quota-pack.json'))) {
    const pack = profiles.readPack(buf, filename.endsWith('.quotapack') ? filename : 'x.quotapack');
    return { label: pack.name || path.basename(filename, ext), targetVersion: pack.targetVersion,
      mods: normalize(pack.mods.map(m => ({ id: m.id, version: m.version, enabled: m.enabled !== false, type: m.library ? 'library' : '', source: m.source, hash: m.hash }))) };
  }
  if (ext === '.r2z' || ext === '.zip') {
    const { profileName, mods } = profiles.parseR2z(buf);
    return { label: profileName, mods: normalize(mods.map(m => ({ id: m.full_name, version: m.version, enabled: m.enabled }))) };
  }
  if (ext === '.json') {
    const j = JSON.parse(text());
    const arr = Array.isArray(j) ? j : j.mods || [];
    return { label: j.profile || j.name || path.basename(filename, ext), targetVersion: j.targetVersion, mods: normalize(arr.map(m => ({ id: m.id || m.full_name || m.name, version: m.version, enabled: m.enabled, type: m.type || (m.library ? 'library' : ''), source: m.source, hash: m.hash }))) };
  }
  if (ext === '.yml' || ext === '.yaml' || ext === '.r2x') {
    const y = YAML.parse(text());
    const arr = Array.isArray(y) ? y : y.mods || [];
    return { label: (y && y.profileName) || path.basename(filename, ext), mods: normalize(arr.map(m => {
      const v = m.versionNumber || m.version;
      return { id: m.name, version: typeof v === 'object' ? `${v.major}.${v.minor}.${v.patch}` : v, enabled: m.enabled };
    })) };
  }
  if (ext === '.csv') {
    const rows = parseCsv(text());
    const h = rows.shift().map(c => c.trim().toLowerCase());
    const ix = k => h.indexOf(k);
    return { label: path.basename(filename, ext), mods: normalize(rows.filter(r => r.length > 1).map(r => ({
      id: ix('id') >= 0 && r[ix('id')] ? r[ix('id')] : `${r[ix('author')]}-${(r[ix('name')] || '').replace(/ /g, '_')}`,
      version: r[ix('version')], enabled: ix('enabled') < 0 || !/^(no|false|0)$/i.test(r[ix('enabled')]), type: r[ix('type')],
      source: ix('source') >= 0 ? r[ix('source')] : '', hash: ix('hash') >= 0 ? r[ix('hash')] : '',
    }))) };
  }
  // Plain text: any token that looks like Owner-Name or Owner-Name-1.2.3
  const mods = [];
  for (const line of text().split(/\r?\n/)) {
    const disabled = /^\s*-\s/.test(line);
    const m = line.match(/\b([A-Za-z0-9_]+-[A-Za-z0-9_]+)(?:-(\d+\.\d+\.\d+))?\b/);
    const v = line.match(/\b(\d+\.\d+\.\d+)\b/);
    if (m) mods.push({ id: m[1], version: m[2] || (v && v[1]) || '', enabled: !disabled, source: /\[custom\]/i.test(line) ? 'custom' : '' });
  }
  return { label: path.basename(filename, ext), mods: normalize(mods) };
}

function parseCsv(t) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/**
 * Diff the current profile against a reference list.
 * Returns change rows the UI can tick and apply:
 *   add     – in reference, not installed here
 *   remove  – installed here, not in reference
 *   version – both, different version (direction: 'up' | 'down')
 *   state   – both, enabled/disabled differs
 */
function diff(profile, reference, catalog, custom) {
  const here = new Map(profile.mods.filter(m => m.source !== 'tool').map(m => [m.full_name, m]));
  const there = new Map(reference.mods.filter(m => m.source !== 'tool' && m.id !== 'Quota-ContentScanner').map(m => [m.id, m]));
  const changes = [];
  const meta = id => { const pkg = catalog.get(id); const h = here.get(id); return { icon: pkg ? pkg.versions[0].icon : (h || {}).icon || '', known: !!pkg, side: sides.forMod(h || { full_name: id }, catalog).side }; };
  for (const [id, r] of there) {
    const h = here.get(id);
    if (!h) {
      const c = { kind: 'add', id, to: r.version, enabled: r.enabled, library: r.type === 'library', ...meta(id) };
      if (r.source === 'custom') { const lib = custom && custom.get(id); Object.assign(c, { custom: true, inLibrary: !!lib, libraryVersion: lib ? lib.version : '', mismatch: !!(lib && r.hash && lib.hash !== r.hash) }); }
      changes.push(c); continue;
    }
    if (h.source === 'custom' && r.hash && h.hash && r.hash !== h.hash && r.version === h.version) changes.push({ kind: 'version', id, from: h.version + ' (other build)', to: r.version, direction: 'up', custom: true, inLibrary: !!(custom && custom.get(id) && custom.get(id).hash === r.hash), library: false, ...meta(id) });
    if (r.version && r.version !== h.version) changes.push({ kind: 'version', id, from: h.version, to: r.version, custom: h.source === 'custom' || undefined, direction: cmpVer(r.version, h.version) > 0 ? 'up' : 'down', library: !!h.isDependency, ...meta(id) });
    if (r.enabled !== (h.enabled !== false)) changes.push({ kind: 'state', id, from: h.enabled !== false, to: r.enabled, library: !!h.isDependency, ...meta(id) });
  }
  // A library is only worth keeping if something that stays still needs it. Mods installed
  // from a Thunderstore modpack are all "libraries" of the pack, so without this check
  // "Make it match" would leave nearly everything in place.
  const depsOf = id => {
    const h = here.get(id); if (h && h.deps && h.deps.length) return h.deps;
    const pkg = catalog.get(id); if (!pkg) return [];
    const r = there.get(id); const v = (r && pkg.versions.find(x => x.v === r.version)) || pkg.versions[0];
    return (v && v.deps) || [];
  };
  const needed = new Set(); const queue = [...there.keys()];
  while (queue.length) {
    const id = queue.pop();
    for (const d of depsOf(id)) { const dn = String(d).split('-').slice(0, -1).join('-'); if (dn && !needed.has(dn)) { needed.add(dn); queue.push(dn); } }
  }
  for (const [id, h] of here) if (!there.has(id)) changes.push({ kind: 'remove', id, from: h.version, library: !!h.isDependency, stillNeeded: needed.has(id) || undefined, custom: h.source === 'custom' || undefined, ...meta(id) });
  const order = { add: 0, remove: 1, version: 2, state: 3 };
  changes.sort((a, b) => order[a.kind] - order[b.kind] || a.library - b.library || a.id.localeCompare(b.id));
  const same = [...there.keys()].filter(id => here.has(id) && !changes.some(c => c.id === id)).length;
  // Differences in mods everyone needs are the ones that stop you joining a lobby
  const blocking = changes.filter(c => c.side === 'everyone').length;
  return { label: reference.label, targetVersion: reference.targetVersion, changes, same, hereCount: here.size, thereCount: there.size, blocking };
}

module.exports = { build, serialize, parse, diff, parseCsv };
