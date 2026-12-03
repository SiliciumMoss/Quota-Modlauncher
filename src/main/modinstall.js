// Extract a mod archive into a profile following BepInEx/r2modman conventions.
'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const ROUTED = ['plugins', 'patchers', 'monomod'];
const META_FILES = new Set(['manifest.json', 'icon.png', 'readme.md', 'changelog.md', 'license', 'license.md', 'license.txt']);

function safeJoin(root, rel) {
  const out = path.resolve(root, rel);
  if (!out.startsWith(path.resolve(root) + path.sep) && out !== path.resolve(root)) {
    throw new Error(`Unsafe path in archive: ${rel}`);
  }
  return out;
}

/** Map one archive entry path to a destination path relative to profile root. */
function routeEntry(entry, modFullName) {
  let p = entry.replace(/\\/g, '/').replace(/^\/+/, '');
  const segs = p.split('/');
  // Strip a leading "BepInEx/" folder if present
  if (segs[0].toLowerCase() === 'bepinex' && segs.length > 1) segs.shift();
  const top = segs[0].toLowerCase();
  if (ROUTED.includes(top) && segs.length > 1) {
    return ['BepInEx', top, modFullName, ...segs.slice(1)].join('/');
  }
  if (top === 'config' && segs.length > 1) return ['BepInEx', 'config', ...segs.slice(1)].join('/');
  if (top === 'core' && segs.length > 1) return ['BepInEx', 'core', ...segs.slice(1)].join('/');
  // Everything else (loose dlls, assetbundles, metadata) goes to the mod's plugin folder
  return ['BepInEx', 'plugins', modFullName, ...segs].join('/');
}

/**
 * Install archive into profileDir. Returns { files: [relPaths], manifest }.
 * BepInExPack is special: its "BepInExPack/" folder becomes the profile root.
 */
function installArchive(zipPath, profileDir, modFullName) {
  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries().filter(e => !e.isDirectory);
  const files = [];
  let manifest = null;
  const isPack = /^BepInEx-BepInExPack$/i.test(modFullName);

  for (const e of entries) {
    const name = e.entryName.replace(/\\/g, '/');
    if (name.toLowerCase() === 'manifest.json') {
      try { manifest = JSON.parse(e.getData().toString('utf8').replace(/^﻿/, '')); } catch { /* ignore */ }
    }
    let rel;
    if (isPack) {
      const m = name.match(/^BepInExPack\/(.+)$/i);
      if (!m) continue; // skip pack metadata
      rel = m[1];
    } else {
      rel = routeEntry(name, modFullName);
    }
    const dest = safeJoin(profileDir, rel);
    // Never clobber an existing user-edited config file
    if (/^BepInEx\/config\//i.test(rel) && fs.existsSync(dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.getData());
    files.push(rel);
  }
  return { files, manifest };
}

/** Enable/disable by renaming .dll <-> .dll.old (r2modman-compatible). */
function setEnabled(profileDir, files, enabled) {
  const out = [];
  for (const rel of files) {
    const abs = path.join(profileDir, rel);
    if (!enabled && /\.dll$/i.test(rel)) {
      if (fs.existsSync(abs)) fs.renameSync(abs, abs + '.old');
      out.push(rel + '.old');
    } else if (enabled && /\.dll\.old$/i.test(rel)) {
      const target = abs.slice(0, -4);
      if (fs.existsSync(abs)) fs.renameSync(abs, target);
      out.push(rel.slice(0, -4));
    } else out.push(rel);
  }
  return out;
}

function removeFiles(profileDir, files) {
  const dirs = new Set();
  for (const rel of files) {
    if (/^BepInEx\/config\//i.test(rel)) continue; // keep configs on uninstall
    const abs = path.join(profileDir, rel);
    try { fs.rmSync(abs, { force: true }); } catch { /* ignore */ }
    dirs.add(path.dirname(abs));
  }
  // Clean empty dirs bottom-up
  [...dirs].sort((a, b) => b.length - a.length).forEach(d => {
    let cur = d;
    while (cur.startsWith(profileDir) && cur !== profileDir) {
      try { if (fs.readdirSync(cur).length === 0) fs.rmdirSync(cur); else break; } catch { break; }
      cur = path.dirname(cur);
    }
  });
}

module.exports = { installArchive, setEnabled, removeFiles, routeEntry, META_FILES };
