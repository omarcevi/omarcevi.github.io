// Click-driven widgets for slides: one beat per click, the view is a pure function of the step (back = clean).
// Data lives in the encrypted deck (deck.data.widgets[id]); text comes only from the deck.
//   ranked     ranked list of retrieved chunks with a top-k cutoff; cards re-sort with a FLIP-style move
//   waterfall  latency timeline of one request; bars slide between layouts
//   bluegreen  index-v7 / index-v8 behind an alias, eval gate, switch, rollback
import { el, svg } from './util.js';

export function mountWidget(slot, def) {
  if (!def) return null;
  const K = { ranked: RankedView, waterfall: WaterfallView, bluegreen: BlueGreenView }[def.kind];
  return K ? new K(slot, def) : null;
}

// ---------- ranked list ----------
// def: { kind:'ranked', cutoff: 5, max: 8, cards: { id: { text, src, meta? } },
//        beats: [{ label, order: [id…], hl: id, more: 42, scores: { id: 0.81 }, src: { id: 'both' }, caption, merge?: [id…] }] }
class RankedView {
  constructor(slot, def) {
    this.def = def; this.max = def.max || 8; this.cutoff = def.cutoff ?? 5;
    this.rowH = def.rowH || 84; this.gap = def.gap || 12;
    this.label = el('p', { class: 'rk-label' });
    this.list = el('div', { class: 'rk-list', style: `height:${this.max * (this.rowH + this.gap) + 60}px` });
    this.cut = el('div', { class: 'rk-cut' }, [el('span', {}, def.cutoffLabel || `top-${this.cutoff}`)]);
    this.moreEl = el('p', { class: 'rk-more' });
    this.caption = el('p', { class: 'rk-caption' });
    this.cards = {};
    for (const [id, c] of Object.entries(def.cards)) {
      const n = el('span', { class: 'rk-n' });
      const score = el('span', { class: 'rk-score' });
      const src = el('span', { class: 'rk-src' });
      const node = el('div', { class: 'rk-card', 'data-id': id, style: `height:${this.rowH}px` }, [
        n, el('div', { class: 'rk-body' }, [el('p', { class: 'rk-text' }, c.text), c.meta ? el('p', { class: 'rk-meta' }, c.meta) : null]), src, score,
      ]);
      this.cards[id] = { node, n, score, src, def: c };
      this.list.append(node);
    }
    this.list.append(this.cut, this.moreEl);
    slot.classList.add('rk');
    slot.replaceChildren(this.label, this.list, this.caption);
    this.last = -1;
  }
  go(step) {
    const k = Math.min(Math.max(0, step | 0), this.def.beats.length - 1);
    if (k === this.last) return;
    const first = this.last < 0;
    this.last = k;
    const b = this.def.beats[k];
    this.label.textContent = b.label || '';
    this.caption.textContent = b.caption || '';
    this.caption.classList.toggle('on', !!b.caption);
    const order = (b.order || []).slice(0, this.max);
    const y = (i) => i * (this.rowH + this.gap) + (i >= this.cutoff ? 44 : 0);
    for (const [id, c] of Object.entries(this.cards)) {
      const i = order.indexOf(id);
      const on = i >= 0;
      c.node.classList.toggle('on', on);
      c.node.classList.toggle('hl', on && b.hl === id);
      c.node.classList.toggle('below', on && i >= this.cutoff);
      if (first) c.node.style.transition = 'none';
      if (on) {
        c.node.style.transform = `translateY(${y(i)}px)`;
        c.n.textContent = String(i + 1 + (b.offset?.[id] || 0));
        if (b.rank?.[id]) c.n.textContent = String(b.rank[id]);
      } else if (first || !c.node.style.transform) c.node.style.transform = `translateY(${y(order.length)}px)`;
      const sc = b.scores?.[id];
      c.score.textContent = sc == null ? '' : typeof sc === 'number' ? sc.toFixed(2) : sc;
      const s = b.src?.[id] || c.def.src || '';
      c.src.textContent = s; c.src.className = `rk-src s-${s.replace(/\W+/g, '').toLowerCase()}`; c.src.hidden = !s;
      if (first) { void c.node.offsetWidth; c.node.style.transition = ''; }
    }
    const cutAt = Math.min(this.cutoff, order.length);
    this.cut.style.transform = `translateY(${cutAt * (this.rowH + this.gap) + 6}px)`;
    this.cut.hidden = order.length <= this.cutoff && !b.showCut;
    this.moreEl.textContent = b.more ? `… ${b.more} more` : '';
    this.moreEl.style.transform = `translateY(${y(order.length)}px)`;
  }
}

// ---------- latency waterfall ----------
// def: { kind:'waterfall', scale: 900, unit: 'ms', rows: [{ id, label }],
//        beats: [{ bars: { id: [start, dur] | null }, total, note, skipped: [id] }] }
class WaterfallView {
  constructor(slot, def) {
    this.def = def;
    this.rows = {};
    const grid = el('div', { class: 'lw-rows' });
    for (const r of def.rows) {
      const bar = el('div', { class: 'lw-bar' }, [el('span', { class: 'lw-ms' })]);
      const row = el('div', { class: 'lw-row' }, [el('p', { class: 'lw-label' }, r.label), el('div', { class: 'lw-track' }, bar)]);
      this.rows[r.id] = { row, bar, ms: bar.firstChild };
      grid.append(row);
    }
    const ticks = el('div', { class: 'lw-axis' });
    for (let t = 0; t <= def.scale; t += def.tick || 100) ticks.append(el('span', { style: `left:${(t / def.scale) * 100}%` }, `${t}`));
    this.total = el('p', { class: 'lw-total' });
    this.note = el('p', { class: 'lw-note' });
    slot.classList.add('lw');
    slot.replaceChildren(grid, el('div', { class: 'lw-axis-row' }, [el('span', { class: 'lw-axis-pad' }), ticks]), el('div', { class: 'lw-foot' }, [this.total, this.note]));
    this.last = -1;
  }
  go(step) {
    const k = Math.min(Math.max(0, step | 0), this.def.beats.length - 1);
    if (k === this.last) return;
    this.last = k;
    const b = this.def.beats[k], S = this.def.scale;
    for (const r of this.def.rows) {
      const v = b.bars?.[r.id];
      const x = this.rows[r.id];
      x.row.classList.toggle('skipped', (b.skipped || []).includes(r.id));
      x.row.classList.toggle('par', (b.parallel || []).includes(r.id));
      if (!v) { x.bar.style.left = '0%'; x.bar.style.width = '0%'; x.bar.classList.remove('on'); x.ms.textContent = ''; continue; }
      x.bar.classList.add('on');
      x.bar.style.left = `${(v[0] / S) * 100}%`;
      x.bar.style.width = `${Math.max(0.4, (v[1] / S) * 100)}%`;
      x.ms.textContent = `${v[1]} ms`;
    }
    this.total.textContent = b.total || '';
    this.note.textContent = b.note || '';
  }
}

// ---------- blue/green index ----------
// def: { kind:'bluegreen', alias, a: { name, sub }, b: { name, sub }, gate: { metric, a, b, pass }, rollback, beats: [{ live:'a'|'b', b:'hidden'|'building'|'ready', gate:false|true, rollback:false|true, note }] }
class BlueGreenView {
  constructor(slot, def) {
    this.def = def;
    const box = (x, cls) => el('div', { class: `bg-ix ${cls}` }, [el('p', { class: 'bg-name' }, x.name), el('p', { class: 'bg-sub' }, x.sub), el('div', { class: 'bg-prog' }, el('i'))]);
    this.A = box(def.a, 'bg-a'); this.B = box(def.b, 'bg-b');
    this.alias = el('div', { class: 'bg-alias' }, [el('span', { class: 'bg-alias-k' }, 'alias'), el('b', {}, def.alias)]);
    const arrows = svg('svg', { class: 'bg-arrows', viewBox: '0 0 1000 220', preserveAspectRatio: 'none' }, [
      svg('path', { class: 'bg-arr to-a', d: 'M500,10 C500,110 250,110 250,210' }),
      svg('path', { class: 'bg-arr to-b', d: 'M500,10 C500,110 750,110 750,210' }),
    ]);
    const g = def.gate;
    this.gate = el('div', { class: 'bg-gate' }, [
      el('p', { class: 'bg-gate-t' }, g.title || 'Eval gate'),
      el('div', { class: 'bg-gate-rows' }, [
        el('div', { class: 'bg-g-row' }, [el('span', {}, def.a.name), el('div', { class: 'bg-g-track' }, el('i', { style: `width:${g.a * 100}%` })), el('b', {}, g.a.toFixed(2))]),
        el('div', { class: 'bg-g-row b' }, [el('span', {}, def.b.name), el('div', { class: 'bg-g-track' }, el('i', { style: `width:${g.b * 100}%` })), el('b', {}, g.b.toFixed(2))]),
      ]),
      el('p', { class: 'bg-gate-m' }, [g.metric, el('span', { class: 'bg-pass' }, g.pass || '✓ passed')]),
    ]);
    this.rb = el('div', { class: 'bg-rollback' }, [el('span', {}, def.rollback || 'rollback')]);
    this.note = el('p', { class: 'bg-note' });
    slot.classList.add('bg');
    slot.replaceChildren(el('div', { class: 'bg-top' }, this.alias), arrows, el('div', { class: 'bg-row' }, [this.A, this.gate, this.B]), this.rb, this.note);
    this.root = slot; this.last = -1;
  }
  go(step) {
    const k = Math.min(Math.max(0, step | 0), this.def.beats.length - 1);
    if (k === this.last) return;
    this.last = k;
    const b = this.def.beats[k];
    this.root.dataset.live = b.live || 'a';
    this.root.dataset.b = b.b || 'hidden';
    this.root.classList.toggle('gate-on', !!b.gate);
    this.root.classList.toggle('rb-on', !!b.rollback);
    this.note.textContent = b.note || '';
  }
}
