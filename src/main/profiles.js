// Profiles (modpacks): create, install/uninstall, enable/disable, export/import,
// r2modman-compatible .r2z files and Thunderstore share codes.
'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const YAML = require('yaml');
const net = require('./net');
const { installArchive, setEnabled, removeFiles } = require('./modinstall');
const { cmpVer } = require('./thunderstore');

const SHARE_CREATE = 'https://thunderstore.io/api/experimental/legacyprofile/create/';
const SHARE_GET = key => `https://thunderstore.io/api/experimental/legacyprofile/get/${key}/`;

const safeName = n => String(n).replace(/[<>:"/\\|?*\x00-\x1F]/g, '').trim().slice(0, 64) || 'Profile';

class Profiles {
  constructor({ getProfilesDir, getDownloadsDir, catalog, log, demo, emit, custom }) {
    Object.assign(this, { getProfilesDir, getDownloadsDir, catalog, log, demo, emit, custom });
  }

  dir(name) { return path.join(this.getProfilesDir(), safeName(name)); }
  metaFile(name) { return path.join(this.dir(name), 'quota-profile.json'); }

  list() {
    const root = this.getProfilesDir();
    fs.mkdirSync(root, { recursive: true });
    return fs.readdirSync(root, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => this.read(d.name))
      .filter(Boolean)
      .map(p => {
        const main = p.mods.filter(m => !m.isDependency && m.source !== 'tool');
        return {
          name: p.name, modCount: main.length, pendingCustom: (p.pendingCustom || []).length, depCount: p.mods.filter(m => m.isDependency && m.source !== 'tool').length, disabled: p.mods.filter(m => m.enabled === false).length,
          targetVersion: p.targetVersion, versionLock: !!p.versionLock, created: p.created, updated: p.updated, notes: p.notes || '',
          follow: p.follow || null, published: p.published || null,
          cover: this.coverDataUrl(p.name),
          icons: main.slice(0, 9).map(m => m.icon || (this.catalog.get(m.full_name) || { versions: [{}] }).versions[0].icon || ''),
        };
      });
  }

  read(name) {
    const f = this.metaFile(name);
    if (!fs.existsSync(f)) {
      // Adopt an r2modman profile folder (mods.yml) if present
      const yml = path.join(this.dir(name), 'mods.yml');
      if (fs.existsSync(yml)) return this._adoptR2(name, yml);
      return null;
    }
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
  }

  _adoptR2(name, yml) {
    try {
      const mods = YAML.parse(fs.readFileSync(yml, 'utf8')) || [];
      const p = this._blank(name);
      p.mods = mods.map(m => ({
        full_name: m.name, version: `${m.versionNumber.major}.${m.versionNumber.minor}.${m.versionNumber.patch}`,
        enabled: m.enabled !== false, source: 'thunderstore', files: [], adopted: true, installedAt: Date.now(),
      }));
      this.write(p);
      return p;
    } catch { return null; }
  }

  _blank(name, targetVersion = '') {
    return { name: safeName(name), created: Date.now(), updated: Date.now(), targetVersion, versionLock: false, notes: '', mods: [] };
  }

  write(p) {
    p.updated = Date.now();
    fs.mkdirSync(this.dir(p.name), { recursive: true });
    fs.writeFileSync(this.metaFile(p.name), JSON.stringify(p, null, 2));
    this._writeR2Yml(p);
  }

  /** Keep a mods.yml so r2modman can read our profiles too. */
  _writeR2Yml(p) {
    const list = p.mods.filter(m => m.source !== 'tool').map(m => {
      const [maj, min, pat] = m.version.split('.').map(Number);
      return {
        manifestVersion: 1, name: m.full_name, authorName: m.full_name.split('-')[0],
        websiteUrl: '', displayName: m.full_name.split('-').slice(1).join('-'), description: m.description || '',
        gameVersion: '0', networkMode: 'both', packageType: 'other', installMode: 'managed', installedAtTime: m.installedAt || 0,
        loaders: [], dependencies: m.deps || [], incompatibilities: [], optionalDependencies: [],
        versionNumber: { major: maj || 0, minor: min || 0, patch: pat || 0 }, enabled: m.enabled !== false, icon: '',
      };
    });
    fs.writeFileSync(path.join(this.dir(p.name), 'mods.yml'), YAML.stringify(list));
  }

  coverFile(name) {
    for (const f of ['cover.jpg', 'cover.png', 'cover.webp']) { const p = path.join(this.dir(name), f); if (fs.existsSync(p)) return p; }
    return null;
  }
  coverDataUrl(name) {
    const f = this.coverFile(name);
    if (!f) return '';
    const mime = f.endsWith('.png') ? 'image/png' : f.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    return `data:${mime};base64,${fs.readFileSync(f).toString('base64')}`;
  }
  setCover(name, buf, ext = 'jpg') {
    for (const f of ['cover.jpg', 'cover.png', 'cover.webp']) fs.rmSync(path.join(this.dir(name), f), { force: true });
    if (buf) fs.writeFileSync(path.join(this.dir(name), `cover.${ext}`), buf);
    const p = this.read(name); this.write(p);
  }

  create(name, targetVersion) {
    if (fs.existsSync(this.dir(name))) throw new Error('A profile with that name already exists.');
    const p = this._blank(name, targetVersion);
    this.write(p);
    return p;
  }

  rename(oldName, newName) {
    const nd = this.dir(newName);
    if (fs.existsSync(nd)) throw new Error('Target name already exists.');
    fs.renameSync(this.dir(oldName), nd);
    const p = this.read(safeName(newName));
    p.name = safeName(newName);
    this.write(p);
    return p;
  }

  clone(name, newName) {
    const nd = this.dir(newName);
    if (fs.existsSync(nd)) throw new Error('Target name already exists.');
    fs.cpSync(this.dir(name), nd, { recursive: true });
    const p = this.read(safeName(newName));
    p.name = safeName(newName); p.created = Date.now();
    this.write(p);
    return p;
  }

  remove(name) { fs.rmSync(this.dir(name), { recursive: true, force: true }); }

  update(name, patch) {
    const p = this.read(name);
    Object.assign(p, patch);
    this.write(p);
    return p;
  }

  /** Per-mod notes and "don't update" pins. patch: {note?, pinned?} */
  setModMeta(name, fullName, patch) {
    const p = this.read(name);
    const m = p.mods.find(x => x.full_name === fullName);
    if (!m) throw new Error('That mod isn’t in this modpack.');
    if ('note' in patch) m.note = String(patch.note || '').trim().slice(0, 500) || undefined;
    if ('pinned' in patch) m.pinned = !!patch.pinned || undefined;
    this.write(p);
    return m;
  }

  installedMap(p) {
    const m = {};
    for (const x of p.mods) m[x.full_name] = x.version;
    return m;
  }

  /** Download (with cache) + extract a planned item into the profile. */
  async _installOne(p, item, onProgress) {
    const dlDir = this.getDownloadsDir();
    fs.mkdirSync(dlDir, { recursive: true });
    const file = item.localPath || path.join(dlDir, `${item.full_name}-${item.version}.zip`);
    if (!fs.existsSync(file)) {
      if (this.demo) this.demo.makeZip(item, file);
      else await net.download(item.url, file, (r, t) => onProgress({ mod: item.full_name, received: r, bytes: t || item.size }), item.headers || {});
    }
    // Remove previous version files first (upgrade/downgrade)
    const prev = p.mods.find(m => m.full_name === item.full_name);
    if (prev) removeFiles(this.dir(p.name), prev.files || []);
    const { files, manifest } = installArchive(file, this.dir(p.name), item.full_name);
    const pkg = this.catalog.get(item.full_name);
    const ver = pkg && pkg.versions.find(v => v.v === item.version);
    const entry = {
      full_name: item.full_name, version: item.version, enabled: true,
      source: item.source || 'thunderstore', files, installedAt: Date.now(),
      icon: item.icon || (ver && ver.icon) || '', description: (ver && ver.desc) || (manifest && manifest.description) || item.description || '',
      deps: (ver && ver.deps) || (manifest && manifest.dependencies) || [],
      isDependency: !!item.isDependency && !(prev && !prev.isDependency),
      nexus: item.nexus || undefined,
      hash: item.hash || undefined, basedOn: item.basedOn || undefined,
      note: (prev && prev.note) || undefined, pinned: (prev && prev.pinned) || undefined,
    };
    if (item.source === 'custom') { entry.deps = item.deps || entry.deps; entry.description = item.description || entry.description; }
    p.mods = p.mods.filter(m => m.full_name !== item.full_name);
    p.mods.push(entry);
    if (p.pendingCustom) p.pendingCustom = p.pendingCustom.filter(x => x.id !== item.full_name);
  }

  /** Plan for installing custom library mods (plus their Thunderstore dependencies). */
  customPlan(name, ids) {
    const p = this.read(name);
    const metas = ids.map(id => this.custom.get(id)).filter(Boolean);
    const deps = metas.flatMap(m => (m.deps || []).map(d => { const parts = d.split('-'); const v = parts.pop(); return { full_name: parts.join('-'), minVersion: v }; }))
      .filter(d => d.full_name && !metas.some(m => m.id === d.full_name));
    const { plan, missing } = deps.length ? this.catalog.resolve(deps.map(d => ({ full_name: d.full_name })), { installed: this.installedMap(p) }) : { plan: [], missing: [] };
    plan.forEach(x => { x.isDependency = true; });
    const items = metas.map(m => ({ full_name: m.id, version: m.version, localPath: this.custom.zipPath(m.id), source: 'custom', hash: m.hash, basedOn: m.basedOn, description: m.description, deps: m.deps || [] }));
    return { plan: [...plan.filter(x => !p.mods.some(y => y.full_name === x.full_name)), ...items], missing };
  }
  async installCustom(name, ids, { replaceOriginal = false } = {}) {
    if (replaceOriginal) {
      for (const id of ids) {
        const m = this.custom.get(id);
        const p = this.read(name);
        if (m && m.basedOn && p.mods.some(x => x.full_name === m.basedOn.id)) this.uninstall(name, m.basedOn.id, { withUnusedDeps: false });
      }
    }
    const { plan, missing } = this.customPlan(name, ids);
    await this.installPlan(name, plan);
    return { installed: plan.length, missing };
  }
  /** Which profiles are waiting for a custom mod id. */
  waitingFor(id) {
    return this.list().map(x => this.read(x.name)).filter(p => (p.pendingCustom || []).some(c => c.id === id)).map(p => p.name);
  }
  pendingAll() {
    const out = [];
    for (const x of this.list()) { const p = this.read(x.name); for (const c of p.pendingCustom || []) out.push({ ...c, profile: p.name }); }
    return out;
  }

  /** Install a resolved plan. Emits progress events. */
  async installPlan(name, plan) {
    const p = this.read(name);
    let i = 0;
    for (const item of plan) {
      i++;
      this.emit('install-progress', { name, index: i, total: plan.length, mod: item.full_name, version: item.version, stage: 'downloading' });
      try {
        await this._installOne(p, item, prog => this.emit('install-progress', { name, index: i, total: plan.length, ...prog, stage: 'downloading' }));
        this.log.info(`Installed ${item.full_name} ${item.version} into ${name}`);
      } catch (e) {
        this.log.error(`Failed ${item.full_name}: ${e.message}`);
        this.emit('install-progress', { name, index: i, total: plan.length, mod: item.full_name, stage: 'error', error: e.message });
        this.write(p);
        throw e;
      }
      this.write(p);
    }
    this.emit('install-progress', { name, stage: 'done', total: plan.length });
    return this.read(name);
  }

  uninstall(name, fullName, { withUnusedDeps = false } = {}) {
    const p = this.read(name);
    const m = p.mods.find(x => x.full_name === fullName);
    if (!m) return p;
    removeFiles(this.dir(name), m.files || []);
    p.mods = p.mods.filter(x => x.full_name !== fullName);
    if (withUnusedDeps) {
      let changed = true;
      while (changed) {
        changed = false;
        const needed = new Set();
        p.mods.forEach(x => (x.deps || []).forEach(d => needed.add(d.split('-').slice(0, -1).join('-'))));
        for (const x of [...p.mods]) {
          if (x.isDependency && !needed.has(x.full_name)) {
            removeFiles(this.dir(name), x.files || []);
            p.mods = p.mods.filter(y => y !== x);
            changed = true;
          }
        }
      }
    }
    this.write(p);
    return p;
  }

  toggle(name, fullName, enabled) {
    const p = this.read(name);
    const m = p.mods.find(x => x.full_name === fullName);
    if (!m) return p;
    m.files = setEnabled(this.dir(name), m.files || [], enabled);
    m.enabled = enabled;
    this.write(p);
    return p;
  }

  // ---------------- Snapshots ----------------
  snapDir(name) { return path.join(this.dir(name), '.quota', 'snapshots'); }

  /** Save mods + versions + enabled states + configs. Returns snapshot id. */
  snapshot(name, reason = 'Manual snapshot', keep = 25) {
    const p = this.read(name);
    if (!p) return null;
    const id = `${Date.now()}`;
    const d = path.join(this.snapDir(name), id);
    fs.mkdirSync(d, { recursive: true });
    const state = {
      id, reason, at: Date.now(), targetVersion: p.targetVersion, versionLock: p.versionLock, notes: p.notes,
      mods: p.mods.map(m => ({ full_name: m.full_name, version: m.version, enabled: m.enabled !== false, source: m.source || 'thunderstore', hash: m.hash, isDependency: !!m.isDependency, icon: m.icon || '' })),
      pendingCustom: p.pendingCustom || [],
    };
    fs.writeFileSync(path.join(d, 'state.json'), JSON.stringify(state));
    const cfg = path.join(this.dir(name), 'BepInEx', 'config');
    if (fs.existsSync(cfg)) { const z = new AdmZip(); z.addLocalFolder(cfg); z.writeZip(path.join(d, 'config.zip')); }
    // prune
    const all = fs.readdirSync(this.snapDir(name)).filter(x => /^\d+$/.test(x)).sort();
    while (all.length > keep) fs.rmSync(path.join(this.snapDir(name), all.shift()), { recursive: true, force: true });
    this.log.info(`Snapshot of ${name}: ${reason}`);
    return id;
  }

  listSnapshots(name) {
    const d = this.snapDir(name);
    if (!fs.existsSync(d)) return [];
    const cur = new Map(this.read(name).mods.map(m => [m.full_name, m]));
    return fs.readdirSync(d).filter(x => /^\d+$/.test(x)).sort().reverse().map(id => {
      try {
        const st = JSON.parse(fs.readFileSync(path.join(d, id, 'state.json'), 'utf8'));
        const them = new Map(st.mods.map(m => [m.full_name, m]));
        let added = 0, removed = 0, changed = 0;
        for (const [k, m] of them) { const c = cur.get(k); if (!c) removed++; else if (c.version !== m.version || (c.enabled !== false) !== m.enabled) changed++; }
        for (const k of cur.keys()) if (!them.has(k)) added++;
        return { id, reason: st.reason, at: st.at, modCount: st.mods.filter(m => !m.isDependency).length, total: st.mods.length, sinceThen: { added, removed, changed }, hasConfig: fs.existsSync(path.join(d, id, 'config.zip')), icons: st.mods.filter(m => !m.isDependency).slice(0, 6).map(m => m.icon) };
      } catch { return null; }
    }).filter(Boolean);
  }

  snapshotDetail(name, id) {
    const st = JSON.parse(fs.readFileSync(path.join(this.snapDir(name), id, 'state.json'), 'utf8'));
    const cur = new Map(this.read(name).mods.map(m => [m.full_name, m]));
    const them = new Map(st.mods.map(m => [m.full_name, m]));
    const rows = [];
    for (const [k, m] of them) { const c = cur.get(k); rows.push({ id: k, then: m.version, now: c ? c.version : null, thenEnabled: m.enabled, nowEnabled: c ? c.enabled !== false : null, library: m.isDependency }); }
    for (const [k, c] of cur) if (!them.has(k)) rows.push({ id: k, then: null, now: c.version, thenEnabled: null, nowEnabled: c.enabled !== false, library: !!c.isDependency });
    return { ...st, rows: rows.filter(r => r.then !== r.now || r.thenEnabled !== r.nowEnabled) };
  }

  deleteSnapshot(name, id) { fs.rmSync(path.join(this.snapDir(name), String(id).replace(/\D/g, '')), { recursive: true, force: true }); }

  /** Install exact versions (Thunderstore via catalog, custom via library). */
  async installExact(name, list) {
    const ts = list.filter(x => (x.source || 'thunderstore') === 'thunderstore');
    const cu = list.filter(x => x.source === 'custom');
    if (ts.length) {
      const p = this.read(name);
      const reqs = ts.map(x => ({ full_name: x.full_name, version: x.version }));
      const { plan, missing } = this.catalog.resolve(reqs, { installed: this.installedMap(p) });
      const want = new Map(reqs.map(r => [r.full_name, r.version]));
      const fixed = plan.map(it => {
        const v = want.get(it.full_name);
        if (!v || v === it.version) return it;
        const pkg = this.catalog.get(it.full_name); const ver = pkg && pkg.versions.find(x => x.v === v);
        return ver ? { ...it, version: ver.v, url: ver.url, size: ver.size } : it;
      });
      await this.installPlan(name, fixed);
      if (missing.length) this.log.warn('Not found on Thunderstore: ' + missing.map(m => m.full_name).join(', '));
    }
    const avail = cu.filter(x => this.custom && this.custom.get(x.full_name));
    if (avail.length) await this.installCustom(name, avail.map(x => x.full_name));
    return { unavailable: cu.filter(x => !avail.includes(x)).map(x => x.full_name) };
  }

  async restoreSnapshot(name, id, { configs = true } = {}) {
    const d = path.join(this.snapDir(name), String(id).replace(/\D/g, ''));
    const st = JSON.parse(fs.readFileSync(path.join(d, 'state.json'), 'utf8'));
    this.snapshot(name, `Before restoring “${st.reason}”`);
    let p = this.read(name);
    const want = new Map(st.mods.map(m => [m.full_name, m]));
    for (const m of [...p.mods]) if (!want.has(m.full_name)) this.uninstall(name, m.full_name, { withUnusedDeps: false });
    p = this.read(name);
    const have = new Map(p.mods.map(m => [m.full_name, m]));
    const need = st.mods.filter(m => { const h = have.get(m.full_name); return !h || h.version !== m.version || (m.source === 'custom' && m.hash && h.hash !== m.hash); });
    const res = await this.installExact(name, need);
    p = this.read(name);
    for (const m of st.mods) {
      const h = p.mods.find(x => x.full_name === m.full_name);
      if (h && (h.enabled !== false) !== m.enabled) this.toggle(name, m.full_name, m.enabled);
    }
    p = this.read(name);
    for (const m of p.mods) { const w = want.get(m.full_name); if (w) m.isDependency = w.isDependency; }
    Object.assign(p, { targetVersion: st.targetVersion, versionLock: st.versionLock, pendingCustom: [...(st.pendingCustom || []), ...res.unavailable.map(x => ({ id: x, version: want.get(x).version, hash: want.get(x).hash, enabled: want.get(x).enabled }))] });
    this.write(p);
    if (configs && fs.existsSync(path.join(d, 'config.zip'))) {
      const cfg = path.join(this.dir(name), 'BepInEx', 'config');
      fs.rmSync(cfg, { recursive: true, force: true });
      fs.mkdirSync(cfg, { recursive: true });
      new AdmZip(path.join(d, 'config.zip')).extractAllTo(cfg, true);
    }
    return { restored: st.reason, unavailable: res.unavailable };
  }

  /** Which mods have newer versions (respecting the version lock if on). */
  outdated(p, lockWindow, pickVersion, { includePinned = false } = {}) {
    const out = {};
    for (const m of p.mods) {
      if (m.pinned && !includePinned) continue;
      const pkg = this.catalog.get(m.full_name);
      if (!pkg) continue;
      const best = pickVersion(pkg, null, lockWindow);
      if (best && cmpVer(best.v, m.version) > 0) out[m.full_name] = best.v;
    }
    return out;
  }

  // ---------------- Export / import ----------------

  buildR2z(name, { includeConfigs = true } = {}) {
    const p = this.read(name);
    const zip = new AdmZip();
    const r2x = {
      profileName: p.name,
      mods: p.mods.filter(m => m.source === 'thunderstore').map(m => {
        const [major, minor, patch] = m.version.split('.').map(Number);
        return { name: m.full_name, version: { major, minor, patch }, enabled: m.enabled !== false };
      }),
    };
    zip.addFile('export.r2x', Buffer.from(YAML.stringify(r2x), 'utf8'));
    zip.addFile('quota.json', Buffer.from(JSON.stringify({ targetVersion: p.targetVersion, versionLock: p.versionLock, notes: p.notes }), 'utf8'));
    if (includeConfigs) {
      const cfgDir = path.join(this.dir(name), 'BepInEx', 'config');
      if (fs.existsSync(cfgDir)) {
        const walk = (d, rel) => {
          for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const a = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
            if (e.isDirectory()) walk(a, r);
            else if (/\.(cfg|txt|json|yml|yaml|ini|xml)$/i.test(e.name)) zip.addFile(`BepInEx/config/${r}`, fs.readFileSync(a));
          }
        };
        walk(cfgDir, '');
      }
    }
    return zip.toBuffer();
  }

  exportFile(name, dest) { fs.writeFileSync(dest, this.buildR2z(name)); return dest; }

  /** .quotapack = zip: quota-pack.json + cover + configs + export.r2x (so it also opens in r2modman as .r2z). */
  buildQuotaPack(name, appVersion, { bundleCustom = false } = {}) {
    const p = this.read(name);
    const zip = new AdmZip(this.buildR2z(name));
    const manifest = {
      format: 'quota-pack', version: 1, name: p.name, targetVersion: p.targetVersion || '', versionLock: !!p.versionLock,
      notes: p.notes || '', createdWith: `Quota ${appVersion}`, createdAt: new Date().toISOString(),
      mods: [...p.mods.filter(m => m.source !== 'tool').map(m => ({ id: m.full_name, version: m.version, enabled: m.enabled !== false, source: m.source || 'thunderstore', library: !!m.isDependency, ...(m.nexus ? { nexus: m.nexus } : {}), ...(m.pinned ? { pinned: true } : {}), ...(m.note ? { note: m.note } : {}), ...(m.source === 'custom' ? { hash: m.hash, basedOn: m.basedOn, deps: m.deps, bundled: bundleCustom && !!this.custom.get(m.full_name) } : {}) })),
        ...(p.pendingCustom || []).map(c => ({ ...c, source: 'custom', bundled: false }))],
    };
    if (bundleCustom) for (const m of p.mods.filter(x => x.source === 'custom')) {
      const zp = this.custom.zipPath(m.full_name);
      if (fs.existsSync(zp)) zip.addFile(`custom/${m.full_name}.zip`, fs.readFileSync(zp));
    }
    zip.addFile('quota-pack.json', Buffer.from(JSON.stringify(manifest, null, 2)));
    const cover = this.coverFile(name);
    if (cover) zip.addFile(path.basename(cover), fs.readFileSync(cover));
    return zip.toBuffer();
  }

  /** Read any shareable thing into a common shape: {name, targetVersion, versionLock, notes, mods, cover, coverExt, configs}. */
  readPack(buf, filename = 'pack.quotapack') {
    const ext = path.extname(filename).toLowerCase();
    if (ext === '.json') {
      const j = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, ''));
      const arr = Array.isArray(j) ? j : (j.mods || []);
      return { name: j.name || j.profile || path.basename(filename, ext), targetVersion: j.targetVersion || '', versionLock: !!j.versionLock, notes: j.notes || '',
        mods: arr.map(m => ({ id: m.id || m.full_name, version: m.version || '', enabled: m.enabled !== false, source: m.source || 'thunderstore', library: m.type === 'library' || !!m.library, nexus: m.nexus, hash: m.hash, basedOn: m.basedOn, pinned: !!m.pinned, note: m.note || '' })).filter(m => m.id),
        cover: null, configs: [], bundled: {} };
    }
    const zip = new AdmZip(buf);
    const qp = zip.getEntry('quota-pack.json');
    let base;
    if (qp) {
      const j = JSON.parse(qp.getData().toString('utf8'));
      base = { name: j.name, targetVersion: j.targetVersion || '', versionLock: !!j.versionLock, notes: j.notes || '', mods: j.mods || [] };
    } else {
      const { profileName, mods, meta } = this.parseR2z(buf);
      base = { name: profileName, targetVersion: meta.targetVersion || '', versionLock: !!meta.versionLock, notes: meta.notes || '',
        mods: mods.map(m => ({ id: m.full_name, version: m.version, enabled: m.enabled, source: 'thunderstore' })) };
    }
    const coverEntry = zip.getEntries().find(e => /^cover\.(jpg|png|webp)$/i.test(e.entryName));
    base.cover = coverEntry ? coverEntry.getData() : null;
    base.coverExt = coverEntry ? path.extname(coverEntry.entryName).slice(1).toLowerCase() : null;
    base.configs = zip.getEntries().filter(e => !e.isDirectory && e.entryName.startsWith('BepInEx/config/')).map(e => ({ path: e.entryName, data: e.getData() }));
    base.bundled = {};
    for (const e of zip.getEntries()) { const m = e.entryName.match(/^custom\/(.+)\.zip$/); if (m) base.bundled[m[1]] = e.getData(); }
    return base;
  }

  /** Create a modpack from a read pack and download everything. Returns {profile, manual:[nexus/local mods to fetch by hand], missing}. */
  async importPack(pack, newName) {
    let name = safeName(newName || pack.name || 'Imported');
    let n = 2;
    const base = name;
    while (fs.existsSync(this.dir(name))) name = `${base} (${n++})`;
    const p = this._blank(name, pack.targetVersion || '');
    p.versionLock = !!pack.versionLock; p.notes = pack.notes || '';
    this.write(p);
    if (pack.cover) this.setCover(name, pack.cover, pack.coverExt || 'jpg');
    const ts = pack.mods.filter(m => (m.source || 'thunderstore') === 'thunderstore');
    const customs = pack.mods.filter(m => m.source === 'custom');
    const manual = pack.mods.filter(m => !['thunderstore', 'custom'].includes(m.source || 'thunderstore'));
    // custom mods: bundled → add to library; in library → install; otherwise wait for the user to add them
    const customReady = [], pending = [];
    for (const c of customs) {
      const have = this.custom && this.custom.get(c.id);
      if (pack.bundled && pack.bundled[c.id] && (!have || have.hash !== c.hash)) { this.custom.addBundled(c.id, c.version, pack.bundled[c.id], c); customReady.push(c); }
      else if (have) customReady.push({ ...c, mismatch: c.hash && have.hash !== c.hash, haveVersion: have.version });
      else pending.push({ id: c.id, version: c.version, hash: c.hash, basedOn: c.basedOn, enabled: c.enabled !== false });
    }
    const requested = ts.map(m => ({ full_name: m.id, version: m.version || undefined }));
    const { plan, missing } = this.catalog.resolve(requested, { installed: {} });
    const want = new Map(requested.filter(r => r.version).map(r => [r.full_name, r.version]));
    const fixed = plan.map(it => {
      const v = want.get(it.full_name);
      if (!v || v === it.version) return it;
      const pkg = this.catalog.get(it.full_name); const ver = pkg && pkg.versions.find(x => x.v === v);
      return ver ? { ...it, version: ver.v, url: ver.url, size: ver.size, icon: ver.icon } : it;
    });
    fixed.sort((a, b) => (b.full_name === 'BepInEx-BepInExPack') - (a.full_name === 'BepInEx-BepInExPack'));
    await this.installPlan(name, fixed);
    if (customReady.length) await this.installCustom(name, customReady.map(c => c.id));
    if (pending.length) { const pp = this.read(name); pp.pendingCustom = pending; this.write(pp); }
    for (const c of pack.configs || []) {
      const dest = path.resolve(this.dir(name), c.path);
      if (!dest.startsWith(path.resolve(this.dir(name)) + path.sep)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, c.data);
    }
    const fresh = this.read(name);
    const needed = new Set();
    fresh.mods.forEach(x => (x.deps || []).forEach(d => needed.add(d.split('-').slice(0, -1).join('-'))));
    const libFlag = new Map(pack.mods.map(m => [m.id, m.library]));
    fresh.mods.forEach(x => { const f = libFlag.get(x.full_name); x.isDependency = typeof f === 'boolean' ? f : needed.has(x.full_name); });
    this.write(fresh);
    for (const m of pack.mods) if (m.enabled === false && fresh.mods.find(x => x.full_name === m.id)) this.toggle(name, m.id, false);
    const meta = pack.mods.filter(m => m.pinned || m.note);
    if (meta.length) { const pp = this.read(name); for (const m of meta) { const x = pp.mods.find(y => y.full_name === m.id); if (x) { if (m.pinned) x.pinned = true; if (m.note) x.note = String(m.note).slice(0, 500); } } this.write(pp); }
    return { profile: this.read(name), manual, missing, pendingCustom: pending, customInstalled: customReady };
  }

  async shareCode(name) {
    if (this.demo) return this.demo.shareCode();
    const buf = this.buildR2z(name);
    const payload = '#r2modman\n' + buf.toString('base64');
    const res = await net.postText(SHARE_CREATE, payload, { 'Content-Type': 'application/octet-stream' });
    return res.key;
  }

  async fetchShareCode(code) {
    const raw = this.demo ? this.demo.sharePayload(this) : (await net.getBuffer(SHARE_GET(code.trim()))).toString('utf8');
    const b64 = raw.replace(/^#r2modman\s*/, '');
    return Buffer.from(b64, 'base64');
  }

  /** Read an r2z buffer and return { profileName, mods, meta } (no install). */
  parseR2z(buf) {
    const zip = new AdmZip(buf);
    const r2xEntry = zip.getEntry('export.r2x');
    if (!r2xEntry) throw new Error('Not a valid modpack (export.r2x missing).');
    const r2x = YAML.parse(r2xEntry.getData().toString('utf8'));
    const q = zip.getEntry('quota.json');
    const meta = q ? JSON.parse(q.getData().toString('utf8')) : {};
    const mods = (r2x.mods || []).map(m => ({
      full_name: m.name,
      version: typeof m.version === 'string' ? m.version : `${m.version.major}.${m.version.minor}.${m.version.patch}`,
      enabled: m.enabled !== false,
    }));
    return { profileName: r2x.profileName || 'Imported', mods, meta, zip };
  }

  async importR2z(buf, newName) {
    return (await this.importPack(this.readPack(buf, 'x.r2z'), newName)).profile;
  }

  async _legacyImportR2z(buf, newName) {
    const { profileName, mods, meta, zip } = this.parseR2z(buf);
    let name = safeName(newName || profileName);
    let n = 2;
    while (fs.existsSync(this.dir(name))) name = `${safeName(newName || profileName)} (${n++})`;
    const p = this._blank(name, meta.targetVersion || '');
    p.versionLock = !!meta.versionLock; p.notes = meta.notes || '';
    this.write(p);
    const plan = [];
    for (const m of mods) {
      const pkg = this.catalog.get(m.full_name);
      if (!pkg) { this.log.warn(`Modpack references unknown mod ${m.full_name}`); continue; }
      const ver = pkg.versions.find(v => v.v === m.version) || pkg.versions[0];
      plan.push({ full_name: m.full_name, version: ver.v, url: ver.url, size: ver.size, icon: ver.icon });
    }
    // BepInExPack first
    plan.sort((a, b) => (b.full_name === 'BepInEx-BepInExPack') - (a.full_name === 'BepInEx-BepInExPack'));
    await this.installPlan(name, plan);
    // Restore configs
    for (const e of zip.getEntries()) {
      if (!e.isDirectory && e.entryName.startsWith('BepInEx/config/')) {
        const dest = path.resolve(this.dir(name), e.entryName);
        if (!dest.startsWith(path.resolve(this.dir(name)))) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, e.getData());
      }
    }
    // Mark packages other mods depend on as dependencies (so "remove unused deps" works)
    const fresh = this.read(name);
    const needed = new Set();
    fresh.mods.forEach(x => (x.deps || []).forEach(d => needed.add(d.split('-').slice(0, -1).join('-'))));
    fresh.mods.forEach(x => { x.isDependency = needed.has(x.full_name); });
    this.write(fresh);
    // Restore disabled states
    for (const m of mods) if (!m.enabled) this.toggle(name, m.full_name, false);
    return this.read(name);
  }
}

module.exports = { Profiles, safeName };
