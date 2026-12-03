// Who needs a mod: only you, only the host, or everyone in the lobby.
// Thunderstore has no hard field for this, so it's worked out from the
// categories authors pick and from the libraries a mod depends on.
'use strict';

// Libraries that sync content or network messages between players. A mod that
// depends on one of these almost always has to be installed by everyone.
const EVERYONE_LIBS = new Set([
  'Evaisa-LethalLib', 'IAmBatby-LethalLevelLoader', 'xilophor-LethalNetworkAPI', 'Hamunii-LethalNetworkAPI',
  'Evaisa-NetcodePatcher', 'MaxWasUnavailable-LethalModDataLib', 'Zaggy1024-OdinSerializer', 'mrov-WeatherRegistry',
  'Sigurd-CSync', 'Owen3H-CSync', 'TestAccount666-TestAccountCore', 'v0xx-LethalThings', 'Hardy-LCMaxSoundsFix',
]);
// Categories that mean "adds things to the world", which every player must have to see and use.
const CONTENT_CATS = new Set(['moons', 'monsters', 'items', 'suits', 'interiors', 'equipment', 'furniture', 'emotes', 'weather', 'enemies']);

const norm = c => String(c).toLowerCase().replace(/[^a-z]/g, '');
let extraLibs = new Set();
/** Demo mode registers its invented library names here. */
function registerEveryoneLibs(ids) { extraLibs = new Set(ids); }

/**
 * @param {{categories?:string[], deps?:string[]}} info  categories from Thunderstore, deps as "Owner-Name-1.0.0" or "Owner-Name"
 * @returns {{side:'everyone'|'host'|'client'|'unknown', why:string}}
 */
function classify(info) {
  const cats = (info.categories || []).map(norm);
  const deps = (info.deps || []).map(d => d.replace(/-\d+\.\d+\.\d+$/, ''));
  const lib = deps.find(d => EVERYONE_LIBS.has(d) || extraLibs.has(d));
  if (cats.includes('allclients')) return { side: 'everyone', why: 'Its author says every player needs it.' };
  if (lib) return { side: 'everyone', why: `It uses ${lib.split('-').slice(1).join('-').replace(/_/g, ' ')}, which syncs between players.` };
  if (cats.includes('clientside')) return { side: 'client', why: 'Its author marks it as client-side: it only changes your game.' };
  if (cats.includes('serverside')) return { side: 'host', why: 'Its author marks it as server-side: only the host needs it.' };
  const content = cats.find(c => CONTENT_CATS.has(c));
  if (content) return { side: 'everyone', why: 'It adds new things to the game that every player has to load.' };
  return { side: 'unknown', why: 'Its author didn’t say who needs it.' };
}

/** Classify a profile mod using the catalog where possible. */
function forMod(mod, catalog) {
  const pkg = catalog && catalog.get(mod.full_name || mod.id);
  const ver = pkg && (pkg.versions.find(v => v.v === mod.version) || pkg.versions[0]);
  return classify({ categories: pkg ? pkg.categories : (mod.categories || []), deps: (ver && ver.deps) || mod.deps || [] });
}

const LABEL = { everyone: 'Everyone', host: 'Host only', client: 'Just you', unknown: 'Not labelled' };

module.exports = { classify, forMod, registerEveryoneLibs, EVERYONE_LIBS, LABEL };
