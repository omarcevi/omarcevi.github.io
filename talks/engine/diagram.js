// Growing architecture diagram. Data (nodes/edges with a `level`) lives in the encrypted deck;
// this renderer shows everything up to `level` and animates what is new since `animateFrom`.
import { svg, assetUrl } from './util.js';

const LEVEL_COLOR = { 0: 'neutral', 1: 'blue', 2: 'red', 3: 'yellow', 4: 'green', 5: 'blue' };
const COLORS_NAVY = { neutral: '#c7ccd2', blue: '#57caff', red: '#ff7daf', yellow: '#ffd427', green: '#5cdb6d' };
// light theme: strokes and badges in the core colors; halftones only as box fills (CSS), never as text
const COLORS_LIGHT = { neutral: '#586778', blue: '#4285f4', red: '#ea4335', yellow: '#f9ab00', green: '#34a853' };
let COLORS = COLORS_NAVY;

export function renderDiagram(slot, def, { level = 5, animateFrom = level - 1, tags = false } = {}) {
  if (!def) return;
  COLORS = document.documentElement.dataset.theme === 'light' ? COLORS_LIGHT : COLORS_NAVY;
  // `until`: a node or edge drawn up to (not including) that level, e.g. a direct arrow later split by a new box
  const shown = (o) => o.level <= level && !(o.until != null && level >= o.until);
  const [W, H] = def.viewBox;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'dg', role: 'img', 'aria-label': `Architecture diagram, step ${level}` });
  const defs = svg('defs');
  for (const [name, col] of Object.entries(COLORS)) {
    defs.append(svg('marker', { id: `dg-arrow-${name}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
      svg('path', { d: 'M0,0 L10,5 L0,10 z', fill: col })));
  }
  root.append(defs);
  const gLoops = svg('g'), gEdges = svg('g'), gNodes = svg('g'), gTags = svg('g');
  root.append(gLoops, gEdges, gNodes, gTags);
  const colorOf = (o) => o.tone || LEVEL_COLOR[o.level] || 'neutral';
  const isNew = (o) => o.level > animateFrom && o.level === level;
  // build-instructions grammar: earlier layers recede, the layer this slide adds is bright
  const prior = (o) => !tags && level > 0 && o.level < level;

  for (const e of def.edges) {
    if (!shown(e)) continue;
    const c = colorOf(e);
    const d = e.pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
    const path = svg('path', {
      d, class: `dg-edge${e.dashed ? ' dashed' : ''}${isNew(e) ? ' enter' : ''}${prior(e) ? ' prior' : ''}`, stroke: COLORS[c],
      'marker-end': e.noArrow ? null : `url(#dg-arrow-${c})`, 'marker-start': e.both ? `url(#dg-arrow-${c})` : null,
    });
    gEdges.append(path);
    if (e.label) gEdges.append(svg('text', { x: e.label[1], y: e.label[2], class: `dg-edge-label${isNew(e) ? ' enter' : ''}`, fill: COLORS[c], 'text-anchor': e.label[3] || 'middle' }, e.label[0]));
  }

  for (const n of def.nodes) {
    if (!shown(n)) continue;
    const c = colorOf(n);
    const g = svg('g', { class: `dg-node k-${n.kind || 'box'} c-${c}${isNew(n) ? ' enter' : ''}${prior(n) ? ' prior' : (n.level === level && level > 0 && !tags ? ' current' : '')}`, 'data-id': n.id });
    const target = n.kind === 'loop' ? gLoops : gNodes;
    if (n.kind === 'loop') {
      g.append(svg('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 28, class: 'dg-loop', stroke: COLORS[c] }));
      g.append(svg('text', { x: n.x + (n.icon ? 70 : 24), y: n.y + 34, class: 'dg-loop-label', fill: COLORS[c] }, n.label));
    } else {
      g.append(svg('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: n.kind === 'chip' ? 10 : 16, class: 'dg-box', stroke: COLORS[c], style: `--flash:${COLORS[c]}` }));
      const lines = String(n.label).split('\n');
      const subLines = n.sub ? String(n.sub).split('\n') : [];
      const lh = n.kind === 'chip' ? 24 : 32, slh = 24;
      const total = lines.length * lh + subLines.length * slh;
      let y = n.top ? n.y + 40 : n.y + n.h / 2 - total / 2 + lh * 0.75;
      for (const l of lines) { g.append(svg('text', { x: n.x + n.w / 2, y, class: n.kind === 'chip' ? 'dg-chip-label' : 'dg-label', 'text-anchor': 'middle' }, l)); y += lh; }
      y += 2;
      for (const l of subLines) { g.append(svg('text', { x: n.x + n.w / 2, y: y - 6, class: 'dg-sub', 'text-anchor': 'middle' }, l)); y += slh; }
    }
    // icon badge on the top-left corner (GDE filled icons, drawn through an alpha mask so they take any color)
    if (n.icon) {
      const id = `dg-ic-${n.icon}`;
      if (!defs.querySelector(`#${id}`)) {
        defs.append(svg('mask', { id, maskUnits: 'objectBoundingBox', maskContentUnits: 'objectBoundingBox', x: 0, y: 0, width: 1, height: 1, style: 'mask-type:alpha' },
          svg('image', { href: assetUrl(`/talks/assets/icons/gde/${n.icon}.svg`), x: 0, y: 0, width: 1, height: 1 })));
      }
      const bx = n.kind === 'loop' ? n.x + 28 : n.x, by = n.y, r = 26;
      g.append(svg('circle', { cx: bx, cy: by, r, class: 'dg-badge', fill: COLORS[c] }),
        svg('rect', { x: bx - 16, y: by - 16, width: 32, height: 32, fill: '#20344b', mask: `url(#${id})` }));
    }
    target.append(g);
    if (tags && n.level > 0 && !n.noTag) {
      const tx = n.x + n.w - (n.kind === 'loop' ? 4 : 0), ty = n.y + (n.kind === 'loop' ? 0 : n.h);
      gTags.append(svg('g', { class: 'dg-tag' }, [
        svg('circle', { cx: tx, cy: ty, r: 19, fill: COLORS[c] }),
        svg('text', { x: tx, y: ty + 7, 'text-anchor': 'middle', class: 'dg-tag-n' }, String(n.tag ?? n.level)),
      ]));
    }
  }
  // fit the view to what is visible at this level, so early levels fill the slide instead of a corner
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of def.nodes) if (shown(n)) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h); }
  for (const e of def.edges) if (shown(e)) for (const [x, y] of e.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (Number.isFinite(x0)) { const p = 30; root.setAttribute('viewBox', `${x0 - p} ${y0 - p} ${x1 - x0 + 2 * p} ${y1 - y0 + 2 * p}`); }
  slot.replaceChildren(root);
  if (def.camera && !tags && Number.isFinite(x0)) startCamera(slot, root, def, level, shown, [x0 - 30, y0 - 30, x1 - x0 + 60, y1 - y0 + 60]);
}

// Opt-in camera (def.camera): when the diagram becomes visible it starts on the whole picture, then glides in
// to the part this level adds, so the new box is big and readable. Level 0 gets a tour along the pipeline instead.
// def.camera = { pad: 110, minW: 900, focus: { [level]: [x, y, w, h] }, tour: true }
function startCamera(slot, root, def, level, shown, full) {
  const cam = def.camera;
  root.classList.add('cam');
  const box = (list) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const o of list) {
      const pts = o.pts || [[o.x, o.y], [o.x + o.w, o.y + o.h]];
      for (const [x, y] of pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    }
    return [a, b, c - a, d - b];
  };
  const fresh = [...def.nodes, ...def.edges].filter((o) => shown(o) && o.level === level && o.kind !== 'loop');
  const fresh2 = fresh.length ? fresh : def.nodes.filter((o) => shown(o) && o.level === level);
  const pad = cam.pad ?? 110;
  const grow = ([x, y, w, h]) => [x - pad, y - pad, w + 2 * pad, h + 2 * pad];
  const focus = cam.focus?.[level] || (fresh2.length ? grow(box(fresh2)) : null);
  // expand a rect to the slot's aspect ratio (centered), keep it at least minW wide, and keep it inside `full` when it fits
  const fit = ([x, y, w, h], A, clamp = true) => {
    w = Math.max(w, cam.minW ?? 900);
    if (w / h < A) { const nw = h * A; x -= (nw - w) / 2; w = nw; } else { const nh = w / A; y -= (nh - h) / 2; h = nh; }
    if (clamp) {
      const F = fit(full, A, false);
      if (w <= F[2]) x = Math.min(Math.max(x, F[0]), F[0] + F[2] - w);
      if (h <= F[3]) y = Math.min(Math.max(y, F[1]), F[1] + F[3] - h);
    }
    return [x, y, w, h];
  };
  const set = (r) => root.setAttribute('viewBox', r.map((v) => v.toFixed(1)).join(' '));
  const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  let raf = 0, wasHidden = true;
  const run = () => {
    const { width, height } = slot.getBoundingClientRect();
    if (!width || !height) { wasHidden = true; return; }
    const A = width / height;
    const F = fit(full, A, false);
    // keyframes: [time ms, rect]; the last one is where the camera rests
    let keys;
    if (level === 0 && cam.tour) {
      const nodes = def.nodes.filter((n) => shown(n)).sort((a, b) => a.x - b.x);
      const first = fit(grow(box([nodes[0]])), A), last = fit(grow(box([nodes[nodes.length - 1]])), A);
      keys = [[0, first], [500, first], [3300, last], [3900, last], [5100, F]];
    } else if (focus) {
      const R = fit(focus, A);
      keys = R[2] >= F[2] * 0.92 ? [[0, F]] : [[0, F], [700, F], [2000, R]];
    } else keys = [[0, F]];
    cancelAnimationFrame(raf);
    const end = keys[keys.length - 1][1];
    if (!wasHidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { set(end); return; }
    wasHidden = false;
    const t0 = performance.now();
    const tick = (now) => {
      const t = now - t0;
      let i = keys.findIndex(([kt]) => kt > t);
      if (i === -1) { set(end); root.dataset.cam = 'done'; return; }
      const [ta, ra] = keys[i - 1], [tb, rb] = keys[i];
      set(lerp(ra, rb, ease((t - ta) / (tb - ta))));
      raf = requestAnimationFrame(tick);
    };
    root.dataset.cam = 'moving';
    set(keys[0][1]);
    raf = requestAnimationFrame(tick);
  };
  slot._camRO?.disconnect();
  slot._camRO = new ResizeObserver(run);
  slot._camRO.observe(slot);
}
