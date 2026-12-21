// Plain-JS port of React Bits <ShapeGrid /> (JavaScript + CSS variant). Same props, grid geometry,
// hover trail and easing; differences:
//  - drawn at devicePixelRatio, so lines stay crisp on retina (the original draws at 1x and is
//    scaled up by the browser)
//  - speed is per 60 Hz frame and scaled by real frame time, so it doesn't run twice as fast on a
//    120 Hz display
//  - hover is tracked on the window, because in the hero the canvas sits under other layers
//  - the original's final radial gradient has a single transparent stop and draws nothing; dropped
//  - lab copy (24_magic): geometry() exposes the drift as world cell coordinates and onFrame runs
//    after every drawn frame, so another canvas can paint cells that stay locked to these lines

const DEFAULTS = {
  direction: "right",
  speed: 1,
  borderColor: "#999",
  squareSize: 40,
  hoverFillColor: "#222",
  shape: "square",
  hoverTrailAmount: 0,
};

export function createShapeGrid(canvas, options = {}) {
  const ctx = canvas.getContext("2d");
  let o = { ...DEFAULTS, ...options };
  const offset = { x: 0, y: 0 };
  const total = { x: 0, y: 0 };      // unwrapped drift, for world-fixed cell coordinates
  let hovered = null, trail = [];
  const opacities = new Map();
  let w = 0, h = 0, raf = 0, active = true, last = 0;

  const isHex = () => o.shape === "hexagon";
  const isTri = () => o.shape === "triangle";
  const hexHoriz = () => o.squareSize * 1.5;
  const hexVert = () => o.squareSize * Math.sqrt(3);
  const wrap = (v, m) => ((v % m) + m) % m;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const hexPath = (cx, cy, size) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const vx = cx + size * Math.cos(a), vy = cy + size * Math.sin(a);
      if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
  };
  const circlePath = (cx, cy, size) => { ctx.beginPath(); ctx.arc(cx, cy, size / 2, 0, Math.PI * 2); ctx.closePath(); };
  const triPath = (cx, cy, size, flip) => {
    ctx.beginPath();
    if (flip) { ctx.moveTo(cx, cy + size / 2); ctx.lineTo(cx + size / 2, cy - size / 2); ctx.lineTo(cx - size / 2, cy - size / 2); }
    else { ctx.moveTo(cx, cy - size / 2); ctx.lineTo(cx + size / 2, cy + size / 2); ctx.lineTo(cx - size / 2, cy + size / 2); }
    ctx.closePath();
  };

  // fill (if hovered / in the trail), then outline one cell
  function cell(key, path) {
    const alpha = opacities.get(key);
    if (alpha) {
      ctx.globalAlpha = alpha;
      path();
      ctx.fillStyle = o.hoverFillColor;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    path();
    ctx.strokeStyle = o.borderColor;
    ctx.stroke();
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    const s = o.squareSize;
    if (isHex()) {
      const hh = hexHoriz(), hv = hexVert();
      const colShift = Math.floor(offset.x / hh);
      const ox = wrap(offset.x, hh), oy = wrap(offset.y, hv);
      const cols = Math.ceil(w / hh) + 3, rows = Math.ceil(h / hv) + 3;
      for (let col = -2; col < cols; col++)
        for (let row = -2; row < rows; row++) {
          const cx = col * hh + ox;
          const cy = row * hv + ((col + colShift) % 2 !== 0 ? hv / 2 : 0) + oy;
          cell(`${col},${row}`, () => hexPath(cx, cy, s));
        }
    } else if (isTri()) {
      const half = s / 2;
      const colShift = Math.floor(offset.x / half), rowShift = Math.floor(offset.y / s);
      const ox = wrap(offset.x, half), oy = wrap(offset.y, s);
      const cols = Math.ceil(w / half) + 4, rows = Math.ceil(h / s) + 4;
      for (let col = -2; col < cols; col++)
        for (let row = -2; row < rows; row++) {
          const cx = col * half + ox, cy = row * s + s / 2 + oy;
          const flip = (((col + colShift + row + rowShift) % 2) + 2) % 2 !== 0;
          cell(`${col},${row}`, () => triPath(cx, cy, s, flip));
        }
    } else {
      const ox = wrap(offset.x, s), oy = wrap(offset.y, s);
      const cols = Math.ceil(w / s) + 3, rows = Math.ceil(h / s) + 3;
      for (let col = -2; col < cols; col++)
        for (let row = -2; row < rows; row++) {
          if (o.shape === "circle") {
            const cx = col * s + s / 2 + ox, cy = row * s + s / 2 + oy;
            cell(`${col},${row}`, () => circlePath(cx, cy, s));
          } else {
            const sx = col * s + ox, sy = row * s + oy;
            cell(`${col},${row}`, () => { ctx.beginPath(); ctx.rect(sx, sy, s, s); });
          }
        }
    }
  }

  function step(k) {
    const v = Math.max(o.speed, 0.1) * k;
    const wx = isHex() ? hexHoriz() * 2 : o.squareSize;
    const wy = isHex() ? hexVert() : isTri() ? o.squareSize * 2 : o.squareSize;
    switch (o.direction) {
      case "right": offset.x = (offset.x - v + wx) % wx; total.x -= v; break;
      case "left": offset.x = (offset.x + v + wx) % wx; total.x += v; break;
      case "up": offset.y = (offset.y + v + wy) % wy; total.y += v; break;
      case "down": offset.y = (offset.y - v + wy) % wy; total.y -= v; break;
      case "diagonal":
        offset.x = (offset.x - v + wx) % wx;
        offset.y = (offset.y - v + wy) % wy;
        total.x -= v; total.y -= v;
        break;
    }
  }

  function updateOpacities(k) {
    const targets = new Map();
    if (hovered) targets.set(`${hovered.x},${hovered.y}`, 1);
    if (o.hoverTrailAmount > 0)
      trail.forEach((t, i) => {
        const key = `${t.x},${t.y}`;
        if (!targets.has(key)) targets.set(key, (trail.length - i) / (trail.length + 1));
      });
    for (const [key] of targets) if (!opacities.has(key)) opacities.set(key, 0);
    const ease = 1 - Math.pow(1 - 0.15, k);   // 0.15 per 60 Hz frame
    for (const [key, a] of opacities) {
      const next = a + ((targets.get(key) || 0) - a) * ease;
      if (next < 0.005) opacities.delete(key); else opacities.set(key, next);
    }
  }

  function setHovered(col, row) {
    if (hovered && hovered.x === col && hovered.y === row) return;
    if (hovered && o.hoverTrailAmount > 0) {
      trail.unshift({ ...hovered });
      if (trail.length > o.hoverTrailAmount) trail.length = o.hoverTrailAmount;
    }
    hovered = { x: col, y: row };
  }

  function onMove(e) {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (mx < 0 || my < 0 || mx > r.width || my > r.height) return onLeave();
    const s = o.squareSize;
    if (isHex()) {
      const hh = hexHoriz(), hv = hexVert();
      const colShift = Math.floor(offset.x / hh);
      const col = Math.round((mx - wrap(offset.x, hh)) / hh);
      const rowOffset = (col + colShift) % 2 !== 0 ? hv / 2 : 0;
      setHovered(col, Math.round((my - wrap(offset.y, hv) - rowOffset) / hv));
    } else if (isTri()) {
      const half = s / 2;
      setHovered(Math.round((mx - wrap(offset.x, half)) / half), Math.floor((my - wrap(offset.y, s)) / s));
    } else if (o.shape === "circle") {
      setHovered(Math.round((mx - wrap(offset.x, s)) / s), Math.round((my - wrap(offset.y, s)) / s));
    } else {
      setHovered(Math.floor((mx - wrap(offset.x, s)) / s), Math.floor((my - wrap(offset.y, s)) / s));
    }
  }
  function onLeave() {
    if (hovered && o.hoverTrailAmount > 0) {
      trail.unshift({ ...hovered });
      if (trail.length > o.hoverTrailAmount) trail.length = o.hoverTrailAmount;
    }
    hovered = null;
  }

  function loop(now) {
    const k = last ? Math.min(6, (now - last) / (1000 / 60)) : 1;   // elapsed 60 Hz frames
    last = now;
    step(k);
    updateOpacities(k);
    draw();
    o.onFrame?.();
    raf = requestAnimationFrame(loop);
  }
  const start = () => { if (active && !document.hidden && !raf) { last = 0; raf = requestAnimationFrame(loop); } };
  const stop = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };

  const ro = new ResizeObserver(() => { resize(); draw(); });
  ro.observe(canvas);
  const onVis = () => (document.hidden ? stop() : start());
  window.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", onVis);
  resize();
  start();

  return {
    setOptions(next) { o = { ...o, ...next }; },
    // square grids: screen cell (col, row) sits at (col * s + ox, row * s + oy) and is world cell
    // (col - fx, row - fy), which doesn't change as the grid drifts
    geometry() {
      const s = o.squareSize;
      return { s, w, h, ox: wrap(offset.x, s), oy: wrap(offset.y, s), fx: Math.round((total.x - offset.x) / s), fy: Math.round((total.y - offset.y) / s) };
    },
    // stop the loop while the background is invisible (scrolled away or faded out)
    setActive(on) { if (on === active) return; active = on; on ? start() : stop(); },
    destroy() {
      stop(); ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    },
  };
}
