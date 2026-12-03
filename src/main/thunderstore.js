// Thunderstore catalog: fetch, cache, search, dependency resolution.
'use strict';

const fs = require('fs');
const path = require('path');
const net = require('./net');
const { versionWindow } = require('./gameversions');

const COMMUNITY = 'lethal-company';
const BASE = 'https://thunderstore.io';
const LISTING_INDEX = `${BASE}/c/${COMMUNITY}/api/v1/package-listing-index/`;
const LISTING_V1 = `${BASE}/c/${COMMUNITY}/api/v1/package/`;

// Mods that are frameworks/libraries — hidden from "mods only" filters and
// highlighted as dependencies in the UI.
const LIBRARY_CATEGORIES = new Set(['Libraries', 'BepInEx', 'Tools']);

class Catalog {
  constructor(getCacheDir, log, demo) {
    this.getCacheDir = getCacheDir;
    this.log = log;
    this.demo = demo;
    this.packages = new Map(); // full_name -> pkg
    this.fetchedAt = 0;
    this.loading = null;
  }

  cacheFile() { return path.join(this.getCacheDir(), 'thunderstore-lethal-company.json'); }

  /** Compact the huge API objects into what we need. */
  static compact(p) {
    return {
      full_name: p.full_name,
      name: p.name,
      owner: p.owner,
      url: p.package_url,
      categories: p.categories || [],
      deprecated: !!p.is_deprecated,
      nsfw: !!p.has_nsfw_content,
      pinned: !!p.is_pinned,
      rating: p.rating_score || 0,
      date_created: p.date_created,
      date_updated: p.date_updated,
      donation: p.donation_link || null,
      versions: (p.versions || []).map(v => ({
        v: v.version_number,
        date: v.date_created,
        dl: v.downloads || 0,
        deps: v.dependencies || [],
        desc: v.description || '',
        icon: v.icon,
        size: v.file_size || 0,
        url: v.download_url,
        website: v.website_url || '',
      })),
    };
  }

  load(force = false, onProgress) {
    if (this.loading) return this.loading;
    this.loading = this._load(force, onProgress).finally(() => { this.loading = null; });
    return this.loading;
  }

  async _load(force, onProgress) {
    const file = this.cacheFile();
    if (!force && this.packages.size && Date.now() - this.fetchedAt < 30 * 60e3) return this.stats();
    if (!force && fs.existsSync(file)) {
      try {
        const st = fs.statSync(file);
        const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
        this._ingest(cached.packages, cached.fetchedAt);
        if (Date.now() - st.mtimeMs < 60 * 60e3) return this.stats();
      } catch (e) { this.log.warn('Catalog cache unreadable', e.message); }
    }
    let raw;
    try {
      onProgress && onProgress({ stage: 'Contacting Thunderstore…' });
      raw = this.demo ? this.demo.catalog() : await this._fetchRemote(onProgress);
    } catch (e) {
      this.log.error('Catalog fetch failed', e.message);
      if (this.packages.size) return { ...this.stats(), offline: true, error: e.message };
      throw e;
    }
    const compacted = raw.map(Catalog.compact);
    this._ingest(compacted, Date.now());
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ fetchedAt: this.fetchedAt, packages: compacted }));
    } catch (e) { this.log.warn('Could not write catalog cache', e.message); }
    return this.stats();
  }

  async _fetchRemote(onProgress) {
    // Preferred: chunked, gzipped listing (what current r2modman uses).
    try {
      const index = await net.getGzJson(LISTING_INDEX);
      if (Array.isArray(index) && index.length) {
        const all = [];
        for (let i = 0; i < index.length; i++) {
          onProgress && onProgress({ stage: `Downloading catalog chunk ${i + 1}/${index.length}`, pct: (i / index.length) * 100 });
          const chunk = await net.getGzJson(index[i]);
          all.push(...chunk);
        }
        return all;
      }
    } catch (e) {
      this.log.warn('Chunked listing unavailable, falling back to v1 list:', e.message);
    }
    onProgress && onProgress({ stage: 'Downloading full package list (this can take a moment)…' });
    return net.getJson(LISTING_V1);
  }

  _ingest(list, fetchedAt) {
    this.packages.clear();
    for (const p of list) this.packages.set(p.full_name, p);
    this.fetchedAt = fetchedAt;
  }

  stats() {
    return { count: this.packages.size, fetchedAt: this.fetchedAt };
  }

  get(fullName) { return this.packages.get(fullName) || null; }

  categories() {
    const s = new Map();
    for (const p of this.packages.values()) for (const c of p.categories) s.set(c, (s.get(c) || 0) + 1);
    return [...s.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  }

  static totalDownloads(p) { return p.versions.reduce((a, v) => a + v.dl, 0); }

  summary(p, lockWindow) {
    const latest = p.versions[0];
    const locked = lockWindow ? pickVersion(p, null, lockWindow) : latest;
    return {
      full_name: p.full_name, name: p.name, owner: p.owner, url: p.url,
      categories: p.categories, deprecated: p.deprecated, nsfw: p.nsfw, pinned: p.pinned,
      rating: p.rating, date_updated: p.date_updated,
      downloads: Catalog.totalDownloads(p),
      latest: latest && latest.v, lockedVersion: locked && locked.v,
      description: latest ? latest.desc : '', icon: latest ? latest.icon : '',
      size: latest ? latest.size : 0, depCount: latest ? latest.deps.length : 0,
      isLibrary: p.categories.some(c => LIBRARY_CATEGORIES.has(c)),
    };
  }

  search({ query = '', sort = 'downloads', category = '', page = 0, pageSize = 40, nsfw = false, deprecated = false, lockWindow = null, exclude = [] } = {}) {
    const q = query.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    const ex = new Set(exclude);
    let list = [];
    for (const p of this.packages.values()) {
      if (!nsfw && p.nsfw) continue;
      if (!deprecated && p.deprecated) continue;
      if (category && !p.categories.includes(category)) continue;
      if (ex.has(p.full_name)) continue;
      if (terms.length) {
        const hay = (p.full_name + ' ' + (p.versions[0] ? p.versions[0].desc : '')).toLowerCase();
        if (!terms.every(t => hay.includes(t))) continue;
      }
      list.push(p);
    }
    const key = {
      downloads: p => -Catalog.totalDownloads(p),
      rating: p => -p.rating,
      updated: p => -Date.parse(p.date_updated),
      created: p => -Date.parse(p.date_created),
      name: p => p.name.toLowerCase(),
    }[sort] || (p => -Catalog.totalDownloads(p));
    const cache = new Map(list.map(p => [p, key(p)]));
    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const ka = cache.get(a), kb = cache.get(b);
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    const total = list.length;
    const items = list.slice(page * pageSize, (page + 1) * pageSize).map(p => this.summary(p, lockWindow));
    return { total, page, pageSize, items };
  }

  details(fullName, lockWindow) {
    const p = this.get(fullName);
    if (!p) return null;
    return {
      ...this.summary(p, lockWindow),
      versions: p.versions.map(v => ({ v: v.v, date: v.date, dl: v.dl, deps: v.deps, size: v.size })),
      website: p.versions[0] && p.versions[0].website,
      donation: p.donation,
      date_created: p.date_created,
    };
  }

  async readme(fullName, version) {
    const [owner, ...rest] = fullName.split('-');
    const name = rest.join('-');
    if (this.demo) return this.demo.readme(fullName);
    try {
      const r = await net.getJson(`${BASE}/api/experimental/package/${owner}/${name}/${version}/readme/`);
      return r.markdown || '';
    } catch (e) { return `*Could not load README: ${e.message}*`; }
  }

  async changelog(fullName, version) {
    const [owner, ...rest] = fullName.split('-');
    if (this.demo) return this.demo.changelog ? this.demo.changelog(fullName, this.get(fullName)) : '';
    try {
      const r = await net.getJson(`${BASE}/api/experimental/package/${owner}/${rest.join('-')}/${version}/changelog/`);
      return r.markdown || '';
    } catch { return ''; }
  }

  /**
   * Resolve a set of requested packages to a flat install plan, pulling in
   * dependencies recursively. Requested: [{ full_name, version? }].
   * Strategy: honour explicit versions; for deps use max(required, lock-window pick).
   */
  resolve(requested, { lockWindow = null, installed = {} } = {}) {
    const plan = new Map(); // full_name -> { full_name, version, reason, requiredBy }
    const missing = [];
    const queue = requested.map(r => ({ ...r, requiredBy: null }));
    while (queue.length) {
      const { full_name, version, requiredBy, minVersion } = queue.shift();
      const p = this.get(full_name);
      if (!p) { missing.push({ full_name, requiredBy }); continue; }
      let target = version ? p.versions.find(v => v.v === version) : pickVersion(p, minVersion, lockWindow);
      if (!target) target = p.versions[0];
      const existing = plan.get(full_name);
      if (existing && cmpVer(existing.version, target.v) >= 0) continue;
      // If already installed at >= required version, keep it.
      if (requiredBy && installed[full_name] && cmpVer(installed[full_name], minVersion || '0.0.0') >= 0) continue;
      plan.set(full_name, { full_name, version: target.v, url: target.url, size: target.size, icon: target.icon, requiredBy, isDependency: !!requiredBy });
      for (const dep of target.deps) {
        const { fullName: dn, version: dv } = splitDep(dep);
        queue.push({ full_name: dn, minVersion: dv, requiredBy: full_name });
      }
    }
    // Dependencies first (reverse discovery order works well for BepInEx -> libs -> mods)
    return { plan: [...plan.values()].reverse(), missing };
  }
}

function splitDep(dep) {
  const parts = dep.split('-');
  const version = parts.pop();
  return { fullName: parts.join('-'), version };
}

function cmpVer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** Newest version >= minVersion and (if lockWindow) published before the next game update. */
function pickVersion(p, minVersion, lockWindow) {
  let candidates = p.versions;
  if (minVersion) candidates = candidates.filter(v => cmpVer(v.v, minVersion) >= 0);
  if (lockWindow && lockWindow.end) {
    const locked = candidates.filter(v => Date.parse(v.date) < lockWindow.end);
    // Nothing existed yet for that game version: take the oldest compatible release
    candidates = locked.length ? locked : candidates.slice(-1);
  }
  return candidates[0] || p.versions[0];
}

function lockWindowFor(versions, targetId, enabled) {
  if (!enabled || !targetId) return null;
  return versionWindow(versions, targetId);
}

module.exports = { Catalog, splitDep, cmpVer, pickVersion, lockWindowFor, COMMUNITY, BASE };
