// Minimal Valve KeyValues (VDF/ACF) text parser.
'use strict';

function parseVdf(text) {
  let i = 0;
  const len = text.length;
  const root = {};
  const stack = [root];

  function skipWs() {
    while (i < len) {
      const c = text[i];
      if (c === '/' && text[i + 1] === '/') {
        while (i < len && text[i] !== '\n') i++;
      } else if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
        i++;
      } else break;
    }
  }

  function readToken() {
    skipWs();
    if (i >= len) return null;
    const c = text[i];
    if (c === '{' || c === '}') { i++; return { type: c }; }
    if (c === '"') {
      i++;
      let s = '';
      while (i < len && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < len) {
          const n = text[i + 1];
          s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
          i += 2;
        } else s += text[i++];
      }
      i++;
      return { type: 'str', value: s };
    }
    let s = '';
    while (i < len && !/[\s{}"]/.test(text[i])) s += text[i++];
    return { type: 'str', value: s };
  }

  let key = null;
  for (;;) {
    const t = readToken();
    if (!t) break;
    const cur = stack[stack.length - 1];
    if (t.type === '}') { stack.pop(); if (!stack.length) break; key = null; continue; }
    if (t.type === '{') {
      const obj = {};
      if (key !== null) cur[key.toLowerCase()] = obj;
      stack.push(obj);
      key = null;
      continue;
    }
    if (key === null) key = t.value;
    else { cur[key.toLowerCase()] = t.value; key = null; }
  }
  return root;
}

module.exports = { parseVdf };

// ---- Case-preserving parse + stringify (for safely editing Steam's localconfig.vdf) ----
function parseVdfRaw(text) {
  const tokens = [];
  const re = /"((?:[^"\\]|\\.)*)"|([{}])|\/\/[^\n]*|([^\s{}"]+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[0].startsWith('//')) continue;
    if (m[2]) tokens.push({ t: m[2] }); else tokens.push({ s: m[1] !== undefined ? m[1] : m[3] });
  }
  let i = 0;
  const obj = () => {
    const o = [];
    while (i < tokens.length) {
      const k = tokens[i++];
      if (k.t === '}') return o;
      const v = tokens[i++];
      if (!v) break;
      if (v.t === '{') o.push([k.s, obj()]); else o.push([k.s, v.s]);
    }
    return o;
  };
  return obj();
}
function stringifyVdf(node, depth = 0) {
  const tab = '\t'.repeat(depth);
  return node.map(([k, v]) => Array.isArray(v)
    ? `${tab}"${k}"\n${tab}{\n${stringifyVdf(v, depth + 1)}${tab}}\n`
    : `${tab}"${k}"\t\t"${v}"\n`).join('');
}
/** Find (case-insensitively) or create a child section along a path. */
function vdfPath(node, keys, create = true) {
  let cur = node;
  for (const k of keys) {
    let hit = cur.find(([kk, v]) => kk.toLowerCase() === k.toLowerCase() && Array.isArray(v));
    if (!hit) { if (!create) return null; hit = [k, []]; cur.push(hit); }
    cur = hit[1];
  }
  return cur;
}
module.exports.parseVdfRaw = parseVdfRaw;
module.exports.stringifyVdf = stringifyVdf;
module.exports.vdfPath = vdfPath;
