// Offline demo data (QUOTA_DEMO=1). Used for UI development, automated tests
// and screenshots when Thunderstore/Nexus aren't reachable. All mod names,
// authors and descriptions here are invented placeholders.
'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const ICON = 'quota-demo://icon/';
const day = d => new Date(Date.UTC(2023, 10, 15) + d * 86400e3).toISOString();

function ver(v, d, deps = [], dl = 1000, desc = '') {
  return { version_number: v, date_created: day(d), downloads: dl, dependencies: deps, description: desc, file_size: 40000 + (dl % 900000), download_url: `demo://${v}` };
}

function pkg(owner, name, cats, versions, extra = {}) {
  const full = `${owner}-${name}`;
  versions.forEach(v => { v.icon = ICON + full; v.full_name = `${full}-${v.version_number}`; v.description = v.description || extra.desc || ''; });
  return {
    name, owner, full_name: full, package_url: `https://thunderstore.io/c/lethal-company/p/${owner}/${name}/`,
    date_created: versions[versions.length - 1].date_created, date_updated: versions[0].date_created,
    rating_score: extra.rating || 50, is_pinned: !!extra.pinned, is_deprecated: !!extra.deprecated, has_nsfw_content: false,
    categories: cats, versions,
  };
}

const BEP = 'BepInEx-BepInExPack-5.4.2100';
const API = 'Hullworks-ShipAPI-2.3.0';
const NET = 'Relay-NetSync-1.4.2';

function catalog() {
  const L = [];
  L.push(pkg('BepInEx', 'BepInExPack', ['Libraries', 'BepInEx'], [ver('5.4.2100', 20, [], 9_800_000, 'BepInEx pack for Mono Unity games. Preconfigured and ready to use.')], { pinned: true, rating: 900, desc: 'BepInEx pack for Mono Unity games. Preconfigured and ready to use.' }));
  L.push(pkg('Hullworks', 'ShipAPI', ['Libraries'], [ver('2.3.0', 560, [BEP], 6_100_000), ver('2.2.1', 400, [BEP], 900_000), ver('2.0.0', 150, [BEP], 300_000)], { rating: 420, desc: 'Shared API for registering items, moons and enemies.' }));
  L.push(pkg('Relay', 'NetSync', ['Libraries'], [ver('1.4.2', 500, [BEP], 5_200_000), ver('1.3.0', 160, [BEP], 400_000)], { rating: 380, desc: 'Networking helper that keeps host and clients in sync.' }));
  L.push(pkg('Sparrow', 'BiggerCrew', ['Misc', 'Server-side'], [ver('3.1.0', 540, [BEP], 4_400_000), ver('3.0.2', 300, [BEP], 600_000)], { rating: 610, desc: 'Raise the lobby size up to 32 crewmates.' }));
  L.push(pkg('NightShift', 'MoreScrapTypes', ['Items', 'Client-side'], [ver('1.9.4', 470, [BEP, API], 2_900_000), ver('1.8.0', 280, [BEP, API], 500_000)], { rating: 290, desc: 'Adds 40 new pieces of scrap with custom models and sounds.' }));
  L.push(pkg('Dustbowl', 'TerminalPlus', ['Misc', 'Client-side'], [ver('4.0.1', 520, [BEP, NET], 3_300_000), ver('3.5.0', 200, [BEP], 800_000)], { rating: 350, desc: 'Better ship terminal: macros, history, autocompletion. Incompatible with QuickTerminal.' }));
  L.push(pkg('Lumen', 'QuickTerminal', ['Misc', 'Client-side'], [ver('1.2.0', 190, [BEP], 700_000)], { rating: 90, desc: 'Lightweight terminal shortcuts.' }));
  L.push(pkg('Coilhead', 'FlashlightFix', ['Bug Fixes', 'Client-side'], [ver('1.0.6', 130, [BEP], 1_900_000)], { rating: 210, desc: 'Fixes flashlights turning off when switching items.' }));
  L.push(pkg('Moonbase', 'ExtraMoons', ['Moons', 'Server-side'], [ver('5.2.0', 555, [BEP, API, NET], 2_400_000), ver('5.0.0', 420, [BEP, API], 900_000), ver('4.1.0', 180, [BEP, API], 1_100_000)], { rating: 500, desc: 'Twelve new hand-built moons with unique weather.' }));
  L.push(pkg('Hollowtide', 'FaunaPack', ['Monsters', 'Server-side'], [ver('1.3.0', 552, [BEP, API, NET], 980_000), ver('1.2.0', 470, [BEP, API], 300_000)], { rating: 260, desc: 'Six new creatures for inside and outside, with bestiary entries.' }));
  L.push(pkg('Moonbase', 'WeatherTweaks', ['Misc', 'Server-side'], [ver('2.0.3', 549, [BEP, API], 1_500_000)], { rating: 240, desc: 'Combined weathers and weather progression.' }));
  L.push(pkg('Quartermaster', 'ShipLoot', ['Misc', 'Client-side'], [ver('1.1.0', 90, [BEP], 2_100_000)], { rating: 330, desc: 'Shows total value of scrap on the ship.' }));
  L.push(pkg('Antenna', 'VoiceTweaks', ['Audio', 'Client-side'], [ver('0.9.8', 300, [BEP], 600_000)], { rating: 120, desc: 'Walkie-talkie range and voice falloff tweaks.' }));
  L.push(pkg('Antenna', 'OldRadio', ['Audio'], [ver('1.0.0', 60, [BEP], 200_000)], { deprecated: true, rating: 15, desc: 'Deprecated — use VoiceTweaks instead.' }));
  L.push(pkg('Bracken', 'SuitPack', ['Suits', 'Cosmetics'], [ver('2.4.0', 510, [BEP, API], 1_300_000)], { rating: 270, desc: 'Forty extra suits for the ship closet.' }));
  L.push(pkg('Thumper', 'HUDRework', ['Client-side', 'Misc'], [ver('1.6.2', 530, [BEP], 1_700_000)], { rating: 300, desc: 'Cleaner HUD with stamina, weight and clock.' }));
  L.push(pkg('Hoarder', 'ItemQuickSwitch', ['Client-side'], [ver('1.3.1', 330, [BEP], 1_000_000)], { rating: 190, desc: 'Number-key slot switching and rebindable controls.' }));
  L.push(pkg('Jester', 'LateJoin', ['Server-side'], [ver('1.0.4', 240, [BEP, NET], 1_200_000)], { rating: 260, desc: 'Allow players to join after landing.' }));
  L.push(pkg('Nutcracker', 'ShipDecorPlus', ['Furniture'], [ver('3.0.0', 545, [BEP, API], 800_000)], { rating: 140, desc: 'More furniture for the ship storage.' }));
  L.push(pkg('Lootbug', 'ScrapValueTweaks', ['Server-side', 'Misc'], [ver('1.2.2', 480, [BEP], 500_000)], { rating: 80, desc: 'Configurable scrap value multipliers.' }));
  L.push(pkg('Shipmates', 'Moon_Crawl_Crew', ['Modpacks', 'Server-side'], [ver('1.4.0', 556, [BEP, API, NET, 'Sparrow-BiggerCrew-3.1.0', 'Moonbase-ExtraMoons-5.2.0', 'Hollowtide-FaunaPack-1.3.0', 'Quartermaster-ShipLoot-1.1.0', 'Thumper-HUDRework-1.6.2', 'Jester-LateJoin-1.0.4'], 41_000), ver('1.3.0', 520, [BEP, API, 'Sparrow-BiggerCrew-3.0.2', 'Moonbase-ExtraMoons-5.0.0'], 12_000)], { rating: 64, desc: 'Our weekly moon-crawl lobby: bigger crews, new moons and new creatures.' }));
  L.push(pkg('Baboon', 'EmoteWheel', ['Emotes', 'Client-side'], [ver('2.1.0', 525, [BEP, NET], 1_400_000)], { rating: 230, desc: 'Radial emote wheel with 20 emotes.' }));
  for (let i = 0; i < 40; i++) {
    const owners = ['Crewmate', 'Deadline', 'Overtime', 'Profit', 'Salvage', 'Shipwright'];
    const names = ['Tweaks', 'Fixes', 'Plus', 'Utils', 'Extended', 'Lite'];
    L.push(pkg(owners[i % 6], ['Door', 'Lamp', 'Shovel', 'Ladder', 'Turret', 'Mine', 'Vent'][i % 7] + names[i % 6] + (i > 13 ? i : ''), [['Misc', 'Client-side', 'Server-side', 'Items', 'Bug Fixes'][i % 5]],
      [ver(`1.${i % 5}.${i % 3}`, 100 + i * 11, [BEP], 50_000 + i * 17_000)], { rating: 10 + i, desc: 'Small quality-of-life change for the crew.' }));
  }
  return L;
}

function readme(full) {
  return `# ${full.split('-').slice(1).join('-')}\n\nA demo README for **${full}**.\n\n## Features\n- Configurable through the in-app config editor\n- Works in multiplayer when all players install it\n\n## Installation\nInstall with Quota or any Thunderstore-compatible manager.\n\n\`\`\`\n[General]\nEnabled = true\n\`\`\`\n`;
}

function makeZip(item, file) {
  const zip = new AdmZip();
  const short = item.full_name.split('-').slice(1).join('-');
  if (item.full_name === 'BepInEx-BepInExPack') {
    zip.addFile('BepInExPack/winhttp.dll', Buffer.from('demo'));
    zip.addFile('BepInExPack/doorstop_config.ini', Buffer.from('[General]\nenabled = true\ntarget_assembly = BepInEx\\core\\BepInEx.Preloader.dll\n'));
    zip.addFile('BepInExPack/BepInEx/core/BepInEx.Preloader.dll', Buffer.from('demo'));
    zip.addFile('BepInExPack/BepInEx/core/BepInEx.dll', Buffer.from('demo'));
    zip.addFile('BepInExPack/BepInEx/config/BepInEx.cfg', Buffer.from(BEPCFG));
  } else {
    zip.addFile(`plugins/${short}.dll`, Buffer.from('demo'));
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ name: short, version_number: item.version, description: 'demo' })));
    zip.addFile(`config/${item.full_name.replace('-', '.')}.cfg`, Buffer.from(`## Settings file was created by plugin ${short} v${item.version}\n\n[General]\n\n## Enable the mod\n# Setting type: Boolean\n# Default value: true\nEnabled = true\n\n## How strong the effect is\n# Setting type: Single\n# Default value: 1\n# Acceptable value range: From 0 to 5\nMultiplier = 1\n\n[Keybinds]\n\n## Key to toggle the overlay\n# Setting type: KeyCode\n# Default value: F4\nToggleKey = F4\n`));
    if (short === 'NetSync' || short === 'ExtraMoons') zip.addFile('plugins/NetcodePatcher.Runtime.dll', Buffer.from('demo'));
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  zip.writeZip(file);
}

const BEPCFG = `[Caching]\n\n## Enable/disable assembly metadata cache\n# Setting type: Boolean\n# Default value: true\nEnableAssemblyCache = true\n\n[Logging]\n\n## Enables showing unity log messages in the BepInEx logging system.\n# Setting type: Boolean\n# Default value: true\nUnityLogListening = true\n\n[Logging.Console]\n\n## Enables showing a console for log output.\n# Setting type: Boolean\n# Default value: false\nEnabled = false\n\n[Logging.Disk]\n\n## Which log levels to show in the disk log output.\n# Setting type: LogLevel\n# Default value: Fatal, Error, Warning, Message, Info\nLogLevels = Fatal, Error, Warning, Message, Info\n`;

function nexusUser() { return { name: 'demo_user', premium: false, supporter: false }; }
function nexusList(kind) {
  const base = [
    ['Retro CRT Visor Overlay', 'Swaps the helmet visor overlay for a chunky CRT look.', 42_000, 610],
    ['Company Building Reskin', 'Retextures the sales desk area with grimy industrial materials.', 18_000, 240],
    ['Ambient Ship Hum Pack', 'Replaces ship ambience with layered low-frequency hum.', 9_500, 130],
    ['High-Vis Suit Textures', 'Bright orange reflective suit textures.', 27_300, 380],
    ['Darker Facilities', 'Lower ambient light in interiors for more tension.', 15_900, 220],
    ['Terminal Font Pack', 'Six alternative bitmap fonts for the terminal.', 6_100, 75],
  ];
  return base.map((b, i) => ({ id: 100 + i, name: b[0], summary: b[1], author: ['vexa', 'mothbeam', 'ironlung', 'kettle', 'ghostwire', 'pagefault'][i], version: `1.${i}.0`, picture: '', endorsements: b[3], downloads: b[2], updated: Math.floor(Date.UTC(2025, 7, 1 + i * 4) / 1000), nsfw: false, available: true, url: `https://www.nexusmods.com/lethalcompany/mods/${100 + i}` }))
    .sort((a, b) => kind === 'latest' ? b.id - a.id : kind === 'updated' ? b.updated - a.updated : b.endorsements - a.endorsements);
}
function nexusFiles(id) { return [{ id: id * 10, name: 'Main File', version: '1.0.0', category: 'MAIN', size: 2_400_000, uploaded: 1720000000, fileName: 'main.zip', description: '' }]; }
function shareCode() { return '018f2c1a-7e3b-7c4d-9a51-3d6e0f2b8c90'; }
function sharePayload() {
  const YAML = require('yaml');
  const zip = new AdmZip();
  zip.addFile('export.r2x', Buffer.from(YAML.stringify({ profileName: 'Friday Night Crew', mods: [
    { name: 'BepInEx-BepInExPack', version: { major: 5, minor: 4, patch: 2100 }, enabled: true },
    { name: 'Sparrow-BiggerCrew', version: { major: 3, minor: 1, patch: 0 }, enabled: true },
    { name: 'Quartermaster-ShipLoot', version: { major: 1, minor: 1, patch: 0 }, enabled: true },
  ] })));
  return '#r2modman\n' + zip.toBuffer().toString('base64');
}

function detect() {
  return {
    steamFound: true, gameFound: true, steamRoot: 'C:\\Program Files (x86)\\Steam', platform: 'win32',
    libraries: ['C:\\Program Files (x86)\\Steam', 'D:\\SteamLibrary'],
    game: { installDir: 'D:\\SteamLibrary\\steamapps\\common\\Lethal Company', exePath: 'D:\\SteamLibrary\\steamapps\\common\\Lethal Company\\Lethal Company.exe', buildId: '19876543', lastUpdated: Math.floor(Date.parse('2025-10-06') / 1000), betaKey: '', library: 'D:\\SteamLibrary', bepinexInGameDir: false, doorstopInstalled: true, sizeOnDisk: 1_180_000_000 },
  };
}

const NOTES = ['Fixed a crash when leaving the lobby early', 'Works with the latest game version', 'New config option to turn off the intro sound', 'Fixed desync when a client joins mid-round', 'Reduced memory use on large moons', 'Updated for the newest ShipAPI', 'Fixed items sometimes falling through the ship floor', 'Translations for German and French'];
function changelog(full, pkg) {
  if (!pkg) return '';
  let h = 0; for (const c of full) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return pkg.versions.map((v, i) => `## ${v.v}\n- ${NOTES[(h + i) % NOTES.length]}\n- ${NOTES[(h + i * 3 + 1) % NOTES.length]}`).join('\n\n');
}
// Invented libraries that sync between players (so "who needs it" works in demo mode)
const EVERYONE_LIBS = ['Hullworks-ShipAPI', 'Relay-NetSync'];

// A modpack file behind a link, or a Thunderstore modpack download, for following in demo mode
const followCache = new Map();
function followBuffer(url) {
  if (followCache.has(url)) return Promise.resolve(followCache.get(url));
  const YAML = require('yaml');
  const zip = new AdmZip();
  const mods = [['BepInEx-BepInExPack', '5.4.2100'], ['Sparrow-BiggerCrew', '3.1.0'], ['Moonbase-ExtraMoons', '5.2.0'], ['Hollowtide-FaunaPack', '1.3.0'], ['Quartermaster-ShipLoot', '1.1.0'], ['Jester-LateJoin', '1.0.4']];
  zip.addFile('export.r2x', Buffer.from(YAML.stringify({ profileName: 'Moon Crawl Crew', mods: mods.map(([name, v]) => { const [major, minor, patch] = v.split('.').map(Number); return { name, version: { major, minor, patch }, enabled: true }; }) })));
  zip.addFile('config/Moonbase.ExtraMoons.cfg', Buffer.from('[General]\nEnabled = true\nMultiplier = 2\n'));
  zip.addFile('config/Sparrow.BiggerCrew.cfg', Buffer.from('[General]\nMaxPlayers = 12\n'));
  try { const { nativeImage } = require('electron'); const im = nativeImage.createFromPath(path.join(__dirname, '../../scripts/demo-covers/friday.jpg')); if (!im.isEmpty()) zip.addFile('icon.png', im.resize({ width: 256, height: 256 }).toPNG()); } catch { /* tests */ }
  const buf = zip.toBuffer();
  followCache.set(url, buf);
  return Promise.resolve(buf);
}

module.exports = { EVERYONE_LIBS, followBuffer, changelog, catalog, readme, makeZip, nexusUser, nexusList, nexusFiles, shareCode, sharePayload, detect, ICON };
