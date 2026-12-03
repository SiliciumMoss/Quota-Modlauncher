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

/**
 * Download to file with progress callback(received, total).
 * There's no overall time limit: a big file on a slow line takes as long as it takes.
 * Only a connection that sends nothing for STALL_MS is treated as dropped, and then
 * the download resumes where it stopped (HTTP Range), up to RETRIES times.
 */
const STALL_MS = 45000;
const RETRIES = 6;
async function download(url, dest, onProgress, headers = {}) {
  const tmp = dest + '.part';
  let received = 0, total = 0, attempt = 0;
  try { fs.unlinkSync(tmp); } catch { /* none */ }
  for (;;) {
    const ctrl = new AbortController();
    let timer = null;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(new Error('stalled')), STALL_MS); };
    try {
      arm();
      const h = { 'User-Agent': ua(), ...headers };
      if (received > 0) h.Range = `bytes=${received}-`;
      const res = await fetch(url, { headers: h, redirect: 'follow', signal: ctrl.signal });
      if (!res.ok) { const err = new Error(`HTTP ${res.status} downloading ${url}`); err.fatal = res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429; throw err; }
      if (received > 0 && res.status !== 206) { received = 0; try { fs.unlinkSync(tmp); } catch { /* none */ } } // server ignored the range: start over
      const len = Number(res.headers.get('content-length') || 0);
      if (!total) total = res.status === 206 ? received + len : len;
      const out = fs.createWriteStream(tmp, { flags: received > 0 ? 'a' : 'w' });
      const reader = res.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          arm();
          received += value.length;
          if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r));
          onProgress && onProgress(received, total);
        }
      } finally { await new Promise(r => out.end(r)); }
      clearTimeout(timer);
      if (total && received < total) throw new Error('connection closed early');
      fs.renameSync(tmp, dest);
      return dest;
    } catch (e) {
      clearTimeout(timer);
      if (e.fatal || ++attempt > RETRIES) {
        try { fs.unlinkSync(tmp); } catch { /* none */ }
        throw new Error(e.fatal ? e.message : `Download kept failing (${e.message === 'This operation was aborted' || /stalled/.test(String(e.cause || e.message)) ? 'no data for 45 seconds' : e.message}). Check your connection and try again.`);
      }
      await new Promise(r => setTimeout(r, Math.min(15000, 1000 * 2 ** attempt)));
    }
  }
}

async function postText(url, body, headers = {}) {
  const res = await fetch(url, { method: 'POST', body, headers: { 'User-Agent': ua(), ...headers } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

module.exports = { getJson, getBuffer, getGzJson, download, postText };
