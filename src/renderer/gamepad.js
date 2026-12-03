// Controller navigation (Steam Deck, Xbox/PlayStation pads). Standard mapping:
// D-pad / left stick move focus, A select, B back, X secondary menu, Y search,
// LB/RB switch pages, Start = Play modded, View/Select = game console.
export function initGamepad({ onBack, onPrevPage, onNextPage, onStart, onView, enabled }) {
  let last = {}, repeatAt = 0, raf = null, active = false;
  const FOCUSABLE = 'button:not([disabled]), a[data-view], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"]), .tile, .row';
  const visible = el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight; };
  const scope = () => document.querySelector('.modal-bg:last-child .modal') || document.querySelector('.menu') || document.body;
  function move(dx, dy) {
    const items = [...scope().querySelectorAll(FOCUSABLE)].filter(visible);
    if (!items.length) return;
    const cur = document.activeElement && items.includes(document.activeElement) ? document.activeElement : null;
    if (!cur) { items[0].focus(); return; }
    const a = cur.getBoundingClientRect(); const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect(); const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const vx = bx - ax, vy = by - ay;
      const along = vx * dx + vy * dy; if (along <= 4) continue;
      const across = Math.abs(vx * dy - vy * dx);
      const score = along + across * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) { best.focus({ preventScroll: false }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  const press = (i, pad) => pad.buttons[i] && pad.buttons[i].pressed;
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (!enabled()) return;
    const pad = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
    if (!pad) return;
    if (!active) { active = true; document.body.classList.add('gamepad'); }
    const now = {}; for (let i = 0; i < pad.buttons.length; i++) now[i] = press(i, pad);
    const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    const dir = now[12] || ay < -0.6 ? [0, -1] : now[13] || ay > 0.6 ? [0, 1] : now[14] || ax < -0.6 ? [-1, 0] : now[15] || ax > 0.6 ? [1, 0] : null;
    const edge = i => now[i] && !last[i];
    if (dir) { const held = (now[12] || now[13] || now[14] || now[15] || Math.abs(ax) > .6 || Math.abs(ay) > .6); if (!last.dir || t > repeatAt) { move(dir[0], dir[1]); repeatAt = t + (last.dir ? 120 : 380); } now.dir = held; } else now.dir = false;
    if (edge(0)) { const el = document.activeElement; if (el && el !== document.body) el.click(); }
    if (edge(1)) onBack();
    if (edge(2)) { const el = document.activeElement && document.activeElement.closest('.row,.tile,.pack'); const m = el && el.querySelector('[data-menu],[data-pm],[data-cm]'); if (m) m.click(); }
    if (edge(3)) { const s = document.querySelector('#main input[type=search]'); if (s) s.focus(); }
    if (edge(4)) onPrevPage(); if (edge(5)) onNextPage();
    if (edge(9)) onStart(); if (edge(8)) onView();
    // right stick scrolls the main area
    const ry = pad.axes[3] || 0; if (Math.abs(ry) > .25) { const sc = document.querySelector('.modal .mb') || document.querySelector('#main .body') || document.querySelector('#drawer .d-body'); if (sc) sc.scrollTop += ry * 18; }
    last = now;
  }
  window.addEventListener('gamepadconnected', () => { document.body.classList.add('gamepad'); });
  window.addEventListener('mousemove', () => { if (active) { active = false; document.body.classList.remove('gamepad'); } }, { passive: true });
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}
