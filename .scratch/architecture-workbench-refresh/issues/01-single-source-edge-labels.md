# 01: 修连线 id 漂移并把连线标签收敛到单一来源

**What to build:** 消除架构图连线与图谱边之间的 id 与标签双源：`architectureLayout.ts` 的连线 id `kube-proxy-to-pod` 与 `knowledge.ts` 的边 id `proxy-to-pod` 不一致，导致工作流「Service 流量到 Pod」永远点不亮这条线；连线标签同时存在于 layout（`下发 Pod`）与 edge（`提供已绑定 Pod`）两处且已漂移。收敛为：标签取自 `knowledge.ts` 的边，layout 只保留坐标、类型与 id。

**Blocked by:** 无

**Status:** ready-for-agent

- [ ] `architectureLayout.ts` 的连线 id 与 `knowledge.ts` 的边 id 全量对齐，`kube-proxy-to-pod` 改名为 `proxy-to-pod`，工作流「Service 流量到 Pod」能点亮该连线
- [ ] layout 的连线不再携带 `label` / `labelAt` 之外的内容文案，渲染时标签一律取自对应边的 `label`；若某连线在 layout 有坐标但无边，则显式处理而非静默丢弃
- [ ] 边标签文案统一到 `knowledge.ts`，消除 `下发 Pod` / `提供已绑定 Pod` 这类漂移
- [ ] 新增数据契约测试：layout 连线 id 集合与 knowledge 边 id 集合的差集为空（工作流引用的 edgeIds 全部能在 layout 找到）
- [ ] 既有 `Workbench.test.tsx` 全部通过

## Answer

