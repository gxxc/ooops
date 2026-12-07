# 05: 客户端机制模拟器纯推演引擎与交互面板

**What to build:** 实现与 React UI 解耦的纯函数「机制模拟器」推演引擎及交互面板（支持嵌入「专题」内），覆盖 kube-scheduler 过滤（资源、NodeSelector/Affinity、Taint/Toleration）与打分（LeastAllocated、ImageLocality）推演，以及 Deployment/ReplicaSet 滚动更新（`maxSurge` / `maxUnavailable` / 探针失败卡住）步进推演，并通过完整单元测试验证确定性输出。

**Blocked by:** 02-frontend-foundation-and-content-gate, 04-topic-triview-and-local-state

**Status:** resolved

- [x] 实现纯 TypeScript 推演引擎（调度过滤/打分与滚动更新步进，参考 `proto/ui-surfaces` `js/sim.js` 形态并正式强类型重写），无 React/DOM 耦合
- [x] 覆盖边界与真实故障场景的 Vitest 单元测试（CPU/内存不足、无 Toleration 的 Taint、Affinity 不匹配、`maxSurge`/`maxUnavailable` 边界、新 Pod 探针失败阻塞放量）
- [x] 构建可交互「机制模拟器」UI 面板并挂载到对应专题中，实时可视化阶段状态、各节点 Filter 拒因/打分明细与滚动更新副本序列

## Answer

合入 commit：`2a75f70`（main，2026-12-07）
