# 02: 补节点级症状与阶段节点视图归属

**What to build:** 为侧栏重做（issue 05）准备内容数据：新增 `GraphNode.symptoms` 可选字段并为 15 张架构图卡片上的组件填写，内容从现有专题级 `symptoms` 按组件归属拆出；为 6 个无卡片的阶段节点填写 `topicView`，指向各自专题的机制原理视图。

**Blocked by:** 无

**Status:** resolved

- [x] `GraphNode` 新增可选 `symptoms: readonly string[]`；`validateKnowledge.ts` 校验其值非空字符串数组
- [x] 15 张卡片对应组件全部填写 `symptoms`，内容按组件归属拆分而非照搬专题级列表（如 `kubelet` → ContainerCreating / ImagePullBackOff / CrashLoopBackOff；`kube-scheduler` → FailedScheduling / untolerated taint / node affinity 不匹配；`etcd` → 集群状态无法提交更新）
- [x] 6 个阶段节点填写 `topicView`：`deployment` / `replicaset` / `rolling-update` → `deployment-rollout` 的 `mechanism`；`taint-toleration` / `node-affinity` / `scheduler-score` → `scheduler-filter-score` 的 `mechanism`
- [x] 不为 `GraphNode.versionDeltas` 填写任何数据（字段与校验保持现状）
- [x] 新增数据契约测试：15 个组件的 `symptoms` 非空；6 个阶段节点的 `topicView` 合法且对应专题存在该视图文件

## Answer

- 落地于 `feat/awr-02-node-symptoms` 分支的 commit `79a1216`。
