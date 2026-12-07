# 01: 修连线 id 漂移并把连线标签收敛到单一来源

**What to build:** 消除架构图连线与图谱边之间的 id 与标签双源：`architectureLayout.ts` 的连线 id `kube-proxy-to-pod` 与 `knowledge.ts` 的边 id `proxy-to-pod` 不一致，导致工作流「Service 流量到 Pod」永远点不亮这条线；连线标签同时存在于 layout（`下发 Pod`）与 edge（`提供已绑定 Pod`）两处且已漂移。收敛为：标签取自 `knowledge.ts` 的边，layout 只保留坐标、类型与 id。

**Blocked by:** 无

**Status:** resolved

- [x] `architectureLayout.ts` 的连线 id 与 `knowledge.ts` 的边 id 全量对齐，`kube-proxy-to-pod` 改名为 `proxy-to-pod`，工作流「Service 流量到 Pod」能点亮该连线
- [x] layout 的连线不再携带 `label` / `labelAt` 之外的内容文案，渲染时标签一律取自对应边的 `label`；若某连线在 layout 有坐标但无边，则显式处理而非静默丢弃
- [x] 边标签文案统一到 `knowledge.ts`，消除 `下发 Pod` / `提供已绑定 Pod` 这类漂移
- [x] 新增数据契约测试：layout 连线 id 集合与 knowledge 边 id 集合的差集为空（工作流引用的 edgeIds 全部能在 layout 找到）
- [x] 既有 `Workbench.test.tsx` 全部通过

## Answer

实现提交：`08f1060`（`feat/awr-01-edge-labels`）。

- `architectureLayout.ts` 删除连线文案字段，仅保留坐标、类型、id 与 `labelAt`；16 条连线全部能在 `knowledge.ts` 找到同 id、同类型的边。
- `kube-proxy-to-pod` 已改名为 `proxy-to-pod`，`service-traffic` 工作流可点亮该连线。
- `Workbench.tsx` 渲染标签时按连线 id 从 `knowledge.edges` 取 `label`；`apiserver-to-kubelet` 统一显示 knowledge 的「提供已绑定 Pod」。
- 新增 `src/ui/architectureLayout.test.ts`：断言 layout 连线均能反查 knowledge 边、id 唯一、类型一致、layout 无文案、工作流 edgeIds 存在性。
- 因 `deployment / replicaset / rolling-update / taint-toleration / node-affinity / scheduler-score` 阶段节点不上图，其工作流边在 layout 无坐标；这些边在测试中以 `WORKFLOW_EDGES_WITHOUT_WIRE` 显式清单声明，未静默丢弃。
