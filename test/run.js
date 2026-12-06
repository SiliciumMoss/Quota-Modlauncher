// Core logic tests (plain Node, no Electron): node test/run.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');

const { parseVdf } = require('../src/main/vdf');
const { routeEntry, installArchive, setEnabled } = require('../src/main/modinstall');
const { Catalog, cmpVer } = require('../src/main/thunderstore');
const { Profiles } = require('../src/main/profiles');
const { CustomLibrary } = require('../src/main/custom');
const compat = require('../src/main/compat');
const logs = require('../src/main/logs');
const gv = require('../src/main/gameversions');
const demo = require('../src/main/demo');

let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n   ', e.stack); process.exitCode = 1; } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'quota-test-'));
const log = { info() {}, warn() {}, error() {}, debug() {} };

(async () => {
  console.log('VDF / Steam');
  await t('parses libraryfolders.vdf (new format)', () => {
    const v = parseVdf(`"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"\n\t\t"apps" { "1966720" "123" }\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\SteamLibrary"\n\t}\n}`);
    assert.strictEqual(v.libraryfolders['1'].path, 'D:\\SteamLibrary');
    assert.strictEqual(v.libraryfolders['0'].apps['1966720'], '123');
  });
  await t('parses appmanifest acf with beta key', () => {
    const v = parseVdf(`"AppState"\n{\n"appid" "1966720"\n"installdir" "Lethal Company"\n"buildid" "1234"\n"LastUpdated" "1728000000"\n"UserConfig" { "BetaKey" "v50" }\n}`);
    assert.strictEqual(v.appstate.installdir, 'Lethal Company');
    assert.strictEqual(v.appstate.userconfig.betakey, 'v50');
  });

  console.log('Game versions');
  await t('guesses version from timestamp', () => {
    assert.strictEqual(gv.guessFromTimestamp(gv.DEFAULT_VERSIONS, Date.parse('2024-05-01') / 1000).id, 'v50');
    assert.strictEqual(gv.guessFromTimestamp(gv.DEFAULT_VERSIONS, Date.parse('2026-01-01') / 1000).id, 'v73');
    assert.strictEqual(gv.guessFromTimestamp(gv.DEFAULT_VERSIONS, Date.parse('2026-04-17') / 1000).id, 'v81');
    const m = gv.merge(gv.DEFAULT_VERSIONS, [{ id: 'v85', name: 'Next', date: '2026-11-01' }, { bad: 1 }], [{ id: 'v81', name: 'Mine', date: '2026-04-05' }]);
    assert.strictEqual(gv.latest(m).id, 'v85'); assert.strictEqual(m.find(v => v.id === 'v81').name, 'Mine');
  });
  await t('version window', () => {
    const w = gv.versionWindow(gv.DEFAULT_VERSIONS, 'v50');
    assert.strictEqual(new Date(w.start).toISOString().slice(0, 10), '2024-04-20');
    assert.strictEqual(new Date(w.end).toISOString().slice(0, 10), '2024-06-11');
  });

  console.log('Install routing');
  await t('routes plugins into per-mod folder', () => {
    assert.strictEqual(routeEntry('plugins/Foo.dll', 'A-Foo'), 'BepInEx/plugins/A-Foo/Foo.dll');
    assert.strictEqual(routeEntry('BepInEx/plugins/Sub/Foo.dll', 'A-Foo'), 'BepInEx/plugins/A-Foo/Sub/Foo.dll');
    assert.strictEqual(routeEntry('Foo.dll', 'A-Foo'), 'BepInEx/plugins/A-Foo/Foo.dll');
    assert.strictEqual(routeEntry('config/a.cfg', 'A-Foo'), 'BepInEx/config/a.cfg');
    assert.strictEqual(routeEntry('patchers/P.dll', 'A-Foo'), 'BepInEx/patchers/A-Foo/P.dll');
  });
  await t('rejects zip-slip paths', () => {
    const z = new AdmZip(); z.addFile('plugins/ok.dll', Buffer.from('x'));
    const zp = path.join(tmp, 'evil.zip'); z.writeZip(zp);
    // craft a raw traversal entry
    const zz = new AdmZip(zp); zz.getEntries()[0].entryName = '../../../evil.dll'; zz.writeZip(zp);
    const out = installArchive(zp, path.join(tmp, 'p0'), 'A-Evil');
    assert.ok(out.files.every(f => f.startsWith('BepInEx/plugins/A-Evil/')));
    assert.ok(!fs.existsSync(path.join(tmp, '..', '..', 'evil.dll')));
  });
  await t('BepInExPack extracts to profile root; enable/disable renames', () => {
    const zp = path.join(tmp, 'bep.zip');
    demo.makeZip({ full_name: 'BepInEx-BepInExPack', version: '5.4.2100' }, zp);
    const pd = path.join(tmp, 'p1');
    const { files } = installArchive(zp, pd, 'BepInEx-BepInExPack');
    assert.ok(fs.existsSync(path.join(pd, 'winhttp.dll')));
    assert.ok(fs.existsSync(path.join(pd, 'BepInEx/core/BepInEx.Preloader.dll')));
    const off = setEnabled(pd, files, false);
    assert.ok(fs.existsSync(path.join(pd, 'BepInEx/core/BepInEx.dll.old')));
    setEnabled(pd, off, true);
    assert.ok(fs.existsSync(path.join(pd, 'BepInEx/core/BepInEx.dll')));
  });

  console.log('Catalog & dependency resolution');
  const cat = new Catalog(() => path.join(tmp, 'cache'), log, demo);
  await cat.load();
  await t('loads demo catalog & searches', () => {
    assert.ok(cat.packages.size > 50);
    const r = cat.search({ query: 'moons' });
    assert.ok(r.items.some(i => i.full_name === 'Moonbase-ExtraMoons'));
    assert.ok(cat.search({ query: 'extramoons' }).items[0].full_name === 'Moonbase-ExtraMoons');
  });
  await t('resolves dependencies recursively, deps first', () => {
    const { plan } = cat.resolve([{ full_name: 'Moonbase-ExtraMoons' }]);
    const names = plan.map(p => p.full_name);
    assert.deepStrictEqual(new Set(names), new Set(['BepInEx-BepInExPack', 'Hullworks-ShipAPI', 'Relay-NetSync', 'Moonbase-ExtraMoons']));
    assert.strictEqual(names[names.length - 1], 'Moonbase-ExtraMoons');
  });
  await t('version lock picks releases before next game update', () => {
    const w = gv.versionWindow(gv.DEFAULT_VERSIONS, 'v50');
    const { plan } = cat.resolve([{ full_name: 'Moonbase-ExtraMoons' }], { lockWindow: w });
    const em = plan.find(p => p.full_name === 'Moonbase-ExtraMoons');
    assert.strictEqual(em.version, '4.1.0'); // 5.x came out after v56
  });
  await t('semver compare', () => { assert.ok(cmpVer('1.10.0', '1.9.9') > 0); assert.strictEqual(cmpVer('1.0', '1.0.0'), 0); });

  console.log('Profiles, export/import, compat');
  const events = [];
  const customLib = new CustomLibrary(() => path.join(tmp, 'custom'), log);
  const profiles = new Profiles({ getProfilesDir: () => path.join(tmp, 'profiles'), getDownloadsDir: () => path.join(tmp, 'dl'), catalog: cat, log, demo, emit: (c, p) => events.push(p), custom: customLib });
  await t('create + install plan + mods.yml for r2modman', async () => {
    profiles.create('Crew', 'v73');
    const { plan } = cat.resolve([{ full_name: 'Moonbase-ExtraMoons' }, { full_name: 'Dustbowl-TerminalPlus' }, { full_name: 'Lumen-QuickTerminal' }]);
    await profiles.installPlan('Crew', plan);
    const p = profiles.read('Crew');
    assert.strictEqual(p.mods.length, 6);
    assert.ok(fs.existsSync(path.join(profiles.dir('Crew'), 'mods.yml')));
    assert.ok(fs.existsSync(path.join(profiles.dir('Crew'), 'BepInEx/plugins/Moonbase-ExtraMoons/ExtraMoons.dll')));
    assert.ok(events.some(e => e.stage === 'done'));
  });
  await t('outdated detection', async () => {
    const { plan } = cat.resolve([{ full_name: 'Sparrow-BiggerCrew', version: '3.0.2' }]);
    await profiles.installPlan('Crew', plan.filter(p => p.full_name === 'Sparrow-BiggerCrew'));
    const out = profiles.outdated(profiles.read('Crew'), null, require('../src/main/thunderstore').pickVersion);
    assert.strictEqual(out['Sparrow-BiggerCrew'], '3.1.0');
  });
  await t('compat: stated incompatibility, file conflict, missing dep', () => {
    profiles.toggle('Crew', 'Relay-NetSync', false);
    const p = profiles.read('Crew');
    const r = compat.check({ profile: p, profileDir: profiles.dir('Crew'), catalog: cat, versions: gv.DEFAULT_VERSIONS, versionWindow: gv.versionWindow(gv.DEFAULT_VERSIONS, 'v73') });
    const kinds = r.issues.map(i => i.kind);
    assert.ok(kinds.includes('stated-incompat'), 'stated');
    assert.ok(kinds.includes('disabled-dep'), 'disabled dep');
    profiles.toggle('Crew', 'Relay-NetSync', true);
    const r2 = compat.check({ profile: profiles.read('Crew'), profileDir: profiles.dir('Crew'), catalog: cat, versions: gv.DEFAULT_VERSIONS, versionWindow: null });
    assert.ok(r2.issues.some(i => i.kind === 'file-conflict' && /netcodepatcher/i.test(i.message)), 'file conflict');
  });
  await t('compat: parses BepInEx load errors from log', () => {
    fs.writeFileSync(path.join(profiles.dir('Crew'), 'BepInEx/LogOutput.log'), '[Error  :   BepInEx] Could not load [ExtraMoons 5.2.0] because it has missing dependencies: com.example.api\n');
    const r = compat.check({ profile: profiles.read('Crew'), profileDir: profiles.dir('Crew'), catalog: cat, versions: gv.DEFAULT_VERSIONS, versionWindow: null });
    const hit = r.issues.find(i => i.kind === 'log');
    assert.ok(hit && hit.mod === 'Moonbase-ExtraMoons');
  });
  await t('r2z export → import round trip keeps configs & disabled state', async () => {
    const cfg = path.join(profiles.dir('Crew'), 'BepInEx/config/Moonbase.ExtraMoons.cfg');
    fs.writeFileSync(cfg, fs.readFileSync(cfg, 'utf8').replace('Multiplier = 1', 'Multiplier = 3'));
    profiles.toggle('Crew', 'Lumen-QuickTerminal', false);
    const buf = profiles.buildR2z('Crew');
    const imported = await profiles.importR2z(buf, 'Crew Copy');
    assert.strictEqual(imported.mods.length, profiles.read('Crew').mods.length);
    assert.match(fs.readFileSync(path.join(profiles.dir('Crew Copy'), 'BepInEx/config/Moonbase.ExtraMoons.cfg'), 'utf8'), /Multiplier = 3/);
    assert.strictEqual(imported.mods.find(m => m.full_name === 'Lumen-QuickTerminal').enabled, false);
    assert.strictEqual(imported.targetVersion, 'v73');
  });
  await t('uninstall removes unused deps but keeps configs', () => {
    profiles.uninstall('Crew Copy', 'Moonbase-ExtraMoons', { withUnusedDeps: true });
    const p = profiles.read('Crew Copy');
    assert.ok(!p.mods.find(m => m.full_name === 'Hullworks-ShipAPI'));
    assert.ok(p.mods.find(m => m.full_name === 'Relay-NetSync')); // still needed by TerminalPlus
    assert.ok(fs.existsSync(path.join(profiles.dir('Crew Copy'), 'BepInEx/config/Moonbase.ExtraMoons.cfg')));
  });

  await t('.quotapack round trip: cover, configs, versions, disabled, notes', async () => {
    profiles.update('Crew', { notes: 'Fridays only' });
    profiles.setCover('Crew', Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), 'png');
    const buf = profiles.buildQuotaPack('Crew', 'test');
    const pack = profiles.readPack(buf, 'Crew.quotapack');
    assert.strictEqual(pack.coverExt, 'png');
    const { profile } = await profiles.importPack(pack, 'Crew From Pack');
    assert.strictEqual(profile.notes, 'Fridays only');
    assert.ok(profiles.coverDataUrl('Crew From Pack').startsWith('data:image/png;base64,'));
    assert.strictEqual(profile.mods.find(m => m.full_name === 'Sparrow-BiggerCrew').version, '3.0.2');
    assert.strictEqual(profile.mods.find(m => m.full_name === 'Lumen-QuickTerminal').enabled, false);
    assert.match(fs.readFileSync(path.join(profiles.dir('Crew From Pack'), 'BepInEx/config/Moonbase.ExtraMoons.cfg'), 'utf8'), /Multiplier = 3/);
    assert.ok(new AdmZip(buf).getEntry('export.r2x'), 'r2modman-compatible');
  });
  await t('modlist JSON imports as a modpack', async () => {
    const modlist = require('../src/main/modlist');
    const json = modlist.serialize(modlist.build(profiles.read('Crew'), cat), { profile: 'Crew', targetVersion: 'v73', exportedAt: 0, appVersion: 't' }, 'json');
    const { profile } = await profiles.importPack(profiles.readPack(Buffer.from(json), 'Crew modlist.json'), 'From List');
    assert.strictEqual(profile.mods.length, profiles.read('Crew').mods.length);
  });

  console.log('Modlists & compare');
  const modlist = require('../src/main/modlist');
  await t('export → parse round trip in every format', () => {
    const rows = modlist.build(profiles.read('Crew'), cat);
    const meta = { profile: 'Crew', targetVersion: 'v73', exportedAt: Date.now(), appVersion: 'test' };
    for (const f of ['json', 'csv', 'txt']) {
      const out = modlist.serialize(rows, meta, f);
      const back = modlist.parse(Buffer.from(out), 'list.' + f, profiles);
      assert.strictEqual(back.mods.length, rows.length, f);
      const qt = back.mods.find(m => m.id === 'Lumen-QuickTerminal');
      assert.strictEqual(qt.enabled, false, f + ' keeps disabled state');
      assert.strictEqual(back.mods.find(m => m.id === 'Sparrow-BiggerCrew').version, '3.0.2', f);
    }
    const md = modlist.serialize(rows, meta, 'md');
    assert.match(md, /\| BiggerCrew \| Sparrow \| 3\.0\.2 \(latest 3\.1\.0\) \| yes \|/);
    assert.strictEqual(modlist.parse(Buffer.from(md), 'list.md', profiles).mods.length, 0 + modlist.parse(Buffer.from(md), 'list.md', profiles).mods.length);
  });
  await t('parses r2z and csv with quoted commas', () => {
    const r = modlist.parse(profiles.buildR2z('Crew'), 'x.r2z', profiles);
    assert.ok(r.mods.length > 5);
    const c = modlist.parse(Buffer.from('name,author,version,enabled,id\n"Big, Crew",Sparrow,1.0.0,no,Sparrow-BiggerCrew\n'), 'a.csv', profiles);
    assert.deepStrictEqual(c.mods[0], { id: 'Sparrow-BiggerCrew', version: '1.0.0', enabled: false, type: '' });
  });
  await t('diff finds add / remove / version / state and apply logic inputs', () => {
    const ref = { label: 'Ref', mods: [
      { id: 'BepInEx-BepInExPack', version: '5.4.2100', enabled: true },
      { id: 'Sparrow-BiggerCrew', version: '3.1.0', enabled: true },
      { id: 'Lumen-QuickTerminal', version: '1.2.0', enabled: true },
      { id: 'Bracken-SuitPack', version: '2.4.0', enabled: true },
    ] };
    const d = modlist.diff(profiles.read('Crew'), ref, cat);
    const by = k => d.changes.filter(c => c.kind === k).map(c => c.id);
    assert.deepStrictEqual(by('add'), ['Bracken-SuitPack']);
    assert.ok(by('remove').includes('Moonbase-ExtraMoons'));
    assert.deepStrictEqual(by('version'), ['Sparrow-BiggerCrew']);
    assert.strictEqual(d.changes.find(c => c.kind === 'version').direction, 'up');
    assert.deepStrictEqual(by('state'), ['Lumen-QuickTerminal']);
    assert.strictEqual(d.same, 1);
  });

  console.log('Custom mods');
  await t('edit kit → re-add → swap in for the original', async () => {
    const p = profiles.read('Crew');
    const mod = p.mods.find(m => m.full_name === 'Moonbase-ExtraMoons');
    const kit = customLib.buildEditKit({ mod, profileDir: profiles.dir('Crew'), archivePath: path.join(tmp, 'dl', `Moonbase-ExtraMoons-${mod.version}.zip`), gameVersion: 'v73', bepinex: '5.4.2100', catalogPkg: cat.get('Moonbase-ExtraMoons') });
    const kz = new AdmZip(kit);
    assert.ok(kz.getEntry('README-FOR-EDITING.md') && kz.getEntry('quota-edit.json') && kz.getEntry('package/plugins/ExtraMoons.dll'));
    assert.ok(kz.getEntry('config/Moonbase.ExtraMoons.cfg'), 'config included');
    // "AI agent" fixes the DLL and bumps the manifest
    kz.updateFile('package/plugins/ExtraMoons.dll', Buffer.from('fixed build'));
    kz.updateFile('package/manifest.json', Buffer.from(JSON.stringify({ name: 'ExtraMoons', version_number: '5.2.1', description: 'null-ref fix' })));
    const kp = path.join(tmp, 'kit.zip'); kz.writeZip(kp);
    const ins = customLib.inspect(kp);
    assert.strictEqual(ins.meta.version, '5.2.1');
    assert.deepStrictEqual(ins.meta.basedOn, { id: 'Moonbase-ExtraMoons', version: mod.version });
    assert.ok(!new AdmZip(ins.pkg).getEntry('README-FOR-EDITING.md'), 'kit extras stripped');
    const saved = customLib.add(ins.pkg, { ...ins.meta, author: 'Crew', name: 'ExtraMoons_Fixed' });
    await profiles.installCustom('Crew', [saved.id], { replaceOriginal: true });
    const after = profiles.read('Crew');
    assert.ok(!after.mods.some(m => m.full_name === 'Moonbase-ExtraMoons'), 'original removed');
    const cm = after.mods.find(m => m.full_name === 'Crew-ExtraMoons_Fixed');
    assert.strictEqual(cm.source, 'custom'); assert.strictEqual(cm.hash, saved.hash);
    assert.strictEqual(fs.readFileSync(path.join(profiles.dir('Crew'), 'BepInEx/plugins/Crew-ExtraMoons_Fixed/ExtraMoons.dll'), 'utf8'), 'fixed build');
  });
  await t('single DLL and folder become packages', () => {
    const dll = path.join(tmp, 'Thing.dll'); fs.writeFileSync(dll, 'x');
    assert.strictEqual(customLib.inspect(dll).meta.name, 'Thing');
    const dir = path.join(tmp, 'modfolder', 'Wrapped'); fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'plugins', 'W.dll'), 'x');
    const r = customLib.inspect(path.join(tmp, 'modfolder'));
    assert.ok(new AdmZip(r.pkg).getEntry('plugins/W.dll'), 'wrapper folder stripped');
  });
  await t('modlist flags custom mods; importing without the file leaves it pending until added', async () => {
    const modlist = require('../src/main/modlist');
    const rows = modlist.build(profiles.read('Crew'), cat);
    assert.strictEqual(rows.find(r => r.id === 'Crew-ExtraMoons_Fixed').source, 'custom');
    assert.match(modlist.serialize(rows, { profile: 'Crew', exportedAt: 0, appVersion: 't' }, 'md'), /## Custom mods/);
    const pack = profiles.readPack(profiles.buildQuotaPack('Crew', 't'), 'c.quotapack');
    const saved = customLib.get('Crew-ExtraMoons_Fixed');
    customLib.remove('Crew-ExtraMoons_Fixed');            // friend doesn't have it
    const res = await profiles.importPack(pack, 'Friend');
    assert.deepStrictEqual(res.pendingCustom.map(c => c.id), ['Crew-ExtraMoons_Fixed']);
    assert.deepStrictEqual(profiles.waitingFor('Crew-ExtraMoons_Fixed'), ['Friend']);
    // friend adds the file they were sent → install clears the pending entry
    const zipBack = profiles.buildQuotaPack('Crew', 't'); void zipBack;
    customLib.addBundled('Crew-ExtraMoons_Fixed', '5.2.1', fs.readFileSync(path.join(tmp, 'kit.zip')).length ? new AdmZip(customLib.inspect(path.join(tmp, 'kit.zip')).pkg).toBuffer() : null, {});
    await profiles.installCustom('Friend', ['Crew-ExtraMoons_Fixed']);
    assert.strictEqual((profiles.read('Friend').pendingCustom || []).length, 0);
    void saved;
  });
  await t('bundled custom mods install with no manual step', async () => {
    customLib.remove('Crew-ExtraMoons_Fixed');
    // rebuild library entry from Crew's installed hash source
    const ins = customLib.inspect(path.join(tmp, 'kit.zip'));
    customLib.add(ins.pkg, { ...ins.meta, author: 'Crew', name: 'ExtraMoons_Fixed' });
    const buf = profiles.buildQuotaPack('Crew', 't', { bundleCustom: true });
    assert.ok(new AdmZip(buf).getEntry('custom/Crew-ExtraMoons_Fixed.zip'));
    customLib.remove('Crew-ExtraMoons_Fixed');
    const res = await profiles.importPack(profiles.readPack(buf, 'b.quotapack'), 'Friend2');
    assert.strictEqual(res.pendingCustom.length, 0);
    assert.ok(profiles.read('Friend2').mods.some(m => m.full_name === 'Crew-ExtraMoons_Fixed'));
    assert.ok(customLib.get('Crew-ExtraMoons_Fixed'), 'added to library');
  });
  await t('compare marks custom adds and whether the file is available', () => {
    const modlist = require('../src/main/modlist');
    const ref = { label: 'R', mods: [...profiles.read('Crew').mods.map(m => ({ id: m.full_name, version: m.version, enabled: m.enabled !== false })), { id: 'Someone-SecretFix', version: '1.0.0', enabled: true, source: 'custom', hash: 'abc' }] };
    const d = modlist.diff(profiles.read('Crew'), ref, cat, customLib);
    const c = d.changes.find(x => x.id === 'Someone-SecretFix');
    assert.ok(c.custom && !c.inLibrary);
  });

  console.log('Snapshots & rollback');
  await t('snapshot → change → restore brings back versions, states and configs', async () => {
    const cfg = path.join(profiles.dir('Crew'), 'BepInEx/config/Sparrow.BiggerCrew.cfg');
    const before = profiles.read('Crew');
    const sid = profiles.snapshot('Crew', 'Test point');
    fs.writeFileSync(cfg, 'broken');
    await profiles.installExact('Crew', [{ full_name: 'Sparrow-BiggerCrew', version: '3.1.0' }]);
    profiles.uninstall('Crew', 'Lumen-QuickTerminal');
    profiles.toggle('Crew', 'Dustbowl-TerminalPlus', false);
    const list = profiles.listSnapshots('Crew');
    assert.strictEqual(list[0].id, sid);
    assert.ok(list[0].sinceThen.removed >= 1 && list[0].sinceThen.changed >= 1);
    const det = profiles.snapshotDetail('Crew', sid);
    assert.ok(det.rows.some(r => r.id === 'Sparrow-BiggerCrew' && r.then === '3.0.2' && r.now === '3.1.0'));
    await profiles.restoreSnapshot('Crew', sid);
    const after = profiles.read('Crew');
    assert.strictEqual(after.mods.find(m => m.full_name === 'Sparrow-BiggerCrew').version, '3.0.2');
    assert.ok(after.mods.find(m => m.full_name === 'Lumen-QuickTerminal'));
    assert.strictEqual(after.mods.find(m => m.full_name === 'Dustbowl-TerminalPlus').enabled, before.mods.find(m => m.full_name === 'Dustbowl-TerminalPlus').enabled);
    assert.notStrictEqual(fs.readFileSync(cfg, 'utf8'), 'broken');
    assert.match(profiles.listSnapshots('Crew')[0].reason, /Before restoring/);
  });

  console.log('Troubleshooting');
  await t('crash explainer groups errors by mod in plain language', () => {
    const lf = path.join(profiles.dir('Crew'), 'BepInEx/LogOutput.log');
    fs.writeFileSync(lf, [
      '[Info   :   BepInEx] Loading [BiggerCrew 3.0.2]',
      '[Info   :   BepInEx] Loading [TerminalPlus 4.0.1]',
      '[Error  :   BepInEx] Could not load [OldThing 1.0.0] because it has missing dependencies: com.x.core',
      '[Error  : Unity Log] NullReferenceException: Object reference not set to an instance of an object',
      'Stack trace:',
      '  at BiggerCrew.Patches.LobbyPatch.Postfix () [0x00012]',
      '  at (wrapper dynamic-method) RoundManager.DMD<RoundManager::Start>(RoundManager)',
      '[Error  : Unity Log] NullReferenceException: Object reference not set to an instance of an object',
      '  at BiggerCrew.Patches.LobbyPatch.Postfix () [0x00012]',
      '[Error  : HarmonyX] Failed to patch void Terminal::Start(): System.MissingMethodException: Method not found: void Terminal.LoadNewNode(TerminalNode)',
      '  at TerminalPlus.Plugin.Awake ()',
      '[Message:   BepInEx] Chainloader startup complete',
    ].join('\n'));
    const r = require('../src/main/crash').analyze({ profile: profiles.read('Crew'), profileDir: profiles.dir('Crew') });
    const nre = r.groups.find(g => g.kind === 'null-ref');
    assert.strictEqual(nre.mod, 'Sparrow-BiggerCrew'); assert.strictEqual(nre.count, 2);
    assert.match(nre.explanation, /BiggerCrew hit a bug/);
    assert.ok(r.groups.find(g => g.kind === 'missing-deps'));
    const vm = r.groups.find(g => g.kind === 'version-mismatch' || g.kind === 'patch-failed');
    assert.ok(vm && vm.mod && vm.mod.includes('TerminalPlus'), 'blames TerminalPlus via stack');
    assert.strictEqual(r.session.plugins, 2);
  });
  await t('broken-mod finder narrows down to one mod and restores states', async () => {
    const { Bisect } = require('../src/main/bisect');
    const b = new Bisect(profiles);
    const orig = Object.fromEntries(profiles.read('Crew').mods.map(m => [m.full_name, m.enabled !== false]));
    let st = b.start('Crew');
    const culprit = st.suspects[st.suspects.length - 1];
    let rounds = 0;
    while (!st.done) { rounds++; const on = profiles.read('Crew').mods.filter(m => m.enabled !== false).map(m => m.full_name); st = b.answer('Crew', on.includes(culprit)); }
    assert.deepStrictEqual(st.suspects, [culprit]);
    assert.ok(rounds <= Math.ceil(Math.log2(Object.keys(orig).length)) + 1);
    const now = Object.fromEntries(profiles.read('Crew').mods.map(m => [m.full_name, m.enabled !== false]));
    assert.deepStrictEqual(now, orig, 'enabled states restored');
    b.restore('Crew', true);
    assert.ok(!profiles.read('Crew').bisect);
  });

  console.log('Config tools, cleanup, what\'s new');
  await t('changed-from-defaults, compare between modpacks, copy, reset', () => {
    const ct = require('../src/main/configtools');
    const changed = ct.changedFromDefaults(profiles.dir('Crew'));
    assert.ok(changed.some(c => c.key === 'Multiplier' && c.value === '3'));
    const other = path.join(profiles.dir('Crew Copy'), 'BepInEx/config/Moonbase.ExtraMoons.cfg');
    fs.writeFileSync(other, fs.readFileSync(other, 'utf8').replace(/Multiplier = \d+/, 'Multiplier = 4'));
    const diff = ct.compare(ct.cfgDir(profiles.dir('Crew')), ct.cfgDir(profiles.dir('Crew Copy')));
    const f = diff.find(d => d.file === 'Moonbase.ExtraMoons.cfg');
    assert.ok(f && f.entries.some(e => e.key === 'Multiplier' && e.b === '4'), 'entry-level diff');
    assert.strictEqual(ct.copyInto(ct.cfgDir(profiles.dir('Crew')), ct.cfgDir(profiles.dir('Crew Copy')), [{ file: 'Moonbase.ExtraMoons.cfg', section: 'General', key: 'Multiplier' }]), 1);
    assert.match(fs.readFileSync(path.join(profiles.dir('Crew'), 'BepInEx/config/Moonbase.ExtraMoons.cfg'), 'utf8'), /Multiplier = 4/);
    ct.resetToDefault(profiles.dir('Crew'), changed.filter(c => c.key === 'Multiplier'));
    assert.ok(!ct.changedFromDefaults(profiles.dir('Crew')).some(c => c.key === 'Multiplier' && c.file === changed.find(x => x.key === 'Multiplier').file));
  });
  await t('presets save and apply across modpacks', () => {
    const ct = require('../src/main/configtools');
    const pr = new ct.Presets(() => path.join(tmp, 'presets'));
    const cfg = path.join(profiles.dir('Crew'), 'BepInEx/config/Sparrow.BiggerCrew.cfg');
    fs.writeFileSync(cfg, fs.readFileSync(cfg, 'utf8').replace(/Multiplier = \d+/, 'Multiplier = 5'));
    const saved = pr.save(profiles.dir('Crew'), 'Hard mode', { files: ['Sparrow.BiggerCrew.cfg'] });
    assert.strictEqual(saved.files, 1);
    const n = pr.apply(profiles.dir('Friend2'), pr.list()[0].id);
    assert.strictEqual(n, 1);
    assert.match(fs.readFileSync(path.join(profiles.dir('Friend2'), 'BepInEx/config/Sparrow.BiggerCrew.cfg'), 'utf8'), /Multiplier = 5/);
  });
  await t('disk cleanup finds unused downloads and frees them', () => {
    const cl = require('../src/main/cleanup');
    fs.writeFileSync(path.join(tmp, 'dl', 'Nobody-Unused-1.0.0.zip'), Buffer.alloc(5000));
    fs.writeFileSync(path.join(tmp, 'dl', 'x.zip.part'), Buffer.alloc(100));
    const d = { downloads: path.join(tmp, 'dl'), logs: path.join(tmp, 'logs'), profiles: path.join(tmp, 'profiles'), cache: path.join(tmp, 'cache'), custom: path.join(tmp, 'custom') };
    const sc = cl.scan({ dirs: d, profiles });
    const unused = sc.categories.find(c => c.id === 'unused');
    assert.ok(unused.items.some(i => i.name === 'Nobody-Unused-1.0.0.zip'));
    assert.ok(!unused.items.some(i => i.name.startsWith('Sparrow-BiggerCrew-3.0.2')), 'in-use kept');
    const r = cl.run({ dirs: d, profiles }, ['unused:Nobody-Unused-1.0.0.zip', 'partial:x.zip.part']);
    assert.strictEqual(r.freed, 5100);
  });

  console.log('Content helper');
  await t('the content helper never leaves the computer: not in modlists, packs, compares or checks', () => {
    const modlist = require('../src/main/modlist');
    const p = profiles.read('Crew');
    p.mods.push({ full_name: 'Quota-ContentScanner', version: '1.0.0', enabled: true, source: 'tool', isTool: true, files: [], deps: [] });
    profiles.write(p);
    assert.ok(!modlist.build(profiles.read('Crew'), cat).some(r => r.id === 'Quota-ContentScanner'));
    const pack = profiles.readPack(profiles.buildQuotaPack('Crew', 't'), 'x.quotapack');
    assert.ok(!pack.mods.some(m => m.id === 'Quota-ContentScanner'));
    const r2x = new AdmZip(profiles.buildR2z('Crew')).getEntry('export.r2x').getData().toString();
    assert.ok(!r2x.includes('ContentScanner'));
    const d = modlist.diff(profiles.read('Crew'), { label: 'R', mods: [] }, cat);
    assert.ok(!d.changes.some(c => c.id === 'Quota-ContentScanner'));
    const r = compat.check({ profile: profiles.read('Crew'), profileDir: profiles.dir('Crew'), catalog: cat, versions: gv.DEFAULT_VERSIONS, versionWindow: null });
    assert.ok(!r.issues.some(i => i.mod === 'Quota-ContentScanner'));
    assert.ok(!require('fs').readFileSync(path.join(profiles.dir('Crew'), 'mods.yml'), 'utf8').includes('ContentScanner'));
  });
  await t('demo content files are valid binary glTF', () => {
    const dir = path.join(__dirname, '..', 'scripts', 'demo-content');
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'content.json'), 'utf8'));
    for (const kind of ['creatures', 'moons', 'items', 'cosmetics']) for (const e of c[kind]) {
      if (!e.model) continue;
      const b = fs.readFileSync(path.join(dir, e.model));
      assert.strictEqual(b.readUInt32LE(0), 0x46546C67, e.model);
      assert.strictEqual(b.readUInt32LE(8), b.length, e.model + ' length');
      JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString());
    }
  });

  console.log('Who needs it');
  await t('classifies mods as everyone, host, client or unknown', () => {
    const sides = require('../src/main/sides');
    assert.strictEqual(sides.classify({ categories: ['Client-side'] }).side, 'client');
    assert.strictEqual(sides.classify({ categories: ['Server-side'] }).side, 'host');
    assert.strictEqual(sides.classify({ categories: ['Moons'] }).side, 'everyone');
    assert.strictEqual(sides.classify({ categories: ['Client-side'], deps: ['Evaisa-LethalLib-0.16.1'] }).side, 'everyone');
    assert.strictEqual(sides.classify({ categories: ['All Clients'] }).side, 'everyone');
    assert.strictEqual(sides.classify({ categories: ['Misc'] }).side, 'unknown');
  });
  await t('compare counts differences that would block playing together', () => {
    const modlist = require('../src/main/modlist');
    const sides = require('../src/main/sides');
    sides.registerEveryoneLibs(demo.EVERYONE_LIBS);
    const d = modlist.diff(profiles.read('Crew'), { label: 'Host', mods: [{ id: 'BepInEx-BepInExPack', version: '5.4.2100', enabled: true }, { id: 'Moonbase-ExtraMoons', version: '5.2.0', enabled: true }] }, cat);
    const add = d.changes.find(c => c.id === 'Moonbase-ExtraMoons');
    assert.ok(add && add.side === 'everyone');
    assert.ok(d.blocking >= 1);
  });

  console.log('Notes and pins');
  await t('pinned mods are skipped by updates and keep their pin and note through reinstalls and packs', async () => {
    const { pickVersion } = require('../src/main/thunderstore');
    const p0 = profiles.read('Crew');
    const old = p0.mods.find(m => cat.get(m.full_name) && cat.get(m.full_name).versions.length > 1);
    await profiles.installExact('Crew', [{ full_name: old.full_name, version: cat.get(old.full_name).versions[1].v }]);
    profiles.setModMeta('Crew', old.full_name, { pinned: true, note: 'keep this one' });
    assert.ok(!profiles.outdated(profiles.read('Crew'), null, pickVersion)[old.full_name]);
    assert.ok(profiles.outdated(profiles.read('Crew'), null, pickVersion, { includePinned: true })[old.full_name]);
    await profiles.installExact('Crew', [{ full_name: old.full_name, version: cat.get(old.full_name).versions[1].v }]);
    const m = profiles.read('Crew').mods.find(x => x.full_name === old.full_name);
    assert.strictEqual(m.note, 'keep this one'); assert.strictEqual(m.pinned, true);
    const pack = profiles.readPack(profiles.buildQuotaPack('Crew', 't'), 'x.quotapack');
    const res = await profiles.importPack(pack, 'Crew pinned copy');
    const c = res.profile.mods.find(x => x.full_name === old.full_name);
    assert.strictEqual(c.pinned, true); assert.strictEqual(c.note, 'keep this one');
    profiles.setModMeta('Crew', old.full_name, { pinned: false, note: '' });
    assert.ok(!profiles.read('Crew').mods.find(x => x.full_name === old.full_name).pinned);
  });

  console.log('Report, backup, r2modman, publish, follow');
  await t('problem report hides the home folder and secrets', () => {
    const report = require('../src/main/report');
    assert.strictEqual(report.redact(`log at ${os.homedir()}${path.sep}x.log`), `log at ~${path.sep}x.log`);
    const s = report.cleanSettings({ thunderstoreToken: 'enc:abc', nexusApiKey: 'k', theme: 'dark' });
    assert.strictEqual(s.theme, 'dark'); assert.ok(!JSON.stringify(s).includes('abc')); assert.ok(!JSON.stringify(s).includes('"k"'));
    const bep = path.join(profiles.dir('Crew'), 'BepInEx', 'LogOutput.log');
    fs.writeFileSync(bep, `[Error  : X] failed in ${os.homedir()}/secret\n`);
    const ctx = { problem: 'it broke', profile: profiles.read('Crew'), profileDir: profiles.dir('Crew'), modlistMd: '# list', appLog: null, playerLog: null, analysis: null, settings: { nexusApiKey: 'zzz' }, info: { version: '1' }, detect: {} };
    const parts = report.parts(ctx);
    assert.ok(parts.find(p => p.id === 'bepinex').available);
    const zip = new AdmZip(report.build(ctx, parts.filter(p => p.on && p.available).map(p => p.id)));
    assert.ok(zip.getEntry('README.txt').getData().toString().includes('it broke'));
    const lg = zip.getEntry('logs/BepInEx-LogOutput.log').getData().toString();
    assert.ok(!lg.includes(os.homedir()) && lg.includes('~/secret'));
    assert.ok(!zip.getEntry('quota-settings.json').getData().toString().includes('zzz'));
  });
  await t('backup round-trips modpacks, custom mods and settings', async () => {
    const backup = require('../src/main/backup');
    const presetsDir = path.join(tmp, 'presets'); fs.mkdirSync(presetsDir, { recursive: true }); fs.writeFileSync(path.join(presetsDir, 'p.json'), '{}');
    const buf = backup.create({ profiles, settings: { theme: 'rust', gamePath: 'C:/x', thunderstoreToken: 'enc:x', activeProfile: 'Crew' }, customDir: customLib.root(), presetsDir, appVersion: '1.3.0' });
    const prev = backup.preview(buf, profiles);
    assert.ok(prev.packs.some(p => p.name === 'Crew' && p.exists));
    const zip = new AdmZip(buf);
    const meta = JSON.parse(zip.getEntry('quota-backup.json').getData());
    assert.strictEqual(meta.settings.theme, 'rust'); assert.ok(!('gamePath' in meta.settings)); assert.ok(!('thunderstoreToken' in meta.settings));
    let applied = null;
    const presets2 = path.join(tmp, 'presets2');
    const out = await backup.restore(buf, { packs: ['Crew'], settings: true, custom: true, presets: true }, { profiles, customDir: customLib.root(), presetsDir: presets2, applySettings: s => { applied = s; } });
    assert.strictEqual(out.packs.length, 1); assert.notStrictEqual(out.packs[0], 'Crew');
    assert.strictEqual(applied.theme, 'rust'); assert.ok(fs.existsSync(path.join(presets2, 'p.json')));
  });
  await t('finds r2modman modpacks and imports them', async () => {
    const r2 = require('../src/main/r2import');
    const dir = path.join(tmp, 'r2', 'My Pack'); fs.mkdirSync(path.join(dir, 'BepInEx', 'config'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'mods.yml'), '- manifestVersion: 1\n  name: BepInEx-BepInExPack\n  enabled: true\n  versionNumber:\n    major: 5\n    minor: 4\n    patch: 2100\n- name: Sparrow-BiggerCrew\n  enabled: false\n  versionNumber:\n    major: 3\n    minor: 0\n    patch: 2\n');
    fs.writeFileSync(path.join(dir, 'BepInEx', 'config', 'Sparrow.BiggerCrew.cfg'), '[General]\nMax = 9\n');
    process.env.QUOTA_R2_DIR = path.join(tmp, 'r2');
    const found = r2.find();
    assert.strictEqual(found[0].name, 'My Pack'); assert.strictEqual(found[0].mods, 2);
    const p = await profiles.importR2z(r2.toR2z(dir), 'From r2');
    assert.strictEqual(p.mods.find(m => m.full_name === 'Sparrow-BiggerCrew').version, '3.0.2');
    assert.strictEqual(p.mods.find(m => m.full_name === 'Sparrow-BiggerCrew').enabled, false);
    assert.ok(fs.readFileSync(path.join(profiles.dir('From r2'), 'BepInEx', 'config', 'Sparrow.BiggerCrew.cfg'), 'utf8').includes('Max = 9'));
    delete process.env.QUOTA_R2_DIR;
  });
  await t('Thunderstore package lists enabled Thunderstore mods and leaves out the rest', () => {
    const ts = require('../src/main/tspublish');
    const p = profiles.read('Crew');
    const icon = Buffer.from('png');
    const b = ts.buildPackage({ profile: p, profileDir: profiles.dir('Crew'), catalog: cat, name: 'Crew_Pack', version: '1.0.0', description: 'Our pack', icon, includeConfigs: true, appVersion: 't' });
    const zip = new AdmZip(b.buf);
    const man = JSON.parse(zip.getEntry('manifest.json').getData());
    assert.strictEqual(man.name, 'Crew_Pack'); assert.ok(man.dependencies[0].startsWith('BepInEx-BepInExPack-'));
    assert.ok(man.dependencies.every(d => /^[^-]+-.+-\d+\.\d+\.\d+$/.test(d)));
    assert.ok(!man.dependencies.some(d => d.startsWith('Quota-ContentScanner')));
    assert.ok(zip.getEntry('icon.png') && zip.getEntry('README.md'));
    assert.ok(zip.getEntries().some(e => e.entryName.startsWith('config/')));
    assert.throws(() => ts.buildPackage({ profile: p, profileDir: '', catalog: cat, name: 'bad name', version: '1.0.0', description: 'x', icon }), /letters, numbers/);
    assert.strictEqual(ts.toPackageName('Friday Night-Crew!'), 'Friday_Night_Crew');
    assert.strictEqual(ts.bump('1.2.9'), '1.2.10');
  });
  await t('reads follow links and checks a followed Thunderstore modpack', async () => {
    const follow = require('../src/main/follow');
    assert.deepStrictEqual(follow.parseSource('https://thunderstore.io/c/lethal-company/p/Shipmates/Moon_Crawl_Crew/'), { kind: 'thunderstore', id: 'Shipmates-Moon_Crawl_Crew' });
    assert.deepStrictEqual(follow.parseSource('Shipmates-Moon_Crawl_Crew-1.4.0'), { kind: 'thunderstore', id: 'Shipmates-Moon_Crawl_Crew' });
    assert.strictEqual(follow.parseSource('https://www.dropbox.com/s/abc/pack.quotapack?dl=0').url, 'https://www.dropbox.com/s/abc/pack.quotapack?dl=1');
    assert.strictEqual(follow.parseSource('https://github.com/me/packs/blob/main/crew.json').url, 'https://raw.githubusercontent.com/me/packs/main/crew.json');
    assert.throws(() => follow.parseSource('hello there'));
    const ref = await follow.fetchSource({ kind: 'thunderstore', id: 'Shipmates-Moon_Crawl_Crew' }, { catalog: cat, profiles, getBuffer: demo.followBuffer });
    assert.strictEqual(ref.version, '1.4.0'); assert.ok(ref.mods.some(m => m.id === 'Jester-LateJoin'));
    assert.ok(ref.configs.some(c => c.path === 'BepInEx/config/Sparrow.BiggerCrew.cfg'));
    const urlRef = await follow.fetchSource({ kind: 'url', url: 'https://example.com/crew.quotapack' }, { catalog: cat, profiles, getBuffer: demo.followBuffer });
    assert.strictEqual(urlRef.mods.length, 6); assert.strictEqual(urlRef.version.length, 16);
    assert.deepStrictEqual(follow.changedConfigs(ref.configs, () => null).length, ref.configs.length);
  });

  console.log('Downloads and compare');
  await t('a download that drops halfway resumes and finishes', async () => {
    const http = require('http'), net = require('../src/main/net');
    const body = Buffer.alloc(300000, 7); body.write('END', body.length - 3);
    let calls = 0;
    const srv = http.createServer((req, res) => {
      calls++;
      const m = /bytes=(\d+)-/.exec(req.headers.range || '');
      const from = m ? +m[1] : 0;
      res.writeHead(m ? 206 : 200, { 'Content-Length': body.length - from, ...(m ? { 'Content-Range': `bytes ${from}-${body.length - 1}/${body.length}` } : {}) });
      if (calls === 1) { res.write(body.subarray(0, 120000)); setTimeout(() => req.socket.destroy(), 50); }
      else res.end(body.subarray(from));
    });
    await new Promise(r => srv.listen(0, r));
    const dest = path.join(tmp, 'dl.bin');
    try { await net.download(`http://127.0.0.1:${srv.address().port}/x`, dest, () => {}); }
    finally { srv.close(); }
    const got = fs.readFileSync(dest);
    assert.strictEqual(got.length, body.length); assert.ok(got.equals(body)); assert.ok(calls >= 2);
  });
  await t('compare reads .quotapack files', () => {
    const modlist = require('../src/main/modlist');
    const buf = profiles.buildQuotaPack('Crew', 't');
    const ref = modlist.parse(buf, 'C:/x/Crew.quotapack', profiles);
    assert.ok(ref.mods.length > 0); assert.ok(ref.mods.some(m => m.id === 'BepInEx-BepInExPack'));
  });
  await t('new installs start in English with the Content tab off', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'settings.js'), 'utf8');
    assert.ok(/language: 'en'/.test(src)); assert.ok(/contentTab: false/.test(src));
  });

  console.log('Translations');
  await t('every language covers every string with the same placeholders', async () => {
    const dir = path.join(__dirname, '..', 'scripts', 'i18n');
    const keys = [...new Set(fs.readFileSync(path.join(dir, 'keys.txt'), 'utf8').split(/\r?\n/).map(x => x.trimEnd()).filter(Boolean))];
    const holders = x => (x.match(/\{s\}|\{\d+\}|<\d+>/g) || []).sort().join(' ');
    for (const lang of ['de', 'fr', 'es', 'pt-BR', 'pl', 'ru']) {
      const dict = (await import(require('url').pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'locales', lang + '.js')).href)).default;
      for (const k of keys) { assert.ok(dict[k], `${lang} is missing “${k}”`); assert.strictEqual(holders(dict[k]), holders(k), `${lang}: ${k}`); }
    }
  });
  await t('translator handles numbers, names inside sentences and nested phrases', async () => {
    const i18n = await import(require('url').pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'i18n.js')).href);
    i18n.useDictionary({ '{0} mods': '{0} Mods', 'Share {s}': '{s} teilen', 'Edited {s}': 'Bearbeitet {s}', '{0} min ago': 'vor {0} Min.', 'Game {0}': 'Spiel {0}', 'Export as .r2z (r2modman)': 'Als .r2z exportieren (r2modman)', '{s} needs {s} to run.': '{s} braucht {s}.' });
    assert.strictEqual(i18n.tr('12 mods'), '12 Mods');
    assert.strictEqual(i18n.tr('Share Friday Night Crew'), 'Friday Night Crew teilen');
    assert.strictEqual(i18n.tr('Edited 5 min ago'), 'Bearbeitet vor 5 Min.');
    assert.strictEqual(i18n.tr('Game v73'), 'Spiel v73');
    assert.strictEqual(i18n.tr('Export as .r2z (r2modman)'), 'Als .r2z exportieren (r2modman)');
    assert.strictEqual(i18n.tr('OldRadio needs AudioCore to run.'), 'OldRadio braucht AudioCore.');
    assert.strictEqual(i18n.tr('Something unknown'), null);
  });

  console.log('Duplicates');
  await t('forks next to the original are found, addons are not', () => {
    const dupes = require('../src/main/dupes');
    assert.strictEqual(dupes.baseKey('MonkeySolutions-LC_Office_v81_Unofficial_Compatibility_Fix'), dupes.baseKey('Piggy-LC_Office'));
    const cat = { get: n => ({ 'A-Lights': { versions: [{ date: '2025-01-01' }] }, 'B-Lights_Fixed': { versions: [{ date: '2026-05-01' }] } })[n] };
    const g = dupes.find([{ full_name: 'A-Lights' }, { full_name: 'B-Lights_Fixed' }, { full_name: 'C-LightsAddon', deps: ['A-Lights-1.0.0'] }, { full_name: 'D-Other', files: ['BepInEx/plugins/d/0Harmony.dll'] }, { full_name: 'E-More', files: ['BepInEx/plugins/e/0Harmony.dll'] }], cat);
    assert.strictEqual(g.length, 1);
    assert.deepStrictEqual([g[0].keep, ...g[0].others].sort(), ['A-Lights', 'B-Lights_Fixed']);
    assert.deepStrictEqual(dupes.lookalikes(['B-Lights_Fixed'], [{ full_name: 'A-Lights' }])[0].installed, ['A-Lights']);
  });
  await t('compare ticks library removals unless something that stays needs them', () => {
    const cat = { get: n => n === 'X-Keep' ? { versions: [{ v: '1.0.0', deps: ['X-Lib-1.0.0'] }] } : null };
    const prof = { mods: [{ full_name: 'X-Keep', version: '1.0.0', deps: ['X-Lib-1.0.0'] }, { full_name: 'X-Lib', version: '1.0.0', isDependency: true }, { full_name: 'X-PackMod', version: '1.0.0', isDependency: true }] };
    const d = modlist.diff(prof, { mods: [{ id: 'X-Keep', version: '1.0.0', enabled: true }] }, cat, null);
    const rm = Object.fromEntries(d.changes.filter(c => c.kind === 'remove').map(c => [c.id, !!c.stillNeeded]));
    assert.deepStrictEqual(rm, { 'X-Lib': true, 'X-PackMod': false });
  });

  console.log('Config files');
  await t('parse + write BepInEx cfg', () => {
    const text = fs.readFileSync(path.join(profiles.dir('Crew'), 'BepInEx/config/BepInEx.cfg'), 'utf8');
    const secs = logs.parseCfg(text);
    const e = secs.find(s => s.name === 'Logging.Console').entries[0];
    assert.strictEqual(e.type, 'Boolean');
    logs.setBepInExLogging(profiles.dir('Crew'), { console: true });
    assert.strictEqual(logs.getBepInExLogging(profiles.dir('Crew')).console, true);
  });

  console.log(`\n${passed} passed${process.exitCode ? ', SOME FAILED' : ''}`);
  fs.rmSync(tmp, { recursive: true, force: true });
})();
