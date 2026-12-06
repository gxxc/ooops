/* PROTOTYPE — 架构图 + 能力矩阵（graph A 与 graph C 合并成同一页）。
   上半：固定架构图 + 工作流高亮；下半：能力域矩阵表 + 详情条。 */

import { $, on, esc, store, renderStateBar, cycleMastery, masteryLabel, toggleTheme, exportState, importState, initFlag } from './core.js';
import { MODES, DOMAINS, NODES, EDGES, TOPICS } from './data.js';
import { renderArch, renderFlowBar, renderFlowSteps, cardById } from './archview.js';
import { CARDS } from './arch.js';

store.load();
initFlag();
const params = new URLSearchParams(location.search);
if (params.get('flow')) store.state.flow = params.get('flow');

const nodeById = Object.fromEntries(NODES.map((n) => [n.id, n]));
const modeEdge = { learn: 'prereq', fault: 'fail', cka: 'flow' };

/* 架构图卡片 → 图谱节点（用于点击联动） */
const CARD_TO_NODE = { kubectl: 'api', api: 'api', sched: 'sched', cm: 'cm', etcd: 'etcd', kubelet: 'kubelet', pod: 'pod', cri: 'cri', proxy: 'pod', cni: 'pod', coredns: 'pod', metrics: 'cm', ingress: 'pod', ccm: 'cm' };

function topicCard(tid) {
  const t = TOPICS[tid];
  const m = store.state.mastery[t.node] || 'todo';
  return `<div class="card card-p">
    <div class="row wrap" style="gap:6px;margin-bottom:8px">
      <span class="tag info"><span>专题</span></span>
      <span class="chip"><span class="dot ${m}"></span>${masteryLabel[m]}</span>
      <span class="chip">${t.readMin} min</span>
      <button class="btn sm ghost" data-mastery="${t.node}">切换掌握状态</button>
    </div>
    <div class="h2">${esc(t.title)}</div>
    <p class="muted" style="margin:6px 0 0">${esc(t.mech.lede)}</p>
    <div class="delta" style="margin-top:10px"><b>Δ ${t.delta.from}</b><span>${esc(t.delta.text)}</span></div>
    <div class="row wrap" style="margin-top:12px">
      <a class="btn on" href="topic.html?topic=${tid}">打开三视图</a>
      <a class="btn" href="topic.html?topic=${tid}&amp;view=ops">生产运维</a>
      <a class="btn" href="topic.html?topic=${tid}&amp;view=cka">CKA 实战</a>
    </div>
  </div>`;
}

function blastCard(n) {
  return `<div class="card card-p" style="border-left:3px solid var(--fail)">
    <div class="h3" style="color:var(--fail)">故障爆炸半径 · ${esc(n.name)}</div>
    <div style="margin-top:4px">${esc(n.blast)}</div></div>`;
}

function modeSwitch() {
  return `<div class="modeswitch">${MODES.map((m) => `<button data-mode="${m.key}" class="${store.state.mode === m.key ? 'on' : ''}" title="${m.hint}">${m.name}</button>`).join('')}</div>`;
}

function archSection() {
  const flow = store.state.flow || '';
  const n = nodeById[store.state.node];
  return `<section class="arch-wrap">
    ${renderFlowBar(flow)}
    <div class="arch-stage">
      <div>
        <div class="arch-box">${renderArch(flow)}</div>
        <div class="legend">
          <span><i style="border-color:var(--flow)"></i>运行时流转</span>
          <span><i style="border-color:var(--prereq);border-top-style:dashed"></i>依赖 / 支撑</span>
          <span><i style="border-color:var(--fail);border-top-style:dotted"></i>故障传导</span>
          <span class="dim">点击组件卡可联动下方矩阵与专题</span>
        </div>
      </div>
      <div class="arch-side">
        ${renderFlowSteps(flow)}
        ${store.state.mode === 'fault' ? blastCard(n) : ''}
        ${topicCard(n.topic)}
      </div>
    </div>
  </section>`;
}

function matrixSection() {
  const rows = NODES.filter((n) => store.state.mode !== 'cka' || n.cka >= 2);
  const n = nodeById[store.state.node];
  const t = TOPICS[n.topic];
  return `<section>
    <div class="matrix-head">
      <span class="h3">能力矩阵</span>
      ${modeSwitch()}
      <span class="chip on">节点 ${rows.length}</span>
      <span class="chip">已掌握 ${Object.values(store.state.mastery).filter((m) => m === 'done').length}</span>
      <span class="grow"></span>
      <span class="dim mono">点击行选中 · 点击 mastery 切换状态</span>
    </div>
    <div class="matrix">
      <div class="rail">
        <div class="h3" style="margin-bottom:6px">能力域</div>
        ${DOMAINS.map((d) => `<button class="d ${d.state === 'active' ? 'on' : ''}"><b>${esc(d.name)}</b><div class="dim mono">${d.count} · ${d.state}</div></button>`).join('')}
      </div>
      <div>
        <table class="mx">
          <thead><tr><th>节点</th><th>层</th><th>上游 / 下游</th><th>故障爆炸半径</th><th>CKA</th><th>掌握</th></tr></thead>
          <tbody>
          ${rows.map((r) => {
            const ins = EDGES.filter((e) => e.t === r.id).map((e) => `<span class="tag ${e.type}"><span>${esc(nodeById[e.s].name)}</span></span>`);
            const outs = EDGES.filter((e) => e.s === r.id).map((e) => `<span class="tag ${e.type}"><span>${esc(nodeById[e.t].name)}</span></span>`);
            const m = store.state.mastery[r.id] || 'todo';
            return `<tr class="${store.state.node === r.id ? 'sel' : ''}" data-node="${r.id}">
              <td><b>${esc(r.name)}</b>${r.delta ? `<div class="tag warn" style="margin-top:4px"><span>Δ ${esc(r.delta)}</span></div>` : ''}</td>
              <td class="dim">${esc(r.layer)}</td>
              <td><div class="cell-flow">${ins.join('')}</div><div class="cell-flow" style="margin-top:4px">${outs.join('')}</div></td>
              <td class="muted" style="max-width:300px">${esc(r.blast)}</td>
              <td><span class="tag cka"><span>×${r.cka}</span></span></td>
              <td><span class="chip" data-mastery="${r.id}" style="cursor:pointer"><span class="dot ${m}"></span>${masteryLabel[m]}</span></td>
            </tr>`;
          }).join('')}
          </tbody>
        </table>
        <div class="mx-drawer">
          <div class="row"><span class="h3">${esc(n.name)} → ${esc(t.title)}</span><span class="grow"></span>
            <a class="btn sm on" href="topic.html?topic=${n.topic}">打开三视图</a></div>
          <div class="row wrap" style="margin-top:8px">
            <span class="tag flow"><span>机制</span></span><span class="muted" style="flex:1;min-width:240px">${esc(t.mech.lede)}</span>
          </div>
          <div class="row wrap" style="margin-top:6px">
            <span class="tag fail"><span>运维</span></span><span class="muted" style="flex:1;min-width:240px">${esc(t.ops.boundary)}</span>
          </div>
          <div class="row wrap" style="margin-top:6px">
            <span class="tag cka"><span>CKA</span></span><span class="muted" style="flex:1;min-width:240px">${esc(t.cka.lede)}</span>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

function render() {
  const n = nodeById[store.state.node];
  $('#app').innerHTML = `<div class="topbar">
      <span class="brand">OOOPS<i>/</i>CONTROL-PLANE</span>
      <span class="chip">${esc(n.layer)}</span>
      <span class="grow"></span>
      <button class="btn sm" data-pal>检索 <span class="kbd">Ctrl K</span></button>
      <button class="btn sm ghost" data-theme-toggle>主题</button>
      <button class="btn sm ghost" data-export>导出</button>
      <button class="btn sm ghost" data-import>导入</button>
    </div>
    ${archSection()}
    ${matrixSection()}
    <div class="statebar" id="statebar" style="border-radius:0;border-left:0;border-right:0"></div>`;
  renderStateBar();
}
render();

on(document, 'click', '[data-node]', (e, t) => {
  if (e.target.closest('[data-mastery]')) return;
  const n = nodeById[t.dataset.node];
  store.set({ node: n.id, topic: n.topic });
  render();
});
on(document, 'click', '[data-card]', (e, t) => {
  const nid = CARD_TO_NODE[t.dataset.card];
  if (!nid) return;
  store.set({ node: nid, topic: nodeById[nid].topic });
  render();
});
on(document, 'click', '[data-flow]', (e, t) => {
  const f = t.dataset.flow;
  store.set({ flow: store.state.flow === f ? '' : f });
  render();
});
on(document, 'click', '[data-mode]', (e, t) => { store.set({ mode: t.dataset.mode }); render(); });
on(document, 'click', '[data-mastery]', (e, t) => { e.stopPropagation(); cycleMastery(t.dataset.mastery); render(); });
on(document, 'click', '[data-theme-toggle]', toggleTheme);
on(document, 'click', '[data-export]', exportState);
on(document, 'click', '[data-import]', importState);

/* command palette */
const index = (() => {
  const seen = new Set();
  const add = (it) => { const key = it.k + '|' + it.t; if (!seen.has(key)) { seen.add(key); return it; } };
  return [
    ...DOMAINS.map((d) => ({ k: '能力域', t: d.name })),
    ...NODES.map((n) => ({ k: '节点', t: n.name, node: n.id })),
    ...CARDS.map((c) => ({ k: '组件', t: c.name, card: c.id })),
    ...Object.entries(TOPICS).map(([id, t]) => ({ k: '专题', t: t.title, topic: id })),
    ...Object.entries(TOPICS).flatMap(([id, t]) => t.ops.sym.map((s) => ({ k: '症状', t: s, topic: id }))),
    ...Object.entries(TOPICS).flatMap(([id, t]) => t.cka.blocks.map((b) => ({ k: '命令', t: b.c.split('\n')[0], topic: id }))),
  ].map(add).filter(Boolean);
})();
const pal = $('#pal'), pin = $('#pal-input'), plist = $('#pal-list');
function paintPal(q = '') {
  const hits = index.filter((i) => i.t.toLowerCase().includes(q.toLowerCase())).slice(0, 12);
  plist.innerHTML = hits.map((h, i) => `<div class="it ${i === 0 ? 'on' : ''}" data-i="${index.indexOf(h)}"><span class="k">${h.k}</span><span>${esc(h.t)}</span></div>`).join('') || '<div class="it dim">无结果</div>';
}
function openPal() { pal.classList.add('open'); pin.value = ''; paintPal(); pin.focus(); }
on(document, 'click', '[data-pal]', openPal);
pal.addEventListener('click', (e) => { if (e.target === pal) pal.classList.remove('open'); });
pin.addEventListener('input', () => paintPal(pin.value));
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPal(); }
  if (e.key === 'Escape') pal.classList.remove('open');
});
on(plist, 'click', '.it', (e, t) => {
  const h = index[Number(t.dataset.i)];
  if (!h) return;
  pal.classList.remove('open');
  if (h.topic) { location.href = `topic.html?topic=${h.topic}`; return; }
  if (h.node) { store.set({ node: h.node, topic: nodeById[h.node].topic }); render(); }
  if (h.card) {
    const nid = CARD_TO_NODE[h.card];
    if (nid) { store.set({ node: nid, topic: nodeById[nid].topic }); render(); }
  }
});
