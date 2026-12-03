// Self-update from GitHub releases (SiliciumMoss/Quota-Modlauncher).
// Windows: downloads Quota-Setup-<v>.exe, verifies its SHA-256 (GitHub asset digest),
// runs it silently and relaunches. Linux AppImage: replaces the AppImage in place.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const net = require('./net');
const { cmpVer } = require('./thunderstore');

const REPO = 'SiliciumMoss/Quota-Modlauncher';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;

function pickAsset(assets) {
  if (process.platform === 'win32') return assets.find(a => /^Quota-Setup-.*\.exe$/i.test(a.name));
  if (process.platform === 'linux' && process.env.APPIMAGE) return assets.find(a => /\.AppImage$/i.test(a.name));
  return null;
}

async function check(currentVersion) {
  const rel = await net.getJson(API, { Accept: 'application/vnd.github+json' });
  const latest = String(rel.tag_name || '').replace(/^v/i, '');
  const asset = pickAsset(rel.assets || []);
  return {
    current: currentVersion, latest, newer: !!latest && cmpVer(latest, currentVersion) > 0,
    notes: rel.body || '', url: rel.html_url, published: rel.published_at,
    asset: asset ? { name: asset.name, url: asset.browser_download_url, size: asset.size, digest: asset.digest || null } : null,
    canInstall: !!asset,
  };
}

async function downloadAndInstall(info, onProgress, quit) {
  if (!info.asset) throw new Error('No installer for this system in that release. Download it from the releases page.');
  const dest = path.join(os.tmpdir(), info.asset.name);
  await net.download(info.asset.url, dest, onProgress);
  if (info.asset.digest && /^sha256:/i.test(info.asset.digest)) {
    const got = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
    if (got !== info.asset.digest.slice(7).toLowerCase()) { fs.rmSync(dest, { force: true }); throw new Error('The download was damaged (checksum mismatch). Try again.'); }
  }
  if (process.platform === 'win32') {
    spawn(dest, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(quit, 600);
  } else if (process.env.APPIMAGE) {
    const target = process.env.APPIMAGE;
    fs.chmodSync(dest, 0o755);
    fs.copyFileSync(dest, target + '.new');
    fs.renameSync(target + '.new', target);
    spawn(target, [], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(quit, 600);
  }
  return true;
}

module.exports = { check, downloadAndInstall, REPO };
