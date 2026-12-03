// Live game console: green phosphor terminal that streams BepInEx's LogOutput.log.
// Used docked inside the main window and as a pop-out window (console.html).
const api = (ch, ...a) => window.quota.call(ch, ...a);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SVG = {
  pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 4.5v15l12-7.5z"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  clear: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>', pop: '<path d="M14 4h6v6M20 4l-8.5 8.5M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', dock: '<path d="M4 5h16v14H4z"/><path d="M4 14h16"/><path d="M12 6v6M9.5 9.5 12 12l2.5-2.5"/>', pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
};
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[n]}</svg>`;

export function mountConsole(root, { popout = false, onClose, onPopout } = {}) {
  const st = { lines: [], paused: false, filter: 'all', errors: 0, warnings: 0, plugins: 0, total: 0, pinned: false, pendingDraw: false, file: '' };
  root.classList.add('gc');
  root.innerHTML = `
    <div class="gc-bar">
      <div class="gc-title"><span class="gc-led" id="gc-led"></span><span id="gc-name">Game console</span></div>
      <div class="gc-stats"><span id="gc-plugins">0 plugins</span><button class="gc-chip err" data-f="error"><b id="gc-err">0</b> errors</button><button class="gc-chip warn" data-f="warning"><b id="gc-warn">0</b> warnings</button><button class="gc-chip on" data-f="all">All</button></div>
      <input class="gc-find" id="gc-find" type="search" placeholder="find" spellcheck="false">
      <div class="gc-tools">
        <button id="gc-pause" title="Pause scrolling">${ico('pause')}</button>
        <button id="gc-copy" title="Copy log">${ico('copy')}</button>
        <button id="gc-clear" title="Clear screen">${ico('clear')}</button>
        ${popout ? `<button id="gc-pin" title="Keep on top">${ico('pin')}</button><button id="gc-dock" title="Put back into the Quota window">${ico('dock')}</button>` : `<button id="gc-pop" title="Open in its own window">${ico('pop')}</button><button id="gc-close" title="Hide console">${ico('x')}</button>`}
      </div>
    </div>
    <div class="gc-screen" id="gc-screen"><div class="gc-lines" id="gc-lines"></div><div class="gc-prompt"><span>&gt;</span><i class="gc-cursor"></i></div></div>
    <div class="gc-glass"></div>`;
  const $ = s => root.querySelector(s);
  const screen = $('#gc-screen'), linesEl = $('#gc-lines');

  const classify = line => {
    const m = line.match(/^\[(\w+)\s*:\s*([^\]]*)\]\s?(.*)$/);
    if (!m) return { lv: 'cont', src: '', msg: line };
    return { lv: m[1].toLowerCase(), src: m[2].trim(), msg: m[3] };
  };
  const ingest = text => {
    for (const raw of text.split(/\r?\n/)) {
      if (!raw) continue;
      const c = classify(raw);
      if (c.lv === 'cont' && st.lines.length) c.lv = st.lines[st.lines.length - 1].lv + ' cont';
      if (c.lv === 'error' || c.lv === 'fatal') st.errors++;
      if (c.lv === 'warning') st.warnings++;
      if (/^Loading \[/.test(c.msg) && c.src === 'BepInEx') st.plugins++;
      st.lines.push(c);
    }
    if (st.lines.length > 8000) st.lines.splice(0, st.lines.length - 6000);
    schedule();
  };
  const schedule = () => { if (!st.pendingDraw) { st.pendingDraw = true; requestAnimationFrame(draw); } };
  function draw() {
    st.pendingDraw = false;
    const q = $('#gc-find').value.toLowerCase();
    const want = l => st.filter === 'all' || l.lv.startsWith(st.filter) || (st.filter === 'error' && l.lv.startsWith('fatal'));
    const rows = st.lines.filter(l => want(l) && (!q || (l.src + ' ' + l.msg).toLowerCase().includes(q))).slice(-3000);
    linesEl.innerHTML = rows.map(l => {
      const lv = l.lv.split(' ')[0];
      let msg = esc(l.msg);
      if (q) msg = msg.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), s => `<mark>${s}</mark>`);
      return l.lv.endsWith('cont') ? `<div class="gc-l ${lv} cont">${msg}</div>` : `<div class="gc-l ${lv}"><span class="gc-src" title="${esc(l.src)}">${esc(l.src)}</span>${msg}</div>`;
    }).join('') || `<div class="gc-l dim">${st.file ? 'Waiting for the game to start…' : 'No log yet.'}</div>`;
    $('#gc-err').textContent = st.errors; $('#gc-warn').textContent = st.warnings;
    $('#gc-plugins').textContent = `${st.plugins} plugin${st.plugins === 1 ? '' : 's'}`;
    root.classList.toggle('has-err', st.errors > 0);
    if (!st.paused) screen.scrollTop = screen.scrollHeight;
    root.dispatchEvent(new CustomEvent('gc-stats', { detail: { errors: st.errors, warnings: st.warnings } }));
  }
  const reset = () => { st.lines = []; st.errors = st.warnings = st.plugins = 0; };

  const off = [
    window.quota.on('console-log', chunk => { if (chunk.reset) reset(); st.file = chunk.file; ingest(chunk.text || ''); }),
    window.quota.on('game-state', s => { $('#gc-led').classList.toggle('live', !!s.running); }),
  ];
  $('#gc-find').oninput = schedule;
  root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { st.filter = st.filter === b.dataset.f ? 'all' : b.dataset.f; root.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x.dataset.f === st.filter)); schedule(); });
  $('#gc-pause').onclick = () => { st.paused = !st.paused; $('#gc-pause').innerHTML = ico(st.paused ? 'play' : 'pause'); $('#gc-pause').title = st.paused ? 'Resume scrolling' : 'Pause scrolling'; $('#gc-pause').classList.toggle('on', st.paused); if (!st.paused) schedule(); };
  screen.addEventListener('wheel', e => { if (e.deltaY < 0 && !st.paused) $('#gc-pause').click(); });
  $('#gc-copy').onclick = () => navigator.clipboard.writeText(st.lines.map(l => l.lv.endsWith('cont') ? l.msg : `[${l.lv}: ${l.src}] ${l.msg}`).join('\n'));
  $('#gc-clear').onclick = () => { reset(); schedule(); };
  if ($('#gc-pop')) $('#gc-pop').onclick = () => onPopout && onPopout();
  if ($('#gc-close')) $('#gc-close').onclick = () => onClose && onClose();
  if ($('#gc-pin')) $('#gc-pin').onclick = async () => { st.pinned = await api('console:pin', !st.pinned); $('#gc-pin').classList.toggle('on', st.pinned); };
  if ($('#gc-dock')) $('#gc-dock').onclick = () => window.quota.call('console:dock');

  const start = async () => { const r = await api('console:start'); st.file = r.file; $('#gc-name').textContent = `Game console: ${r.profile}`; schedule(); };
  start();
  return { start, setName: n => ($('#gc-name').textContent = `Game console: ${n}`), destroy: () => off.forEach(f => f && f()) };
}
