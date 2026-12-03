// "Find the broken mod": binary search over enabled mods. Each round half of the
// suspects is switched off; the player launches and reports whether the problem
// is still there. Libraries (and anything a test-half mod depends on) stay on.
'use strict';

const depIds = m => (m.deps || []).map(d => d.split('-').slice(0, -1).join('-'));

class Bisect {
  constructor(profiles) { this.profiles = profiles; }

  state(name) { const p = this.profiles.read(name); return p && p.bisect ? this.view(p) : null; }

  view(p) {
    const b = p.bisect;
    const left = b.suspects.length;
    return { ...b, remaining: left, roundsLeft: left > 1 ? Math.ceil(Math.log2(left)) : 0, done: left <= 1 };
  }

  start(name, ids) {
    const p = this.profiles.read(name);
    if (p.bisect) throw new Error('A search is already running for this modpack.');
    this.profiles.snapshot(name, 'Before finding a broken mod');
    const candidates = (ids && ids.length ? ids : p.mods.filter(m => m.enabled !== false && !m.isDependency && m.full_name !== 'BepInEx-BepInExPack').map(m => m.full_name));
    if (candidates.length < 2) throw new Error('Pick at least two enabled mods to search through.');
    p.bisect = { startedAt: Date.now(), original: Object.fromEntries(p.mods.map(m => [m.full_name, m.enabled !== false])), suspects: candidates, round: 0, history: [], testing: [] };
    this.profiles.write(p);
    return this.nextRound(name);
  }

  /** Enable first half of suspects (+ their deps), disable the other half. */
  nextRound(name) {
    let p = this.profiles.read(name);
    const b = p.bisect;
    if (b.suspects.length <= 1) return this.view(p);
    const half = b.suspects.slice(0, Math.ceil(b.suspects.length / 2));
    const others = b.suspects.slice(half.length);
    // keep deps of the tested half on even if they're suspects in the other half
    const byId = new Map(p.mods.map(m => [m.full_name, m]));
    const needed = new Set();
    const walk = id => { const m = byId.get(id); if (!m) return; for (const d of depIds(m)) if (!needed.has(d)) { needed.add(d); walk(d); } };
    half.forEach(walk);
    const off = others.filter(id => !needed.has(id));
    for (const id of half) if (byId.get(id) && byId.get(id).enabled === false) this.profiles.toggle(name, id, true);
    for (const id of off) if (byId.get(id) && byId.get(id).enabled !== false) this.profiles.toggle(name, id, false);
    p = this.profiles.read(name);
    p.bisect.testing = half; p.bisect.off = off; p.bisect.round++;
    this.profiles.write(p);
    return this.view(p);
  }

  /** problem: true = still happens with only `testing` on; false = gone. */
  answer(name, problem) {
    const p = this.profiles.read(name);
    const b = p.bisect;
    b.history.push({ round: b.round, testing: b.testing, off: b.off, problem });
    b.suspects = problem ? b.testing : b.suspects.filter(id => !b.testing.includes(id));
    this.profiles.write(p);
    if (b.suspects.length <= 1) { this.restore(name, false); const q = this.profiles.read(name); return this.view(q); }
    return this.nextRound(name);
  }

  /** Put every mod back the way it was. keepState=false keeps the result for display. */
  restore(name, clear = true) {
    const p = this.profiles.read(name);
    if (!p.bisect) return null;
    for (const [id, en] of Object.entries(p.bisect.original)) {
      const m = p.mods.find(x => x.full_name === id);
      if (m && (m.enabled !== false) !== en) this.profiles.toggle(name, id, en);
    }
    const q = this.profiles.read(name);
    if (clear) delete q.bisect; else q.bisect.finished = true;
    this.profiles.write(q);
    return true;
  }
}

module.exports = { Bisect };
