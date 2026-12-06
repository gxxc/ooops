/* PROTOTYPE — 专题三视图阅读页. Three structurally different variants, switched by ?variant=.
   A  单栏长文 + 右侧锚点目录（阅读优先）
   B  三栏同屏对照（机制/运维/CKA 并列，扫视对比）
   C  终端优先（命令驱动，左终端右速查） */

import { $, $$, on, esc, store, renderStateBar, cycleMastery, masteryLabel, toggleTheme, initSwitcher } from './core.js';
import { TOPICS, NODES } from './data.js';
import { schedule, rollout } from './sim.js';

store.load();
const params = new URLSearchParams(location.search);
if (params.get('topic') && TOPICS[params.get('topic')]) store.state.topic = params.get('topic');
if (params.get('view')) store.state.view = params.get('view');

const VARIANTS = [
  { key: 'A', name: '单栏长文 + 锚点目录' },
  { key: 'B', name: '三栏同屏对照' },
  { key: 'C', name: '终端优先（CKA 驱动）' },
];
const variant = initSwitcher(VARIANTS, 'topic');
const VIEWS = [
  { key: 'mech', name: '机制原理', tag: 'flow' },
  { key: 'ops', name: '生产运维', tag: 'fail' },
  { key: 'cka', name: 'CKA 实战', tag: 'cka' },
];
const nodeById = Object.fromEntries(NODES.map((n) => [n.id, n]));
const topic = () => TOPICS[store.state.topic];

/* ---------- shared blocks ---------- */
function head() {
  const t = topic();
  const n = nodeById[t.node];
  const m = store.state.mastery[t.node] || 'todo';
  return `<div class="topbar">
    <a class="brand" href="graph.html?page=graph&amp;variant=A" style="text-decoration:none">OOOPS<i>/</i>${variant === 'C' ? 'TERM' : 'TOPIC'}</a>
    <span class="crumbs">${esc(t.domain)} <span>/</span> <b>${esc(n.name)}</b> <span>/</span> <b>${esc(t.title)}</b></span>
    <span class="grow"></span>
    <span class="chip" data-mastery="${t.node}" style="cursor:pointer"><span class="dot ${m}"></span>${masteryLabel[m]}</span>
    <span class="chip">${t.readMin} min</span>
    <button class="btn sm ghost" data-theme>主题</button>
  </div>`;
}

function deltaBlock() {
  const t = topic();
  return `<div class="delta"><b>Δ ${t.delta.from}</b><span>${esc(t.delta.text)}</span></div>`;
}

function refsBlock() {
  return `<div class="card card-p"><div class="h3">英文事实源（N = 站内锚定版本）</div>
    <ul class="tight mono" style="margin-top:6px">${topic().refs.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
}

function codeBlock(b) {
  return `<div class="cmdcard"><div class="t">${esc(b.t)}</div><div class="code">${esc(b.c)}</div></div>`;
}

function quizBlock(q, qi) {
  const picked = store.state.quiz[`${store.state.topic}:${qi}`];
  return `<div class="quiz"><div class="row"><span class="tag info"><span>Q${qi + 1}</span></span><span class="grow">${esc(q.q)}</span></div>
    ${q.a.map((a, i) => `<button class="opt ${picked === i ? (i === q.ok ? 'ok' : 'bad') : ''}" data-quiz="${qi}" data-i="${i}">${esc(a)}</button>`).join('')}
    ${picked !== undefined ? `<div class="muted" style="margin-top:8px"><b>${picked === q.ok ? '正确' : '再想想'}</b> · ${esc(q.why)}</div>` : ''}
  </div>`;
}

function simBlock(kind) {
  const t = topic();
  const s = store.state.sim || (store.state.sim = { cpu: 500, mem: 512, selector: 'any', toleration: false, replicas: 4, surge: 1, unavail: 0, failNew: false });
  if (kind === 'sched') {
    const r = schedule({ nodes: [
      { name: 'node01', cpu: 4, mem: 8, labels: { disktype: 'ssd' }, taints: [] },
      { name: 'node02', cpu: 2, mem: 4, labels: { disktype: 'hdd' }, taints: [] },
      { name: 'node03', cpu: 4, mem: 8, labels: { disktype: 'ssd' }, taints: ['dedicated=infra:NoSchedule'] },
    ], pod: { cpu: s.cpu, mem: s.mem, selector: s.selector, toleration: s.toleration } });
    return `<div class="sim"><div class="row"><span class="tag flow solid"><span>机制模拟器</span></span><b>调度 Filter / Score 推演</b></div>
      <div class="ctl">
        <div><label>requests.cpu (m)</label><input type="number" step="100" data-sim="cpu" value="${s.cpu}"></div>
        <div><label>requests.memory (Mi)</label><input type="number" step="128" data-sim="mem" value="${s.mem}"></div>
        <div><label>nodeSelector</label><select data-sim="selector">
          <option value="any" ${s.selector === 'any' ? 'selected' : ''}>无</option>
          <option value="ssd" ${s.selector === 'ssd' ? 'selected' : ''}>disktype=ssd</option>
          <option value="hdd" ${s.selector === 'hdd' ? 'selected' : ''}>disktype=hdd</option>
        </select></div>
        <div><label>toleration</label><select data-sim="toleration">
          <option value="0" ${!s.toleration ? 'selected' : ''}>无</option>
          <option value="1" ${s.toleration ? 'selected' : ''}>dedicated=infra:NoSchedule</option>
        </select></div>
      </div>
      <table><thead><tr><th>节点</th><th>Filter</th><th>Score</th><th>构成</th></tr></thead><tbody>
      ${r.rows.map((x) => `<tr class="${x.node === r.chosen?.node ? 'win' : x.passed ? '' : 'out'}">
        <td class="mono">${x.node}</td>
        <td>${x.passed ? '<span class="tag ok"><span>通过</span></span>' : `<span class="tag bad"><span>淘汰</span></span><div class="dim">${esc(x.reasons.join('；'))}</div>`}</td>
        <td class="mono">${x.passed ? x.score : '—'}</td>
        <td class="dim mono">${x.passed ? `LeastAllocated ${x.parts.leastAllocated} + ImageLocality ${x.parts.imageLocality}` : '—'}</td>
      </tr>`).join('')}
      </tbody></table>
      <div class="verdict ${r.chosen ? 'ok' : 'bad'}">Events: ${esc(r.event)}</div>
      <div class="dim" style="margin-top:6px">阶段：Filter → Score → Reserve → Bind（当前停在 <b>${r.phase}</b>）</div>
    </div>`;
  }
  const ro = rollout({ replicas: s.replicas, maxSurge: s.surge, maxUnavailable: s.unavail, failNew: s.failNew });
  return `<div class="sim"><div class="row"><span class="tag flow solid"><span>机制模拟器</span></span><b>滚动更新步进推演</b></div>
    <div class="ctl">
      <div><label>replicas</label><input type="number" min="1" max="8" data-sim="replicas" value="${s.replicas}"></div>
      <div><label>maxSurge</label><input type="number" min="0" max="4" data-sim="surge" value="${s.surge}"></div>
      <div><label>maxUnavailable</label><input type="number" min="0" max="4" data-sim="unavail" value="${s.unavail}"></div>
      <div><label>故障注入</label><select data-sim="failNew">
        <option value="0" ${!s.failNew ? 'selected' : ''}>新 Pod 正常 Ready</option>
        <option value="1" ${s.failNew ? 'selected' : ''}>新 Pod 探针失败</option>
      </select></div>
    </div>
    <div class="rsteps">
      ${ro.steps.map((x) => `<div class="r ${x.stuck ? 'stuck' : ''} ${x.done ? 'done' : ''}">
        <span class="mono dim">${x.step}</span>
        <span>${esc(x.note)}</span>
        <span class="bar">${Array.from({ length: x.oldRS }, () => '<i class="o"></i>').join('')}${Array.from({ length: x.newRS }, () => '<i></i>').join('')}</span>
      </div>`).join('')}
    </div>
    <div class="verdict ${ro.stuck ? 'bad' : 'ok'}">${ro.stuck ? '更新卡住：见最后一步原因' : `收敛完成，用时 ${ro.steps.length - 2} 步`}</div>
  </div>`;
}

/* ---------------- A: long read ---------------- */
function variantA() {
  const t = topic();
  const v = store.state.view;
  const sec = (key) => (v === key ? '' : 'style="display:none"');
  return `<div class="A">
    ${head()}
    <div class="tabbar">${VIEWS.map((x) => `<button data-view="${x.key}" class="${v === x.key ? 'on' : ''}">${x.name}</button>`).join('')}</div>
    <div class="wrap">
      <div class="article">
        <div class="h3">专题</div>
        <div class="h1" style="margin-top:6px">${esc(t.title)}</div>
        <div class="lede">${esc(t.mech.lede)}</div>
        ${deltaBlock()}

        <section ${sec('mech')} id="s-mech">
          <div class="h2">机制原理 · 端到端控制循环</div>
          <div class="code" style="margin-top:8px">${esc(t.mech.flow)}</div>
          ${t.mech.steps.map((s, i) => `<div class="step"><div class="n">${i + 1}</div><div><b>${esc(s.t)}</b> <span class="mono dim">${esc(s.who)}</span><div class="muted">${esc(s.d)}</div></div></div>`).join('')}
          <div style="margin-top:18px">${simBlock(t.mech.sim)}</div>
        </section>

        <section ${sec('ops')} id="s-ops">
          <div class="h2">生产运维 · 故障影响域</div>
          <div class="lede">${esc(t.ops.lede)}</div>
          <table><thead><tr><th>故障点</th><th>可观测症状</th><th>取证动作</th><th>影响域</th></tr></thead>
            <tbody>${t.ops.table.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
          <div class="delta" style="border-color:var(--fail);margin-top:14px"><b style="color:var(--fail)">边界</b><span>${esc(t.ops.boundary)}</span></div>
          <div class="row wrap" style="margin-top:12px">${t.ops.sym.map((s) => `<span class="chip mono">${esc(s)}</span>`).join('')}</div>
        </section>

        <section ${sec('cka')} id="s-cka">
          <div class="h2">CKA 实战 · 考场动作</div>
          <div class="lede">${esc(t.cka.lede)}</div>
          ${t.cka.blocks.map(codeBlock).join('')}
          <div class="h3" style="margin-top:18px">自证清单</div>
          ${t.cka.checklist.map((c) => `<div class="check"><input type="checkbox" data-check="${c.id}" ${store.state.checks[c.id] ? 'checked' : ''}><span>${esc(c.t)}</span></div>`).join('')}
        </section>

        <section id="s-quiz">
          <div class="h2">情景自测</div>
          ${t.quiz.map(quizBlock).join('')}
        </section>
        <section id="s-refs">${refsBlock()}</section>
      </div>
      <div class="toc">
        <div class="h3">本页</div>
        <a href="#s-mech">机制原理</a><a href="#s-ops">生产运维</a><a href="#s-cka">CKA 实战</a><a href="#s-quiz">情景自测</a><a href="#s-refs">英文事实源</a>
        <div class="h3" style="margin-top:18px">切换专题</div>
        ${Object.entries(TOPICS).map(([id, x]) => `<a href="#" data-topic="${id}">${esc(x.title)}</a>`).join('')}
        <div class="h3" style="margin-top:18px">个人笔记</div>
        <textarea data-note style="width:100%;height:120px;background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r-sm);color:var(--fg);padding:8px;font:13px var(--sans)">${esc(store.state.notes[store.state.topic] || '')}</textarea>
      </div>
    </div>
    <div class="statebar" id="statebar" style="border-radius:0;border-left:0;border-right:0"></div>
  </div>`;
}

/* ---------------- B: three columns ---------------- */
function variantB() {
  const t = topic();
  const v = store.state.view;
  const cls = (k) => `col ${v === k ? 'focus' : 'dim'}`;
  return `<div class="B">
    ${head()}
    <div class="cols">
      <div class="${cls('mech')}">
        <header><span class="tag flow"><span>机制原理</span></span><div class="muted" style="margin-top:6px">${esc(t.mech.lede)}</div></header>
        <div class="scroll">
          <div class="code">${esc(t.mech.flow)}</div>
          ${t.mech.steps.map((s, i) => `<div class="step"><div class="row"><b>${i + 1}. ${esc(s.t)}</b><span class="grow"></span><span class="who">${esc(s.who)}</span></div><div class="muted" style="margin-top:4px">${esc(s.d)}</div></div>`).join('')}
          ${simBlock(t.mech.sim)}
        </div>
      </div>
      <div class="${cls('ops')}">
        <header><span class="tag fail"><span>生产运维</span></span><div class="muted" style="margin-top:6px">${esc(t.ops.lede)}</div></header>
        <div class="scroll">
          <table><thead><tr><th>故障点</th><th>症状</th><th>取证</th></tr></thead>
            <tbody>${t.ops.table.map((r) => `<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td class="mono">${esc(r[2])}</td></tr>`).join('')}</tbody></table>
          <div class="delta" style="border-color:var(--fail)"><b style="color:var(--fail)">边界</b><span>${esc(t.ops.boundary)}</span></div>
          <div class="row wrap">${t.ops.sym.map((s) => `<span class="chip mono">${esc(s)}</span>`).join('')}</div>
          ${deltaBlock()}
        </div>
      </div>
      <div class="${cls('cka')}">
        <header><span class="tag cka"><span>CKA 实战</span></span><div class="muted" style="margin-top:6px">${esc(t.cka.lede)}</div></header>
        <div class="scroll">
          ${t.cka.blocks.map(codeBlock).join('')}
          <div class="h3">自证清单</div>
          ${t.cka.checklist.map((c) => `<div class="check"><input type="checkbox" data-check="${c.id}" ${store.state.checks[c.id] ? 'checked' : ''}><span>${esc(c.t)}</span></div>`).join('')}
          <div class="h3" style="margin-top:8px">情景自测</div>
          ${t.quiz.map(quizBlock).join('')}
          ${refsBlock()}
        </div>
      </div>
    </div>
    <div class="statebar" id="statebar" style="border-radius:0;border-left:0;border-right:0"></div>
  </div>`;
}

/* ---------------- C: terminal first ---------------- */
const TERMINAL = {
  help: [['help', '列出可用命令'], ['steps', '打印端到端控制循环步骤'], ['blast <组件>', '打印该组件故障爆炸半径'], ['cmd', '列出本页 CKA 命令模板'], ['sim', '打印调度推演结论'], ['quiz', '打印情景自测'], ['clear', '清屏']],
};
let termLog = [
  { k: 'hint', t: '# 终端优先变体：左侧是命令驱动的学习流，右侧是速查卡。输入 help 查看可用命令。' },
  { k: 'out', t: `已载入专题：${topic().title}` },
];
function runCmd(raw) {
  const [c, ...rest] = raw.trim().split(/\s+/);
  const t = topic();
  const out = [];
  if (!c) return;
  if (c === 'help') TERMINAL.help.forEach(([k, d]) => out.push({ k: 'out', t: `  ${k.padEnd(16)} ${d}` }));
  else if (c === 'steps') t.mech.steps.forEach((s, i) => out.push({ k: 'out', t: `${i + 1}. ${s.t}  [${s.who}]\n   ${s.d}` }));
  else if (c === 'blast') {
    const n = nodeById[rest[0]] || nodeById[t.node];
    out.push({ k: 'out', t: `${n.name}\n  ${n.blast}` });
  } else if (c === 'cmd') t.cka.blocks.forEach((b) => out.push({ k: 'out', t: `# ${b.t}\n${b.c}` }));
  else if (c === 'sim') {
    const s = store.state.sim || {};
    const r = schedule({ nodes: [
      { name: 'node01', cpu: 4, mem: 8, labels: { disktype: 'ssd' }, taints: [] },
      { name: 'node02', cpu: 2, mem: 4, labels: { disktype: 'hdd' }, taints: [] },
      { name: 'node03', cpu: 4, mem: 8, labels: { disktype: 'ssd' }, taints: ['dedicated=infra:NoSchedule'] },
    ], pod: { cpu: s.cpu ?? 500, mem: s.mem ?? 512, selector: s.selector ?? 'any', toleration: !!s.toleration } });
    r.rows.forEach((x) => out.push({ k: x.passed ? 'out' : 'err', t: `${x.node}  ${x.passed ? 'PASS' : 'FAIL'}  ${x.passed ? 'score=' + x.score : x.reasons.join('; ')}` }));
    out.push({ k: r.chosen ? 'out' : 'err', t: `Events: ${r.event}` });
  } else if (c === 'quiz') t.quiz.forEach((q, i) => out.push({ k: 'out', t: `Q${i + 1}. ${q.q}\n  ${q.a.map((a, j) => `${String.fromCharCode(65 + j)}) ${a}`).join('\n  ')}` }));
  else if (c === 'clear') { termLog = []; return; }
  else out.push({ k: 'err', t: `未知命令：${c}（输入 help）` });
  termLog.push({ k: 'cmd', t: `$ ${raw}` }, ...out);
}

function variantC() {
  const t = topic();
  return `<div class="C">
    ${head()}
    <div class="split">
      <div class="term">
        <div class="lines" id="term-lines">
          ${termLog.map((l) => `<div class="ln ${l.k}">${esc(l.t)}</div>`).join('')}
          <div class="ln hint">可用：help · steps · blast api · cmd · sim · quiz · clear</div>
        </div>
        <div class="prompt"><span>$</span><input id="term-in" placeholder="输入命令，回车执行（↑ 复用上一条）" autocomplete="off"></div>
      </div>
      <div class="side">
        <div class="row"><span class="tag cka"><span>速查</span></span><b>${esc(t.title)}</b></div>
        ${deltaBlock()}
        <div class="h3">CKA 命令模板（点击复制）</div>
        ${t.cka.blocks.map((b) => `<div class="cmdcard" data-copy="${esc(b.c)}"><div class="t">${esc(b.t)} · 点击复制</div><div class="code">${esc(b.c)}</div></div>`).join('')}
        <div class="h3">自证清单</div>
        ${t.cka.checklist.map((c) => `<div class="check"><input type="checkbox" data-check="${c.id}" ${store.state.checks[c.id] ? 'checked' : ''}><span>${esc(c.t)}</span></div>`).join('')}
        <div class="h3">故障症状 → 取证</div>
        <table style="width:100%;border-collapse:collapse;font-size:12.5px">
          ${t.ops.table.map((r) => `<tr><td style="padding:5px 0;border-bottom:1px solid var(--line)"><b>${esc(r[1])}</b><div class="dim mono">${esc(r[2])}</div></td></tr>`).join('')}
        </table>
        ${refsBlock()}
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
  const tl = $('#term-lines');
  if (tl) tl.scrollTop = tl.scrollHeight;
}
render();

on(document, 'click', '[data-view]', (e, t) => { store.set({ view: t.dataset.view }); render(); });
on(document, 'click', '[data-mastery]', (e, t) => { cycleMastery(t.dataset.mastery); render(); });
on(document, 'click', '[data-topic]', (e, t) => { e.preventDefault(); store.set({ topic: t.dataset.topic }); render(); });
on(document, 'click', '[data-theme]', toggleTheme);
on(document, 'click', '[data-quiz]', (e, t) => {
  store.state.quiz[`${store.state.topic}:${t.dataset.quiz}`] = Number(t.dataset.i);
  store.save();
  render();
});
on(document, 'change', '[data-check]', (e, t) => { store.state.checks[t.dataset.check] = t.checked; store.save(); });
on(document, 'input', '[data-note]', (e, t) => { store.state.notes[store.state.topic] = t.value; store.save(); });
on(document, 'input', '[data-sim]', (e, t) => {
  const k = t.dataset.sim;
  store.state.sim = store.state.sim || {};
  store.state.sim[k] = t.type === 'number' || t.tagName === 'SELECT' && (k === 'cpu' || k === 'mem') ? Number(t.value) : (t.tagName === 'SELECT' ? (k === 'toleration' || k === 'failNew' ? t.value === '1' : t.value) : Number(t.value));
  store.save();
  render();
});
on(document, 'click', '[data-copy]', (e, t) => { navigator.clipboard?.writeText(t.dataset.copy); t.style.borderColor = 'var(--ok)'; });

const history = [];
document.addEventListener('keydown', (e) => {
  const inp = $('#term-in');
  if (!inp || document.activeElement !== inp) return;
  if (e.key === 'Enter') {
    const v = inp.value;
    if (v.trim()) { history.push(v); runCmd(v); inp.value = ''; render(); }
  } else if (e.key === 'ArrowUp' && history.length) {
    inp.value = history[history.length - 1];
  }
});
on(document, 'click', '#term-lines', () => $('#term-in')?.focus());
