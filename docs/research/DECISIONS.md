# 知识梳理的决策记录

本文件记录「先梳理知识、再建网页」这条路线上的所有已定决策。**新会话接手前必读**——它解释为什么当前工作停在这里、深度边界在哪、后续按什么顺序推进。

## 1. 为什么先做知识梳理

2026-12-07 完成了一轮工作台视觉改造（架构图可读性、任务视角、侧栏重做、能力矩阵），全部通过测试与截图验证。用户随后指出两点，**两者同等重要**：

1. **知识必须正确**。用户的核心目标是掌握知识，知识错了就失去意义。核对后确认现有内容确实存在问题（见下）。
2. **呈现也必须重视**。原话：「否则一大团不分轻重的信息对我来说只是噪音。」正确但平铺直叙的内容同样不可用——必须能看出轻重、主次与脉络。

因此本项目同时要求内容正确与呈现有效，**不存在哪一方可以让位**。当前先做梳理，是因为内容正确是呈现的基础（呈现层要按正确的知识结构来组织）；不代表呈现层可以简化或延后。

核对后确认现有内容存在实际问题（以 `start-pod` 工作流为例）：

- 现有说法「至少一个主容器运行即进入 Running」——官方定义还要求「所有容器已创建」（`doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37`）。
- 现有说法「沙箱与网络就绪后置 `PodReadyToStartContainers=True`」——官方定义的前置条件是沙箱、网络、**卷挂载**、**按需 DRA 资源**四项（`doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37`）。
- 现有说法「容器运行时通过 CNI 配置 Pod 网络」——实际调用链是 kubelet → CRI → 容器运行时 → CNI，kubelet 自 1.24 起不再管理 CNI。

因此路线调整为：**知识梳理 → 用户审阅 → 转写为运行态数据 → 呈现层改造**。梳理阶段不修改 `src/` 下任何代码。

这是**依赖顺序**而非优先级排序：呈现层必须等知识梳理完成，因为呈现方式要按梳理出的知识结构来设计（哪些是主干、哪些是分支、哪些可以折叠）。梳理产出的「轻重」判断直接决定呈现层的分组与层级。

## 2. 深度边界

用户明确要求：**达到「实现功能的软件」这个级别即可，不需要深入 Kubernetes 代码**。

| 层级 | 例子 | 判定 |
| --- | --- | --- |
| 组件级 | scheduler 把 Pod 绑定到节点，kubelet 拉起容器 | ✗ 太浅，用户明确否掉 |
| **软件级** | kubelet 通过 CRI 的 `RunPodSandbox` 让容器运行时创建 Pod 沙箱；运行时在此期间调用 CNI 插件配置 Pod 网络 | ✓ **目标深度** |
| 函数级 | `kubeGenericRuntimeManager.SyncPod` → `computePodActions` → `createPodSandbox`，行号 1583-1790 | ✗ 过深，用户明确否掉 |

判定标准：**能否指出哪个软件通过哪条接口在做事**。

- 必须写：接口契约（CRI 的 `RunPodSandbox` / `CreateContainer` / `StartContainer` / `PullImage`、API Server 的 `binding` 子资源）。
- 不写：软件内部的函数调用链与行号。

`docs/research/README.md` 的「深度要求」章节按此标准定义。

## 2.1 梳理必须同时产出「轻重」判断

用户要求呈现层能看出主次，这要求梳理阶段就明确标注，而不是留到呈现阶段再猜。每份场景文档的「步骤」章节需额外标注：

- **主干 / 分支**：这一步是链路必经，还是仅在特定条件下发生（如 DRA 资源申请、init container、hostNetwork 绕过 CNI）。
- **必须掌握 / 可查**：学习者是否需要记住，还是知道存在即可（需要时能查到）。
- **可折叠**：呈现层默认展开还是收进详情。

未标注轻重的梳理文档，即使内容全部正确，也无法支撑有效的呈现——这正是用户所说的「不分轻重的信息只是噪音」。
## 3. 事实源

| 类型 | 位置 | 用途 |
| --- | --- | --- |
| 官方文档 | `D:\ai-work\repos\.refs\kubernetes-website\v1.35\|v1.36\|v1.37\content\en\docs` | **基准**。机制语义、condition 与 phase 定义、跨版本差异 |
| CRI 接口定义 | `D:\ai-work\repos\.refs\kubernetes-source\staging\src\k8s.io\cri-api\pkg\apis\runtime\v1\api.proto` | **第二基准**。确认「哪个软件通过哪条接口」 |
| kubelet / scheduler 源码 | `D:\ai-work\repos\.refs\kubernetes-source\pkg\{kubelet,scheduler}` | **可选补充**。仅在前两者无法确认时查阅，不作为必做步骤 |

关键事实：**官方 `kubernetes/website` 不含实现级调用链**。`runc` 在全部 1729 个文档中只出现 9 次，且都在安装配置、cgroups、seccomp 等位置，没有一处讲 kubelet → containerd → runc。`RunPodSandbox` 等 CRI RPC 名称在官方文档里只有零散提及，没有协议级流程描述。这是引入源码事实源的原因。

`runc` 一层属于 containerd 内部实现，当前事实源覆盖不到。追到 CRI 接口即止，并在文档「未覆盖与存疑」中显式标注。**不要用记忆补全这一层。**

源码事实源通过 gitee 镜像（`https://gitee.com/mirrors/kubernetes.git`）稀疏检出 v1.37.0，路径为 `pkg/kubelet`、`pkg/scheduler`、`staging/src/k8s.io/cri-api`。GitHub 直连在该环境下不稳定（连接重置与超时）。

## 4. 流程

1. **子代理 A** 依据 `docs/research/README.md` 产出场景文档草稿。
2. **子代理 B** 对照事实源交叉审查，逐条核实引用真实存在、论断被引用支撑、深度达标。
3. 审查结论写入文档末尾 `## 审查记录`。
4. **用户审阅最终版**——知识对错的最终判断权在用户。
5. 审阅通过后，转写为 `src/content/workflows/<id>.ts` 的运行态数据。

纪律：

- 梳理阶段**不修改 `src/` 下任何代码**，先形成完整问题清单，审过后一次性落到代码，让改动有据可查。
- 每条论断必须带 `doc:` 或 `src:` 引用，无引用的论断视为未验证。
- 事实源查不到的内容写进「未覆盖与存疑」，**绝对不要用记忆补全**。

## 5. 后续路线

按依赖顺序，不可跳步：

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| 1 | 梳理规范 + `start-pod` 样板文档 | 样板已出，但**深度为函数级，需按第 2 节下调重写** |
| 2 | 用户审阅样板，确认格式与深度 | 未开始 |
| 3 | 按确认的格式铺开其余场景 | 未开始 |
| 4 | 做成 skill（生成合规 markdown）+ 转换网页（markdown → TS） | 未开始 |
| 5 | 呈现层改造：侧栏改链路图 + 详细说明、能力矩阵按原型重排 | 未开始 |

第 5 阶段的需求已在 2026-12-07 的对话中确定（侧栏加宽到 400px、链路图 + 详细说明上下排、矩阵邻居 chip + CKA `×N` + 版本标牌 + 能力域 rail 去掉下拉框），但**必须等知识梳理完成后才能实施**。

## 6. 待梳理场景

现有 5 条工作流（定义在 `src/content/knowledge.ts` 的 `workflows`）：

| id | 标题 | 梳理状态 |
| --- | --- | --- |
| `start-pod` | kubelet 拉起 Pod | 样板已出，待下调深度 |
| `deployment-rollout` | Deployment 滚动更新 | 未梳理 |
| `scheduler-filter-score` | kube-scheduler 过滤打分 | 未梳理 |
| `service-traffic` | Service 流量到 Pod | 未梳理 |
| `api-write-failure` | API 写入故障排查 | 未梳理 |

用户后续会以 **CKA 考试题库**和**另行指定的场景**扩充清单，场景数量会较多。因此本流程（规范、深度、审查、转换）必须可复用，不能只对单个场景有效。

## 7. 已知需要修正的现有内容

`start-pod` 梳理已发现 7 条差异（详见 `docs/research/start-pod.md` 的「与现有内容的差异」），其中 3 条严重程度为「高」：

- 步骤 3 缺少本地准入、初始状态回写、网络未就绪检查、cgroup、Pod 数据目录、Secret/ConfigMap 注册、probe 注册与 `PodReadyToStartContainers` 回调。
- 步骤 4 的 condition 前置条件遗漏卷挂载与 DRA；且「容器运行时通过 CNI」的说法掩盖了 kubelet 只调 CRI 的事实。
- 步骤 5 的 `Running` 定义不完整；`Ready=True` 还要求 `ContainersReady=True` 且所有 readinessGates 为 True。

另有一条结构问题：`start-pod` 的 `nodeIds` 包含 `kube-controller-manager`，但直接创建 Pod 的启动链路不经过它。

这些差异**在用户审阅通过后才写入代码**。