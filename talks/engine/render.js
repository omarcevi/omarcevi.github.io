// Slide rendering: builds (data-step), poll/results views, QR slots, diagrams, demos.
// Slide HTML comes from the decrypted deck (presenter-authored). Nothing from phones is ever rendered as text.
import { el, qrSvg, rewriteAssets } from './util.js';
import { renderDiagram } from './diagram.js';
import { DemoPlayer } from './demo.js';
import { PipelineView } from './pipeline.js';
import { renderMap, renderSteps } from './archmap.js';
import { mountWidget } from './widgets.js';

// UI strings on the projector; a deck with settings.lang 'tr' gets Turkish ones.
const STR = {
  en: { poll: 'Poll', of: 'of', vote: 'Vote on your phone', vote1: 'vote', votes: 'votes', sofar: ' so far', after: 'Results after voting', closed: 'Voting closed', offline: 'Live results unavailable', before: 'Before', afterT: 'After', change: 'Change', gain: 'Biggest gain', pts: 'pts' },
  tr: { poll: 'Anket', of: '/', vote: 'Telefonunuzdan oy verin', vote1: 'oy', votes: 'oy', sofar: '', after: 'Sonuçlar oylamadan sonra', closed: 'Oylama kapandı', offline: 'Canlı sonuçlar yok', before: 'Önce', afterT: 'Sonra', change: 'Değişim', gain: 'En çok artan', pts: 'puan' },
};
let S = STR.en;

export const STEP_COLORS = { 0: 'none', 1: 'blue', 2: 'red', 3: 'yellow', 4: 'green', 5: 'blue' };

export function applySteps(root, step) {
  root.querySelectorAll('[data-step]').forEach((n) => n.classList.toggle('built', step >= +n.dataset.step));
  root.querySelectorAll('[data-until]').forEach((n) => n.classList.toggle('gone', step >= +n.dataset.until));
  root.dataset.stepNow = step;
}

export class SlideView {
  // ctx: { live: () => LiveSession|null, liveUrl: () => string, publicUrl, onDemoStep }
  constructor(host, deck, ctx) {
    this.host = host; this.deck = deck; this.ctx = ctx;
    this.cur = null; this.node = null; this.cleanup = []; this.poll = null; this.demo = null; this.pipe = null; this.widgets = [];
    S = STR[deck.data.settings?.lang] || STR.en;
  }

  show(pos) {
    const changed = !this.cur || this.cur.slide !== pos.slide;
    const prev = this.cur;
    if (changed) this.mount(pos.slide, prev);
    this.cur = pos;
    applySteps(this.node, pos.step);
    if (this.demo) this.demo.go(pos.step, changed ? null : prev.step, { enter: changed && !!prev && prev.slide < pos.slide });
    if (this.poll) this.poll.setStep(pos.step);
    if (this.pipe) this.pipe.go(pos.step);
    for (const w of this.widgets) w.go(pos.step);
  }

  mount(i, prev) {
    this.cleanup.forEach((f) => f()); this.cleanup = []; this.poll = null; this.demo = null; this.pipe = null; this.widgets = [];
    const s = this.deck.slides[i];
    const node = el('section', { class: `slide type-${s.type} accent-${s.accent || 'none'}`, 'data-id': s.id, 'data-index': i });
    node.innerHTML = rewriteAssets(s.html || '');
    this.host.replaceChildren(node);
    this.node = node;

    // architecture map: a slot in the slide (large variants) or the strip across the top of the canvas
    const set = this.deck.data.settings || {};
    const draw = (variant) => (set.steps
      ? renderSteps(set.steps, s.map, { variant, style: set.stepStyle || 'bar' })
      : renderMap(set.archmap, s.map, { variant }));
    if ((set.steps || set.archmap) && s.map != null) {
      const slots = node.querySelectorAll('[data-archmap]');
      if (slots.length) slots.forEach((slot) => slot.replaceChildren(draw(slot.dataset.archmap || 'big')));
      else { node.classList.add('has-map'); node.prepend(el('div', { class: 'map-strip' }, draw('strip'))); }
    }
    node.querySelectorAll('[data-qr]').forEach((slot) => {
      const which = slot.dataset.qr;
      // data-qr="url" + data-qr-url: a fixed link from the deck (e.g. a repo); otherwise the public deck or the live join link
      const draw = () => slot.replaceChildren(qrSvg(which === 'url' ? slot.dataset.qrUrl : which === 'public' ? this.ctx.publicUrl : this.ctx.liveUrl()));
      draw();
      if (which === 'live') { const f = () => draw(); addEventListener('live-code', f); this.cleanup.push(() => removeEventListener('live-code', f)); }
    });
    // live "N joined" counter (slide with the join QR): counts up as phones scan the code
    node.querySelectorAll('[data-joined]').forEach((slot) => {
      const set = (n, bump) => {
        if (!Number.isInteger(n)) return;
        slot.textContent = String(n);
        if (bump) { slot.classList.remove('bump'); void slot.offsetWidth; slot.classList.add('bump'); }
      };
      set(window.__joined ?? 0, false);
      const f = (e) => set(e.detail, true);
      addEventListener('live-joined', f); this.cleanup.push(() => removeEventListener('live-joined', f));
    });
    node.querySelectorAll('[data-diagram]').forEach((slot) => {
      const level = +slot.dataset.diagram;
      const fromLevel = prev && this.deck.slides[prev.slide]?.diagramLevel != null && prev.slide < i ? this.deck.slides[prev.slide].diagramLevel : level - 1;
      renderDiagram(slot, this.deck.data.diagram, { level, animateFrom: Math.min(fromLevel, level - 1), tags: slot.hasAttribute('data-tags') });
    });
    if (s.type === 'poll') {
      const polls = this.deck.slides.filter((x) => x.type === 'poll');
      this.poll = new PollView(node, s.poll, this.ctx, { index: polls.indexOf(s) + 1, count: polls.length });
    }
    if (s.type === 'results') this.mountResults(node, s);
    if (s.type === 'demo') this.demo = new DemoPlayer(node.querySelector('.demo-root') || node, this.deck.data.demos[s.demo]);
    const pslot = node.querySelector('[data-pipeline]');
    if (pslot) this.pipe = new PipelineView(pslot, this.deck.data.pipelines?.[pslot.dataset.pipeline]);
    node.querySelectorAll('[data-widget]').forEach((slot) => { const w = mountWidget(slot, this.deck.data.widgets?.[slot.dataset.widget]); if (w) this.widgets.push(w); });
    if (this.poll) this.cleanup.push(() => this.poll.destroy());
  }

  mountResults(node, s) {
    const [aId, bId] = s.compare;
    const a = this.deck.pollDef(aId), b = this.deck.pollDef(bId);
    const cols = node.querySelector('.results-root') || node;
    const scale = a.scale !== false && !!a.scale;
    const left = new Bars(a.labels, { scale, title: S.before, short: scale });
    const right = new Bars(b.labels, { scale, title: S.afterT, short: scale });
    const delta = el('div', { class: 'delta' }, [el('p', { class: 'label' }, scale ? S.change : S.gain), el('p', { class: 'stat delta-val' }, '–'),
      scale ? null : el('p', { class: 'title delta-opt' }, '')]);
    const offline = el('p', { class: 'live-unavailable', hidden: true }, S.offline);
    if (this.ctx.staticVotes) offline.textContent = '';
    cols.append(el('div', { class: `results-grid${scale ? '' : ' shift'}` }, [left.node, delta, right.node]), offline);
    left.reveal(true); right.reveal(true);
    const pct = (c) => { const t = c.reduce((x, y) => x + y, 0); return c.map((v) => (t ? (v / t) * 100 : 0)); };
    const upd = () => {
      if (!scale) {
        const pa = pct(left.counts), pb = pct(right.counts);
        const tot = right.counts.reduce((x, y) => x + y, 0) && left.counts.reduce((x, y) => x + y, 0);
        let best = -1, gain = 0;
        pb.forEach((v, i) => { if (v - pa[i] > gain) { gain = v - pa[i]; best = i; } });
        const v = delta.querySelector('.delta-val');
        v.textContent = tot && best >= 0 ? `+${Math.round(gain)} ${S.pts}` : '–';
        v.classList.toggle('up', !!tot && best >= 0);
        delta.querySelector('.delta-opt').textContent = tot && best >= 0 ? b.labels[best] : '';
        right.rows.forEach((r, i) => r.row.classList.toggle('gain', !!tot && i === best));
        return;
      }
      const d = left.avg != null && right.avg != null ? right.avg - left.avg : null;
      const v = delta.querySelector('.delta-val');
      v.textContent = d == null ? '–' : `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`;
      v.classList.toggle('up', d != null && d > 0);
    };
    const hook = () => {
      if (this.ctx.staticVotes) {
        const sa = this.ctx.staticVotes[aId], sb = this.ctx.staticVotes[bId];
        if (sa) left.set(sa); if (sb) right.set(sb); upd();
        return;
      }
      const live = this.ctx.live();
      offline.hidden = !!(live && live.online);
      if (!live || !live.runId) return;
      this.cleanup.push(live.watchVotes(aId, a.labels.length, (c) => { if (c) { left.set(c); upd(); } }));
      this.cleanup.push(live.watchVotes(bId, b.labels.length, (c) => { if (c) { right.set(c); upd(); } }));
    };
    hook();
  }
}

// Horizontal bars with counts and percentages. Renders only numbers + labels from the deck.
export class Bars {
  constructor(labels, { scale = false, title = null, short = false } = {}) {
    if (short) labels = labels.map((l) => String(l).split(' ·')[0]);
    this.labels = labels; this.scale = scale; this.counts = labels.map(() => 0); this.avg = null;
    this.rows = labels.map((l) => {
      const fill = el('div', { class: 'bar-fill' });
      const n = el('span', { class: 'bar-n' }, '0');
      const pct = el('span', { class: 'bar-pct' }, '0%');
      const row = el('div', { class: 'bar-row' }, [el('div', { class: 'bar-label' }, l), el('div', { class: 'bar-track' }, fill), el('div', { class: 'bar-num' }, [n, pct])]);
      return { row, fill, n, pct };
    });
    this.total = el('span', { class: 'bars-total-n' }, '0');
    this.avgEl = el('p', { class: 'stat bars-avg' }, '–');
    this.node = el('div', { class: 'bars concealed' }, [
      title ? el('p', { class: 'bars-title' }, title) : null,
      el('div', { class: 'bars-rows' }, this.rows.map((r) => r.row)),
      el('div', { class: 'bars-foot' }, [
        el('p', { class: 'bars-total' }, [this.total, ` ${S.votes}`]),
        scale ? el('div', { class: 'bars-avg-wrap empty' }, [el('p', { class: 'label' }, 'avg'), this.avgEl]) : null,
      ]),
    ]);
  }
  set(counts) {
    this.counts = counts;
    const total = counts.reduce((a, b) => a + b, 0);
    const max = Math.max(1, ...counts);
    this.rows.forEach((r, i) => {
      r.fill.style.width = `${(counts[i] / max) * 100}%`;
      r.n.textContent = counts[i];
      r.pct.textContent = `${total ? Math.round((counts[i] / total) * 100) : 0}%`;
    });
    this.total.textContent = total;
    this.avg = total ? counts.reduce((a, c, i) => a + c * (i + 1), 0) / total : null;
    this.avgEl.textContent = this.avg == null ? '–' : `${this.avg.toFixed(1)}`;
    this.avgEl.parentElement?.classList.toggle('empty', this.avg == null);
  }
  reveal(on) { this.node.classList.toggle('concealed', !on); }
}

// Poll slide (layout P2): a solid color panel with the question and the join QR on the left;
// the options as numbered rows on the right from the start. Revealing fills each row like a bar.
class PollView {
  constructor(node, poll, ctx, meta = {}) {
    this.ctx = ctx; this.poll = poll; this.unsub = null; this.counts = poll.labels.map(() => 0); this.revealed = false;
    const root = node.querySelector('.poll-root') || node;
    node.classList.add(poll.game ? 'poll-game' : 'poll-p2');
    this.qr = el('div', { class: 'qr-slot pv-qr' });
    const drawQr = () => this.qr.replaceChildren(qrSvg(ctx.liveUrl()));
    drawQr();
    this.onCode = drawQr;
    addEventListener('live-code', this.onCode);
    const scaleLabels = poll.labels.every((x, k) => String(x).startsWith(String(k + 1)));
    this.rows = poll.labels.map((l, i) => {
      const text = scaleLabels ? String(l).replace(new RegExp(`^${i + 1}\\s*·?\\s*`), '') : String(l);
      const fill = el('div', { class: 'pv-fill' });
      const pct = el('i', { class: 'pv-pct' }, '');
      const row = el('div', { class: 'pv-row' }, [fill, el('b', {}, String(i + 1)), el('span', {}, text), pct]);
      return { row, fill, pct };
    });
    this.total = el('span', { class: 'pv-total' }, `0 ${S.votes}${S.sofar}`);
    this.right = el('span', { class: 'pv-right' }, S.after);
    this.offline = el('p', { class: 'pv-offline', hidden: true }, S.offline);
    root.append(
      el('div', { class: 'pv-left' }, [
        el('p', { class: 'pv-kicker' }, poll.kicker || (meta.index ? `${S.poll} · ${meta.index} ${S.of} ${meta.count}` : S.poll)),
        el('h1', { class: 'pv-q' }, poll.question),
        el('div', { class: 'pv-foot' }, [this.qr, el('p', { class: 'pv-cta' }, [S.vote, el('small', {}, 'omarcevi.dev/live')])]),
      ]),
      el('div', { class: 'pv-main' }, [el('div', { class: 'pv-rows' }, this.rows.map((r) => r.row)), el('div', { class: 'pv-meta' }, [this.total, this.right]), this.offline]),
    );
    this.attach();
    this.onLive = () => this.attach();
    addEventListener('live-status', this.onLive);
  }
  attach() {
    if (this.ctx.staticVotes) { const c = this.ctx.staticVotes[this.poll.id]; if (c) this.set(c); return; }
    const live = this.ctx.live();
    this.offline.hidden = !!(live && live.online && live.runId);
    if (!live || !live.runId || this.unsub) return;
    this.unsub = live.watchVotes(this.poll.id, this.poll.labels.length, (c) => { if (c) this.set(c); });
    this.pollUnsub = live.fb.F.onSnapshot(live.ref(`talks/${live.talkId}/runs/${live.runId}/polls/${this.poll.id}`), (snap) => {
      this.closed = snap.data()?.open === false; this.paint();
    }, () => {});
  }
  set(counts) { this.counts = counts; this.paint(); }
  paint() {
    const total = this.counts.reduce((a, b) => a + b, 0);
    const max = Math.max(1, ...this.counts);
    const top = total ? this.counts.indexOf(Math.max(...this.counts)) : -1;
    this.rows.forEach((r, i) => {
      r.fill.style.width = this.revealed ? `${(this.counts[i] / max) * 100}%` : '0%';
      r.pct.textContent = this.revealed ? `${total ? Math.round((this.counts[i] / total) * 100) : 0}%` : '';
      r.row.classList.toggle('top', this.revealed && i === top);
    });
    const avg = total ? (this.counts.reduce((a, c, i) => a + c * (i + 1), 0) / total).toFixed(1) : null;
    this.total.textContent = `${total} ${total === 1 ? S.vote1 : S.votes}${this.revealed ? '' : S.sofar}`;
    if (this.revealed) this.right.replaceChildren(...(this.poll.scale && avg ? ['avg ', el('b', {}, avg)] : []));
    else this.right.textContent = this.closed ? S.closed : S.after;
  }
  setStep(step) { this.revealed = step >= 1; this.paint(); }
  destroy() { if (this.unsub) this.unsub(); if (this.pollUnsub) this.pollUnsub(); removeEventListener('live-status', this.onLive); removeEventListener('live-code', this.onCode); }
}
