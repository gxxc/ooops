Status: ready-for-agent

# 架构图工作台可读性与任务视角改造

## Problem Statement

架构图工作台在真实使用中有三类断裂：

1. 三个模式（学习 / 故障排查 / CKA 冲刺）在界面上看不出差别。实现上它们只是切换「点亮哪一类有向边」（`Workbench.tsx` 的 `modes` 常量），侧栏、能力矩阵与专题页完全不随模式变化，界面上也没有任何一行解释每个模式在看什么。
2. 架构图读不清。SVG `viewBox` 为 1140 宽，卡片副标题 `font:10px`、连线标签 `10.5px`；非高亮元素 `.dim` 直接压到 `opacity .14`（连线）/ `.22`（卡片），降噪等于删除。
3. 侧栏信息过薄，只有爆炸半径、专题、上下游四项，无法独立回答「这个组件我该知道什么」。

另有三个影响观感的既有缺陷：

- `architectureLayout.ts` 的连线 id `kube-proxy-to-pod` 与 `knowledge.ts` 的边 id `proxy-to-pod` 不一致，工作流「Service 流量到 Pod」永远点不亮这条线。
- 21 个图谱节点中只有 15 个有架构图卡片，`deployment / replicaset / rolling-update / taint-toleration / node-affinity / scheduler-score` 无位置，工作流「Deployment 滚动更新」「kube-scheduler 过滤打分」触发后图上几乎不亮。
- 连线标签有两套来源（layout 的 `下发 Pod` 与 edge 的 `提供已绑定 Pod`），已经漂移。

## Solution

把模式从「边类型过滤器」重定义为**任务视角**：模式同时改变图上高亮、侧栏内容与专题页默认落点。架构图去副标题、放大字号、降噪改为降饱和而非压透明度，把腾出的文字信息全部移入侧栏。6 个非组件节点作为**阶段节点**不上图，在触发工作流时于侧栏列出。连线标签收敛到单一来源。

## User Stories

1. As a learner, I want the three modes to change what I see in the diagram, the side panel and the topic page, so that switching modes actually changes my task focus.
2. As a learner, I want the side panel to explain what the current mode is looking at, so that I don't have to guess why certain links are highlighted.
3. As a learner, I want to read every card title and link label on the architecture diagram without squinting, so that the diagram is usable at a normal viewing distance.
4. As a learner, I want dimmed elements to stay legible, so that de-emphasis doesn't mean I can't see what I dimmed.
5. As a learner, I want the side panel to answer "what should I know about this component" on its own, including description, layer, capability domain, links, blast radius, failure symptoms, CKA frequency and mastery, so that I don't need to cross-reference the matrix for basic facts.
6. As a learner, I want links in the side panel grouped by the current mode with other link types collapsed, so that I see the relationships relevant to my current task first.
7. As a learner, I want to see the stage nodes involved in a workflow listed in the side panel, so that workflows that don't map onto component cards still explain their full chain.
8. As a learner, I want to open a topic in the view matching my current mode, so that I land on the content matching my task.
9. As a learner, I want my manual view choice inside a topic to survive a later mode switch, so that switching modes doesn't yank me away from what I'm reading.
10. As a learner, I want exactly one mode switcher in the interface, so that I don't wonder whether two identical controls differ.
11. As a learner, I want the edge type legend near the diagram header with hover definitions, so that I can decode line colors without scrolling past the diagram.

## Implementation Decisions

- **模式是任务视角，不是边类型过滤器**（详见 ADR-0007）：
  - 模式同时作用于三处：图上高亮当前类型的有向边、侧栏边清单排序与内容分组、专题页进入时的默认视图。
  - 模式映射：学习 → 机制原理、故障排查 → 生产运维、CKA 冲刺 → CKA 实战（含实操清单）。
  - `node.topicView` 优先于模式映射；它表达「该节点的内容主要在哪个视图」。模式仅在节点未声明 `topicView` 时兜底。
  - 专题页视图由用户手动切换后，模式不再覆盖；仅在进入专题时按模式选视图。
- **模式切换器单点**：只保留顶栏那一个（全局、跨页面一致）。工作台工具条那排改为「边类型说明」，从图下方移至面板头部。
- **架构图可读性**：
  - 移除卡片副标题（`card-subtitle`），组件描述移入侧栏。
  - SVG 内最小字号 13px：卡片标题 15px、连线标签 13px。
  - 降噪不再压 opacity：非高亮卡片标题保持正常前景色，仅淡化背景与边框；非高亮连线 opacity 从 `.14` 提到 `.45`。
  - `.dim` / `.hot` class 保留（测试断言依赖），只改视觉。
- **连线标签单一来源**：标签取自 `knowledge.ts` 的边（领域知识属于内容契约），`architectureLayout.ts` 只保留坐标、类型与 id。连线 id 与边 id 对齐，`kube-proxy-to-pod` 改名为 `proxy-to-pod`。
- **阶段节点不上图**：6 个 API 对象与调度阶段节点不占架构图卡片（遵守 ADR-0004「固定架构图只放组件」）。触发工作流时侧栏显示「阶段节点」段；不做「选中卡片 → 相关阶段节点」的反向关联（无稳定规则）。能力矩阵继续作为这 6 个节点的主要扫读入口。
- **阶段节点 `topicView`**：`deployment / replicaset / rolling-update` 与 `taint-toleration / node-affinity / scheduler-score` 均指向各自专题的 `mechanism` 视图；侧栏阶段节点直链到「专题 + 该视图」。
- **节点级症状**：为 `GraphNode` 新增可选 `symptoms` 字段，本轮只为 15 张卡片上的组件填写，内容从现有专题级 `symptoms` 按组件归属拆出。节点未填时侧栏该段隐藏，不借用专题级数据。
- **节点级版本差异标牌本轮不写数据**：`GraphNode.versionDeltas` 字段与 `validateKnowledge.ts` 校验已就位，侧栏该段在无数据时隐藏；将来补数据不需要改代码。
- **侧栏两段结构**：
  - 上半「是什么」：组件描述、层、所属能力域、按模式排序的边清单（当前类型排前并高亮，其他类型折叠进「其他 N 条边」可展开，每条边带图例同色类型标记）。
  - 下半「怎么用」：爆炸半径、故障症状、CKA 频次、掌握状态（可直接改）、版本差异。

## Testing Decisions

1. **图谱与布局数据契约接缝**：连线 id 与边 id 全量对齐（无孤立 id）；边标签只在 `knowledge.ts` 存在；`GraphNode.symptoms` 的值非空数组；阶段节点的 `topicView` 取值合法且对应专题存在该视图。
2. **任务视角联动接缝**：切换模式后图上高亮边类型、侧栏边清单顺序、专题进入视图三者一致；`node.topicView` 覆盖模式映射；手动切视图后模式不再覆盖。
3. **模式切换器唯一性**：全页面只存在一个模式切换器。
4. **视觉改动**：按 `docs/agents/verification.md` 用 `scripts/shot.mjs` 对 light / dark 两主题截图确认，不依赖测试断言渲染效果。

## Out of Scope

- 为 6 个阶段节点在架构图上新增泳道或卡片（会混淆「组件」与「API 对象 / 调度阶段」）。
- 节点级版本差异标牌的数据撰写（需逐条核对三版官方文档，另开一轮）。
- 为其余 6 个无 symptoms 的组件补全症状数据之外的新内容域。
- 架构图横向滚动或「展开大图」模式。
- 模式对能力矩阵的列或排序改造。

## Further Notes

- 既有测试 `Workbench.test.tsx` 断言 `.dim` / `.hot` class 与 `[data-edge-id="kubectl-to-apiserver"]`，改动须保持这些可观察行为；`data-edge-id` 无硬编码具体 id 的断言，连线改名安全。
- 依赖关系：issue 04 依赖 01 的标签单源；issue 05 依赖 02 的内容；issue 03 独立。
