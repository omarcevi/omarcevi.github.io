// Growing architecture diagram. Data (nodes/edges with a `level`) lives in the encrypted deck;
// this renderer shows everything up to `level` and animates what is new since `animateFrom`.
import { svg, assetUrl } from './util.js';

// def.compact (opt-in, e.g. { gx: 60, gy: 110 }): each level is laid out tight. Empty space between the boxes shown
// at that level shrinks to gx/gy, so early levels are close together and big. When a level adds boxes, the
// diagram first spreads from the previous layout to the new one (the gap opens), then the new boxes drop in.
export function renderDiagram(slot, def, opts = {}) {
  if (!def) return;
  if (!def.compact) return draw(slot, def, opts);
  const level = opts.level ?? 5, from = Math.min(opts.animateFrom ?? level - 1, level - 1);
  const B = layoutMap(def, level);
  const final = () => draw(slot, def, { ...opts, X: B.X, Y: B.Y });
  slot._growRO?.disconnect();
  cancelAnimationFrame(slot._growRaf);
  if (opts.tags || from < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return final();
  const A = layoutMap(def, from);
  const frame = (k) => draw(slot, def, { ...opts, level: from, animateFrom: from, styleLevel: level,
    X: (x) => A.X(x) + (B.X(x) - A.X(x)) * k, Y: (y) => A.Y(y) + (B.Y(y) - A.Y(y)) * k });
  frame(0);
  let shownBefore = false;
  slot._growRO = new ResizeObserver(() => {
    const visible = slot.getBoundingClientRect().width > 0;
    if (!visible) { shownBefore = false; cancelAnimationFrame(slot._growRaf); frame(0); return; }
    if (shownBefore) return;
    shownBefore = true;
    const HOLD = 250, SPREAD = 650, t0 = performance.now();
    const ease = (k) => 1 - Math.pow(1 - k, 3);
    const tick = (now) => {
      const t = now - t0 - HOLD;
      if (t >= SPREAD) { const r = final(); r.dataset.grow = 'done'; return; }
      frame(t <= 0 ? 0 : ease(t / SPREAD));
      slot._growRaf = requestAnimationFrame(tick);
    };
    slot._growRaf = requestAnimationFrame(tick);
  });
  slot._growRO.observe(slot);
}

// One axis: the ranges covered by visible boxes keep their size; each empty stretch between them shrinks to `gap`.
function axisMap(ranges, gap) {
  const r = ranges.filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  const merged = [];
  for (const [a, b] of r) { const m = merged[merged.length - 1]; if (m && a <= m[1]) m[1] = Math.max(m[1], b); else merged.push([a, b]); }
  if (!merged.length) return (x) => x;
  const src = [merged[0][0]], dst = [merged[0][0]];
  for (let i = 0; i < merged.length; i++) {
    const [a, b] = merged[i];
    if (i) { const g = a - merged[i - 1][1]; src.push(a); dst.push(dst[dst.length - 1] + Math.min(g, gap)); }
    src.push(b); dst.push(dst[dst.length - 1] + (b - a));
  }
  return (x) => {
    if (x <= src[0]) return x - src[0] + dst[0];
    for (let i = 1; i < src.length; i++) if (x <= src[i]) return dst[i - 1] + (x - src[i - 1]) * ((dst[i] - dst[i - 1]) / (src[i] - src[i - 1] || 1));
    return x - src[src.length - 1] + dst[dst.length - 1];
  };
}

function layoutMap(def, level) {
  const shown = (o) => o.level <= level && !(o.until != null && level >= o.until);
  // loops (dashed lanes) don't hold space open: they are mapped from their corners like everything else
  const boxes = def.nodes.filter((n) => shown(n) && n.kind !== 'loop');
  const { gx = 60, gy = 110 } = def.compact;
  return { X: axisMap(boxes.map((n) => [n.x, n.x + n.w]), gx), Y: axisMap(boxes.map((n) => [n.y, n.y + n.h]), gy) };
}

const LEVEL_COLOR = { 0: 'neutral', 1: 'blue', 2: 'red', 3: 'yellow', 4: 'green', 5: 'blue' };
const COLORS_NAVY = { neutral: '#c7ccd2', blue: '#57caff', red: '#ff7daf', yellow: '#ffd427', green: '#5cdb6d' };
// light theme: strokes and badges in the core colors; halftones only as box fills (CSS), never as text
const COLORS_LIGHT = { neutral: '#586778', blue: '#4285f4', red: '#ea4335', yellow: '#f9ab00', green: '#34a853' };
let COLORS = COLORS_NAVY;

function draw(slot, def, { level = 5, animateFrom = level - 1, tags = false, styleLevel = level, X = (x) => x, Y = (y) => y } = {}) {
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
  const isNew = (o) => o.level > animateFrom && o.level === level && level === styleLevel;
  // build-instructions grammar: earlier layers recede, the layer this slide adds is bright
  const prior = (o) => !tags && styleLevel > 0 && o.level < styleLevel;

  for (const e of def.edges) {
    if (!shown(e)) continue;
    const c = colorOf(e);
    const d = e.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
    const path = svg('path', {
      d, class: `dg-edge${e.dashed ? ' dashed' : ''}${isNew(e) ? ' enter' : ''}${prior(e) ? ' prior' : ''}`, stroke: COLORS[c],
      'marker-end': e.noArrow ? null : `url(#dg-arrow-${c})`, 'marker-start': e.both ? `url(#dg-arrow-${c})` : null,
    });
    gEdges.append(path);
    if (e.label) gEdges.append(svg('text', { x: X(e.label[1]), y: Y(e.label[2]), class: `dg-edge-label${isNew(e) ? ' enter' : ''}`, fill: COLORS[c], 'text-anchor': e.label[3] || 'middle' }, e.label[0]));
  }

  for (let n of def.nodes) {
    if (!shown(n)) continue;
    const c = colorOf(n);
    n = { ...n, x: X(n.x), y: Y(n.y), w: X(n.x + n.w) - X(n.x), h: Y(n.y + n.h) - Y(n.y) };
    const g = svg('g', { class: `dg-node k-${n.kind || 'box'} c-${c}${isNew(n) ? ' enter' : ''}${prior(n) ? ' prior' : (n.level === styleLevel && styleLevel > 0 && !tags ? ' current' : '')}`, 'data-id': n.id });
    const target = n.kind === 'loop' ? gLoops : gNodes;
    if (n.kind === 'loop') {
      g.append(svg('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 28, class: 'dg-loop', stroke: COLORS[c] }));
      g.append(svg('text', { x: n.x + (n.icon ? (def.badge?.r ?? 26) * 2 + 18 : 24), y: n.y + 34, class: 'dg-loop-label', fill: COLORS[c] }, n.label));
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
      // def.badge = { r, icon } enlarges the corner badges for one talk (default r 26, icon 32)
      const r = def.badge?.r ?? 26, s = def.badge?.icon ?? 32;
      const bx = n.kind === 'loop' ? n.x + r + 2 : n.x, by = n.y;
      g.append(svg('circle', { cx: bx, cy: by, r, class: 'dg-badge', fill: COLORS[c] }),
        svg('rect', { x: bx - s / 2, y: by - s / 2, width: s, height: s, fill: '#20344b', mask: `url(#${id})` }));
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
  for (const n of def.nodes) if (shown(n)) { x0 = Math.min(x0, X(n.x)); y0 = Math.min(y0, Y(n.y)); x1 = Math.max(x1, X(n.x + n.w)); y1 = Math.max(y1, Y(n.y + n.h)); }
  for (const e of def.edges) if (shown(e)) for (const [x, y] of e.pts) { x0 = Math.min(x0, X(x)); y0 = Math.min(y0, Y(y)); x1 = Math.max(x1, X(x)); y1 = Math.max(y1, Y(y)); }
  if (Number.isFinite(x0)) { const p = 30; root.setAttribute('viewBox', `${x0 - p} ${y0 - p} ${x1 - x0 + 2 * p} ${y1 - y0 + 2 * p}`); }
  slot.replaceChildren(root);
  return root;
}
