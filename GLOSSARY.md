# Ooops Kubernetes Learning Platform

一个面向 Kubernetes 深度学习的个人知识平台，聚焦端到端机制流程、生产故障影响域分析与 CKA 实战能力闭环。

## Language

**能力域（Capability Domain）**:
知识体系的一级主轴分组，按 Kubernetes 生产运维链路与能力阶梯划分，例如控制面底座、工作负载与调度、网络与服务发现、集群升级与排障。
_Avoid_: 章节、模块、目录

**图谱节点（Graph Node）**:
知识图谱中代表一个 Kubernetes 核心组件、API 对象、关键流程阶段或故障域的可交互单元，通过有向边表达前置依赖、运行时链路与故障传导关系。
_Avoid_: 知识点、词条、卡片

**专题（Topic）**:
深度学习的最小完整闭环单元，挂载一个或多个图谱节点，以固定结构交付机制推演、运维认知与实战检验。
_Avoid_: 文章、教程、文档页

**三视图（Tri-View）**:
每个专题内部并行呈现的三个固定维度——机制原理（含端到端请求与控制流程）、生产运维（含组件故障影响域与排障边界）、CKA 实战。
_Avoid_: 三栏、标签页

**机制模拟器（Mechanism Simulator）**:
内置于专题中的客户端可交互推演沙盒，用于调整参数或注入故障并实时观察 Kubernetes 状态机、调度结果或流量链路变化。
_Avoid_: 实验、动图、在线终端

**版本差异标牌（Version Delta）**:
附着在图谱节点或专题上的跨版本行为变化标记，记录 Kubernetes 次版本演进间的 API 废弃、默认值调整与升级约束。
_Avoid_: 更新日志、补丁说明

**英文事实源（Truth Source）**:
仓外本地只读挂载的官方 `kubernetes/website` 多版本英文 Markdown，用于核验 Kubernetes 机制细节与版本差异，不直接对外渲染。
_Avoid_: 语料库、参考资料
