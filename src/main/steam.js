// Steam + Lethal Company detection (Windows registry, Linux/macOS default paths,
// multiple Steam libraries via libraryfolders.vdf).
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const { parseVdf, parseVdfRaw, stringifyVdf, vdfPath } = require('./vdf');
const { execFileSync } = require('child_process');

const APP_ID = '1966720';
const EXE_NAME = 'Lethal Company.exe';

function regQuery(key, value) {
  return new Promise(resolve => {
    if (process.platform !== 'win32') return resolve(null);
    execFile('reg', ['query', key, '/v', value], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null);
      const m = stdout.match(new RegExp(value + '\\s+REG_\\w+\\s+(.+)'));
      resolve(m ? m[1].trim() : null);
    });
  });
}

async function findSteamRoot(override) {
  const candidates = [];
  if (override) candidates.push(override);
  if (process.platform === 'win32') {
    const a = await regQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath');
    const b = await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath');
    const c = await regQuery('HKLM\\SOFTWARE\\Valve\\Steam', 'InstallPath');
    [a, b, c].forEach(p => p && candidates.push(path.normalize(p)));
    candidates.push('C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam');
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(os.homedir(), 'Library/Application Support/Steam'));
  } else {
    const h = os.homedir();
    candidates.push(
      path.join(h, '.steam/steam'),
      path.join(h, '.local/share/Steam'),
      path.join(h, '.steam/root'),
      path.join(h, '.var/app/com.valvesoftware.Steam/.local/share/Steam'),
      path.join(h, 'snap/steam/common/.local/share/Steam'),
    );
  }
  for (const c of candidates) {
    try { if (fs.existsSync(path.join(c, 'steamapps'))) return c; } catch { /* ignore */ }
  }
  return null;
}

function libraryFolders(steamRoot) {
  const libs = new Set([steamRoot]);
  const f = path.join(steamRoot, 'steamapps', 'libraryfolders.vdf');
  try {
    const data = parseVdf(fs.readFileSync(f, 'utf8'));
    const lf = data.libraryfolders || {};
    for (const k of Object.keys(lf)) {
      const entry = lf[k];
      if (typeof entry === 'string') libs.add(entry);
      else if (entry && entry.path) libs.add(entry.path.replace(/\\\\/g, '\\'));
    }
  } catch { /* no library file */ }
  return [...libs];
}

function readManifest(lib) {
  const f = path.join(lib, 'steamapps', `appmanifest_${APP_ID}.acf`);
  if (!fs.existsSync(f)) return null;
  const st = parseVdf(fs.readFileSync(f, 'utf8')).appstate || {};
  const betaKey = (st.userconfig && st.userconfig.betakey) || (st.mountedconfig && st.mountedconfig.betakey) || '';
  return {
    manifestPath: f,
    installDir: path.join(lib, 'steamapps', 'common', st.installdir || 'Lethal Company'),
    buildId: st.buildid || '',
    lastUpdated: Number(st.lastupdated || 0),
    sizeOnDisk: Number(st.sizeondisk || 0),
    betaKey,
    stateFlags: Number(st.stateflags || 0),
  };
}

/**
 * Detect Steam + the game. Returns a rich object; never throws.
 * `overrides` = { steamPath, gamePath } from settings.
 */
async function detect(overrides = {}) {
  const result = { steamFound: false, gameFound: false, steamRoot: null, game: null, libraries: [], platform: process.platform };
  const steamRoot = await findSteamRoot(overrides.steamPath);
  if (steamRoot) {
    result.steamFound = true;
    result.steamRoot = steamRoot;
    result.libraries = libraryFolders(steamRoot);
    for (const lib of result.libraries) {
      const m = readManifest(lib);
      if (m) { result.game = { ...m, library: lib }; break; }
    }
  }
  if (overrides.gamePath) {
    result.game = { ...(result.game || {}), installDir: overrides.gamePath, manual: true };
  }
  if (result.game) {
    const exe = path.join(result.game.installDir, EXE_NAME);
    result.game.exePath = exe;
    result.gameFound = fs.existsSync(exe);
    result.game.bepinexInGameDir = fs.existsSync(path.join(result.game.installDir, 'BepInEx'));
    result.game.doorstopInstalled = fs.existsSync(path.join(result.game.installDir, 'winhttp.dll'));
  }
  return result;
}

// ---------- Linux / Steam Deck ----------
const PROTON_OVERRIDE = 'WINEDLLOVERRIDES="winhttp=n,b" %command%';

function steamFlavor(steamRoot) {
  if (!steamRoot) return 'native';
  if (steamRoot.includes('.var/app/com.valvesoftware.Steam')) return 'flatpak';
  if (steamRoot.includes('/snap/steam/')) return 'snap';
  return 'native';
}

function isSteamDeck() {
  if (process.platform !== 'linux') return false;
  if (process.env.SteamDeck === '1') return true;
  try { if (/^ID=steamos/m.test(fs.readFileSync('/etc/os-release', 'utf8'))) return true; } catch { /* ignore */ }
  try { return /Jupiter|Galileo/i.test(fs.readFileSync('/sys/devices/virtual/dmi/id/board_name', 'utf8')); } catch { return false; }
}

function steamRunning() {
  try {
    if (process.platform === 'win32') return execFileSync('tasklist', ['/FI', 'IMAGENAME eq steam.exe', '/NH'], { windowsHide: true }).toString().includes('steam.exe');
    execFileSync('pgrep', ['-x', 'steam']); return true;
  } catch { return false; }
}

function localConfigs(steamRoot) {
  const ud = path.join(steamRoot, 'userdata');
  if (!fs.existsSync(ud)) return [];
  return fs.readdirSync(ud).map(u => path.join(ud, u, 'config', 'localconfig.vdf')).filter(f => fs.existsSync(f));
}

function getLaunchOptions(steamRoot) {
  return localConfigs(steamRoot).map(f => {
    try {
      const root = parseVdfRaw(fs.readFileSync(f, 'utf8'));
      const app = vdfPath(root, ['UserLocalConfigStore', 'Software', 'Valve', 'Steam', 'apps', APP_ID], false);
      const lo = app && app.find(([k]) => k.toLowerCase() === 'launchoptions');
      return { file: f, user: path.basename(path.dirname(path.dirname(f))), value: lo ? lo[1] : '' };
    } catch { return { file: f, value: '', error: true }; }
  });
}

/** Add the winhttp override to the game's launch options for every Steam user. Steam must be closed. */
function setProtonLaunchOption(steamRoot) {
  if (steamRunning()) throw new Error('Close Steam first. Steam overwrites its settings file when it exits.');
  const done = [];
  for (const f of localConfigs(steamRoot)) {
    const text = fs.readFileSync(f, 'utf8');
    const root = parseVdfRaw(text);
    const app = vdfPath(root, ['UserLocalConfigStore', 'Software', 'Valve', 'Steam', 'apps', APP_ID], true);
    const lo = app.find(([k]) => k.toLowerCase() === 'launchoptions');
    const cur = lo ? lo[1] : '';
    if (/winhttp=n,b/.test(cur)) { done.push({ file: f, changed: false }); continue; }
    const next = cur.includes('%command%') ? cur.replace('%command%', '').trim().replace(/^/, 'WINEDLLOVERRIDES=\\"winhttp=n,b\\" ') + ' %command%' : PROTON_OVERRIDE.replace(/"/g, '\\"') + (cur ? ' ' + cur : '');
    if (lo) lo[1] = next; else app.push(['LaunchOptions', next]);
    fs.copyFileSync(f, f + '.quota-backup');
    fs.writeFileSync(f, stringifyVdf(root));
    done.push({ file: f, changed: true });
  }
  if (!done.length) throw new Error('No Steam user settings found. Start Lethal Company once through Steam, then try again.');
  return done;
}

function linuxStatus(steamRoot, game) {
  if (process.platform !== 'linux') return { linux: false };
  const lib = game && game.library;
  const compat = lib ? path.join(lib, 'steamapps', 'compatdata', APP_ID) : null;
  const opts = steamRoot ? getLaunchOptions(steamRoot) : [];
  return {
    linux: true, deck: isSteamDeck(), flavor: steamFlavor(steamRoot), proton: !!(compat && fs.existsSync(compat)),
    launchOptions: opts, overrideSet: opts.length > 0 && opts.every(o => /winhttp=n,b/.test(o.value)), steamRunning: steamRunning(),
    playerLog: compat ? path.join(compat, 'pfx/drive_c/users/steamuser/AppData/LocalLow/ZeekerssRBLX/Lethal Company/Player.log') : null,
  };
}

function steamExe(steamRoot) {
  if (process.platform === 'win32') return path.join(steamRoot, 'steam.exe');
  if (process.platform === 'darwin') return 'open';
  return 'steam';
}

/** Launch through Steam (so the overlay/auth works) with extra args. */
function launchViaSteam(steamRoot, args) {
  if (process.platform === 'darwin') {
    spawn('open', ['-a', 'Steam', '--args', '-applaunch', APP_ID, ...args], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  const flavor = steamFlavor(steamRoot);
  if (flavor === 'flatpak') { spawn('flatpak', ['run', 'com.valvesoftware.Steam', '-applaunch', APP_ID, ...args], { detached: true, stdio: 'ignore' }).unref(); return; }
  if (flavor === 'snap') { spawn('snap', ['run', 'steam', '-applaunch', APP_ID, ...args], { detached: true, stdio: 'ignore' }).unref(); return; }
  const exe = steamExe(steamRoot);
  spawn(exe, ['-applaunch', APP_ID, ...args], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
}

/** Launch the exe directly (requires Steam running). */
function launchDirect(exePath, args, cwd) {
  spawn(exePath, args, { cwd, detached: true, stdio: 'ignore' }).unref();
}

module.exports = { detect, launchViaSteam, launchDirect, APP_ID, EXE_NAME, linuxStatus, setProtonLaunchOption, getLaunchOptions, isSteamDeck, steamFlavor, PROTON_OVERRIDE };
