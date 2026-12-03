// Custom mod library: user-supplied or edited mods that don't come from Thunderstore.
// Stored once per machine and installable into any modpack.
//   <dir>/<id>/meta.json   { id, name, author, version, description, deps, basedOn, hash, added, notes }
//   <dir>/<id>/package.zip (Thunderstore-style archive: manifest.json, plugins/…, config/…)
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');

const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
const clean = s => String(s || '').replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

const EDIT_README = (info) => `# Editing ${info.name} ${info.version}

This kit was exported by Quota so this mod can be fixed or changed, by you or by an AI agent.

## What's in here
- \`package/\` is the mod exactly as it was installed. It's a Thunderstore package: \`manifest.json\`, then \`plugins/\` (DLLs and assets), and sometimes \`config/\` or \`patchers/\`.
- \`config/\` holds this modpack's current config files for the mod, if any.
- \`logs/relevant.log\` holds the lines from the last game session that mention this mod, plus every error. Look here first.
- \`quota-edit.json\` holds machine-readable details: the original id and version, dependencies, game version and BepInEx version.

## Environment
- Game: Lethal Company ${info.gameVersion ? `(modpack targets ${info.gameVersion})` : ''}, Unity 2022.3 (Mono), so plugins target **netstandard2.1**.
- Loader: BepInEx 5 (BepInExPack ${info.bepinex || '5.4.x'}). Plugins are \`BaseUnityPlugin\` classes with a \`[BepInPlugin(GUID, Name, Version)]\` attribute; patches usually use HarmonyX.
- Dependencies (Thunderstore ids): ${info.deps.length ? info.deps.join(', ') : 'none'}.

## How to change it
1. Decompile the DLL in \`package/plugins/\` with ILSpy or dnSpyEx, or use the source if the mod links to it (see \`websiteUrl\` in \`quota-edit.json\`).
2. Make the fix and rebuild against the game's \`Assembly-CSharp.dll\` and BepInEx 5 references.
3. **Keep the plugin GUID the same** so configs and other mods still recognise it. Bump the version in the \`BepInPlugin\` attribute.
4. Replace the DLL in \`package/plugins/\`. In \`package/manifest.json\`, raise \`version_number\` (for example 5.2.0 to 5.2.1) and describe the change in \`description\`.
5. Leave the folder layout and \`quota-edit.json\` as they are, and zip the whole kit again (or just the \`package/\` folder).

## Bringing it back
In Quota, open **Custom mods → Add custom mod** and pick the zip. Quota recognises the kit, marks it as based on ${info.id}, and can swap it in for the original in your modpack.

When you share a modpack that uses it, the modlist marks it as custom. Friends add the same zip under Custom mods, and Quota then installs it for them.
`;

class CustomLibrary {
  constructor(getDir, log) { this.getDir = getDir; this.log = log; }
  root() { const d = this.getDir(); fs.mkdirSync(d, { recursive: true }); return d; }
  dir(id) { return path.join(this.root(), clean(id) || 'mod'); }

  list() {
    return fs.readdirSync(this.root(), { withFileTypes: true }).filter(d => d.isDirectory())
      .map(d => { try { return JSON.parse(fs.readFileSync(path.join(this.root(), d.name, 'meta.json'), 'utf8')); } catch { return null; } })
      .filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  }
  get(id) { try { return JSON.parse(fs.readFileSync(path.join(this.dir(id), 'meta.json'), 'utf8')); } catch { return null; } }
  zipPath(id) { return path.join(this.dir(id), 'package.zip'); }
  remove(id) { fs.rmSync(this.dir(id), { recursive: true, force: true }); }

  /**
   * Inspect a candidate file/folder without saving. Accepts:
   *  - a Quota edit kit (.zip with quota-edit.json + package/)
   *  - a Thunderstore-style package (.zip with manifest.json)
   *  - any zip of plugin files, a single .dll, or a folder
   * Returns { pkg: Buffer (normalised Thunderstore zip), suggested meta }.
   */
  inspect(input) {
    let zip;
    const stat = fs.statSync(input);
    if (stat.isDirectory()) { zip = new AdmZip(); zip.addLocalFolder(input); }
    else if (/\.dll$/i.test(input)) { zip = new AdmZip(); zip.addFile(`plugins/${path.basename(input)}`, fs.readFileSync(input)); }
    else zip = new AdmZip(fs.readFileSync(input));

    let kit = null;
    const kitEntry = zip.getEntries().find(e => /(^|\/)quota-edit\.json$/i.test(e.entryName));
    let prefix = '';
    if (kitEntry) {
      kit = JSON.parse(kitEntry.getData().toString('utf8'));
      const base = kitEntry.entryName.replace(/quota-edit\.json$/i, '');
      prefix = zip.getEntries().some(e => e.entryName.startsWith(base + 'package/')) ? base + 'package/' : base;
    } else {
      // Single top-level folder wrapping everything? strip it.
      const tops = new Set(zip.getEntries().map(e => e.entryName.split('/')[0]));
      if (tops.size === 1 && zip.getEntries().length > 1 && zip.getEntries().every(e => e.entryName.includes('/'))) prefix = [...tops][0] + '/';
    }
    const out = new AdmZip();
    for (const e of zip.getEntries()) {
      if (e.isDirectory || !e.entryName.startsWith(prefix)) continue;
      const rel = e.entryName.slice(prefix.length);
      if (!rel) continue;
      // A kit without a package/ folder: skip the kit's own extras
      if (kitEntry && !prefix.endsWith('package/') && (/^(quota-edit\.json|README-FOR-EDITING\.md)$/i.test(rel) || /^(logs)\//.test(rel))) continue;
      out.addFile(rel, e.getData());
    }
    if (!out.getEntries().length) throw new Error('That file doesn’t contain any mod files.');
    const manEntry = out.getEntry('manifest.json');
    let man = {};
    if (manEntry) { try { man = JSON.parse(manEntry.getData().toString('utf8').replace(/^﻿/, '')); } catch { /* ignore */ } }
    const dll = out.getEntries().find(e => /\.dll$/i.test(e.entryName));
    const name = clean(man.name || (kit && kit.name) || (dll && path.basename(dll.entryName, '.dll')) || path.basename(input).replace(/\.(zip|dll)$/i, '')) || 'CustomMod';
    const pkg = out.toBuffer();
    return {
      pkg,
      meta: {
        name, author: 'Custom', version: man.version_number || (kit && kit.version) || '1.0.0',
        description: man.description || (kit ? `Edited version of ${kit.id}` : ''),
        deps: man.dependencies || (kit && kit.deps) || [],
        basedOn: kit ? { id: kit.id, version: kit.version } : null,
        files: out.getEntries().length, hash: sha(pkg),
      },
    };
  }

  /** Save an inspected package under the chosen id. */
  add(pkg, meta) {
    const id = `${clean(meta.author) || 'Custom'}-${clean(meta.name)}`;
    const d = this.dir(id);
    fs.mkdirSync(d, { recursive: true });
    // keep manifest in sync with what the user chose
    const zip = new AdmZip(pkg);
    let man = {};
    const me = zip.getEntry('manifest.json');
    if (me) { try { man = JSON.parse(me.getData().toString('utf8').replace(/^﻿/, '')); } catch { /* ignore */ } zip.deleteFile('manifest.json'); }
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ ...man, name: clean(meta.name), version_number: meta.version, description: meta.description || man.description || '', dependencies: meta.deps || man.dependencies || [], website_url: man.website_url || '' }, null, 2)));
    const buf = zip.toBuffer();
    fs.writeFileSync(path.join(d, 'package.zip'), buf);
    const full = { id, name: meta.name, author: clean(meta.author) || 'Custom', version: meta.version, description: meta.description || '', deps: meta.deps || [], basedOn: meta.basedOn || null, notes: meta.notes || '', hash: sha(buf), size: buf.length, added: Date.now() };
    fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify(full, null, 2));
    this.log.info(`Custom mod saved: ${id} ${meta.version}`);
    return full;
  }

  /** Add straight from a buffer (bundled in a .quotapack). Keeps the id/hash from the pack. */
  addBundled(id, version, buf, extra = {}) {
    const [author, ...rest] = id.split('-');
    const d = this.dir(id);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'package.zip'), buf);
    const meta = { id, name: rest.join('-'), author, version, description: extra.description || '', deps: extra.deps || [], basedOn: extra.basedOn || null, notes: '', hash: sha(buf), size: buf.length, added: Date.now(), bundled: true };
    fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify(meta, null, 2));
    return meta;
  }

  /** Build an edit kit for an installed mod. */
  buildEditKit({ mod, profileDir, archivePath, gameVersion, bepinex, catalogPkg }) {
    const kit = new AdmZip();
    // package/: original archive if we have it, else reconstruct from installed files
    if (archivePath && fs.existsSync(archivePath)) {
      const src = new AdmZip(archivePath);
      for (const e of src.getEntries()) if (!e.isDirectory) kit.addFile('package/' + e.entryName, e.getData());
    } else {
      const pref = `BepInEx/plugins/${mod.full_name}/`;
      for (const rel of mod.files || []) {
        const abs = path.join(profileDir, rel);
        if (!fs.existsSync(abs)) continue;
        const inner = rel.startsWith(pref) ? 'plugins/' + rel.slice(pref.length) : rel.replace(/^BepInEx\//, '');
        kit.addFile('package/' + inner.replace(/\.dll\.old$/i, '.dll'), fs.readFileSync(abs));
      }
    }
    // config files that look like they belong to this mod
    const [owner, ...rest] = mod.full_name.split('-');
    const short = rest.join('-').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cfgDir = path.join(profileDir, 'BepInEx', 'config');
    if (fs.existsSync(cfgDir)) for (const f of fs.readdirSync(cfgDir)) {
      const k = f.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (short.length >= 4 && k.includes(short)) kit.addFile('config/' + f, fs.readFileSync(path.join(cfgDir, f)));
    }
    // relevant log lines
    const logFile = path.join(profileDir, 'BepInEx', 'LogOutput.log');
    if (fs.existsSync(logFile)) {
      const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/);
      const keep = []; let tail = 0;
      for (const l of lines) {
        const hit = l.toLowerCase().replace(/[^a-z0-9]/g, '').includes(short) || /^\[(Error|Fatal)/.test(l);
        if (hit) { keep.push(l); tail = 6; } else if (tail > 0 && !/^\[/.test(l)) { keep.push(l); tail--; } else tail = 0;
      }
      kit.addFile('logs/relevant.log', Buffer.from(keep.join('\n') || 'No matching lines in the last session.'));
    }
    const ver = catalogPkg && catalogPkg.versions.find(v => v.v === mod.version);
    const info = {
      format: 'quota-edit', version: mod.version, id: mod.full_name, name: rest.join('-'), owner,
      deps: mod.deps || [], gameVersion: gameVersion || '', bepinex: bepinex || '',
      websiteUrl: (ver && ver.website) || '', thunderstoreUrl: catalogPkg ? catalogPkg.url : '', exportedAt: new Date().toISOString(),
    };
    kit.addFile('quota-edit.json', Buffer.from(JSON.stringify(info, null, 2)));
    kit.addFile('README-FOR-EDITING.md', Buffer.from(EDIT_README(info)));
    return kit.toBuffer();
  }
}

module.exports = { CustomLibrary, sha };
