# 06: 标杆能力域「工作负载与调度控制循环」3 个核心专题与图谱闭环

**What to build:** 基于仓外 `D:\ai-work\repos\.refs\kubernetes-website`（`v1.35`/`v1.36`/`v1.37`，站内锚定 `N = v1.37`）的「英文事实源」，完整编写并接入标杆「能力域」（工作负载与调度控制循环）的 3 个核心「专题」及关联图谱节点/连线/工作流，使平台从架构图到三视图、模拟器、版本差异标牌、情景自测全部跑通真实内容并通过契约门禁。

**Blocked by:** 02-frontend-foundation-and-content-gate, 03-architecture-diagram-and-capability-matrix, 04-topic-triview-and-local-state, 05-mechanism-simulator-engine-and-ui

**Status:** resolved

- [x] 交付专题 1：`kubectl` 创建 Pod 到 Running 的端到端控制循环（串联 API Server、etcd、Scheduler、Controller Manager、kubelet、containerd）
- [x] 交付专题 2：Deployment 与 ReplicaSet 滚动更新控制循环（接入滚动更新「机制模拟器」）
- [x] 交付专题 3：kube-scheduler 过滤打分与 Taint/Affinity 调度机制（接入调度「机制模拟器」）
- [x] 为 3 个专题与核心控制面节点建立完整的 `prerequisite` / `runtime-flow` / `failure-propagation` 有向边、「工作流」高亮组、真实核验过的「英文事实源」路径、跨版本 `v1.35`–`v1.37`「版本差异标牌」、CKA 命令模板与至少 2 道情景自测题，且全量内容契约校验测试与 `pnpm build` 通过

## Answer

合入 commit：`279a525`（main，2026-12-07）
