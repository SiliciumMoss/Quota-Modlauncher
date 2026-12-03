// Disk cleanup: find space Quota can safely give back.
'use strict';

const fs = require('fs');
const path = require('path');

const size = p => { try { const s = fs.statSync(p); if (!s.isDirectory()) return s.size; return fs.readdirSync(p).reduce((a, f) => a + size(path.join(p, f)), 0); } catch { return 0; } };

function scan({ dirs, profiles }) {
  const all = profiles.list().map(x => profiles.read(x.name)).filter(Boolean);
  const used = new Set(), bySnapshot = new Set();
  for (const p of all) {
    for (const m of p.mods) used.add(`${m.full_name}-${m.version}.zip`);
    const sd = profiles.snapDir(p.name);
    if (fs.existsSync(sd)) for (const id of fs.readdirSync(sd)) {
      try { for (const m of JSON.parse(fs.readFileSync(path.join(sd, id, 'state.json'), 'utf8')).mods) bySnapshot.add(`${m.full_name}-${m.version}.zip`); } catch { /* skip */ }
    }
  }
  const cats = [];
  const dl = fs.existsSync(dirs.downloads) ? fs.readdirSync(dirs.downloads) : [];
  const unused = dl.filter(f => f.endsWith('.zip') && !used.has(f) && !bySnapshot.has(f));
  const snapOnly = dl.filter(f => f.endsWith('.zip') && !used.has(f) && bySnapshot.has(f));
  const partial = dl.filter(f => f.endsWith('.part'));
  const item = (cat, f, base) => ({ id: `${cat}:${f}`, name: f, bytes: size(path.join(base, f)) });
  cats.push({ id: 'unused', title: 'Downloads no modpack uses', hint: 'Old versions and uninstalled mods. Quota downloads them again if you ever need them.', checked: true, items: unused.map(f => item('unused', f, dirs.downloads)) });
  cats.push({ id: 'partial', title: 'Unfinished downloads', hint: 'Left over from interrupted downloads.', checked: true, items: partial.map(f => item('partial', f, dirs.downloads)) });
  cats.push({ id: 'snaponly', title: 'Downloads only old snapshots use', hint: 'Removing them makes restoring those snapshots download the files again.', checked: false, items: snapOnly.map(f => item('snaponly', f, dirs.downloads)) });
  // old snapshots: keep the newest 5 per modpack
  const oldSnaps = [];
  for (const p of all) {
    const sd = profiles.snapDir(p.name);
    if (!fs.existsSync(sd)) continue;
    const ids = fs.readdirSync(sd).filter(x => /^\d+$/.test(x)).sort().reverse().slice(5);
    for (const id of ids) oldSnaps.push({ id: `snap:${p.name}/${id}`, name: `${p.name}, ${new Date(+id).toLocaleString()}`, bytes: size(path.join(sd, id)) });
  }
  cats.push({ id: 'snaps', title: 'Older snapshots', hint: 'Keeps the newest 5 snapshots of each modpack.', checked: false, items: oldSnaps });
  // logs older than 14 days
  const oldLogs = fs.existsSync(dirs.logs) ? fs.readdirSync(dirs.logs).filter(f => { try { return Date.now() - fs.statSync(path.join(dirs.logs, f)).mtimeMs > 14 * 86400e3; } catch { return false; } }) : [];
  cats.push({ id: 'logs', title: 'Old Quota logs', hint: 'Older than two weeks.', checked: true, items: oldLogs.map(f => item('logs', f, dirs.logs)) });
  for (const c of cats) c.bytes = c.items.reduce((a, i) => a + i.bytes, 0);
  const totals = { downloads: size(dirs.downloads), profiles: size(dirs.profiles), cache: size(dirs.cache), custom: size(dirs.custom) };
  return { categories: cats.filter(c => c.items.length), totals };
}

function run({ dirs, profiles }, ids) {
  let freed = 0;
  for (const id of ids) {
    const [cat, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
    let target = null;
    if (['unused', 'partial', 'snaponly'].includes(cat)) target = path.join(dirs.downloads, path.basename(rest));
    else if (cat === 'logs') target = path.join(dirs.logs, path.basename(rest));
    else if (cat === 'snap') { const [pn, sid] = rest.split('/'); if (profiles.read(pn)) target = path.join(profiles.snapDir(pn), sid.replace(/\D/g, '')); }
    if (!target) continue;
    freed += size(target);
    fs.rmSync(target, { recursive: true, force: true });
  }
  return { freed };
}

module.exports = { scan, run };
