// "Report a problem": one zip with everything a helper needs to see what went
// wrong, with personal paths replaced and secrets left out.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');

const SECRET_KEYS = /token|apikey|api_key|password|secret/i;
const MAX_LOG = 4 * 1024 * 1024; // keep the newest 4 MB of a log

/** Replace the home folder and account name so the report doesn't reveal who you are. */
function redact(text) {
  let out = String(text);
  const home = os.homedir();
  const user = (() => { try { return os.userInfo().username; } catch { return ''; } })();
  const variants = new Set([home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\')]);
  for (const v of variants) if (v && v.length > 3) out = out.split(v).join('~');
  if (user && user.length > 2) out = out.replace(new RegExp(`([\\\\/])${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([\\\\/])`, 'gi'), '$1<user>$2');
  return out;
}

function tailFile(file) {
  if (!file || !fs.existsSync(file)) return null;
  const st = fs.statSync(file);
  const fd = fs.openSync(file, 'r');
  const len = Math.min(st.size, MAX_LOG);
  const buf = Buffer.alloc(len);
  fs.readSync(fd, buf, 0, len, st.size - len);
  fs.closeSync(fd);
  return { text: (st.size > len ? `[… older lines left out, showing the newest ${Math.round(len / 1048576)} MB …]\n` : '') + buf.toString('utf8'), size: st.size, modified: st.mtimeMs };
}

function cleanSettings(all) {
  const out = {};
  for (const [k, v] of Object.entries(all || {})) {
    if (SECRET_KEYS.test(k)) { out[k] = v ? '(set, not included)' : ''; continue; }
    if (k === 'compatRules' || k === 'resolved') continue;
    out[k] = v;
  }
  return JSON.parse(redact(JSON.stringify(out)));
}

function explainText(analysis) {
  if (!analysis || !analysis.session) return 'No game session found for this modpack yet.\n';
  const s = analysis.session;
  const lines = [
    `Last session: ${new Date(s.modified).toISOString()}`,
    `Plugins loaded: ${s.plugins}, errors: ${s.errors}, warnings: ${s.warnings}`,
    `Finished loading: ${s.finished ? 'yes' : 'no'}${s.crashed ? ', the game crashed' : ''}`, '',
  ];
  for (const g of analysis.groups) {
    lines.push(`[${g.severity.toUpperCase()}] ${g.title}${g.mod ? ` (${g.mod})` : ''} x${g.count}`);
    lines.push('  ' + g.explanation);
    lines.push(...g.sample.split('\n').slice(0, 6).map(l => '    ' + l), '');
  }
  return lines.join('\n');
}

/**
 * ctx: { problem, profile, profileDir, modlistMd, appLog, playerLog, analysis, settings, info, detect }
 * Returns the parts the user can include, each with a short description and size.
 */
function parts(ctx) {
  const bep = path.join(ctx.profileDir, 'BepInEx', 'LogOutput.log');
  const cfgDir = path.join(ctx.profileDir, 'BepInEx', 'config');
  const list = [
    { id: 'summary', label: 'Summary', detail: 'Quota and game versions, your system, and what you wrote', always: true },
    { id: 'explain', label: 'Crash explanation', detail: ctx.analysis && ctx.analysis.groups.length ? `${ctx.analysis.groups.length} problems Quota spotted in the last session` : 'What Quota found in the last session', on: true },
    { id: 'modlist', label: 'Modlist', detail: `${ctx.profile.mods.filter(m => m.source !== 'tool').length} mods and libraries with versions`, on: true },
    { id: 'bepinex', label: 'Game log (BepInEx)', file: bep, on: true },
    { id: 'player', label: 'Unity log (Player.log)', file: ctx.playerLog, on: true },
    { id: 'quota', label: 'Quota’s own log', file: ctx.appLog, on: true },
    { id: 'settings', label: 'Quota settings', detail: 'Tokens and keys are left out', on: true },
    { id: 'configs', label: 'Mod settings (config files)', detail: 'Can be large; only needed if a helper asks', dir: cfgDir, on: false },
  ];
  return list.map(p => {
    if (p.file !== undefined) {
      const ok = p.file && fs.existsSync(p.file);
      return { ...p, available: !!ok, size: ok ? Math.min(fs.statSync(p.file).size, MAX_LOG) : 0, detail: ok ? `Updated ${new Date(fs.statSync(p.file).mtimeMs).toLocaleString()}` : 'Not found yet' };
    }
    if (p.dir) {
      let size = 0, n = 0;
      const walk = d => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const a = path.join(d, e.name); if (e.isDirectory()) walk(a); else { size += fs.statSync(a).size; n++; } } };
      walk(p.dir);
      return { ...p, available: n > 0, size, detail: n ? `${n} files. ${p.detail}` : 'None yet' };
    }
    return { ...p, available: true };
  });
}

function build(ctx, chosen) {
  const want = new Set(['summary', ...(chosen || [])]);
  const zip = new AdmZip();
  const add = (name, text) => zip.addFile(name, Buffer.from(redact(text), 'utf8'));
  const i = ctx.info || {}, d = ctx.detect || {};
  const summary = [
    'Quota problem report',
    '====================', '',
    'What happened:', (ctx.problem || '(nothing written)').trim(), '',
    `Created: ${new Date().toISOString()}`,
    `Quota: ${i.version}${i.demo ? ' (demo mode)' : ''}`,
    `System: ${os.type()} ${os.release()} ${os.arch()}${i.deck ? ', Steam Deck' : ''}`,
    `Game found: ${d.gameFound ? 'yes' : 'no'}${d.installedVersion ? `, version ${d.installedVersion}` : ''}`,
    `Modpack: ${ctx.profile.name}, made for game ${ctx.profile.targetVersion || 'any version'}${ctx.profile.versionLock ? ' (version-locked)' : ''}`,
    `Mods: ${ctx.profile.mods.filter(m => m.source !== 'tool' && !m.isDependency).length} mods, ${ctx.profile.mods.filter(m => m.isDependency).length} libraries, ${ctx.profile.mods.filter(m => m.enabled === false).length} disabled`, '',
    'Included files:', ...[...want].filter(w => w !== 'summary').map(w => '  ' + w), '',
    'Your home folder is shown as ~ in every file.',
  ].join('\n');
  add('README.txt', summary);
  if (want.has('explain')) add('crash-explanation.txt', explainText(ctx.analysis));
  if (want.has('modlist') && ctx.modlistMd) add('modlist.md', ctx.modlistMd);
  const logs = { bepinex: [path.join(ctx.profileDir, 'BepInEx', 'LogOutput.log'), 'logs/BepInEx-LogOutput.log'], player: [ctx.playerLog, 'logs/Player.log'], quota: [ctx.appLog, 'logs/quota.log'] };
  for (const [k, [file, dest]] of Object.entries(logs)) if (want.has(k)) { const t = tailFile(file); if (t) add(dest, t.text); }
  if (want.has('settings')) add('quota-settings.json', JSON.stringify(cleanSettings(ctx.settings), null, 2));
  if (want.has('configs')) {
    const cfgDir = path.join(ctx.profileDir, 'BepInEx', 'config');
    const walk = (dir, rel) => { if (!fs.existsSync(dir)) return; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const a = path.join(dir, e.name), r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(a, r); else if (/\.(cfg|txt|json|ya?ml|ini|xml)$/i.test(e.name)) add(`config/${r}`, fs.readFileSync(a, 'utf8')); } };
    walk(cfgDir, '');
  }
  return zip.toBuffer();
}

module.exports = { parts, build, redact, cleanSettings };
