// Pipeline run animation: Issue → Planner → Coder → Reviewer → PR, one beat per click.
// The view is a pure function of the step, so going backward is as clean as going forward.
// run: { id, reconstructed?, issue: { ref, title }, pr: { ref, title }, beats: [{
//   lit?: node id, pass?: ['issue>planner', ...], card?: { from, kind, title, body, tone },
//   badge?: { node, text, tone }, clear?: true (drop earlier badges), iter?: '1 / 3', pr?: 'ok'|'bad', stamp?: text, all?: true }] }
// Optional: nodes: [{ id, label, kind: 'end'|'agent'|'code'|'gate', sub }] (default Issue → Planner → Coder → Reviewer → PR),
//   iterNode (default 'reviewer'), checkpoints: true (a marker on every edge), beat.back: 'a>b' (that edge flows backward).
// Text comes only from the decrypted deck.
import { el, assetUrl } from './util.js';

const NODES = [
  { id: 'issue', label: 'Issue', kind: 'end' },
  { id: 'planner', label: 'Planner', kind: 'agent' },
  { id: 'coder', label: 'Coder', kind: 'agent' },
  { id: 'reviewer', label: 'Reviewer', kind: 'agent' },
  { id: 'pr', label: 'PR', kind: 'end' },
];
// design-system icons per node id (a run's node may name its own `icon`)
const ICONS = { issue: 'assignment', planner: 'list', coder: 'code-dots', reviewer: 'find-in-page', tests: 'assessment', gate: 'person', pr: 'publish' };
const icon = (n) => { const name = n.icon || ICONS[n.id]; return name ? el('i', { class: 'ic pipe-ic', style: `--i:url(${assetUrl(`/talks/assets/icons/gde/${name}.svg`)})`, 'aria-hidden': 'true' }) : null; };

export class PipelineView {
  constructor(slot, run) {
    this.run = run || { beats: [{}] };
    this.slot = slot;
    const r = this.run;
    this.nodes = {}; this.edges = {}; this.badges = {};
    this.NODES = r.nodes || NODES;
    this.EDGES = this.NODES.slice(1).map((n, i) => `${this.NODES[i].id}>${n.id}`);
    const iterNode = r.iterNode || 'reviewer';
    const row = el('div', { class: `pipe-row n${this.NODES.length}${r.checkpoints ? ' checkpoints' : ''}` });
    this.NODES.forEach((n, i) => {
      if (i) {
        const id = this.EDGES[i - 1];
        const e = el('span', { class: 'pipe-edge', 'aria-hidden': 'true' });
        this.edges[id] = e; row.append(e);
      }
      const sub = n.sub ?? (n.id === 'issue' ? r.issue?.ref : n.id === 'pr' ? r.pr?.ref : null);
      const badge = el('span', { class: 'pipe-badge', hidden: true });
      const box = el('div', { class: `pipe-node ${n.kind}`, 'data-node': n.id }, [
        el('div', { class: 'pipe-head' }, [icon(n), el('p', { class: 'pipe-name' }, n.label)]),
        sub ? el('p', { class: 'pipe-sub' }, sub) : null,
        n.id === iterNode ? (this.iter = el('p', { class: 'pipe-iter', hidden: true })) : null,
        badge,
      ]);
      this.nodes[n.id] = box; this.badges[n.id] = badge; row.append(box);
    });
    this.cardFrom = el('p', { class: 'pipe-card-from' });
    this.cardTitle = el('p', { class: 'pipe-card-title' });
    this.cardBody = el('pre', { class: 'pipe-card-body' });
    this.card = el('div', { class: 'pipe-card', hidden: true }, [el('div', { class: 'pipe-card-head' }, [this.cardFrom, this.cardTitle]), this.cardBody]);
    this.stamp = el('p', { class: 'pipe-stamp', hidden: true });
    this.root = el('div', { class: 'pipe' }, [row, this.card, this.stamp,
      r.reconstructed ? el('p', { class: 'pipe-recon' }, typeof r.reconstructed === 'string' ? `reconstructed: ${r.reconstructed}` : 'reconstructed') : null]);
    slot.replaceChildren(this.root);
    this.last = -1;
  }

  get beats() { return this.run.beats.length; }

  go(step) {
    const k = Math.min(Math.max(0, step | 0), this.beats - 1);
    if (k === this.last) return;
    this.last = k;
    const st = { nodes: {}, edges: {}, badges: {}, card: null, iter: null, pr: null, stamp: null };
    this.run.beats.slice(0, k + 1).forEach((b) => {
      for (const id of Object.keys(st.nodes)) if (st.nodes[id] === 'active') st.nodes[id] = 'done';
      for (const id of Object.keys(st.edges)) if (st.edges[id] === 'active') st.edges[id] = 'done';
      if (b.all) { this.NODES.forEach((n) => { st.nodes[n.id] = 'done'; }); this.EDGES.forEach((e) => { st.edges[e] = 'done'; }); }
      if (b.clear) st.badges = {};
      if (b.lit) st.nodes[b.lit] = 'active';
      for (const e of [].concat(b.pass || [])) st.edges[e] = 'active';
      if (b.badge) st.badges[b.badge.node] = b.badge;
      if (b.card !== undefined) st.card = b.card;
      if (b.iter) st.iter = b.iter;
      if (b.pr) st.pr = b.pr;
      if (b.stamp) st.stamp = b.stamp;
    });
    for (const n of this.NODES) {
      const s = st.nodes[n.id] || 'idle';
      const box = this.nodes[n.id];
      box.classList.toggle('active', s === 'active'); box.classList.toggle('done', s === 'done');
      box.classList.toggle('pr-ok', n.id === 'pr' && st.pr === 'ok'); box.classList.toggle('pr-bad', n.id === 'pr' && st.pr === 'bad');
      const bd = st.badges[n.id];
      this.badges[n.id].hidden = !bd;
      if (bd) { this.badges[n.id].textContent = bd.text; this.badges[n.id].className = `pipe-badge tone-${bd.tone || 'bad'}${bd.stamp ? ' rubber' : ''}`; }
    }
    for (const e of this.EDGES) {
      const s = st.edges[e];
      this.edges[e].classList.toggle('active', s === 'active'); this.edges[e].classList.toggle('done', s === 'done');
    }
    const back = this.run.beats[k].back;
    for (const e of this.EDGES) this.edges[e].classList.toggle('back', back === true ? e === 'coder>reviewer' : back === e);
    if (this.iter) this.iter.hidden = !st.iter; if (st.iter && this.iter) this.iter.textContent = `loop ${st.iter}`;
    this.card.hidden = !st.card;
    if (st.card) {
      this.cardFrom.textContent = st.card.from || '';
      this.cardTitle.textContent = st.card.title || '';
      this.cardBody.textContent = st.card.body || '';
      this.card.className = `pipe-card tone-${st.card.tone || 'none'} kind-${st.card.kind || 'text'}`;
      this.card.classList.remove('enter'); void this.card.offsetWidth; this.card.classList.add('enter');
    }
    this.stamp.hidden = !st.stamp;
    if (st.stamp) { this.stamp.textContent = st.stamp; this.stamp.className = `pipe-stamp tone-${st.pr === 'ok' ? 'ok' : 'bad'}`; }
  }
}
