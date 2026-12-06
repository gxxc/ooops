/* PROTOTYPE — 固定架构图渲染。结构固定（泳道 + 卡片 + 正交连线），只有高亮状态随工作流变化。 */

import { LANES, CARDS, WIRES, FLOWS, cardById } from './arch.js';

const W = 1140, H = 720;
const strokeOf = { flow: 'var(--flow)', prereq: 'var(--prereq)', fail: 'var(--fail)' };
const dashOf = { flow: '', prereq: '6 5', fail: '3 5' };

export function renderArch(flowId) {
  const flow = FLOWS.find((f) => f.id === flowId) || null;
  const hotCards = new Set(flow ? flow.cards : []);
  const hotWires = new Set(flow ? flow.wires : []);
  const dim = (id, set) => (flow && !set.has(id) ? 'dim' : '');

  const lanes = LANES.map((l) => `<g class="lane">
      <rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="14"/>
      <text class="lane-t" x="${l.x + 16}" y="${l.y + 26}">${l.title}</text>
      <text class="lane-s" x="${l.x + 16}" y="${l.y + 44}">${l.sub}</text>
    </g>`).join('');

  const wires = WIRES.map((w) => {
    const d = 'M' + w.pts.map((p) => p.join(',')).join(' L');
    return `<g class="wire ${w.type} ${dim(w.id, hotWires)} ${flow && hotWires.has(w.id) ? 'hot' : ''}">
      <path d="${d}" marker-end="url(#ah-${w.type})"/>
      <text class="wire-l" x="${w.labelAt[0]}" y="${w.labelAt[1]}">${w.label}</text>
    </g>`;
  }).join('');

  const cards = CARDS.map((c) => `<g class="card-g ${c.accent} ${dim(c.id, hotCards)} ${flow && hotCards.has(c.id) ? 'hot' : ''} ${c.ghost ? 'ghost' : ''}" data-card="${c.id}">
      <rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="9"/>
      <rect class="bar" x="${c.x}" y="${c.y}" width="4" height="${c.h}" rx="2"/>
      <foreignObject x="${c.x + 12}" y="${c.y + 8}" width="${c.w - 22}" height="${c.h - 14}">
        <div xmlns="http://www.w3.org/1999/xhtml" class="card-in">
          <div class="card-n">${c.name}</div>
          <div class="card-s">${c.sub}</div>
        </div>
      </foreignObject>
    </g>`).join('');

  return `<svg class="arch" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Kubernetes 固定架构图">
    <defs>${['flow', 'prereq', 'fail'].map((t) => `<marker id="ah-${t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${strokeOf[t]}"/></marker>`).join('')}</defs>
    ${lanes}${wires}${cards}
  </svg>`;
}

export function renderFlowBar(flowId) {
  return `<div class="flowbar">
    <span class="h3">工作流触发</span>
    ${FLOWS.map((f) => `<button class="btn sm ${f.id === flowId ? 'on' : ''}" data-flow="${f.id}" title="${f.hint}">${f.name}</button>`).join('')}
    ${flowId ? `<button class="btn sm ghost" data-flow="">清除高亮</button>` : ''}
  </div>`;
}

export function renderFlowSteps(flowId) {
  const flow = FLOWS.find((f) => f.id === flowId);
  if (!flow) return `<div class="muted">点击上方工作流，图上会高亮参与组件与链路。</div>`;
  return `<div class="card card-p">
    <div class="row"><span class="tag flow solid"><span>工作流</span></span><b>${flow.name}</b><span class="grow"></span><span class="dim mono">${flow.cards.length} 组件 · ${flow.wires.length} 条链路</span></div>
    <div class="dim" style="margin-top:4px">${flow.hint}</div>
    <ol class="tight steps">${flow.steps.map((s) => `<li>${s}</li>`).join('')}</ol>
  </div>`;
}

export { FLOWS, cardById };
