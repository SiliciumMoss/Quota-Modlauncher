// Drives the app in demo mode and captures screenshots of every view.
// Usage: QUOTA_DEMO=1 QUOTA_USERDATA=/tmp/q electron scripts/screenshots.js <outdir>
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const out = path.resolve(process.argv[process.argv.length - 1]);
fs.mkdirSync(out, { recursive: true });
// pre-seed settings so first-run dialog doesn't show
const ud = process.env.QUOTA_USERDATA;
fs.mkdirSync(ud, { recursive: true });
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ firstRun: false, nexusApiKey: 'demo-key', activeProfile: 'Friday Night Crew' }));
// a fake r2modman install with two modpacks, for the setup screenshots
process.env.QUOTA_R2_DIR = path.join(ud, 'r2modman-profiles');
for (const [pn, mods] of [['Weekend Lobby', [['BepInEx-BepInExPack', '5.4.2100'], ['Sparrow-BiggerCrew', '3.1.0'], ['Quartermaster-ShipLoot', '1.1.0'], ['Thumper-HUDRework', '1.6.2']]], ['Solo Scrap Runs', [['BepInEx-BepInExPack', '5.4.2100'], ['Quartermaster-ShipLoot', '1.1.0']]]]) {
  const d = path.join(process.env.QUOTA_R2_DIR, pn); fs.mkdirSync(path.join(d, 'BepInEx', 'config'), { recursive: true });
  fs.writeFileSync(path.join(d, 'mods.yml'), mods.map(([n, v]) => { const [a, b, c] = v.split('.'); return `- manifestVersion: 1\n  name: ${n}\n  enabled: true\n  versionNumber:\n    major: ${a}\n    minor: ${b}\n    patch: ${c}\n`; }).join(''));
}
const ONLY = process.env.QUOTA_SHOTS || '';

app.setName('Quota'); app.setVersion(require('../package.json').version);
require('../src/main/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));

let handled = false;
app.on('browser-window-created', (_e, win) => {
  if (handled) return; handled = true;
  win.once('ready-to-show', async () => {
    win.setSize(1440, 900);
    const js = code => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
    const shot = async name => { await wait(700); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(out, name + '.png'), img.toPNG()); console.log('shot', name); };
    const close = () => js(`document.querySelectorAll('.modal-bg,.menu').forEach(m => m.remove())`);
    async function newShots() {
      const P = global.__quotaProfiles;
      const go = v => js(`window.__quota.go('${v}')`);
      const theme = t => js(`window.__quota.setSetting({theme:'${t}'})`);
      await wait(2500); await theme('dark'); await close();
      await js(`await window.quota.call('mods:setMeta','Sparrow-BiggerCrew',{note:'3.1.0 kicks late joiners. Keep 3.0.2 until it is fixed.',pinned:true}); await window.quota.call('mods:setMeta','Moonbase-ExtraMoons',{note:'Host sets the moon rotation in the config'})`);
      await go('installed'); await wait(700); await shot('60-installed-who-needs-dark');
      await js(`document.querySelector('[data-sf=everyone]').click()`); await wait(400); await shot('61-installed-everyone-dark');
      await js(`document.querySelector('[data-sf=everyone]').click()`);
      await js(`window.__quota.openDetail('Sparrow-BiggerCrew')`); await wait(700); await shot('62-mod-detail-note-pin-dark');
      await js(`window.__quota.S.compareRef = await window.quota.call('modlist:fromProfile','v50 Speedrun'); window.__quota.go('compare')`); await wait(900); await shot('63-compare-crew-dark');
      await js(`document.querySelector('.cmp-apply')?.remove()`);
      // follow a crew's modpack
      await go('profiles'); await wait(400);
      js(`window.__quota.followDialog('https://thunderstore.io/c/lethal-company/p/Shipmates/Moon_Crawl_Crew/')`); await wait(500); await shot('64-follow-link-dark');
      await js(`document.querySelector('.modal-bg .btn.primary').click()`); await wait(1500); await shot('65-follow-preview-dark');
      await js(`document.querySelector('.modal-bg .btn.primary').click()`); await wait(4000); await close();
      { const p = P.read('Moon Crawl Crew'); p.follow.version = '1.3.0'; P.write(p); P.uninstall('Moon Crawl Crew', 'Jester-LateJoin', {}); P.uninstall('Moon Crawl Crew', 'Thumper-HUDRework', {});
        fs.writeFileSync(path.join(P.dir('Moon Crawl Crew'), 'BepInEx', 'config', 'Sparrow.BiggerCrew.cfg'), '[General]\nMaxPlayers = 8\n'); }
      await js(`await window.quota.call('follow:check','Moon Crawl Crew',{force:true}); await window.quota.call('profiles:select','Friday Night Crew'); await window.__quota.refreshProfile()`);
      await go('profiles'); await wait(800); await shot('66-modpacks-follow-update-dark');
      js(`window.__quota.followReview('Moon Crawl Crew')`); await wait(1500); await shot('67-follow-review-dark'); await close();
      // publish
      js(`window.__quota.publishDialog('Friday Night Crew')`); await wait(1200); await shot('68-publish-dark'); await close();
      // report and backup
      js(`window.__quota.reportDialog()`); await wait(900); await js(`document.querySelector('#rp-what').value='The game freezes when we land on Cinder with the whole crew.'`); await shot('69-report-dark'); await close();
      { const bk = require('../src/main/backup'); fs.writeFileSync(path.join(ud, 'old-pc.quotabackup'), bk.create({ profiles: P, settings: { theme: 'dark', accent: '#f2c12e', activeProfile: 'Friday Night Crew' }, customDir: path.join(ud, 'custom-mods'), presetsDir: path.join(ud, 'config-presets'), appVersion: '1.3.0' })); }
      js(`window.__quota.restoreDialog(${JSON.stringify(path.join(ud, 'old-pc.quotabackup'))})`); await wait(1200); await shot('70-restore-backup-dark'); await close();
      await go('settings'); await wait(500); await js(`document.querySelector('.body').scrollTop = 2000`); await wait(300); await shot('71-settings-backup-help-dark');
      // setup
      await js(`window.__quota.setupWizard({first:true})`); await wait(900); await shot('72-setup-language-dark');
      for (const [i, n] of [[1, '73-setup-game'], [2, '74-setup-look'], [3, '75-setup-storage'], [4, '76-setup-comfort'], [5, '77-setup-modpacks'], [6, '78-setup-done']]) {
        await js(`window.__setup.step=${i}; ${i === 6 ? "window.__setup.r2pick.add(0);" : ''} await window.__setup.render(); ${i === 5 ? "document.querySelector('[data-r2=\"0\"]').click()" : ''}`); await wait(800); await shot(n + '-dark');
      }
      await js(`window.__setup.step=2; await window.__setup.render()`); await theme('light'); await wait(500); await shot('79-setup-look-light'); await theme('dark');
      if (ONLY === 'new') {
        await js(`window.__setup.step=0; await window.__setup.render()`); await wait(300);
        await js(`document.querySelector('[data-lang="de"]').click()`); await wait(1200); await shot('91-setup-switched-to-german');
        await js(`document.querySelector('[data-lang="en"]').click()`); await wait(1000); await shot('92-setup-back-to-english');
        await js(`document.querySelector('#setup')?.remove(); window.__quota.go('installed')`);
        await js(`window.__quota.progress ? 0 : 0`);
      }
      await js(`document.querySelector('#setup')?.remove()`);
      if (process.env.QUOTA_I18N_COLLECT === '1') { const keys = await js(`return [...(window.__i18nKeys||[])]`); fs.writeFileSync(path.join(out, '..', 'i18n-keys.json'), JSON.stringify(keys, null, 1)); console.log('i18n keys', keys.length); }
    }
    async function germanShots() {
      const go = v => js(`window.__quota.go('${v}')`);
      await js(`await window.__quota.setSetting({theme:'dark', language:'de'}); await window.quota.call('mods:setMeta','Sparrow-BiggerCrew',{note:'3.1.0 wirft Nachzügler raus. Bis zum Fix auf 3.0.2 bleiben.',pinned:true})`);
      await js(`location.reload()`); await wait(3500); await close();
      await go('installed'); await wait(800); await shot('80-de-installed-dark');
      await js(`window.__quota.openDetail('Sparrow-BiggerCrew')`); await wait(800); await shot('81-de-mod-detail-dark');
      await go('profiles'); await wait(700); await shot('82-de-modpacks-dark');
      await js(`window.__quota.S.compareRef = await window.quota.call('modlist:fromProfile','v50 Speedrun'); window.__quota.go('compare')`); await wait(900); await shot('83-de-compare-dark');
      await js(`document.querySelector('.cmp-apply')?.remove()`);
      await go('troubleshoot'); await wait(900); await shot('84-de-troubleshoot-dark');
      await go('settings'); await wait(600); await shot('85-de-settings-dark');
      await js(`window.__quota.setupWizard({first:true})`); await wait(900); await shot('86-de-setup-dark');
      await js(`window.__setup.step=5; await window.__setup.render()`); await wait(800); await shot('87-de-setup-modpacks-dark');
      await js(`document.querySelector('#setup')?.remove()`);
      js(`window.__quota.reportDialog()`); await wait(900); await shot('88-de-report-dark'); await close();
      for (const [l, n] of [['ru', '89-ru-installed-dark'], ['fr', '90-fr-modpacks-dark']]) {
        await js(`await window.__quota.setSetting({language:'${l}'})`); await js(`location.reload()`); await wait(3500); await close();
        await go(l === 'ru' ? 'installed' : 'profiles'); await wait(800); await shot(n);
      }
      await js(`await window.__quota.setSetting({language:'auto'})`);
    }
    try {
      await wait(1500);
      // Build a realistic profile
      await js(`
        const api=(c,...a)=>window.quota.call(c,...a);
        await api('catalog:load');
        await api('profiles:create','Friday Night Crew','v73').catch(()=>{});
        await api('profiles:select','Friday Night Crew');
        await api('mods:install',[{full_name:'BepInEx-BepInExPack'},{full_name:'Moonbase-ExtraMoons'},{full_name:'Sparrow-BiggerCrew',version:'3.0.2'},
          {full_name:'Dustbowl-TerminalPlus'},{full_name:'Lumen-QuickTerminal'},{full_name:'Quartermaster-ShipLoot'},{full_name:'NightShift-MoreScrapTypes',version:'1.8.0'},
          {full_name:'Thumper-HUDRework'},{full_name:'Baboon-EmoteWheel'},{full_name:'Antenna-OldRadio'},{full_name:'Coilhead-FlashlightFix'},{full_name:'Hoarder-ItemQuickSwitch'},{full_name:'Hollowtide-FaunaPack'},{full_name:'Bracken-SuitPack'},{full_name:'Nutcracker-ShipDecorPlus'}]);
        await api('mods:toggle','Coilhead-FlashlightFix',false);
        await api('profiles:update','Friday Night Crew',{notes:'Thursday & Friday sessions. Everyone needs this exact pack.'});
        await api('profiles:create','v50 Speedrun','v50').catch(()=>{});
        await api('profiles:update','v50 Speedrun',{versionLock:true});
        await api('profiles:select','v50 Speedrun');
        await api('mods:install',[{full_name:'BepInEx-BepInExPack'},{full_name:'Moonbase-ExtraMoons'}]);
        await api('profiles:create','Vanilla+','v73').catch(()=>{});
        await api('profiles:select','Friday Night Crew');
      `);
      // demo covers (original artwork generated for the demo)
      for (const [pn, f] of [['Friday Night Crew', 'friday.jpg'], ['v50 Speedrun', 'speedrun.jpg']]) fs.copyFileSync(path.join(__dirname, 'demo-covers', f), path.join(ud, 'profiles', pn, 'cover.jpg'));
      // a custom mod (edited ExtraMoons) + a modpack waiting for another custom mod
      { const P = global.__quotaProfiles, C = P.custom, AdmZip = require('adm-zip');
        const crew = P.read('Friday Night Crew'); const mod = crew.mods.find(m => m.full_name === 'Dustbowl-TerminalPlus');
        const kit = new AdmZip(C.buildEditKit({ mod, profileDir: P.dir('Friday Night Crew'), archivePath: path.join(ud, 'downloads', `Dustbowl-TerminalPlus-${mod.version}.zip`), gameVersion: 'v73', catalogPkg: null }));
        kit.updateFile('package/manifest.json', Buffer.from(JSON.stringify({ name: 'TerminalPlus', version_number: '4.0.2', description: 'Fixes the macro null-reference when QuickTerminal is installed' })));
        const kp = path.join(ud, 'kit.zip'); kit.writeZip(kp);
        const ins = C.inspect(kp);
        const saved = C.add(ins.pkg, { ...ins.meta, author: 'NightCrew', name: 'TerminalPlus_Fixed' });
        await P.installCustom('Friday Night Crew', [saved.id], { replaceOriginal: true });
        const dll = path.join(ud, 'LobbyTimer.dll'); fs.writeFileSync(dll, 'x');
        const ins2 = C.inspect(dll); C.add(ins2.pkg, { ...ins2.meta, author: 'NightCrew', version: '0.3.0', description: 'Shows how long the lobby has been open.' });
        const v = P.read('v50 Speedrun'); v.pendingCustom = [{ id: 'Kettle-SpeedrunSplits', version: '2.1.0', hash: 'f3a9c1d27b8e', enabled: true }]; P.write(v);
      }
      // fake a game session log
      const pdir = path.join(ud, 'profiles', 'Friday Night Crew', 'BepInEx');
      fs.writeFileSync(path.join(pdir, 'LogOutput.log'), DEMO_LOG);
      await js(`location.reload()`);
      if (ONLY === 'new') { await newShots(); return app.exit(0); }
      if (ONLY === 'de') { await germanShots(); return app.exit(0); }
      if (ONLY === 'dup') {
        await wait(2500); await js(`document.querySelectorAll('.modal-bg,#setup').forEach(m => m.remove())`);
        const out = await js(`const q = window.quota;
          const plan = await q.call('mods:plan', [{ full_name: 'Dustbowl-TerminalPlus' }]);
          await q.call('mods:install', [{ full_name: 'Dustbowl-TerminalPlus' }]);
          const r = await q.call('compat:check');
          return { look: plan.lookalikes, dup: r.issues.filter(i => i.kind === 'duplicate') };`);
        console.log('DUP', JSON.stringify(out, null, 1));
        await js(`window.__quota.go ? window.__quota.go('compat') : document.querySelector('[data-view=compat]').click()`); await wait(2500);
        await shot('dup-health'); return app.exit(0);
      }
      if (ONLY === 'cmp') {
        await wait(2500); await js(`document.querySelectorAll('.modal-bg,#setup').forEach(m => m.remove())`);
        const out = await js(`const q = window.quota;
          const before = (await q.call('profiles:active')).mods.map(m => m.full_name);
          const ref = await q.call('modlist:fromProfile', 'v50 Speedrun');
          const d = await q.call('modlist:diff', ref);
          const rem = d.changes.filter(c => c.kind === 'remove');
          const r = await q.call('modlist:apply', d.changes);
          const after = (await q.call('profiles:active')).mods.map(m => m.full_name);
          return { ref: ref.mods.map(m => m.id), removeAsked: rem.map(c => c.id + (c.library ? ' (lib)' : '')), stillThere: rem.filter(c => after.includes(c.id)).map(c => c.id), r, after };`);
        console.log('CMP', JSON.stringify(out, null, 1)); return app.exit(0);
      }
      if (ONLY === 'themes') {
        await wait(2500); await js(`document.querySelectorAll('.modal-bg,#setup').forEach(m => m.remove())`);
        for (const t of ['company', 'dim', 'mint']) { await js(`await window.__quota.setSetting({theme:'${t}'}); window.__quota.go('installed')`); await wait(900); await shot('93-theme-' + t); }
        await js(`await window.__quota.setSetting({theme:'mint'}); window.__quota.go('settings')`); await wait(700); await shot('96-theme-picker-mint');
        return app.exit(0);
      }
      if (ONLY === 'real') {
        await wait(2500); await js(`document.querySelectorAll('.modal-bg,#setup').forEach(m => m.remove())`);
        await js(`const v = await import('./viewer.js'); const box = document.createElement('div'); box.style.cssText='position:fixed;inset:0;z-index:9999;background:#14161a;display:flex;flex-wrap:wrap;align-items:flex-start;gap:12px;padding:24px';
          for (const src of [{ url: './_t/player.glb', texture: './_t/suit.png', standUp: true }, './_t/item-egg.glb', './_t/item-bell.glb']) { const u = await v.thumbnail(src, { kind: 'item', size: 300 }); const im = document.createElement('img'); im.src = u || ''; im.style.cssText='width:300px;height:300px;background:#22252b'; box.appendChild(im); }
          document.body.appendChild(box);`);
        await wait(800); await shot('real'); return app.exit(0);
      }
      if (ONLY === 'planet') {
        await wait(2500); await js(`document.querySelectorAll('.modal-bg').forEach(m => m.remove())`);
        await js(`const v = await import('./viewer.js'); const box = document.createElement('div'); box.style.cssText='position:fixed;inset:0;z-index:9999;background:#14161a;display:flex;flex-wrap:wrap;align-items:flex-start;align-content:flex-start;gap:12px;padding:24px';
          for (const n of ['41 Experimentation','85 Rend','7 Dine','8 Titan','20 Adamance','56 Vow','61 March','68 Artifice']) { const u = await v.thumbnail({ planet: n }, { kind: 'moon', size: 240 }); const im = document.createElement('img'); im.src = u; im.style.width='240px'; box.appendChild(im); }
          document.body.appendChild(box);`);
        await wait(800); await shot('planets'); return app.exit(0);
      }
      await wait(700); await shot('00-startup-dark');
      await wait(1800);
      const theme = t => js(`window.__quota.setSetting({theme:'${t}'})`);
      const go = v => js(`window.__quota.go('${v}')`);
      await theme('dark');
      await go('installed'); await wait(600); await shot('01-installed-dark');
      await js(`window.__quota.openDetail('Sparrow-BiggerCrew')`); await shot('02-mod-detail-dark');
      await go('online'); await wait(900); await shot('03-browse-dark');
      await js(`window.__quota.openDetail('Moonbase-ExtraMoons')`); await wait(300); await shot('04-browse-detail-dark');
      await js(`window.__quota.installFlow([{full_name:'Bracken-SuitPack'},{full_name:'Jester-LateJoin'}])`); await shot('05-install-plan-dark');
      await js(`document.querySelector('.modal-bg').remove()`);
      await go('profiles'); await wait(500); await shot('06-modpacks-dark');
      await js(`window.__quota.shareDialog('Friday Night Crew', async (n, f) => f())`); await wait(300); await shot('06b-share-options-dark');
      await js(`document.querySelector('.modal-bg').remove()`);
      await js(`document.querySelector('[data-pm="Friday Night Crew"]').click()`); await shot('07-modpack-menu-dark');
      await js(`document.querySelector('.menu')?.remove()`);
      await go('compat'); await wait(900); await shot('08-health-check-dark');
      await go('logs'); await wait(1500); await shot('09-logs-dark');
      await theme('light');
      await go('installed'); await wait(600); await shot('10-installed-light');
      await go('online'); await wait(900); await shot('11-browse-light');
      await js(`window.__quota.openDetail('Moonbase-ExtraMoons')`); await wait(300); await shot('12-browse-detail-light');
      await go('nexus'); await wait(800); await shot('13-nexus-light');
      await go('config'); await wait(400);
      await js(`[...document.querySelectorAll('.filelist [data-f]')].find(d=>d.dataset.f.includes('ExtraMoons')).click()`); await wait(300);
      await js(`const i=document.querySelector('.entry input[type=text]'); i.value='2.5'; i.dispatchEvent(new Event('input'))`);
      await shot('14-config-light');
      await go('profiles'); await wait(300);
      await js(`document.querySelector('[data-share="Friday Night Crew"]').click()`); await wait(600); await shot('15-share-code-light');
      await js(`document.querySelector('.modal-bg').remove()`);
      await go('settings'); await wait(300); await shot('16-settings-light');
      await js(`document.querySelector('.body').scrollTop=560`); await shot('17-settings-storage-light');
      await theme('dark');
      await go('installed'); await wait(500);
      await js(`document.querySelector('#profile-switch').click()`); await wait(300); await shot('18-profile-switcher-dark');
      await js(`document.querySelector('.menu')?.remove()`);
      // custom mods
      await go('custom'); await wait(600); await shot('26-custom-mods-dark');
      await theme('light'); await wait(300); await shot('27-custom-mods-light'); await theme('dark');
      await go('installed'); await wait(400);
      await js(`const r=document.querySelector('[data-full="NightCrew-TerminalPlus_Fixed"]'); r.scrollIntoView({block:'center'}); r.classList.add('selected'); document.querySelector('[data-menu="NightCrew-TerminalPlus_Fixed"]').click()`); await wait(300); await shot('28-installed-custom-menu-dark');
      await js(`document.querySelector('.menu')?.remove()`);
      // first-run tour
      await go('installed'); await wait(300);
      await js(`window.__quota.startTour(0)`); await wait(400); await shot('40-tour-welcome-dark');
      await js(`window.__quota.startTour(2)`); await wait(500); await shot('41-tour-browse-dark');
      await js(`window.__quota.startTour(6)`); await wait(500); await shot('42-tour-play-dark');
      await js(`document.querySelector('#tour')?.remove()`);
      // settings: sounds & deck
      await go('settings'); await wait(400); await shot('43-settings-sounds-dark');
      await js(`document.querySelector('.body').scrollTop = 1500`); await wait(200); await shot('44-settings-deck-updates-dark');
      // content tab
      await go('content'); await wait(500); await shot('51-content-off-dark');
      await js(`await window.quota.call('content:enable'); await window.__quota.refreshProfile(); window.__quota.go('content')`); await wait(4500); await shot('50-content-bestiary-dark');
      await js(`window.__quota.contentDetail('creatures','creature-scrap-golem')`); await wait(2500); await shot('52-content-creature-dark');
      await js(`window.__quota.S.content.detail=null; window.__quota.S.content.tab='moons'; window.__quota.go('content')`); await wait(4000); await shot('53-content-moons-dark');
      await js(`window.__quota.contentDetail('moons','moon-cinder')`); await wait(2500); await shot('54-content-moon-dark');
      await theme('light');
      await js(`window.__quota.S.content.detail=null; window.__quota.S.content.tab='items'; window.__quota.go('content')`); await wait(4000); await shot('55-content-items-light');
      await js(`window.__quota.contentDetail('items','item-field-radio')`); await wait(2500); await shot('56-content-item-light');
      await js(`window.__quota.S.content.detail=null; window.__quota.S.content.tab='cosmetics'; window.__quota.go('content')`); await wait(3500); await shot('57-content-cosmetics-light');
      await theme('dark');
      await js(`window.__quota.S.content.detail=null; window.__quota.S.content.tab='creatures'`);
      // themes & highlight colors
      for (const [th, ac, n] of [['midnight', '#4aa8ff', '45-theme-midnight-blue'], ['rust', '#ff7a2f', '46-theme-rust-orange'], ['facility', '#5ed16a', '47-theme-facility-green'], ['paper', '#ef4b4b', '48-theme-paper-red']]) {
        await js(`await window.__quota.setSetting({theme:'${th}', accent:'${ac}'})`); await go('installed'); await wait(400); await shot(n);
      }
      await js(`await window.__quota.setSetting({theme:'dark', accent:'#9b7bff'})`); await go('settings'); await wait(400); await shot('49-settings-themes-violet');
      await js(`await window.__quota.setSetting({theme:'dark', accent:'#f2c12e'})`);
      // history: a couple of real snapshots
      await js(`await window.quota.call('snap:create','Before the weekend session')`);
      await js(`await window.quota.call('mods:install',[{full_name:'Bracken-SuitPack'}])`);
      await js(`await window.quota.call('mods:uninstall','Antenna-OldRadio',{})`);
      await go('history'); await wait(500); await shot('29-history-dark');
      await js(`window.__quota.snapshotDiff((await window.quota.call('snap:list'))[2].id)`); await wait(400); await shot('30-snapshot-diff-dark');
      await js(`document.querySelector('.modal-bg')?.remove()`);
      // what's new before updating
      await go('installed'); await wait(300);
      await js(`window.__quota.whatsNewDialog(window.__quota.S.profile.mods.filter(m=>m.update).map(m=>({full_name:m.full_name,from:m.version,to:m.update})))`); await wait(800); await shot('31-whats-new-dark');
      await js(`document.querySelector('.modal-bg')?.remove()`);
      // troubleshoot
      fs.writeFileSync(path.join(pdir, 'LogOutput.log'), DEMO_LOG + TROUBLE_LOG);
      await go('troubleshoot'); await wait(900); await shot('32-troubleshoot-dark');
      await theme('light'); await wait(300); await shot('33-troubleshoot-light'); await theme('dark');
      await js(`window.__quota.S.tsTab='bisect'; window.__quota.go('troubleshoot')`); await wait(600); await shot('34-bisect-start-dark');
      await js(`await window.quota.call('bisect:start', null); await window.__quota.refreshProfile(); window.__quota.go('troubleshoot')`); await wait(700); await shot('35-bisect-round-dark');
      await js(`await window.quota.call('bisect:answer', true); await window.quota.call('bisect:answer', false); await window.quota.call('bisect:answer', true); await window.quota.call('bisect:answer', true); await window.__quota.refreshProfile(); window.__quota.go('troubleshoot')`); await wait(700); await shot('36-bisect-found-dark');
      await js(`await window.quota.call('bisect:clear')`);
      // config tools
      await go('config'); await wait(200);
      await js(`window.__quota.S.cfgMode='changed'; window.__quota.go('config')`); await wait(600); await shot('37-config-changed-dark');
      await js(`window.__quota.S.cfgMode='compare'; window.__quota.S.cfgCompare='Friday Night Crew (2)'; window.__quota.go('config')`); await wait(800);
      await js(`window.__quota.S.cfgMode='edit'`);
      await js(`window.__quota.presetsDialog()`); await wait(300); await shot('38-presets-dark');
      await js(`document.querySelector('.modal-bg')?.remove()`);
      // cleanup
      fs.writeFileSync(path.join(ud, 'downloads', 'Retired-OldMoonPack-2.0.0.zip'), Buffer.alloc(3_400_000));
      fs.writeFileSync(path.join(ud, 'downloads', 'Retired-RadioFix-0.9.0.zip'), Buffer.alloc(820_000));
      fs.writeFileSync(path.join(ud, 'downloads', 'Sparrow-BiggerCrew-3.1.0.zip.part'), Buffer.alloc(1_200_000));
      await js(`window.__quota.cleanupDialog()`); await wait(700); await shot('39-cleanup-dark');
      await js(`document.querySelector('.modal-bg')?.remove()`);
      // compare
      await js(`window.__quota.S.compareRef = await window.quota.call('modlist:fromProfile','v50 Speedrun'); window.__quota.go('compare')`); await wait(900); await shot('19-compare-dark');
      await theme('light'); await wait(300); await shot('20-compare-light'); await theme('dark');
      await js(`window.__quota.exportModlistDialog('Friday Night Crew')`); await wait(300); await shot('21-export-modlist-dark');
      await js(`document.querySelector('.modal-bg').remove()`);
      // launch → console
      await js(`window.__quota.S.settings.logPanelOnLaunch=false`);
      await go('installed'); await wait(400);
      fs.writeFileSync(path.join(pdir, 'LogOutput.log'), '');
      await js(`window.quota.call('game:launch', {})`); await wait(600);
      fs.appendFileSync(path.join(pdir, 'LogOutput.log'), DEMO_LOG); await wait(1500);
      await js(`document.querySelector('#btn-launch').classList.add('running'); document.querySelector('.launch-label').textContent='Game running'`);
      await shot('22-console-docked-dark');
      await theme('light'); await wait(300); await shot('23-console-docked-light'); await theme('dark');
      // import preview of a .quotapack (built by the same code the Save button uses)
      await js(`window.__quotaBuild = true`);
      fs.writeFileSync(path.join(ud, 'Friday Night Crew.quotapack'), global.__quotaProfiles.buildQuotaPack('Friday Night Crew', '1.0.0'));
      await js(`document.querySelector('#console-dock').classList.add('hidden')`);
      await js(`window.__quota.importPreview(await window.quota.call('pack:previewPath', ${JSON.stringify(path.join(ud, 'Friday Night Crew.quotapack'))}))`).catch(()=>{});
      await wait(800); await shot('25-import-quotapack-dark');
      await js(`document.querySelector('.modal-bg')?.remove()`);
      await js(`window.quota.call('console:popout')`); await wait(2200);
      const pop = BrowserWindow.getAllWindows().find(w => w !== win);
      if (pop) { pop.setSize(1100, 620); fs.appendFileSync(path.join(pdir, 'LogOutput.log'), '[Info   :  ExtraMoons] Landing sequence complete on Cinder\n[Warning:WeatherTweaks] Eclipsed + Flooded combo is experimental\n'); await wait(1500); const im = await pop.webContents.capturePage(); fs.writeFileSync(path.join(out, '24-console-popout.png'), im.toPNG()); console.log('shot 24-console-popout'); }
      await newShots();
    } catch (e) { console.error('SCREENSHOT ERROR', e.stack || e); }
    app.exit(0);
  });
});

const TROUBLE_LOG = `[Error  : Unity Log] NullReferenceException: Object reference not set to an instance of an object
Stack trace:
  at BiggerCrew.Patches.LobbySizePatch.Postfix (StartOfRound __instance) [0x0003a]
  at (wrapper dynamic-method) StartOfRound.DMD<StartOfRound::OnClientConnect>(StartOfRound,ulong)
[Error  : Unity Log] NullReferenceException: Object reference not set to an instance of an object
Stack trace:
  at BiggerCrew.Patches.LobbySizePatch.Postfix (StartOfRound __instance) [0x0003a]
[Error  :  HarmonyX] Failed to patch void HUDManager::Update(): System.MissingMethodException: Method not found: void HUDManager.UpdateHealthUI(int,bool)
  at HUDRework.Patches.HealthPatch.Prefix ()
[Error  : Unity Log] [Netcode] NetworkObject (NetworkObjectId: 412) is not spawned; ClientRpc dropped
  at EmoteWheel.Network.EmoteSync.PlayEmoteClientRpc (System.Int32 id)
`;
const DEMO_LOG = `[Message:   BepInEx] BepInEx 5.4.21.0 - Lethal Company (12/3/2026 8:41:07 PM)
[Info   :   BepInEx] Running under Unity v2022.3.9.2830172
[Info   :   BepInEx] CLR runtime version: 4.0.30319.42000
[Message:   BepInEx] Preloader started
[Info   :   BepInEx] Loaded 1 patcher method from [BepInEx.Preloader 5.4.21.0]
[Message:   BepInEx] Preloader finished
[Message:   BepInEx] Chainloader ready
[Message:   BepInEx] Chainloader started
[Info   :   BepInEx] 10 plugins to load
[Info   :   BepInEx] Loading [ShipAPI 2.3.0]
[Info   :   ShipAPI] Registered 0 items, 12 moons, 3 enemies
[Info   :   BepInEx] Loading [NetSync 1.4.2]
[Info   :   BepInEx] Loading [ExtraMoons 5.2.0]
[Info   :  ExtraMoons] Injecting 12 moon definitions into terminal catalogue
[Info   :   BepInEx] Loading [BiggerCrew 3.0.2]
[Message:BiggerCrew] Max players set to 16
[Info   :   BepInEx] Loading [TerminalPlus 4.0.1]
[Warning:TerminalPlus] QuickTerminal detected — command aliases may collide
[Info   :   BepInEx] Loading [QuickTerminal 1.2.0]
[Error  :   BepInEx] Could not load [OldRadio 1.0.0] because it has missing dependencies: com.antenna.audiocore
[Info   :   BepInEx] Loading [HUDRework 1.6.2]
[Debug  :  HUDRework] Built 14 HUD elements in 38ms
[Info   :   BepInEx] Loading [EmoteWheel 2.1.0]
[Message:   BepInEx] Chainloader startup complete
[Info   : Unity Log] Lobby created: 8f2c1a
[Warning: Unity Log] The referenced script (Unknown) on this Behaviour is missing!
[Info   :  ExtraMoons] Routing ship to moon 'Cinder'
[Error  : Unity Log] NullReferenceException: Object reference not set to an instance of an object
  at TerminalPlus.Macros.Run (System.String cmd) [0x00012]
[Info   :ShipLoot] Ship scrap total: 1,284
`;
