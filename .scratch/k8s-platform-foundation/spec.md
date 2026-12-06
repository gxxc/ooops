Status: ready-for-agent

# Ooops Kubernetes Learning Platform — 工程底座与首个标杆能力域规格

## Problem Statement

学习 Kubernetes 生产运维与备考 CKA 时，学习者面临两重断裂：
1. 官方中文文档长期滞后且存在关键内容删减，而直接阅读全量英文官方文档又会被大量废弃特性、参考条目与百科式平铺结构淹没，难以形成从“命令下发 → 控制循环 → 运行时落地”的完整心智模型。
2. 传统文档站或静态思维导图缺乏互动推演与故障视角，学习者即便背熟概念，在面对“一个 `kubectl` 命令如何把 Pod 拉起跑起来”、“某个核心组件故障会引发何种级联影响”以及 CKA 2 小时高压实操时依然难以快速定位。

## Solution

构建一个纯静态 SPA 形态的通用 Kubernetes 深度学习平台（Precision Control-Plane 精密控制室美学）。平台以仓外多版本「英文事实源」（`N-2` / `N-1` / `N`）作准确度校验基座，站内统一锚定最新稳定版 `N`，以「能力域 → 图谱节点 → 专题」双层结构组织知识。

学习者在**固定架构图**与**能力矩阵**之间联动：触发「工作流」时架构图高亮参与组件与链路，三种视图模式（学习 / 故障排查 / CKA 冲刺）切换边类型高亮；进入任意「专题」后，通过同源「三视图」（机制原理、生产运维、CKA 实战）掌握完整流程与故障影响域，借助内置「机制模拟器」实时推演调度与状态变化，在「专题终端」里对照题目动手实操，在涉及跨版本演进处查看「版本差异标牌」，并通过轻量情景自测与本地持久化学习状态完成能力闭环。

本次规格覆盖：**前端工程底座 + 架构图与能力矩阵工作台 + 三视图阅读框架 + 首个标杆「能力域」（工作负载与调度控制循环）**。界面形态已由原型确定，见 ADR-0004 与 ADR-0005。

## User Stories

1. As a Kubernetes learner, I want the knowledge graph to be organized by 能力域 and operational causal chains rather than official reference folders, so that I can see how components work together end-to-end.
2. As a learner, I want to click any 架构图 组件卡 or 能力矩阵 行 and open its associated 专题 in a linked side panel without losing my place, so that I can explore relationships and read deep content continuously.
3. As a learner, I want to switch the highlight mode between 学习模式 (prerequisite & learning path), 故障排查模式 (component failure blast radius & cascading edges), and CKA 冲刺模式 (exam-high-frequency nodes & workflows), so that I can focus on my immediate goal.
3a. As a learner, I want to trigger a 工作流 (for example 「kubelet 拉起 Pod」) and have the 架构图 highlight only the components and links it involves while dimming the rest, so that I can see one end-to-end chain at a time.
3b. As a learner, I want the 架构图 layout to never shift between visits, so that I can build spatial memory and compare screenshots with my own notes.
4. As a learner, I want to understand end-to-end execution flows (such as how `kubectl apply` creates a Pod through API Server, etcd, Scheduler, Controller Manager, kubelet, and container runtime), so that I have a crystal-clear mental model rather than fragmented memorization.
5. As a learner, I want every 专题 to present a consistent 三视图 structure (机制原理, 生产运维, CKA 实战), so that I learn theoretical mechanics, production failure impact, and exam execution in one place without context switching.
6. As a learner preparing for production ops, I want the 生产运维 view to explicitly break down component failure blast radius, observable symptoms, and diagnostic boundaries, so that I know what breaks in a cluster when a specific component goes down.
7. As a CKA candidate, I want the CKA 实战 view to provide fast imperative command templates, YAML minimal-diff patterns, time-saving tricks, and a local cluster verification checklist, so that I can practice efficiently on my own `kubeadm` + `containerd` cluster.
8. As a learner studying the benchmark 能力域 (工作负载与调度控制循环), I want an interactive 机制模拟器 for Pod lifecycle & kube-scheduler filtering/scoring (and/or RollingUpdate state progression), so that I can tweak resource requests, Taints/Tolerations, NodeAffinity, or probes and immediately see scheduling outcomes and failure reasons.
9. As a learner operating across minor Kubernetes upgrades (`N-2` to `N`), I want affected 图谱节点 and 专题 to display a concise 版本差异标牌, so that I am alerted to API deprecations, behavioral changes, or version skew constraints without maintaining duplicate full-site translations.
10. As a learner concerned about content accuracy, I want every 专题 to record its traced 英文事实源 references (path and anchor version), so that I can verify any subtle detail against unmodified upstream documentation.
11. As a learner, I want a global `Ctrl/Cmd + K` command palette to instantly jump to any 能力域, 图谱节点, 架构图 组件, 专题, `kubectl` command pattern, or failure symptom, so that the platform doubles as a rapid operational lookup tool.
12. As a learner, I want each 专题 to conclude with 2–3 scenario/troubleshooting self-check questions with immediate local validation and detailed explanations, so that I can verify real comprehension instead of passive reading illusion.
13. As a learner, I want to mark each 图谱节点 mastery status (未学 / 学习中 / 已掌握), check off CKA practice items, and attach personal notes stored automatically in browser `localStorage`, so that my progress persists across sessions with zero backend setup.
14. As a learner, I want one-click JSON export and import of all my mastery statuses, checklists, and personal notes, so that I can back up or migrate my learning state across browsers and machines.
15. As a learner spending long hours reading diagrams and YAML, I want a Precision Control-Plane UI with clean dark/light theme switching, crisp monospace/sans typography, and copy-ready YAML/command blocks, so that long study sessions remain comfortable and productive.
16. As a CKA candidate, I want a 专题终端 inside the 专题 page where I can run commands while reading the questions and command templates beside it, so that I can practise hands-on without switching windows.
17. As a learner scanning many nodes at once, I want a 能力矩阵 table that lists each node's layer, upstream/downstream neighbours, failure blast radius, CKA frequency and mastery status, so that I can audit my coverage quickly.

## Implementation Decisions

- **纯静态 SPA 架构（遵守 ADR-0001）**：采用 Vite + React + TypeScript + Tailwind CSS + MDX 构建纯静态应用。不引入后端 API、用户鉴权或服务器端沙盒判题。架构图为固定布局，不需要画布库（见 ADR-0004）。
- **多版本英文事实源与站内单一主版本（遵守 ADR-0002）**：仓外以只读稀疏检出挂载连续 3 个稳定次版本（`N-2` / `N-1` / `N`）的官方 `kubernetes/website` `content/en/docs`；站内所有「专题」正文锚定最新稳定版 `N`，仅在跨版本存在行为变化、废弃或升级约束处挂载「版本差异标牌」。每个专题元数据必须声明其对应的「英文事实源」参考路径，构建校验时确保元数据完整。
- **双层图谱与能力域模型（遵守 ADR-0003）**：
  - 一级主轴为「能力域」，能力矩阵支持按能力域聚焦。
  - 「图谱节点」之间通过强类型有向边连接，边类型至少区分：`prerequisite`（学习前置）、`runtime-flow`（请求/控制面流转）、`failure-propagation`（组件故障影响传导）。
  - 每个「图谱节点」必须绑定到一个已定义的「专题」及可选的「三视图」锚点，点击架构图组件卡或矩阵行时在右侧联动面板展示对应「专题」，同时保留选中态与相邻链路高亮。
- **固定架构图与工作流高亮（遵守 ADR-0004）**：
  - 架构图按泳道划分用户/运维、控制平面、工作节点、集群附加组件；组件卡与连线坐标是手工维护的常量，结构在版本间保持稳定。
  - 架构图与能力矩阵同页上下排布、共享选中态；矩阵提供逐节点的层、上下游、爆炸半径、CKA 频次与掌握状态。
  - 「工作流」是预定义的一组参与组件与参与连线，触发后高亮这些组件与连线、其余降噪；右侧同步列出该工作流的步骤。
- **专题页组成与终端位置（遵守 ADR-0005）**：
  - 专题页为标签页结构：机制原理、生产运维、CKA 实战三个「三视图」标签页，加一个「专题终端」标签页；正文区配右侧锚点目录与个人笔记。
  - 「专题终端」左执行区、右速查区（命令模板、自证清单、症状取证、情景自测），实现边看边练。
  - 终端执行真实集群命令需要 SSH 桥接，与纯静态约束冲突，作为规格外本地工具单独跟踪（`.scratch/k8s-platform-foundation/issues/01-terminal-ssh-bridge.md`）；方案确定前终端只做模拟应答，并在界面上明示未连接集群。
- **同源「三视图」与情景自测数据契约**：
  - 每个「专题」由结构化 Frontmatter 元数据与固定「三视图」区块构成（`机制原理`、`生产运维`、`CKA 实战`），并内嵌 2–3 道情景/故障微自测题目数据与解析。
  - 首个标杆「能力域」确定为**工作负载与调度控制循环**，首批完整交付至少 3 个核心专题（例如：`kubectl` 创建 Pod 到 Running 的端到端控制循环、Deployment 与 ReplicaSet 滚动更新控制循环、kube-scheduler 过滤打分与 Taint/Affinity 调度机制），并在图谱中建立与控制面组件节点（API Server、etcd、Controller Manager、kubelet、containerd）的连线与故障传导说明。
- **客户端「机制模拟器」**：
  - 在标杆能力域中内置至少 1 个深度可交互「机制模拟器」（涵盖 Pod 调度过滤/打分与节点 Taint/资源不足推演，以及 Pod 状态机/滚动更新步进推演），模拟器核心逻辑实现为与 React UI 解耦的纯函数推演引擎，接收集群拓扑/工作负载配置与故障注入条件，输出确定性的阶段状态、调度打分明细与失败原因。
- **视图模式、全局检索与主题**：
  - 顶栏提供视图模式切换（`学习模式` / `故障排查模式` / `CKA 冲刺模式`），动态过滤或高亮画布上的节点与对应类型的有向边，并在专题内突出对应视图。
  - 全局 `Ctrl/Cmd + K` 检索索引覆盖能力域、图谱节点、专题标题、关键 `kubectl` 命令标签与故障症状关键词，构建期生成静态索引。
  - 支持暗色（默认精密控制室暗色）与亮色双主题持久化切换。
- **本地学习状态持久化**：
  - 使用浏览器 `localStorage` 保存节点掌握状态、CKA 清单勾选状态、情景自测作答记录、个人笔记及主题偏好，并定义带版本号的 JSON Schema 以支持顶栏一键导出与导入恢复（导入时执行 Schema 校验与安全覆盖提示）。

## Testing Decisions

测试只验证外部可观测行为与核心契约，不测试组件内部私有状态、CSS 类名细节或 DOM 结构碎片。收敛在以下两条高层接缝：

1. **知识图谱与专题数据契约校验接缝（Content & Graph Validation Seam）**
   - **什么是好测试**：对全量静态知识库运行图谱与内容校验器，验证外部数据契约——所有边的 `source`/`target` 节点存在、无孤立节点、每个「图谱节点」映射有效「专题」、每个「专题」包含完整「三视图」与至少 2 道自测题、声明的「英文事实源」路径格式合法，以及静态构建产物可成功生成检索索引。
   - **覆盖模块**：图谱数据定义、专题内容解析与校验层、静态检索索引生成器。
   - **已有先例**：仓库新建，此校验接缝将作为本项目首类自动化契约测试与 CI/构建前置门禁。

2. **机制模拟器纯引擎 + 完整应用关键用户旅程接缝（Simulator Engine & App E2E Seam）**
   - **什么是好测试**：
     - 针对「机制模拟器」纯推演引擎，以真实 K8s 场景输入（如节点内存不足、Taint 无对应 Toleration、NodeSelector 不匹配、RollingUpdate `maxSurge`/`maxUnavailable` 边界、探针失败）断言输出的调度结论、打分排序与 Pod 状态迁移序列。
   - 针对挂载后的完整前端应用，通过集成测试 / 浏览器端 E2E 测试模拟真实用户旅程：切换视图模式并点击架构图组件联动打开专题 → 触发工作流并断言高亮集合 → 切换「三视图」与展开「版本差异标牌」 → 操作模拟器触发不同推演结果 → 使用 `Ctrl/Cmd + K` 搜索并跳转 → 完成情景自测查看解析 → 验证刷新后 `localStorage` 进度保留及 JSON 导出/导入恢复。
   - **覆盖模块**：机制模拟器推演引擎、主应用路由/图谱联动工作台、本地持久化与备份模块。
   - **已有先例**：仓库新建，采用 Vitest（契约、推演引擎与应用集成测试）配合 Playwright（关键用户旅程端到端校验）。

## Out of Scope

- 全量拉取或机器翻译全部官方 `kubernetes/website` 文档并在站内平铺展示。
- 后端服务器、实时连接用户本机集群、WebSocket 代理执行 `kubectl` 或云端用户账号系统。
- 在站内完整维护 `N-2` / `N-1` / `N` 三套平行重复正文（仅保留「版本差异标牌」及后续专门的跨版本升级专题）。
- 除首个标杆「能力域」（工作负载与调度控制循环）以外的其余全量专题正文撰写（如完整网络 CNI/Gateway API、存储 CSI、安全 RBAC、跨版本集群升级演练专题将在底座与标杆域体验验收后分批扩充；但图谱骨架中可预留对应能力域规划占位）。
- 教用户如何从零购买服务器或搭建本地 K8s 集群的保姆级环境部署指南（本平台聚焦知识原理、故障影响域与 CKA 实操能力）。

## Further Notes

- 仓外「英文事实源」位于 `../.refs/kubernetes-website/` 下按 `N-2` / `N-1` / `N` 稀疏检出的 `content/en/docs`，仅作为编写和校对「专题」与「版本差异标牌」的本地只读参照，不纳入本仓库 Git 版本控制。当前挂载版本为 `v1.35` / `v1.36` / `v1.37`，因此站内锚定版本 `N = v1.37`。
- 界面形态由原型确定：原型代码保留在 `proto/ui-surfaces` 分支的 `.scratch/k8s-platform-foundation/prototype/`，作为主来源不进入 main。其中调度与滚动更新的推演引擎是纯函数，正式实现时应重写并纳入测试，而不是直接搬运原型代码。
- 后续扩展其余「能力域」时，将直接复用本规格建立的「图谱节点」契约、「三视图」模板与验证门禁，不再重新设计架构。
