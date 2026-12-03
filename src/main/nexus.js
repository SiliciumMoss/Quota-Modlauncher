// Nexus Mods integration (optional). Requires a personal API key.
// Premium users can download directly; free users click "Mod Manager Download"
// on the website, which opens an nxm:// link that this app handles.
'use strict';

const net = require('./net');

const GAME = 'lethalcompany';
const API = 'https://api.nexusmods.com/v1';

class Nexus {
  constructor(getKey, log, demo) { this.getKey = getKey; this.log = log; this.demo = demo; this.user = null; }

  headers() {
    const key = this.getKey();
    if (!key) throw new Error('No Nexus Mods API key set. Add one in Settings → Nexus Mods.');
    return { apikey: key, 'Application-Name': 'Quota', 'Application-Version': '1.0.0' };
  }

  async validate() {
    if (this.demo) return (this.user = this.demo.nexusUser());
    const u = await net.getJson(`${API}/users/validate.json`, this.headers());
    this.user = { name: u.name, premium: !!u.is_premium, supporter: !!u.is_supporter, avatar: u.profile_url };
    return this.user;
  }

  async list(kind = 'trending') {
    if (this.demo) return this.demo.nexusList(kind);
    const ep = { trending: 'trending', latest: 'latest_added', updated: 'latest_updated' }[kind] || 'trending';
    const mods = await net.getJson(`${API}/games/${GAME}/mods/${ep}.json`, this.headers());
    return mods.map(Nexus.normalize);
  }

  static normalize(m) {
    return {
      id: m.mod_id, name: m.name, summary: m.summary || '', author: m.author || m.uploaded_by,
      version: m.version, picture: m.picture_url, endorsements: m.endorsement_count || 0,
      downloads: m.mod_downloads || 0, updated: m.updated_time, category: m.category_id,
      nsfw: !!m.contains_adult_content, available: m.available !== false,
      url: `https://www.nexusmods.com/${GAME}/mods/${m.mod_id}`,
    };
  }

  async mod(id) {
    if (this.demo) return this.demo.nexusList('trending').find(m => m.id === id);
    return Nexus.normalize(await net.getJson(`${API}/games/${GAME}/mods/${id}.json`, this.headers()));
  }

  async files(id) {
    if (this.demo) return this.demo.nexusFiles(id);
    const r = await net.getJson(`${API}/games/${GAME}/mods/${id}/files.json`, this.headers());
    return (r.files || []).filter(f => f.category_name !== 'ARCHIVED' && f.category_name !== 'DELETED').map(f => ({
      id: f.file_id, name: f.name, version: f.version, category: f.category_name, size: f.size_kb * 1024,
      uploaded: f.uploaded_timestamp, fileName: f.file_name, description: f.description || '',
    })).sort((a, b) => b.uploaded - a.uploaded);
  }

  /** Get a CDN URL. For non-premium users key/expires must come from an nxm:// link. */
  async downloadUrl(modId, fileId, key, expires) {
    const q = key ? `?key=${encodeURIComponent(key)}&expires=${encodeURIComponent(expires)}` : '';
    const links = await net.getJson(`${API}/games/${GAME}/mods/${modId}/files/${fileId}/download_link.json${q}`, this.headers());
    if (!links.length) throw new Error('Nexus returned no download mirrors.');
    return links[0].URI;
  }

  /** nxm://lethalcompany/mods/123/files/456?key=..&expires=..&user_id=.. */
  static parseNxm(url) {
    const u = new URL(url);
    const parts = (u.hostname + u.pathname).split('/').filter(Boolean);
    if (parts[0].toLowerCase() !== GAME) throw new Error(`This nxm link is for "${parts[0]}", not Lethal Company.`);
    return { modId: Number(parts[2]), fileId: Number(parts[4]), key: u.searchParams.get('key'), expires: u.searchParams.get('expires') };
  }
}

module.exports = { Nexus, GAME };
