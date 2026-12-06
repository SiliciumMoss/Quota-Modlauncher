'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, protocol } = require('electron');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const { Settings, dirSize } = require('./settings');
const steam = require('./steam');
const { Catalog, pickVersion, lockWindowFor, cmpVer } = require('./thunderstore');
const { Profiles } = require('./profiles');
const { Nexus } = require('./nexus');
const compat = require('./compat');
const logs = require('./logs');
const gv = require('./gameversions');
const net = require('./net');
const dupes = require('./dupes');
const modlist = require('./modlist');
const { CustomLibrary } = require('./custom');
const crash = require('./crash');
const { Bisect } = require('./bisect');
const configtools = require('./configtools');
const cleanup = require('./cleanup');
const updater = require('./updater');
const sides = require('./sides');
const report = require('./report');
const backup = require('./backup');
const r2import = require('./r2import');
const tspublish = require('./tspublish');
const follow = require('./follow');

const DEMO = process.env.QUOTA_DEMO === '1' ? require('./demo') : null;
if (DEMO && DEMO.EVERYONE_LIBS) sides.registerEveryoneLibs(DEMO.EVERYONE_LIBS);
if (process.env.QUOTA_USERDATA) app.setPath('userData', process.env.QUOTA_USERDATA);

// ---- single instance + nxm:// protocol ----
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
let pendingNxm = process.argv.find(a => a.startsWith('nxm://')) || null;
let pendingR2z = process.argv.find(a => /\.(r2z|quotapack)$/i.test(a)) || null;
const argProfile = argv => { const i = argv.indexOf('--launch-profile'); return i >= 0 ? argv[i + 1] : null; };
let shortcutLaunch = argProfile(process.argv);

const settings = new Settings(app.getPath('userData'));
const log = new logs.AppLog(path.join(settings.dirs().logs, 'quota.log'), () => settings.get('appLogLevel'));
const dirs = () => settings.dirs();

let win = null;
const emit = (ch, payload) => { if (win && !win.isDestroyed()) win.webContents.send(ch, payload); };
log.listeners.add(line => emit('app-log', line));

const catalog = new Catalog(() => dirs().cache, log, DEMO);
const customLib = new CustomLibrary(() => dirs().custom, log);
const profiles = new Profiles({ getProfilesDir: () => dirs().profiles, getDownloadsDir: () => dirs().downloads, catalog, log, demo: DEMO, emit, custom: customLib });
if (DEMO) global.__quotaProfiles = profiles;
const bisect = new Bisect(profiles);
const presets = new configtools.Presets(() => path.join(app.getPath('userData'), 'config-presets'));
const snap = (reason) => { try { const p = activeProfile(); if (p.mods.length) profiles.snapshot(p.name, reason, settings.get('snapshotsKeep') || 25); } catch (e) { log.warn('Snapshot failed', e.message); } };
const nexus = new Nexus(() => settings.get('nexusApiKey'), log, DEMO);
const tailer = new logs.Tailer(chunk => emit('game-log', chunk));
const broadcast = (ch, payload) => BrowserWindow.getAllWindows().forEach(w => !w.isDestroyed() && w.webContents.send(ch, payload));
const consoleTailer = new logs.Tailer(chunk => broadcast('console-log', chunk));
let consoleFile = null, consoleWin = null;
function startConsole() {
  consoleFile = path.join(profiles.dir(activeProfile().name), 'BepInEx', 'LogOutput.log');
  consoleTailer.start(consoleFile);
  return { file: consoleFile, profile: activeProfile().name };
}
const { nativeTheme } = require('electron');
const themeIsDark = () => { const t = settings.get('theme') || 'system'; return t === 'system' ? nativeTheme.shouldUseDarkColors : t === 'dark'; };

const versions = () => gv.merge(gv.DEFAULT_VERSIONS, settings.get('remoteVersions'), settings.get('gameVersions'));
const VERSIONS_URL = 'https://raw.githubusercontent.com/SiliciumMoss/Quota-Modlauncher/main/gameversions.json';
// New game updates shouldn't need a new Quota release: pick up the list from the repo.
async function refreshVersions() {
  if (DEMO) return;
  try {
    const list = JSON.parse((await net.getBuffer(VERSIONS_URL)).toString('utf8'));
    if (Array.isArray(list) && gv.merge(list).length) settings.set({ remoteVersions: gv.merge(list) });
  } catch { /* offline: the built-in list still works */ }
  followNewestVersion();
}
// Profiles made for "the newest version" move along when a newer one becomes known,
// so a version lock never quietly pins them to mods from before the update.
function followNewestVersion() {
  const newest = gv.latest(versions()).id;
  const known = settings.get('knownLatestVersion') || 'v73';
  if (known === newest) return;
  if (gv.sorted(versions()).findIndex(v => v.id === known) < gv.sorted(versions()).findIndex(v => v.id === newest)) {
    for (const it of profiles.list()) { const p = profiles.read(it.name); if (p && p.targetVersion === known) { p.targetVersion = newest; profiles.write(p); } }
  }
  settings.set({ knownLatestVersion: newest });
}

function activeProfile() {
  let name = settings.get('activeProfile');
  let p = name && profiles.read(name);
  if (!p) {
    const list = profiles.list();
    if (!list.length) p = profiles.create('Default', gv.latest(versions()).id);
    else p = profiles.read(list[0].name);
    settings.set({ activeProfile: p.name });
  }
  return p;
}

function lockFor(p) { return lockWindowFor(versions(), p.targetVersion, p.versionLock); }

let lastDetect = null;
async function detectAll() {
  const d = DEMO ? DEMO.detect() : await steam.detect({ steamPath: settings.get('steamPath'), gamePath: settings.get('gamePath') });
  let installedVersion = null, versionSource = null;
  if (d.game) {
    const bk = (d.game.betaKey || '').toLowerCase();
    const byBranch = versions().find(v => v.id === bk || (v.branch && v.branch === bk));
    if (byBranch) { installedVersion = byBranch.id; versionSource = `Steam beta branch "${d.game.betaKey}"`; }
    else {
      const g = gv.guessFromTimestamp(versions(), d.game.lastUpdated);
      if (g) { installedVersion = g.id; versionSource = 'Steam manifest last-updated date'; }
    }
  }
  lastDetect = { ...d, installedVersion, versionSource, latestVersion: gv.latest(versions()).id,
    linux: DEMO ? (process.env.QUOTA_FAKE_DECK === '1' ? { linux: true, deck: true, flavor: 'native', proton: true, overrideSet: !!settings.get('demoOverrideSet'), launchOptions: [], steamRunning: false } : null) : steam.linuxStatus(d.steamRoot, d.game) };
  return lastDetect;
}

// ---------------- window ----------------
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 1080, minHeight: 680,
    backgroundColor: themeIsDark() ? '#15181c' : '#dde0e4', frame: false, titleBarStyle: 'hidden', show: false,
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: { preload: path.join(__dirname, '../preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.once('ready-to-show', () => { if (!shortcutLaunch) win.show(); if (pendingNxm) { emit('nxm', pendingNxm); pendingNxm = null; } if (pendingR2z) { const f = pendingR2z; pendingR2z = null; setTimeout(() => emit('open-r2z', f), 2500); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('maximize', () => emit('win-state', { maximized: true }));
  win.on('unmaximize', () => emit('win-state', { maximized: false }));
}

app.on('second-instance', (_e, argv) => {
  const nxm = argv.find(a => a.startsWith('nxm://'));
  const r2z = argv.find(a => /\.(r2z|quotapack)$/i.test(a));
  const lp = argProfile(argv);
  if (lp) { quickLaunch(lp, false); return; }
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); if (nxm) emit('nxm', nxm); if (r2z) emit('open-r2z', r2z); }
});
app.on('open-url', (e, url) => { e.preventDefault(); if (win) emit('nxm', url); else pendingNxm = url; });

app.whenReady().then(() => {
  if (settings.get('handleNxm') && !DEMO) {
    try {
      if (process.defaultApp) app.setAsDefaultProtocolClient('nxm', process.execPath, [path.resolve(process.argv[1])]);
      else app.setAsDefaultProtocolClient('nxm');
    } catch (e) { log.warn('nxm registration failed', e.message); }
  }
  log.info(`Quota ${app.getVersion()} starting${DEMO ? ' (DEMO MODE)' : ''}`);
  followNewestVersion();
  createWindow();
  refreshVersions();
  nativeTheme.on('updated', () => emit('os-theme', { dark: nativeTheme.shouldUseDarkColors }));
  if (shortcutLaunch) quickLaunch(shortcutLaunch, true);
});
app.on('window-all-closed', () => { tailer.stop(); consoleTailer.stop(); app.quit(); });
app.on('before-quit', () => { if (consoleWin && !consoleWin.isDestroyed()) consoleWin.destroy(); });

// ---------------- IPC ----------------
const h = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; }
  catch (err) { log.error(`${ch}: ${err.message}`); return { ok: false, error: err.message }; }
});

// window controls
h('win:min', () => win.minimize());
h('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
h('win:close', () => win.close());

h('app:info', () => ({ version: app.getVersion(), demo: !!DEMO, platform: process.platform, electron: process.versions.electron, deck: process.env.QUOTA_FAKE_DECK === '1' || steam.isSteamDeck(), repo: updater.REPO, i18nCollect: process.env.QUOTA_I18N_COLLECT === '1', locale: app.getLocale() }));
h('app:openPath', p => shell.openPath(p));
h('app:openExternal', u => { if (/^https?:\/\//.test(u)) shell.openExternal(u); });
h('app:pickFolder', async title => {
  const r = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

// settings & folders
// Secrets stay in the main process; the window only learns whether one is set.
const SECRET = ['thunderstoreToken'];
const publicSettings = all => { const o = { ...all }; for (const k of SECRET) { o[k + 'Set'] = !!o[k]; delete o[k]; } return o; };
const { safeStorage } = require('electron');
function setSecret(key, value) {
  if (!value) return settings.set({ [key]: '' });
  const enc = safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(value).toString('base64') : 'raw:' + value;
  return settings.set({ [key]: enc });
}
function getSecret(key) {
  const v = settings.get(key) || '';
  if (v.startsWith('enc:')) { try { return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64')); } catch { return ''; } }
  return v.replace(/^raw:/, '');
}
h('settings:get', () => publicSettings(settings.all()));
h('settings:set', patch => { const p = { ...patch }; for (const k of SECRET) delete p[k]; return publicSettings(settings.set(p)); });
h('folders:stats', () => {
  const d = dirs();
  return { custom: { path: d.custom, ...dirSize(d.custom) }, cache: { path: d.cache, ...dirSize(d.cache) }, downloads: { path: d.downloads, ...dirSize(d.downloads) }, profiles: { path: d.profiles, ...dirSize(d.profiles) }, logs: { path: d.logs, ...dirSize(d.logs) } };
});
h('folders:relocate', (kind, newDir, move) => { const r = settings.relocate(kind, newDir, move); if (kind === 'cache') catalog.packages.clear(); return r; });
h('folders:clear', kind => {
  const d = dirs()[kind];
  if (!['cache', 'downloads', 'logs'].includes(kind)) throw new Error('Only cache, downloads and logs can be cleared.');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  return true;
});

// game / steam
h('game:detect', () => detectAll());
h('game:versions', () => versions());
h('game:setVersions', list => { settings.set({ gameVersions: list }); return versions(); });
h('game:openSteamBetas', () => shell.openExternal(`steam://gameproperties/${steam.APP_ID}`));
h('game:verifyFiles', () => shell.openExternal(`steam://validate/${steam.APP_ID}`));

// catalog
h('catalog:load', force => catalog.load(force, prog => emit('catalog-progress', prog)));
h('catalog:search', opts => {
  const p = activeProfile();
  return catalog.search({ ...opts, nsfw: settings.get('showNsfw'), deprecated: opts.deprecated ?? settings.get('showDeprecated'), lockWindow: lockFor(p) });
});
h('catalog:categories', () => catalog.categories());
h('catalog:details', full => { const d = catalog.details(full, lockFor(activeProfile())); if (!d) return d; const c = sides.forMod({ full_name: full }, catalog); return { ...d, side: c.side, sideWhy: c.why }; });
h('catalog:readme', (full, v) => catalog.readme(full, v));
h('catalog:changelog', (full, v) => catalog.changelog(full, v));

// profiles
h('profiles:list', () => profiles.list());
h('profiles:active', () => {
  const p = activeProfile();
  const lw = lockFor(p);
  const outdated = profiles.outdated(p, lw, pickVersion);
  const pinnedOut = profiles.outdated(p, lw, pickVersion, { includePinned: true });
  const sideOf = m => { const c = sides.forMod(m, catalog); return { side: c.side, sideWhy: c.why }; };
  const enriched = p.mods.map(m => {
    const pkg = catalog.get(m.full_name);
    return { ...m, files: undefined, fileCount: (m.files || []).length, latest: pkg ? pkg.versions[0].v : null, update: outdated[m.full_name] || null, deprecated: pkg ? pkg.deprecated : false, categories: pkg ? pkg.categories : [], url: pkg ? pkg.url : (m.nexus ? m.nexus.url : null), icon: m.icon || (pkg && pkg.versions[0].icon) || '', ...sideOf(m), pinnedUpdate: m.pinned ? (pinnedOut[m.full_name] || null) : null };
  });
  return { ...p, mods: enriched, dir: profiles.dir(p.name), lockWindow: lw };
});
h('profiles:openFolder', name => shell.openPath(profiles.dir(name)));
h('profiles:select', name => { settings.set({ activeProfile: name }); return true; });
h('profiles:create', (name, target) => { const p = profiles.create(name, target); settings.set({ activeProfile: p.name }); return p.name; });
h('profiles:rename', (o, n) => { const p = profiles.rename(o, n); if (settings.get('activeProfile') === o) settings.set({ activeProfile: p.name }); return p.name; });
h('profiles:clone', (o, n) => profiles.clone(o, n).name);
h('profiles:delete', name => { profiles.remove(name); if (settings.get('activeProfile') === name) settings.set({ activeProfile: '' }); return true; });
h('profiles:update', (name, patch) => profiles.update(name, patch));

h('mods:plan', (requests) => {
  const p = activeProfile();
  const res = catalog.resolve(requests, { lockWindow: lockFor(p), installed: profiles.installedMap(p) });
  return { ...res, lookalikes: dupes.lookalikes(res.plan.filter(x => !x.isDependency).map(x => x.full_name), p.mods) };
});
h('mods:install', async requests => {
  snap(`Before installing ${requests.map(r => r.full_name.split('-').slice(1).join('-')).join(', ')}`);
  const p = activeProfile();
  const { plan, missing } = catalog.resolve(requests, { lockWindow: lockFor(p), installed: profiles.installedMap(p) });
  await profiles.installPlan(p.name, plan);
  return { installed: plan.length, missing };
});
h('mods:uninstall', (full, opts) => snap(`Before uninstalling ${full.split('-').slice(1).join('-')}`) || profiles.uninstall(activeProfile().name, full, opts) && true);
h('mods:toggle', (full, en) => profiles.toggle(activeProfile().name, full, en) && true);
h('mods:updateAll', async (only) => {
  snap('Before updating mods');
  const p = activeProfile();
  const out = profiles.outdated(p, lockFor(p), pickVersion);
  const reqs = Object.entries(out).filter(([f]) => !only || only.includes(f)).map(([full_name, version]) => ({ full_name, version }));
  if (!reqs.length) return { installed: 0 };
  const { plan } = catalog.resolve(reqs, { lockWindow: lockFor(p), installed: profiles.installedMap(p) });
  await profiles.installPlan(p.name, plan);
  return { installed: plan.length };
});
h('mods:importLocal', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Install mod from file', filters: [{ name: 'Mod archive', extensions: ['zip'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  const file = r.filePaths[0];
  const p = activeProfile();
  const base = path.basename(file, '.zip').replace(/-\d+\.\d+\.\d+$/, '');
  const full = base.includes('-') ? base : `Local-${base}`;
  const dest = path.join(dirs().downloads, `${full}-0.0.0.zip`);
  fs.mkdirSync(dirs().downloads, { recursive: true });
  fs.copyFileSync(file, dest);
  await profiles.installPlan(p.name, [{ full_name: full, version: '0.0.0', source: 'local' }]);
  return full;
});

// compatibility
h('compat:check', () => runCompat());
async function runCompat() {
  const p = activeProfile();
  let rules = settings.get('compatRules') || [];
  const url = settings.get('compatRulesUrl');
  if (url) { try { rules = rules.concat(await net.getJson(url)); } catch (e) { log.warn('Compat rules URL failed', e.message); } }
  const res = compat.check({ profile: p, profileDir: profiles.dir(p.name), catalog, versions: versions(), versionWindow: p.targetVersion ? gv.versionWindow(versions(), p.targetVersion) : null, communityRules: rules });
  for (const c of p.pendingCustom || []) {
    res.issues.unshift({ severity: 'error', kind: 'custom-missing', mod: c.id, message: `Custom mod ${c.version ? c.version + ' ' : ''}isn’t on this computer. Get the file from whoever shared the modpack and add it under Custom mods.`, fix: { custom: c.id } });
    res.counts.error++;
  }
  // Game version mismatch
  const d = lastDetect || await detectAll();
  if (p.targetVersion && d.installedVersion && d.installedVersion !== p.targetVersion) {
    res.issues.unshift({ severity: 'warn', kind: 'game-version', mod: null, message: `Profile targets ${p.targetVersion} but your installed game looks like ${d.installedVersion} (${d.versionSource}).` });
    res.counts.warn++;
  }
  return res;
}

// export / import / share
h('pack:exportFile', async () => {
  const p = activeProfile();
  const r = await dialog.showSaveDialog(win, { title: 'Export modpack', defaultPath: `${p.name}.r2z`, filters: [{ name: 'Modpack', extensions: ['r2z'] }] });
  if (r.canceled) return null;
  return profiles.exportFile(p.name, r.filePath);
});
h('pack:shareCode', () => profiles.shareCode(activeProfile().name));
h('pack:previewCode', async code => {
  const buf = await profiles.fetchShareCode(code);
  const { profileName, mods, meta } = profiles.parseR2z(buf);
  return { profileName, mods, meta };
});
h('pack:importCode', async (code, name) => {
  const buf = await profiles.fetchShareCode(code);
  const p = await profiles.importR2z(buf, name);
  settings.set({ activeProfile: p.name });
  return p.name;
});
const packPreview = (pack, file) => ({ file, name: pack.name, targetVersion: pack.targetVersion, notes: pack.notes,
  cover: pack.cover ? `data:image/${pack.coverExt === 'jpg' ? 'jpeg' : pack.coverExt};base64,${pack.cover.toString('base64')}` : '',
  configs: pack.configs.length, mods: pack.mods.map(m => { const pkg = catalog.get(m.id); const lib = m.source === 'custom' ? customLib.get(m.id) : null; return { ...m, known: !!pkg, icon: pkg ? pkg.versions[0].icon : '', inLibrary: !!lib, bundledHere: !!(pack.bundled && pack.bundled[m.id]), mismatch: !!(lib && m.hash && lib.hash !== m.hash) }; }) });
h('pack:previewPath', async file => { await catalog.load(false).catch(() => {}); return packPreview(profiles.readPack(fs.readFileSync(file), file), file); });
h('pack:pickFile', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Import a modpack', properties: ['openFile'],
    filters: [{ name: 'Modpacks and modlists', extensions: ['quotapack', 'r2z', 'zip', 'json'] }] });
  if (r.canceled) return null;
  await catalog.load(false).catch(() => {});
  return packPreview(profiles.readPack(fs.readFileSync(r.filePaths[0]), r.filePaths[0]), r.filePaths[0]);
});
h('pack:importPath', async (file, name) => {
  const res = await profiles.importPack(profiles.readPack(fs.readFileSync(file), file), name);
  settings.set({ activeProfile: res.profile.name });
  return { name: res.profile.name, manual: res.manual, missing: res.missing, pendingCustom: res.pendingCustom, customInstalled: res.customInstalled.map(c => c.id) };
});
h('pack:exportQuota', async (name, opts = {}) => {
  const p = profiles.read(name);
  const r = await dialog.showSaveDialog(win, { title: 'Save modpack file', defaultPath: `${p.name}.quotapack`, filters: [{ name: 'Quota modpack', extensions: ['quotapack'] }] });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, profiles.buildQuotaPack(name, app.getVersion(), opts));
  return r.filePath;
});
h('profiles:setCover', async name => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a cover image', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (r.canceled) return null;
  const { nativeImage } = require('electron');
  let im = nativeImage.createFromPath(r.filePaths[0]);
  if (im.isEmpty()) throw new Error('That file isn’t an image Quota can read. Try a PNG or JPG.');
  const { width, height } = im.getSize();
  if (width > 1200) im = im.resize({ width: 1200, height: Math.round(height * 1200 / width), quality: 'best' });
  profiles.setCover(name, im.toJPEG(86), 'jpg');
  return profiles.coverDataUrl(name);
});
h('profiles:removeCover', name => { profiles.setCover(name, null); return true; });
h('pack:importFile', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Import modpack', filters: [{ name: 'Modpack', extensions: ['r2z', 'zip'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  const p = await profiles.importR2z(fs.readFileSync(r.filePaths[0]));
  settings.set({ activeProfile: p.name });
  return p.name;
});

// modlists: export + compare
h('modlist:export', async (name, format) => {
  const p = profiles.read(name);
  const ext = { json: 'json', csv: 'csv', md: 'md', txt: 'txt' }[format] || 'txt';
  const r = await dialog.showSaveDialog(win, { title: 'Export modlist', defaultPath: `${p.name} modlist.${ext}`,
    filters: [{ name: { json: 'JSON', csv: 'Spreadsheet (CSV)', md: 'Markdown', txt: 'Text' }[format] || 'Text', extensions: [ext] }] });
  if (r.canceled) return null;
  const rows = modlist.build(p, catalog);
  fs.writeFileSync(r.filePath, modlist.serialize(rows, { profile: p.name, targetVersion: p.targetVersion, exportedAt: Date.now(), appVersion: app.getVersion() }, format));
  return r.filePath;
});
h('modlist:copy', (name, format) => {
  const p = profiles.read(name);
  return modlist.serialize(modlist.build(p, catalog), { profile: p.name, targetVersion: p.targetVersion, exportedAt: Date.now(), appVersion: app.getVersion() }, format);
});
h('modlist:fromProfile', name => {
  const p = profiles.read(name);
  return { label: p.name, targetVersion: p.targetVersion, mods: p.mods.map(m => ({ id: m.full_name, version: m.version, enabled: m.enabled !== false, type: m.isDependency ? 'library' : 'mod' })) };
});
h('modlist:fromFile', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a modlist or modpack', properties: ['openFile'],
    filters: [{ name: 'Modlists and modpacks', extensions: ['quotapack', 'json', 'csv', 'txt', 'md', 'r2z', 'zip', 'yml', 'yaml'] }] });
  if (r.canceled) return null;
  return modlist.parse(fs.readFileSync(r.filePaths[0]), r.filePaths[0], profiles);
});
h('modlist:fromCode', async code => {
  const buf = await profiles.fetchShareCode(code);
  return modlist.parse(buf, 'shared.r2z', profiles);
});
h('modlist:diff', reference => modlist.diff(activeProfile(), reference, catalog, customLib));
h('modlist:apply', async changes => { snap('Before making it match a comparison'); return applyChanges(activeProfile().name, changes); });
async function applyChanges(name, changes) {
  for (const c of changes.filter(c => c.kind === 'remove')) profiles.uninstall(name, c.id, { withUnusedDeps: false });
  const customs = changes.filter(c => c.custom && (c.kind === 'add' || c.kind === 'version'));
  const ready = customs.filter(c => c.inLibrary).map(c => c.id);
  const waiting = customs.filter(c => !c.inLibrary);
  if (ready.length) await profiles.installCustom(name, ready);
  if (waiting.length) { const pp = profiles.read(name); pp.pendingCustom = [...(pp.pendingCustom || []).filter(x => !waiting.some(w => w.id === x.id)), ...waiting.map(w => ({ id: w.id, version: String(w.to).replace(/ \(.*\)$/, ''), enabled: w.enabled !== false }))]; profiles.write(pp); }
  const installs = changes.filter(c => !c.custom && (c.kind === 'add' || c.kind === 'version')).map(c => ({ full_name: c.id, version: c.to || undefined }));
  let missing = [];
  if (installs.length) {
    const p = profiles.read(name);
    const res = catalog.resolve(installs, { lockWindow: null, installed: profiles.installedMap(p) });
    missing = res.missing;
    // explicit versions win over whatever a dependency asked for
    const want = new Map(installs.filter(i => i.version).map(i => [i.full_name, i.version]));
    const plan = res.plan.map(it => {
      if (!want.has(it.full_name) || it.version === want.get(it.full_name)) return it;
      const pkg = catalog.get(it.full_name); const v = pkg && pkg.versions.find(x => x.v === want.get(it.full_name));
      return v ? { ...it, version: v.v, url: v.url, size: v.size } : it;
    });
    await profiles.installPlan(name, plan);
  }
  for (const c of changes.filter(c => c.kind === 'state' || (c.kind === 'add' && c.enabled === false))) profiles.toggle(name, c.id, c.kind === 'state' ? c.to : false);
  return { applied: changes.length, missing, waiting: waiting.map(w => w.id) };
}

// notes and pins
h('mods:setMeta', (full, patch) => { profiles.setModMeta(activeProfile().name, full, patch); return true; });

// report a problem
function reportCtx(problem) {
  const p = activeProfile();
  const d = lastDetect || {};
  const playerLog = (d.linux && d.linux.playerLog) || logs.playerLogPath();
  let analysis = null;
  try { analysis = crash.analyze({ profile: p, profileDir: profiles.dir(p.name), playerLog }); } catch (e) { log.warn('Report: crash analysis failed', e.message); }
  const md = modlist.serialize(modlist.build(p, catalog), { profile: p.name, targetVersion: p.targetVersion, exportedAt: Date.now(), appVersion: app.getVersion() }, 'md');
  return { problem, profile: p, profileDir: profiles.dir(p.name), modlistMd: md, appLog: log.file, playerLog, analysis, settings: settings.all(),
    info: { version: app.getVersion(), demo: !!DEMO, deck: process.env.QUOTA_FAKE_DECK === '1' || steam.isSteamDeck() }, detect: d };
}
h('report:parts', () => report.parts(reportCtx('')));
h('report:save', async (problem, ids) => {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const r = await dialog.showSaveDialog(win, { title: 'Save problem report', defaultPath: `Quota report ${stamp}.zip`, filters: [{ name: 'Zip file', extensions: ['zip'] }] });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, report.build(reportCtx(problem), ids));
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});

// back up everything
const backupCtx = () => ({ profiles, settings: settings.all(), customDir: dirs().custom, presetsDir: path.join(app.getPath('userData'), 'config-presets'), appVersion: app.getVersion(),
  applySettings: s => settings.set(Object.fromEntries(Object.entries(s).filter(([k]) => !backup.LOCAL_ONLY.has(k)))) });
h('backup:create', async () => {
  const r = await dialog.showSaveDialog(win, { title: 'Save backup', defaultPath: `Quota backup ${new Date().toISOString().slice(0, 10)}.quotabackup`, filters: [{ name: 'Quota backup', extensions: ['quotabackup'] }] });
  if (r.canceled) return null;
  const buf = backup.create(backupCtx());
  fs.writeFileSync(r.filePath, buf);
  return { file: r.filePath, size: buf.length };
});
h('backup:pick', async (file) => {
  if (!file) {
    const r = await dialog.showOpenDialog(win, { title: 'Restore a backup', properties: ['openFile'], filters: [{ name: 'Quota backup', extensions: ['quotabackup', 'zip'] }] });
    if (r.canceled) return null;
    file = r.filePaths[0];
  }
  return { file, ...backup.preview(fs.readFileSync(file), profiles) };
});
h('backup:restore', async (file, opts) => {
  await catalog.load(false).catch(() => {});
  const out = await backup.restore(fs.readFileSync(file), opts, backupCtx(), (name, i, n) => emit('task-progress', { label: `Restoring ${name}`, i, n }));
  if (out.packs.length && !profiles.read(settings.get('activeProfile') || '')) settings.set({ activeProfile: out.packs[0] });
  return out;
});

// bring modpacks over from r2modman
h('r2:find', () => r2import.find());
h('r2:import', async list => {
  await catalog.load(false);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    emit('task-progress', { label: `Importing ${list[i].name}`, i, n: list.length });
    const p = await profiles.importR2z(r2import.toR2z(list[i].dir), list[i].name);
    out.push(p.name);
  }
  if (out.length) settings.set({ activeProfile: out[0] });
  return out;
});

// publish to Thunderstore
h('ts:status', () => ({ tokenSet: !!getSecret('thunderstoreToken'), team: settings.get('thunderstoreTeam') || '' }));
h('ts:setToken', (token, team) => { if (token !== undefined) setSecret('thunderstoreToken', String(token || '').trim()); if (team !== undefined) settings.set({ thunderstoreTeam: String(team || '').trim() }); return true; });
let tsCats = null;
h('ts:plan', async name => {
  const p = profiles.read(name);
  const { deps, skipped } = tspublish.plan(p, catalog);
  if (!tsCats) tsCats = DEMO ? [{ name: 'Modpacks', slug: 'modpacks' }, { name: 'Client-side', slug: 'clientside' }, { name: 'Server-side', slug: 'serverside' }] : await tspublish.categories().catch(() => [{ name: 'Modpacks', slug: 'modpacks' }]);
  const enabled = p.mods.filter(m => m.enabled !== false && m.source !== 'tool' && !m.isDependency);
  const sideCount = s => enabled.filter(m => sides.forMod(m, catalog).side === s).length;
  const allClient = enabled.length && sideCount('client') === enabled.length;
  const suggested = tsCats.filter(c => /modpack/i.test(c.name) || (allClient && /client/i.test(c.name))).map(c => c.slug);
  const pub = p.published || {};
  return { deps: deps.length, skipped, name: pub.name || tspublish.toPackageName(p.name), version: pub.version ? tspublish.bump(pub.version) : '1.0.0',
    description: pub.description || (p.notes ? p.notes.split('\n')[0].slice(0, 250) : `${p.name}: ${deps.length} mods, ready to install.`),
    team: pub.team || settings.get('thunderstoreTeam') || '', website: pub.website || '', categories: tsCats, suggested: pub.categories || suggested,
    hasCover: !!profiles.coverFile(name), published: p.published || null, tokenSet: !!getSecret('thunderstoreToken') };
});
function packageIcon(name) {
  const { nativeImage } = require('electron');
  const cover = profiles.coverFile(name);
  let im = cover ? nativeImage.createFromPath(cover) : nativeImage.createFromPath(path.join(__dirname, '../../build/icon.png'));
  if (im.isEmpty()) im = nativeImage.createFromPath(path.join(__dirname, '../../build/icon.png'));
  const { width, height } = im.getSize();
  const side = Math.min(width, height);
  im = im.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side }).resize({ width: 256, height: 256, quality: 'best' });
  return im.toPNG();
}
h('ts:publish', async (name, o) => {
  const p = profiles.read(name);
  const built = tspublish.buildPackage({ profile: p, profileDir: profiles.dir(name), catalog, name: o.name, version: o.version, description: o.description, website: o.website, icon: packageIcon(name), includeConfigs: !!o.includeConfigs, appVersion: app.getVersion() });
  const progress = (f, label) => emit('task-progress', { label, fraction: f });
  let res;
  if (DEMO) { for (const f of [0.2, 0.5, 0.8, 1]) { progress(f, f < 0.85 ? 'Uploading' : 'Submitting'); await new Promise(r => setTimeout(r, 250)); } res = { url: tspublish.pageUrl(o.team, o.name), version: o.version }; }
  else res = await tspublish.publish({ token: getSecret('thunderstoreToken'), team: o.team, buf: built.buf, filename: `${o.team}-${o.name}-${o.version}.zip`, categorySlugs: o.categories || [], onProgress: progress });
  settings.set({ thunderstoreTeam: o.team });
  const fresh = profiles.read(name);
  fresh.published = { team: o.team, name: o.name, version: o.version, description: o.description, website: o.website || '', categories: o.categories || [], url: res.url, at: Date.now() };
  profiles.write(fresh);
  return { ...res, mods: built.deps.length, skipped: built.skipped, configs: built.configs };
});

// follow a crew's modpack
const followCache = new Map();
const getBuf = url => DEMO ? DEMO.followBuffer(url) : net.getBuffer(url);
async function freshCatalog() { const age = catalog.fetchedAt ? Date.now() - new Date(catalog.fetchedAt).getTime() : Infinity; await catalog.load(!DEMO && age > 10 * 60e3).catch(() => catalog.load(false)); }
async function fetchFollow(src) {
  if (src.kind === 'thunderstore') await freshCatalog(); else await catalog.load(false);
  const ref = await follow.fetchSource(src, { catalog, profiles, getBuffer: getBuf });
  followCache.set(JSON.stringify(src), ref);
  return ref;
}
const srcOf = f => f.kind === 'thunderstore' ? { kind: 'thunderstore', id: f.id } : { kind: 'url', url: f.url };
h('follow:preview', async input => {
  const src = follow.parseSource(input);
  const ref = await fetchFollow(src);
  return { src, label: ref.label, by: ref.by, version: src.kind === 'url' ? '' : ref.version, configs: ref.configs.length, notes: ref.notes, targetVersion: ref.targetVersion,
    cover: ref.cover ? `data:image/${ref.coverExt === 'jpg' ? 'jpeg' : ref.coverExt || 'png'};base64,${ref.cover.toString('base64')}` : '',
    mods: ref.mods.map(m => { const pkg = catalog.get(m.id); return { id: m.id, version: m.version, known: !!pkg || m.source === 'custom', source: m.source || 'thunderstore', icon: pkg ? pkg.versions[0].icon : '', side: sides.forMod({ full_name: m.id, version: m.version }, catalog).side }; }) };
});
h('follow:create', async (src, name) => {
  const ref = followCache.get(JSON.stringify(src)) || await fetchFollow(src);
  const res = await profiles.importPack({ name: ref.label, targetVersion: ref.targetVersion, versionLock: false, notes: ref.notes, mods: ref.mods, configs: ref.configs, cover: ref.cover, coverExt: ref.coverExt, bundled: ref.bundled || {} }, name || ref.label);
  const p = profiles.read(res.profile.name);
  p.follow = { ...src, label: ref.label, by: ref.by, version: ref.version, followedAt: Date.now(), checkedAt: Date.now() };
  profiles.write(p);
  settings.set({ activeProfile: p.name });
  return { name: p.name, manual: res.manual, pendingCustom: res.pendingCustom };
});
async function checkFollow(name) {
  const p = profiles.read(name);
  if (!p || !p.follow) return null;
  const ref = await fetchFollow(srcOf(p.follow));
  followCache.set('profile:' + name, ref);
  const d = modlist.diff(p, { label: ref.label, mods: ref.mods, targetVersion: ref.targetVersion }, catalog, customLib);
  const readLocal = rel => { const f = path.resolve(profiles.dir(name), rel); return f.startsWith(path.resolve(profiles.dir(name))) && fs.existsSync(f) ? fs.readFileSync(f) : null; };
  const cfg = follow.changedConfigs(ref.configs, readLocal);
  const fresh = profiles.read(name);
  fresh.follow.checkedAt = Date.now();
  fresh.follow.available = ref.version !== p.follow.version || d.changes.length ? { version: ref.version, changes: d.changes.length, configs: cfg.length, blocking: d.blocking } : null;
  if (!d.changes.length && !cfg.length) { fresh.follow.version = ref.version; fresh.follow.available = null; }
  profiles.write(fresh);
  return { name, label: ref.label, available: fresh.follow.available, diff: d, configs: cfg };
}
h('follow:check', async (name, { force = false } = {}) => {
  const names = name ? [name] : profiles.list().filter(x => x.follow && (force || !x.follow.checkedAt || Date.now() - x.follow.checkedAt > 30 * 60e3)).map(x => x.name);
  const out = [];
  for (const n of names) { try { const r = await checkFollow(n); if (r) out.push(r); } catch (e) { log.warn(`Couldn’t check ${n} for updates`, e.message); if (name) throw e; } }
  return out;
});
h('follow:apply', async (name, changes, { configs = true } = {}) => {
  if (settings.get('activeProfile') !== name) settings.set({ activeProfile: name });
  snap('Before taking the crew’s changes');
  const ref = followCache.get('profile:' + name) || await fetchFollow(srcOf(profiles.read(name).follow));
  const r = await applyChanges(name, changes);
  let written = 0;
  if (configs) for (const c of ref.configs) {
    const dest = path.resolve(profiles.dir(name), c.path);
    if (!dest.startsWith(path.resolve(profiles.dir(name)) + path.sep)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, c.data); written++;
  }
  const p = profiles.read(name);
  p.follow.version = ref.version; p.follow.available = null; p.follow.updatedAt = Date.now();
  if (ref.cover && !profiles.coverFile(name)) profiles.setCover(name, ref.cover, ref.coverExt || 'png');
  profiles.write(p);
  return { ...r, configs: written };
});
h('follow:stop', name => { const p = profiles.read(name); delete p.follow; profiles.write(p); return true; });

// custom mods
const pendingPkgs = new Map();
h('custom:list', () => {
  const all = profiles.list().map(x => profiles.read(x.name));
  return customLib.list().map(m => ({
    ...m, installedIn: all.filter(p => p.mods.some(x => x.full_name === m.id)).map(p => ({ name: p.name, version: p.mods.find(x => x.full_name === m.id).version, same: p.mods.find(x => x.full_name === m.id).hash === m.hash })),
    waitingIn: all.filter(p => (p.pendingCustom || []).some(x => x.id === m.id)).map(p => p.name),
    basedOnInstalled: m.basedOn ? all.filter(p => p.mods.some(x => x.full_name === m.basedOn.id)).map(p => p.name) : [],
  }));
});
h('custom:pending', () => profiles.pendingAll());
h('custom:pick', async kind => {
  const r = await dialog.showOpenDialog(win, kind === 'folder'
    ? { title: 'Choose the mod folder', properties: ['openDirectory'] }
    : { title: 'Choose a mod file', properties: ['openFile'], filters: [{ name: 'Mod archive or plugin', extensions: ['zip', 'dll'] }] });
  if (r.canceled) return null;
  const res = customLib.inspect(r.filePaths[0]);
  const token = String(Date.now() + Math.random());
  pendingPkgs.set(token, res.pkg);
  const taken = id => !!catalog.get(id);
  // whoever was waiting for a mod with this name/basedOn
  const pend = profiles.pendingAll().filter(p => p.id.split('-').slice(1).join('-').toLowerCase() === res.meta.name.toLowerCase() || (res.meta.basedOn && p.basedOn && p.basedOn.id === res.meta.basedOn.id));
  if (pend.length) { const [a] = pend[0].id.split('-'); res.meta.author = a; res.meta.matchesPending = pend; }
  return { token, meta: res.meta, file: r.filePaths[0], takenOnThunderstore: taken(`${res.meta.author}-${res.meta.name}`) };
});
h('custom:save', async (token, meta, { installInto = [], replaceOriginal = false } = {}) => {
  const pkg = pendingPkgs.get(token);
  if (!pkg) throw new Error('Please choose the file again.');
  const id = `${meta.author}-${meta.name}`.replace(/[^A-Za-z0-9_-]/g, '_');
  if (catalog.get(id)) throw new Error(`${id} already exists on Thunderstore. Pick another author or name so the two don’t get mixed up.`);
  const saved = customLib.add(pkg, meta);
  pendingPkgs.delete(token);
  const done = [];
  for (const pn of installInto) { if (profiles.read(pn)) { await profiles.installCustom(pn, [saved.id], { replaceOriginal }); done.push(pn); } }
  return { ...saved, installedInto: done };
});
h('custom:install', (id, opts) => snap('Before installing a custom mod') || profiles.installCustom(activeProfile().name, [id], opts || {}));
h('custom:remove', id => { customLib.remove(id); return true; });
h('custom:exportZip', async id => {
  const m = customLib.get(id);
  const r = await dialog.showSaveDialog(win, { title: 'Export custom mod', defaultPath: `${m.id}-${m.version}.zip`, filters: [{ name: 'Mod archive', extensions: ['zip'] }] });
  if (r.canceled) return null;
  fs.copyFileSync(customLib.zipPath(id), r.filePath);
  return r.filePath;
});
h('mods:exportForEdit', async full => {
  const p = activeProfile();
  const mod = p.mods.find(m => m.full_name === full);
  if (!mod) throw new Error('That mod isn’t installed in this modpack.');
  const archive = mod.source === 'custom' ? customLib.zipPath(full) : path.join(dirs().downloads, `${full}-${mod.version}.zip`);
  const bep = p.mods.find(m => m.full_name === 'BepInEx-BepInExPack');
  const buf = customLib.buildEditKit({ mod, profileDir: profiles.dir(p.name), archivePath: archive, gameVersion: p.targetVersion, bepinex: bep && bep.version, catalogPkg: catalog.get(full) });
  const r = await dialog.showSaveDialog(win, { title: 'Export mod for editing', defaultPath: `${full}-${mod.version}-edit-kit.zip`, filters: [{ name: 'Zip', extensions: ['zip'] }] });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, buf);
  return r.filePath;
});

// in-app game console
h('console:start', () => startConsole());
h('console:popout', () => {
  if (consoleWin && !consoleWin.isDestroyed()) { consoleWin.focus(); return true; }
  consoleWin = new BrowserWindow({
    width: 980, height: 560, minWidth: 520, minHeight: 260, backgroundColor: '#020a04', title: 'Quota game console',
    autoHideMenuBar: true, icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: { preload: path.join(__dirname, '../preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  consoleWin.loadFile(path.join(__dirname, '../renderer/console.html'));
  consoleWin.on('closed', () => { consoleWin = null; emit('console-docked', { show: dockAfterClose }); dockAfterClose = false; });
  return true;
});
// Put the pop-out console back into the main window
let dockAfterClose = false;
h('console:dock', () => { if (consoleWin && !consoleWin.isDestroyed()) { dockAfterClose = true; consoleWin.close(); } else emit('console-docked', { show: true }); if (win) win.focus(); return true; });
h('console:pin', on => { if (consoleWin) consoleWin.setAlwaysOnTop(!!on); return !!on; });

// configs
h('config:list', () => logs.listConfigs(profiles.dir(activeProfile().name)));
h('config:read', rel => {
  const f = path.join(profiles.dir(activeProfile().name), 'BepInEx', 'config', rel);
  const text = fs.readFileSync(f, 'utf8');
  return { text, sections: /\.cfg$/i.test(rel) ? logs.parseCfg(text) : null };
});
h('config:writeValues', (rel, changes) => {
  const f = path.join(profiles.dir(activeProfile().name), 'BepInEx', 'config', rel);
  fs.writeFileSync(f, logs.writeCfgValues(fs.readFileSync(f, 'utf8'), changes));
  return true;
});
h('config:writeRaw', (rel, text) => { fs.writeFileSync(path.join(profiles.dir(activeProfile().name), 'BepInEx', 'config', rel), text); return true; });

// logs
h('logs:app', () => log.buffer);

// content tab
const SCANNER_ID = 'Quota-ContentScanner';
function scannerDll() {
  const cands = [path.join(process.resourcesPath || '', 'content-scanner', 'QuotaContentScanner.dll'), path.join(__dirname, '../../plugin/QuotaContentScanner/bin/Release/QuotaContentScanner.dll'), path.join(__dirname, '../../plugin/QuotaContentScanner/bin/QuotaContentScanner.dll')];
  return cands.find(f => fs.existsSync(f)) || null;
}
h('content:get', () => {
  const p = activeProfile();
  const dir = path.join(profiles.dir(p.name), '.quota', 'content');
  const helper = p.mods.some(m => m.full_name === SCANNER_ID);
  const file = path.join(dir, 'content.json');
  const available = !!scannerDll() || !!DEMO;
  if (!fs.existsSync(file)) return { state: helper ? 'waiting' : 'off', helper, available, profile: p.name };
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  // thumbnails rendered before the latest scan show old models: drop them
  const tdir = path.join(dir, 'thumbs'), scannedMs = fs.statSync(file).mtimeMs;
  // Thumbnails drawn by an older Quota may be framed or posed differently: start over when the drawing changes.
  const THUMB_VERSION = '2', vfile = path.join(tdir, 'version.txt');
  if (fs.existsSync(tdir) && (!fs.existsSync(vfile) || fs.readFileSync(vfile, 'utf8') !== THUMB_VERSION)) { fs.rmSync(tdir, { recursive: true, force: true }); }
  if (!fs.existsSync(tdir)) { fs.mkdirSync(tdir, { recursive: true }); fs.writeFileSync(vfile, THUMB_VERSION); }
  const thumbs = fs.existsSync(tdir) ? fs.readdirSync(tdir).filter(f => f.endsWith('.png')).filter(f => { const old = fs.statSync(path.join(tdir, f)).mtimeMs < scannedMs; if (old) { try { fs.unlinkSync(path.join(tdir, f)); } catch { /* ignore */ } } return !old; }).map(f => f.replace(/\.png$/, '')) : [];
  const scanned = Date.parse(data.scannedAt) || 0;
  const changedMods = p.mods.filter(m => m.full_name !== SCANNER_ID && (m.installedAt || 0) > scanned + 60000).length;
  // match "source" strings to installed mods for icons and links
  const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const mods = p.mods.filter(m => m.full_name !== SCANNER_ID);
  const sourceMap = {};
  for (const kind of ['creatures', 'moons', 'items', 'cosmetics']) for (const e of data[kind] || []) {
    if (!e.source || sourceMap[e.source] !== undefined) continue;
    const n = norm(e.source);
    const hit = mods.find(m => norm(m.full_name) === n) || mods.find(m => norm(m.full_name.split('-').slice(1).join('-')) === n) || mods.find(m => n.includes(norm(m.full_name.split('-').slice(1).join('-'))) && norm(m.full_name.split('-').slice(1).join('-')).length > 3);
    sourceMap[e.source] = hit ? { id: hit.full_name, icon: hit.icon || '' } : null;
  }
  return { state: 'ready', helper, available, profile: p.name, data, thumbs, stale: helper && changedMods > 0, changedMods, sourceMap };
});
// Keep the helper in a modpack in step with the one bundled with this version of Quota.
function refreshScanner(p) {
  if (!p.mods.some(m => m.full_name === SCANNER_ID)) return;
  const dll = scannerDll(); if (!dll) return;
  const dest = path.join(profiles.dir(p.name), 'BepInEx', 'plugins', SCANNER_ID, 'QuotaContentScanner.dll');
  try { if (!fs.existsSync(dest) || !fs.readFileSync(dest).equals(fs.readFileSync(dll))) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(dll, dest); log.info(`Updated the content scanner in ${p.name}`); } }
  catch (e) { log.warn('Couldn’t update the content scanner', e.message); }
}
h('content:enable', async () => {
  const p = activeProfile();
  const pdir = profiles.dir(p.name);
  const dest = path.join(pdir, 'BepInEx', 'plugins', SCANNER_ID);
  fs.mkdirSync(dest, { recursive: true });
  const dll = scannerDll();
  if (dll) fs.copyFileSync(dll, path.join(dest, 'QuotaContentScanner.dll'));
  else if (DEMO) fs.writeFileSync(path.join(dest, 'QuotaContentScanner.dll'), 'demo');
  else throw new Error('This build of Quota doesn’t include the content scanner.');
  const fresh = profiles.read(p.name);
  fresh.mods = fresh.mods.filter(m => m.full_name !== SCANNER_ID);
  fresh.mods.push({ full_name: SCANNER_ID, version: '1.0.0', enabled: true, source: 'tool', isTool: true, files: [`BepInEx/plugins/${SCANNER_ID}/QuotaContentScanner.dll`], installedAt: Date.now(), description: 'Lists the content of this modpack for Quota’s Content tab.', deps: [] });
  profiles.write(fresh);
  if (DEMO) { // demo: pretend the game was started once
    const src = path.join(__dirname, '../../scripts/demo-content');
    const out = path.join(pdir, '.quota', 'content');
    fs.rmSync(out, { recursive: true, force: true });
    fs.cpSync(src, out, { recursive: true });
    const j = JSON.parse(fs.readFileSync(path.join(out, 'content.json'), 'utf8')); j.scannedAt = new Date().toISOString(); fs.writeFileSync(path.join(out, 'content.json'), JSON.stringify(j));
  }
  return true;
});
h('content:disable', ({ keepData = false } = {}) => {
  const p = activeProfile();
  if (p.mods.some(m => m.full_name === SCANNER_ID)) profiles.uninstall(p.name, SCANNER_ID, {});
  fs.rmSync(path.join(profiles.dir(p.name), 'BepInEx', 'plugins', SCANNER_ID), { recursive: true, force: true });
  if (!keepData) fs.rmSync(path.join(profiles.dir(p.name), '.quota', 'content'), { recursive: true, force: true });
  return true;
});
h('content:saveThumb', (id, dataUrl) => {
  const p = activeProfile();
  const dir = path.join(profiles.dir(p.name), '.quota', 'content', 'thumbs');
  fs.mkdirSync(dir, { recursive: true });
  const safe = String(id).replace(/[^a-z0-9-]/gi, '');
  fs.writeFileSync(path.join(dir, safe + '.png'), Buffer.from(String(dataUrl).split(',')[1] || '', 'base64'));
  return true;
});
h('content:rescan', () => { const sig = path.join(profiles.dir(activeProfile().name), '.quota', 'content', 'signature.txt'); fs.rmSync(sig, { force: true }); return true; });

// snapshots
h('snap:list', () => profiles.listSnapshots(activeProfile().name));
h('snap:detail', id => profiles.snapshotDetail(activeProfile().name, id));
h('snap:create', reason => profiles.snapshot(activeProfile().name, reason || 'Manual snapshot', settings.get('snapshotsKeep') || 25));
h('snap:restore', (id, opts) => profiles.restoreSnapshot(activeProfile().name, id, opts));
h('snap:delete', id => profiles.deleteSnapshot(activeProfile().name, id));

// troubleshooting
h('crash:analyze', () => { const p = activeProfile(); const d = lastDetect || {}; const lin = d.linux && d.linux.playerLog; return crash.analyze({ profile: p, profileDir: profiles.dir(p.name), playerLog: lin || logs.playerLogPath() }); });
h('crash:openLog', () => shell.openPath(path.join(profiles.dir(activeProfile().name), 'BepInEx', 'LogOutput.log')));
h('bisect:state', () => bisect.state(activeProfile().name));
h('bisect:start', ids => bisect.start(activeProfile().name, ids));
h('bisect:answer', problem => bisect.answer(activeProfile().name, problem));
h('bisect:cancel', () => bisect.restore(activeProfile().name, true));
h('bisect:clear', () => { const p = activeProfile(); delete p.bisect; profiles.write(p); return true; });

// config tools
h('config:changed', () => configtools.changedFromDefaults(profiles.dir(activeProfile().name)));
h('config:compare', other => configtools.compare(configtools.cfgDir(profiles.dir(activeProfile().name)), configtools.cfgDir(profiles.dir(other))));
h('config:copyFrom', (other, items) => { snap(`Before copying settings from ${other}`); return configtools.copyInto(configtools.cfgDir(profiles.dir(activeProfile().name)), configtools.cfgDir(profiles.dir(other)), items); });
h('config:resetDefaults', items => { snap('Before resetting settings to defaults'); configtools.resetToDefault(profiles.dir(activeProfile().name), items); return true; });
h('presets:list', () => presets.list());
h('presets:save', (name, opts) => presets.save(profiles.dir(activeProfile().name), name, { ...opts, from: activeProfile().name }));
h('presets:apply', id => { snap('Before applying a config preset'); return presets.apply(profiles.dir(activeProfile().name), id); });
h('presets:remove', id => presets.remove(id));
h('presets:export', async id => { const r = await dialog.showSaveDialog(win, { title: 'Export preset', defaultPath: 'preset.quotapreset.zip' }); if (r.canceled) return null; presets.exportTo(id, r.filePath); return r.filePath; });
h('presets:import', async () => { const r = await dialog.showOpenDialog(win, { title: 'Import preset', properties: ['openFile'], filters: [{ name: 'Quota preset', extensions: ['zip'] }] }); if (r.canceled) return null; return presets.importFrom(r.filePaths[0]); });

// what's new
h('mods:whatsNew', async list => {
  const out = [];
  for (const it of list) {
    const pkg = catalog.get(it.full_name);
    const versions = pkg ? pkg.versions.filter(v => cmpVer(v.v, it.from) > 0 && cmpVer(v.v, it.to) <= 0).map(v => ({ v: v.v, date: v.date })) : [];
    let notes = '';
    try { notes = await catalog.changelog(it.full_name, it.to); } catch { /* none */ }
    out.push({ ...it, versions, notes: sliceChangelog(notes, it.from, it.to), hasChangelog: !!notes });
  }
  return out;
});
function sliceChangelog(md, from, to) {
  if (!md) return '';
  const parts = md.split(/\n(?=#{1,4} )/);
  const pick = parts.filter(sec => { const m = sec.match(/^#{1,4}[^\n]*?(\d+\.\d+\.\d+)/); return m && cmpVer(m[1], from) > 0 && cmpVer(m[1], to) <= 0; });
  return (pick.length ? pick.join('\n') : md.split('\n').slice(0, 30).join('\n')).slice(0, 6000);
}

// disk cleanup
h('cleanup:scan', () => cleanup.scan({ dirs: dirs(), profiles }));
h('cleanup:run', ids => cleanup.run({ dirs: dirs(), profiles }, ids));

// linux / deck
h('linux:status', async () => { const d = lastDetect || await detectAll(); return d.linux || { linux: false }; });
h('linux:fixLaunchOptions', async () => {
  if (DEMO) { settings.set({ demoOverrideSet: true }); await detectAll(); return [{ changed: true }]; } const d = lastDetect || await detectAll(); const r = steam.setProtonLaunchOption(d.steamRoot); await detectAll(); return r; });

// self-update
let updateInfo = null;
h('update:check', async () => {
  if (DEMO && process.env.QUOTA_FAKE_UPDATE === '1') return (updateInfo = { current: app.getVersion(), latest: '1.2.0', newer: true, canInstall: true, published: new Date(Date.now() - 2 * 86400e3).toISOString(), notes: '## What’s new\n- Lobby check: paste the host’s code and see if you can join\n- Faster catalog loading\n\n## Fixes\n- Config editor keeps comments when saving', url: '', asset: { name: 'Quota-Setup-1.2.0.exe', size: 116e6 } });
  if (DEMO) return { current: app.getVersion(), latest: app.getVersion(), newer: false, demo: true }; updateInfo = await updater.check(app.getVersion()); return updateInfo; });
h('update:install', async () => {
  if (!updateInfo || !updateInfo.newer) throw new Error('No update to install.');
  await updater.downloadAndInstall(updateInfo, (r, t) => emit('update-progress', { received: r, total: t || updateInfo.asset.size }), () => app.quit());
  return true;
});
h('logs:bepinexSettings', () => logs.getBepInExLogging(profiles.dir(activeProfile().name)));
h('logs:setBepinex', opts => { if (opts.console !== undefined) settings.set({ bepinexConsoleWindow: !!opts.console }); return logs.setBepInExLogging(profiles.dir(activeProfile().name), opts); });
h('logs:tail', which => {
  const file = which === 'player' ? logs.playerLogPath() : path.join(profiles.dir(activeProfile().name), 'BepInEx', 'LogOutput.log');
  tailer.start(file);
  return file;
});
h('logs:stopTail', () => tailer.stop());
h('logs:export', async text => {
  const r = await dialog.showSaveDialog(win, { title: 'Save log', defaultPath: `quota-log-${Date.now()}.txt` });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, text);
  return r.filePath;
});

// nexus
h('nexus:validate', () => nexus.validate());
h('nexus:list', kind => nexus.list(kind));
h('nexus:files', id => nexus.files(id));
h('nexus:install', async ({ modId, fileId, key, expires }) => {
  const p = activeProfile();
  const mod = await nexus.mod(modId);
  const files = await nexus.files(modId);
  const file = files.find(f => f.id === fileId) || files[0];
  const full = `Nexus-${(mod.name || 'mod' + modId).replace(/[^A-Za-z0-9_]/g, '')}`;
  const item = { full_name: full, version: file.version || '1.0.0', source: 'nexus', description: mod.summary, icon: mod.picture, nexus: { modId, fileId, url: mod.url } };
  if (!DEMO) {
    const user = nexus.user || await nexus.validate();
    if (!key && !user.premium) {
      shell.openExternal(`${mod.url}?tab=files&file_id=${file.id}&nmm=1`);
      return { needsBrowser: true };
    }
    item.url = await nexus.downloadUrl(modId, file.id, key, expires);
  }
  await profiles.installPlan(p.name, [item]);
  return { installed: 1, name: full };
});
h('nexus:handleNxm', async url => {
  const { modId, fileId, key, expires } = Nexus.parseNxm(url);
  return { modId, fileId, key, expires };
});

// ---------------- launching ----------------
let gameWatch = null;
function toGamePath(p) {
  // When running under Proton on Linux, Windows paths are needed
  if (process.platform === 'linux') return 'Z:' + p.replace(/\//g, '\\');
  return p;
}

h('game:launch', opts => launchGame(opts));
async function launchGame({ vanilla = false } = {}) {
  const d = lastDetect || await detectAll();
  if (!d.gameFound && !DEMO) throw new Error('Lethal Company was not found. Set the game folder in Settings.');
  const p = activeProfile();
  const pdir = profiles.dir(p.name);
  let args;
  if (vanilla) {
    args = ['--doorstop-enable', 'false', '--doorstop-enabled', 'false'];
  } else {
    if (!p.mods.find(m => m.full_name === 'BepInEx-BepInExPack')) throw new Error('This profile has no BepInExPack installed. Install it from Online first.');
    // BepInExPack ships with its separate console window switched on. Quota shows the log itself,
    // so keep that window closed unless the user asked for it under Logs.
    try { logs.setBepInExLogging(pdir, { console: !!settings.get('bepinexConsoleWindow') }); } catch (e) { log.warn('Couldn’t update BepInEx.cfg', e.message); }
    refreshScanner(p);
    // Make sure the doorstop proxy is in the game folder
    if (!DEMO) {
      for (const f of ['winhttp.dll', 'doorstop_config.ini', '.doorstop_version']) {
        const src = path.join(pdir, f), dst = path.join(d.game.installDir, f);
        if (fs.existsSync(src)) {
          const differs = !fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size;
          if (differs) fs.copyFileSync(src, dst);
        }
      }
    }
    const preloader = toGamePath(path.join(pdir, 'BepInEx', 'core', 'BepInEx.Preloader.dll'));
    args = ['--doorstop-enable', 'true', '--doorstop-target', preloader, '--doorstop-enabled', 'true', '--doorstop-target-assembly', preloader];
  }
  const extra = (settings.get('extraLaunchArgs') || '').trim();
  if (extra) args.push(...extra.match(/(?:[^\s"]+|"[^"]*")+/g).map(s => s.replace(/^"|"$/g, '')));
  log.info(`Launching (${vanilla ? 'vanilla' : p.name}) with: ${args.join(' ')}`);
  if (!DEMO) {
    if (settings.get('launchMode') === 'direct') steam.launchDirect(d.game.exePath, args, d.game.installDir);
    else steam.launchViaSteam(d.steamRoot, args);
  }
  if (!vanilla) { startConsole(); broadcast('console-open', { reason: 'launch', show: settings.get('showConsoleOnLaunch') !== false }); }
  startGameWatch();
  if (settings.get('closeOnLaunch') && win && win.isVisible()) setTimeout(() => win.minimize(), 1500);
  return { args };
}

/** Desktop-shortcut entry point: launch a modpack without showing the manager unless needed. */
async function quickLaunch(name, coldStart) {
  log.info(`Quick launch requested for "${name}"`);
  const show = (view, msg) => { if (!win) return; win.show(); win.focus(); emit('goto', { view, message: msg }); };
  try {
    if (!profiles.read(name)) { show('profiles', `The modpack "${name}" no longer exists.`); shortcutLaunch = null; return; }
    settings.set({ activeProfile: name });
    await catalog.load(false).catch(() => {});
    log.debug('quick: catalog ok');
    await detectAll();
    log.debug('quick: detect ok');
    const res = await runCompat();
    log.debug('quick: compat ok', res.counts);
    if (res.counts.error) { shortcutLaunch = null; emit('profile-changed', {}); show('compat', `"${name}" has ${res.counts.error} problem(s) to fix before launching.`); return; }
    await launchGame({});
    log.info(`Shortcut launch of ${name}`);
    if (coldStart) setTimeout(() => app.quit(), 4000);
    else emit('profile-changed', {});
  } catch (e) {
    log.error(`Shortcut launch failed: ${e.stack || e.message}`);
    shortcutLaunch = null;
    show('installed', e.message);
  }
}

h('profiles:shortcut', name => {
  const desktop = app.getPath('desktop');
  const label = `${name} (Lethal Company)`.replace(/[<>:"/\\|?*]/g, '');
  const devArgs = process.defaultApp ? `"${path.resolve(process.argv[1])}" ` : '';
  if (process.platform === 'win32') {
    const file = path.join(desktop, `${label}.lnk`);
    const icon = path.join(path.dirname(process.execPath), 'quota.ico');
    const ok = shell.writeShortcutLink(file, 'create', {
      target: process.execPath, args: `${devArgs}--launch-profile "${name}"`,
      description: `Play Lethal Company with the ${name} modpack`,
      icon: fs.existsSync(icon) ? icon : process.execPath, iconIndex: 0,
      cwd: path.dirname(process.execPath),
    });
    if (!ok) throw new Error('Windows refused to create the shortcut.');
    return file;
  }
  if (process.platform === 'linux') {
    const exe = process.env.APPIMAGE || process.execPath;
    const file = path.join(desktop, `quota-${name.replace(/[^\w-]+/g, '-').toLowerCase()}.desktop`);
    fs.mkdirSync(desktop, { recursive: true });
    fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=${label}\nComment=Play Lethal Company with the ${name} modpack\nExec="${exe}" ${devArgs}--launch-profile "${name}"\nIcon=${path.join(__dirname, '../../build/icon.png')}\nTerminal=false\nCategories=Game;\n`);
    fs.chmodSync(file, 0o755);
    return file;
  }
  throw new Error('Desktop shortcuts are available on Windows and Linux.');
});

function startGameWatch() {
  if (gameWatch || process.platform !== 'win32') { emit('game-state', { running: true }); return; }
  let seen = false, misses = 0;
  gameWatch = setInterval(() => {
    execFile('tasklist', ['/FI', `IMAGENAME eq ${steam.EXE_NAME}`, '/NH'], { windowsHide: true }, (_e, out) => {
      const running = (out || '').includes(steam.EXE_NAME);
      if (running) { seen = true; misses = 0; }
      else if (seen || ++misses > 40) { clearInterval(gameWatch); gameWatch = null; emit('game-state', { running: false }); return; }
      emit('game-state', { running });
    });
  }, 3000);
}

// demo icon protocol: draws a deterministic glyph for placeholder mods
protocol.registerSchemesAsPrivileged([{ scheme: 'quota-demo', privileges: { standard: true, secure: true } }, { scheme: 'quota-content', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
app.whenReady().then(() => {
  // Serves a modpack's scanned content files: quota-content://p/<profile>/<path>
  protocol.handle('quota-content', req => {
    try {
      const u = new URL(req.url);
      const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const prof = parts.shift();
      if (/^~\w+$/.test(parts[0] || '')) parts.shift(); // scan stamp, only there so a new scan gets fresh URLs
      const base = path.join(profiles.dir(prof), '.quota', 'content');
      const file = path.resolve(base, ...parts);
      if (!file.startsWith(path.resolve(base) + path.sep) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
      const type = file.endsWith('.png') ? 'image/png' : file.endsWith('.glb') ? 'model/gltf-binary' : file.endsWith('.json') ? 'application/json' : 'application/octet-stream';
      return new Response(fs.readFileSync(file), { headers: { 'content-type': type, 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
    } catch { return new Response('Bad request', { status: 400 }); }
  });
  protocol.handle('quota-demo', req => {
    const name = decodeURIComponent(new URL(req.url).pathname.slice(1));
    let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pal = [['#2f4858', '#f6ae2d'], ['#3d3b30', '#e4d6a7'], ['#4a2c2a', '#f2c12e'], ['#1f3a3d', '#7fd1b9'], ['#3b2f4a', '#e2a0ff'], ['#2a2f35', '#ff7a45'], ['#36412c', '#c5e063'], ['#40221f', '#ff9f80']];
    const [bg, fg] = pal[h % pal.length];
    const short = name.split('-').slice(1).join('-');
    const initials = (short.match(/[A-Z0-9]/g) || [short[0] || '?']).slice(0, 2).join('');
    const motif = [
      `<circle cx="78" cy="22" r="34" fill="${fg}" opacity=".18"/>`,
      `<path d="M0 70 L100 30 L100 100 L0 100Z" fill="${fg}" opacity=".14"/>`,
      `<rect x="56" y="-10" width="22" height="130" transform="rotate(30 67 55)" fill="${fg}" opacity=".16"/>`,
      `<path d="M0 100 L0 74 Q50 50 100 74 L100 100Z" fill="${fg}" opacity=".16"/>`,
    ][(h >> 3) % 4];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/>${motif}<text x="11" y="88" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" fill="${fg}" opacity=".9">${initials}</text></svg>`;
    return new Response(svg, { headers: { 'content-type': 'image/svg+xml' } });
  });
});
