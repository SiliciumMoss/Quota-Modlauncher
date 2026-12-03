'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  steamPath: '', gamePath: '',
  cacheDir: '', downloadsDir: '', profilesDir: '', customDir: '', // '' = default under app data
  activeProfile: '',
  launchMode: 'steam', // 'steam' | 'direct'
  extraLaunchArgs: '',
  nexusApiKey: '', nexusEnabled: false, handleNxm: true,
  showNsfw: false, showDeprecated: false,
  appLogLevel: 'info', logPanelOnLaunch: false, followGameLog: true, showConsoleOnLaunch: true, consoleHeight: 300,
  theme: 'system', accent: '#f2c12e', density: 'comfortable', snapshotsKeep: 25, contentTab: false, sounds: true, volume: 0.35, startupAnimation: true, tourDone: false, deckMode: 'auto', gamepad: true, browseView: 'grid', uiScale: 1,
  autoCheckUpdates: true, closeOnLaunch: false,
  compatRulesUrl: '', compatRules: [],
  gameVersions: null, // user overrides of the version table
  firstRun: true, setupDone: false, language: 'en', bepinexConsoleWindow: false,
  thunderstoreToken: '', thunderstoreTeam: '',
};

class Settings {
  constructor(userData) {
    this.userData = userData;
    this.file = path.join(userData, 'settings.json');
    this.data = { ...DEFAULTS };
    try { Object.assign(this.data, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { /* first run */ }
  }
  get(k) { return this.data[k]; }
  all() { return { ...this.data, resolved: this.dirs() }; }
  set(patch) {
    Object.assign(this.data, patch);
    fs.mkdirSync(this.userData, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    return this.all();
  }
  dirs() {
    return {
      cache: this.data.cacheDir || path.join(this.userData, 'cache'),
      downloads: this.data.downloadsDir || path.join(this.userData, 'downloads'),
      profiles: this.data.profilesDir || path.join(this.userData, 'profiles'),
      custom: this.data.customDir || path.join(this.userData, 'custom-mods'),
      logs: path.join(this.userData, 'logs'),
      userData: this.userData,
    };
  }
  /** Change a folder location, optionally moving existing content. */
  relocate(kind, newDir, move) {
    const key = { cache: 'cacheDir', downloads: 'downloadsDir', profiles: 'profilesDir', custom: 'customDir' }[kind];
    if (!key) throw new Error('Unknown folder kind');
    const old = this.dirs()[kind];
    fs.mkdirSync(newDir, { recursive: true });
    if (move && fs.existsSync(old) && path.resolve(old) !== path.resolve(newDir)) {
      for (const e of fs.readdirSync(old)) {
        const src = path.join(old, e), dst = path.join(newDir, e);
        if (fs.existsSync(dst)) continue;
        try { fs.renameSync(src, dst); } catch { fs.cpSync(src, dst, { recursive: true }); fs.rmSync(src, { recursive: true, force: true }); }
      }
    }
    return this.set({ [key]: newDir });
  }
}

function dirSize(dir) {
  let total = 0, files = 0;
  const walk = d => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else { try { total += fs.statSync(p).size; files++; } catch { /* ignore */ } }
    }
  };
  walk(dir);
  return { bytes: total, files };
}

module.exports = { Settings, dirSize, DEFAULTS };
