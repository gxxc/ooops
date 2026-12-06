/* PROTOTYPE — 图谱工作台. Three structurally different variants on one route, switched by ?variant=.
   A  分屏工作台：左画布 + 右常驻专题栏（默认）
   B  画布优先：全屏图谱 + 悬浮 HUD + 抽屉式检查器
   C  无画布：能力域矩阵表 + 底部详情条（可扫读/可排序） */

import { $, $$, on, esc, store, renderStateBar, cycleMastery, masteryLabel, toggleTheme, exportState, importState, initSwitcher } from './core.js';
import { MODES, DOMAINS, NODES, EDGES, TOPICS } from './data.js';

store.load();

const VARIANTS = [
  { key: 'A', name: '分屏工作台（画布 + 常驻侧栏）' },
  { key: 'B', name: '画布优先（悬浮 HUD + 抽屉检查器）' },
  { key: 'C', name: '矩阵表格（无画布，可扫读）' },
];
const variant = initSwitcher(VARIANTS, 'graph');

const nodeById = Object.fromEntries(NODES.map((n) => [n.id, n]));
const modeEdge = { learn: 'prereq', fault: 'fail', cka: 'flow' };
const edgeColor = { prereq: 'var(--prereq)', flow: 'var(--flow)', fail: 'var(--fail)' };

function related(id) {
  const focus = modeEdge[store.state.mode];
  const out = new Set([id]);
  EDGES.filter((e) => e.type === focus).forEach((e) => {
    if (e.s === id) out.add(e.t);
    if (e.t === id) out.add(e.s);
  });
  return out;
}

function svgCanvas() {
  const hot = related(store.state.node);
  const focus = modeEdge[store.state.mode];
  const edges = EDGES.map((e) => {
    const cls = `edge ${e.type} ${e.type === focus ? 'hot' : 'dim'} ${hot.has(e.s) && hot.has(e.t) ? 'hot' : ''}`;
    const a = nodeById[e.s], b = nodeById[e.t];
    return `<path class="${cls}" d="M${a.x + 150},${a.y + 22} C${a.x + 210},${a.y + 22} ${b.x - 60},${b.y + 22} ${b.x},${b.y + 22}" marker-end="url(#arrow-${e.type})"><title>${esc(e.label)}</title></path>`;
  }).join('');
  const nodes = NODES.map((n) => {
    const m = store.state.mastery[n.id] || 'todo';
    const dim = hot.has(n.id) ? '' : 'dim';
    const sel = store.state.node === n.id ? 'sel' : '';
    const cka = store.state.mode === 'cka' && n.cka >= 3 ? 'cka' : '';
    return `<g class="node ${m} ${sel} ${dim} ${cka}" data-node="${n.id}" transform="translate(${n.x},${n.y})" style="cursor:pointer">
      <rect width="150" height="44"/>
      <circle class="dot" cx="14" cy="16" r="4"/>
      <text x="24" y="20">${esc(n.name.length > 16 ? n.name.slice(0, 15) + '…' : n.name)}</text>
      <text class="sub" x="14" y="36">${n.layer} · cka×${n.cka}</text>
      ${n.delta ? `<text class="badge" x="118" y="36">Δ</text>` : ''}
    </g>`;
  }).join('');
  return `<svg class="canvas" viewBox="0 0 820 520" preserveAspectRatio="xMidYMid meet">
    <defs>${['prereq', 'flow', 'fail'].map((t) => `<marker id="arrow-${t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${edgeColor[t]}"/></marker>`).join('')}</defs>
    ${edges}${nodes}
  </svg>`;
}

function legend() {
  return `<div class="legend">
    <span><i style="border-color:var(--prereq);border-top-style:dashed"></i>prerequisite</span>
    <span><i style="border-color:var(--flow)"></i>runtime-flow</span>
    <span><i style="border-color:var(--fail);border-top-style:dotted"></i>failure-propagation</span>
  </div>`;
}

function modeSwitch() {
  return `<div class="modeswitch">${MODES.map((m) => `<button data-mode="${m.key}" class="${store.state.mode === m.key ? 'on' : ''}" title="${m.hint}">${m.name}</button>`).join('')}</div>`;
}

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
    <div class="h1" style="font-size:17px">${esc(t.title)}</div>
    <p class="muted" style="margin:8px 0 0">${esc(t.mech.lede)}</p>
    <div class="delta" style="margin-top:10px"><b>Δ ${t.delta.from}</b><span>${esc(t.delta.text)}</span></div>
    <div class="row wrap" style="margin-top:12px">
      <a class="btn on" href="topic.html?page=topic&amp;variant=A&amp;topic=${tid}">打开三视图</a>
      <a class="btn" href="topic.html?page=topic&amp;variant=A&amp;topic=${tid}&amp;view=ops">生产运维</a>
      <a class="btn" href="topic.html?page=topic&amp;variant=A&amp;topic=${tid}&amp;view=cka">CKA 实战</a>
    </div>
  </div>`;
}

function blastCard(n) {
  return `<div class="blast"><div class="h3" style="color:var(--fail)">故障爆炸半径 · ${esc(n.name)}</div>
    <div style="margin-top:4px">${esc(n.blast)}</div></div>`;
}

function flowSteps(tid) {
  const t = TOPICS[tid];
  return `<div class="card card-p"><div class="h3">端到端链路</div>
    <ol class="tight steps">${t.mech.steps.map((s) => `<li><b>${esc(s.t)}</b> <span class="mono dim">${esc(s.who)}</span><div class="muted">${esc(s.d)}</div></li>`).join('')}</ol></div>`;
}

/* ---------------- Variant A ---------------- */
function variantA() {
  const n = nodeById[store.state.node];
  return `<div class="A">
    <div class="topbar">
      <span class="brand">OOOPS<i>/</i>CONTROL-PLANE</span>
      ${modeSwitch()}
      <span class="chip">${esc(n.layer)}</span>
      <span class="grow"></span>
      <button class="btn sm" data-pal>检索 <span class="kbd">Ctrl K</span></button>
      <button class="btn sm ghost" data-theme>主题</button>
      <button class="btn sm ghost" data-export>导出</button>
      <button class="btn sm ghost" data-import>导入</button>
    </div>
    <div class="body">
      <div class="stage">${svgCanvas()}${legend()}</div>
      <div class="side">
        <div>
          <div class="h3">当前节点</div>
          <div class="h1">${esc(n.name)}</div>
          <div class="row wrap" style="margin-top:6px">
            <span class="chip"><span class="dot ${store.state.mastery[n.id] || 'todo'}"></span>${masteryLabel[store.state.mastery[n.id] || 'todo']}</span>
            <span class="chip">CKA 频次 ×${n.cka}</span>
            ${n.delta ? `<span class="tag warn"><span>Δ ${esc(n.delta)}</span></span>` : ''}
            <button class="btn sm" data-mastery="${n.id}">切换掌握</button>
          </div>
        </div>
        ${store.state.mode === 'fault' ? blastCard(n) : ''}
        ${topicCard(n.topic)}
        ${flowSteps(n.topic)}
      </div>
    </div>
    <div class="statebar" id="statebar" style="border-radius:0;border-left:0;border-right:0"></div>
  </div>`;
}

/* ---------------- Variant B ---------------- */
function variantB() {
  const n = nodeById[store.state.node];
  const focus = modeEdge[store.state.mode];
  const chain = EDGES.filter((e) => e.s === n.id || e.t === n.id);
  return `<div class="B">
    ${svgCanvas()}
    <div class="hud-top">
      <div class="pill"><span class="brand">OOOPS<i>/</i>CP</span>${modeSwitch()}</div>
      <div class="pill">
        <button class="btn sm" data-pal>检索 <span class="kbd">Ctrl K</span></button>
        <button class="btn sm ghost" data-theme>主题</button>
        <button class="btn sm ghost" data-export>导出</button>
      </div>
    </div>
    <div class="domains">
      ${DOMAINS.map((d) => `<div class="d ${d.state === 'active' ? 'on' : ''}">
        <div class="row"><b>${esc(d.name)}</b></div>
        <div class="dim mono">${d.count} 节点 · ${d.state}</div>
      </div>`).join('')}
    </div>
    <div class="inspector open">
      <div class="head">
        <div class="row"><span class="h3">检查器</span><span class="grow"></span>
          <button class="btn sm" data-mastery="${n.id}">${masteryLabel[store.state.mastery[n.id] || 'todo']}</button></div>
        <div class="h1" style="margin-top:6px">${esc(n.name)}</div>
        <div class="row wrap" style="margin-top:6px"><span class="chip">${esc(n.layer)}</span><span class="chip">CKA ×${n.cka}</span>
          ${n.delta ? `<span class="tag warn"><span>Δ ${esc(n.delta)}</span></span>` : ''}</div>
      </div>
      <div class="body">
        ${store.state.mode === 'fault' ? blastCard(n) : ''}
        <div class="h3">链路（${MODES.find((m) => m.key === store.state.mode).name}）</div>
        <div class="chain">${chain.map((e) => {
          const other = e.s === n.id ? nodeById[e.t] : nodeById[e.s];
          const dir = e.s === n.id ? '→' : '←';
          return `<div class="link ${e.type}"><div class="rail"></div><div style="padding-bottom:12px">
            <div class="row"><span class="tag ${e.type}"><span>${e.type}</span></span><b>${dir} ${esc(other.name)}</b></div>
            <div class="muted">${esc(e.label)}</div></div></div>`;
        }).join('')}</div>
        ${topicCard(n.topic)}
      </div>
    </div>
    <div class="statebar" id="statebar" style="position:fixed;left:14px;top:64px;border-radius:var(--r-sm)"></div>
  </div>`;
}

/* ---------------- Variant C ---------------- */
function variantC() {
  const rows = NODES.filter((n) => store.state.mode !== 'cka' || n.cka >= 2);
  const n = nodeById[store.state.node];
  const t = TOPICS[n.topic];
  return `<div class="C">
    <div class="topbar">
      <span class="brand">OOOPS<i>/</i>MATRIX</span>
      <span class="grow"></span>
      <button class="btn sm" data-pal>检索 <span class="kbd">Ctrl K</span></button>
      <button class="btn sm ghost" data-theme>主题</button>
    </div>
    <div class="filters">
      ${modeSwitch()}
      <span class="dim">|</span>
      <span class="chip on">节点 ${rows.length}</span>
      <span class="chip">已掌握 ${Object.values(store.state.mastery).filter((m) => m === 'done').length}</span>
      <span class="grow"></span>
      <span class="dim mono">点击行选中 · 再次点击 mastery 圆点切换状态</span>
    </div>
    <div class="main">
      <div class="rail">
        <div class="h3" style="margin-bottom:6px">能力域</div>
        ${DOMAINS.map((d) => `<button class="d ${d.state === 'active' ? 'on' : ''}"><b>${esc(d.name)}</b><div class="dim mono">${d.count} · ${d.state}</div></button>`).join('')}
      </div>
      <div class="scroll">
        <table>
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
      </div>
    </div>
    <div class="drawer">
      <div class="row"><span class="h3">${esc(n.name)} → ${esc(t.title)}</span><span class="grow"></span>
        <a class="btn sm on" href="topic.html?page=topic&amp;variant=A&amp;topic=${n.topic}">打开三视图</a></div>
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
    <div class="statebar" id="statebar" style="border-radius:0;border-left:0;border-right:0"></div>
  </div>`;
}

/* ---------------- render + wiring ---------------- */
const RENDER = { A: variantA, B: variantB, C: variantC };
function render() {
  $('#app').innerHTML = RENDER[variant]();
  renderStateBar();
}
render();

on(document, 'click', '[data-node]', (e, t) => {
  if (e.target.closest('[data-mastery]')) return;
  const n = nodeById[t.dataset.node];
  store.set({ node: n.id, topic: n.topic });
  render();
});
on(document, 'click', '[data-mode]', (e, t) => { store.set({ mode: t.dataset.mode }); render(); });
on(document, 'click', '[data-mastery]', (e, t) => { e.stopPropagation(); cycleMastery(t.dataset.mastery); render(); });
on(document, 'click', '[data-theme]', toggleTheme);
on(document, 'click', '[data-export]', exportState);
on(document, 'click', '[data-import]', importState);

/* command palette */
const index = (() => {
  const seen = new Set();
  const add = (it) => { const key = it.k + '|' + it.t; if (!seen.has(key)) { seen.add(key); return it; } };
  return [
    ...DOMAINS.map((d) => ({ k: '能力域', t: d.name })),
    ...NODES.map((n) => ({ k: '节点', t: n.name, node: n.id })),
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
  if (h.node) { store.set({ node: h.node }); render(); }
  if (h.topic) { location.href = `topic.html?page=topic&variant=A&topic=${h.topic}`; return; }
  pal.classList.remove('open');
});
