// Known Lethal Company releases. Dates are UTC release dates (best known; editable
// by the user in Settings > Game versions, persisted to gameversions.json).
// The launcher uses these to (a) guess the installed version from the Steam
// manifest's LastUpdated stamp, and (b) "version-lock" mods: for a profile that
// targets vNN, pick the newest mod release published before the next game update.
'use strict';

const DEFAULT_VERSIONS = [
  { id: 'v40', name: 'The Autumnal Update', date: '2023-11-11', branch: '' },
  { id: 'v45', name: 'The Frosty Update', date: '2023-12-09', branch: 'v45' },
  { id: 'v49', name: 'Challenge Moons (v47–v49)', date: '2024-01-09', branch: 'v49' },
  { id: 'v50', name: 'The Hopping Update', date: '2024-04-20', branch: 'v50' },
  { id: 'v56', name: 'The Cruising Update (v55–v56)', date: '2024-06-11', branch: 'v56' },
  { id: 'v62', name: 'The Stuffy Update (v60–v62)', date: '2024-08-17', branch: 'v62' },
  { id: 'v64', name: 'The Bag Patch', date: '2024-09-05', branch: 'v64' },
  { id: 'v66', name: '1st Year Birthday (v65–v66)', date: '2024-10-24', branch: '' },
  { id: 'v68', name: 'Halloween 2024 (v67–v68)', date: '2024-10-31', branch: '' },
  { id: 'v69', name: 'The Jolly Patch', date: '2024-12-21', branch: 'v69' },
  { id: 'v72', name: 'The Incubating Update (v70–v72)', date: '2025-04-12', branch: 'v72' },
  { id: 'v73', name: 'Handy Patch', date: '2025-10-04', branch: '' },
  { id: 'v81', name: 'The Blooming Update (v80–v81)', date: '2026-04-05', branch: '' },
];

/** Built-in list, plus a newer list fetched from the repo, plus the user's own edits (by id, theirs win). */
function merge(...lists) {
  const out = new Map();
  for (const list of lists) for (const v of (Array.isArray(list) ? list : [])) {
    if (v && typeof v.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) out.set(v.id, { id: v.id, name: String(v.name || v.id), date: v.date, branch: String(v.branch || '') });
  }
  return sorted([...out.values()]);
}

function sorted(list) {
  return [...list].sort((a, b) => a.date.localeCompare(b.date));
}

/** Returns [start, end) ms window for a version id; end is null for the latest. */
function versionWindow(list, id) {
  const s = sorted(list);
  const idx = s.findIndex(v => v.id === id);
  if (idx < 0) return null;
  const start = Date.parse(s[idx].date);
  const end = idx + 1 < s.length ? Date.parse(s[idx + 1].date) : null;
  return { start, end };
}

/** Guess version from a unix timestamp (seconds) of last Steam update. */
function guessFromTimestamp(list, unixSec) {
  if (!unixSec) return null;
  const t = unixSec * 1000;
  let best = null;
  for (const v of sorted(list)) if (Date.parse(v.date) <= t) best = v;
  return best;
}

function latest(list) {
  const s = sorted(list);
  return s[s.length - 1];
}

module.exports = { DEFAULT_VERSIONS, merge, versionWindow, guessFromTimestamp, latest, sorted };
