'use strict';
const fs = require('fs');
const zlib = require('zlib');
function ua() {
  let v = '1.0.0';
  try { v = require('electron').app.getVersion(); } catch { /* tests */ }
  return `Quota-ModManager/${v}`;
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': ua(), Accept: 'application/json', ...headers } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function getBuffer(url, headers = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': ua(), ...headers } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Fetch a gzip blob and JSON-parse it (Thunderstore listing chunks). */
async function getGzJson(url) {
  const buf = await getBuffer(url);
  let out = buf;
  if (buf[0] === 0x1f && buf[1] === 0x8b) out = zlib.gunzipSync(buf);
  return JSON.parse(out.toString('utf8'));
}

/** Download to file with progress callback(received, total). */
async function download(url, dest, onProgress, headers = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': ua(), ...headers }, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const total = Number(res.headers.get('content-length') || 0);
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  let received = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r));
      onProgress && onProgress(received, total);
    }
  } finally {
    await new Promise(r => out.end(r));
  }
  fs.renameSync(tmp, dest);
  return dest;
}

async function postText(url, body, headers = {}) {
  const res = await fetch(url, { method: 'POST', body, headers: { 'User-Agent': ua(), ...headers } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

module.exports = { getJson, getBuffer, getGzJson, download, postText };
