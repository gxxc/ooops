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

用户是 Linux 运维工程师，专注**排错与维护**，不是 Kubernetes 研发。梳理的深度由两个用途决定：

1. **异常进来能快速定位到阶段** —— 看到报错或异常现象，判断它卡在哪一层，然后去那一层翻对应日志。
2. **变更前能判断影响半径** —— 升级或重启某个服务前，知道它会不会连累运行中的 Pod。

因此深度不是「一律软件级」，而是**主干深到进程级，分支只到软件级**。

| 层级 | 例子 | 判定 |
| --- | --- | --- |
| 组件级 | scheduler 把 Pod 绑定到节点，kubelet 拉起容器 | ✗ 太浅，用户明确否掉 |
| 软件级 | kubelet 通过 CRI 的 `RunPodSandbox` 让容器运行时创建 Pod 沙箱；运行时在此期间调用 CNI 插件配置 Pod 网络 | ✓ **分支步骤够用** |
| **进程级** | containerd 收到 CRI 请求后拉起 `containerd-shim-runc-v2` 进程；shim 经 ttRPC 监听 containerd 的命令，再 `fork`/`exec` 调用 `runc` 创建容器进程。每个 Pod 一个 shim，shim 独立于 containerd 存活 | ✓ **主干目标深度** |
| 函数级 | `kubeGenericRuntimeManager.SyncPod` → `computePodActions` → `createPodSandbox`，行号 1583-1790 | ✗ 过深，用户明确否掉 |

判定标准：**能否指出哪个进程通过哪条接口在做事，以及它的日志在哪里**。

- 必须写：接口契约（CRI 的 `RunPodSandbox` / `CreateContainer` / `StartContainer` / `PullImage`、API Server 的 `binding` 子资源）、进程边界（哪个进程拉起哪个进程、谁的生命周期独立于谁）、日志位置。
- 不写：软件内部的函数调用链与行号。

**为什么主干要下推到进程级**：shim 与 runc 是独立进程，有各自的日志与生命周期，是排错定位和判断变更影响半径的抓手。用户明确举例：不知道 shim 这一层，就会误判「升级 containerd 会导致所有 Pod 被销毁或重启」——这个误判的实际代价是不敢做变更，或在错误的时间窗口做变更。

**为什么不写函数级**：排错时运维不会去读 kube-apiserver 的 Go 代码，会看日志和事件。函数调用链对定位阶段没有帮助。

`docs/research/README.md` 的「深度要求」章节按此标准定义。

## 2.1 梳理必须同时产出「轻重」判断

用户要求呈现层能看出主次，这要求梳理阶段就明确标注，而不是留到呈现阶段再猜。每份场景文档的「步骤」章节需额外标注：

- **主干 / 分支**：这一步是链路必经，还是仅在特定条件下发生（如 DRA 资源申请、init container、hostNetwork 绕过 CNI）。

标注为 `分支` 的步骤必须写清触发条件，否则无法判断它何时成立。

这是**唯一的人工标注维度**。呈现层的展开与折叠由它推导：主干默认展开，分支收进详情分组。

**不标注「必须掌握 / 可查」**。用户明确决定由自己判断哪些内容必须掌握，后续给出的 CKA 考试题库会覆盖这个问题，梳理阶段不需要也不应该替用户预判。理由是它与「主干 / 分支」高度重叠（主干基本都必掌握，分支基本都可查），独立标注只会让标注量翻倍并产生两套几乎同义的数据。

**不标注「默认展开 / 折叠」**。它是「主干 / 分支」的呈现后果，由阶段 5 的转换器推导，不作为人工维度。理由是呈现方式会随界面改版变化，把推导结果固化成人工标注会导致每次改版都要回头改梳理文档。

**不新增 CKA 考频维度**。图谱节点已有 `ckaFrequency`（`low` / `medium` / `high`），能力矩阵与侧栏均在消费，步骤级再标一份只会与节点级不一致。

未标注轻重的梳理文档，即使内容全部正确，也无法支撑有效的呈现——这正是用户所说的「不分轻重的信息只是噪音」。

落地成本：每加一个维度都要同时改动梳理文档、`src/types/knowledge.ts` 的 `Workflow.steps` 类型、markdown → TS 转换器、侧栏渲染四处。维度不是免费的，多标即为死数据。

## 2.2 每步必须产出「日志定位」与「变更影响」

这两项直接服务用户的两个用途，与「轻重」并列。

### 日志定位

**每步都要写**。这一步出问题时去哪里看。取值是具体的排查入口，不是笼统的「看日志」：

- `journalctl -u kubelet` / `journalctl -u containerd`（守护进程日志）
- `kubectl describe pod` 的 Events 段（kubelet 上报的事件）
- `crictl ps` / `crictl inspectp` / `crictl inspect`（CRI 侧状态）
- `dmesg`（内核层：OOM、cgroup、mount）
- shim 层：**没有独立日志文件**。shim 的 debug 消息自动输出到 containerd 守护进程日志，带 runtime 与 id 字段（依据：`containerd-source/docs/runtime-v2.md` 的 Debugging and Shim Logs 一节）。

### 变更影响

**只在关键步骤写，其余步骤引用同一结论，不逐条重复**。用户明确要求避免信息泛滥——同一条 containerd 重启结论在每步重复一遍，对排错没有增量价值。

判定「关键」的标准：这一步的进程边界恰好是某类变更的作用点。典型是 shim 拉起（12b）、runc 调用（12d）、kubelet 重启、卷挂载、CNI 配置。纯中间态步骤（如 ttRPC 下发任务）不写变更影响，改为引用。

引用写法：`- **变更影响**：同步骤 12b（重启 containerd 不影响运行中容器）`。

取值描述**可观察的后果**：

- 不影响运行中容器（仅影响此期间新建或重建的 Pod）
- 容器重启但 Pod 不重建
- Pod 重建
- 节点不可用，需先 drain

**已确认的关键结论**（依据 `containerd-source/docs/runtime-v2.md` 与 `containerd-source/core/runtime/v2/shim_load.go`）：

- 重启或升级 **containerd 守护进程不会销毁运行中的容器**。containerd 本身不直接启动容器，它只是协调者；每个 Pod 的 `containerd-shim-runc-v2` 是独立进程，继续持有容器进程。containerd 重启时经 `LoadExistingShims` 扫描 state 目录重新连上存活的 shim，且「重连存活 shim 不需要 shim 二进制，只有清理死 shim 才需要」。
- shim **按 Pod 分组，不是按容器**：CRI 插件按 `io.kubernetes.cri.sandbox-id` label 分组，同一 Pod 的容器由单个 shim 处理。因此 `ps aux | grep containerd-shim` 看到的进程数约等于 Pod 数，不是容器数。
- 升级 **kubelet** 是另一回事：官方文档明确「升级后所有容器都会重启，因为 container spec hash 变了」（依据：`kubernetes-website/v1.37` 的 `tasks/administer-cluster/kubeadm/kubeadm-upgrade.md`）。**不要把这两者混为一谈**——这正是用户担心的误判点。

变更清单的完整分类（例行性变更 / 不例行但重要）见 `docs/research/cka/change-catalog.md`（12 条 + 8 条未确认）。

## 2.3 步骤拆分粒度与呈现层折叠

用户确认（2026-12-08）：**步骤拆细没问题**——原话「拆的细一点可以后续再使用，而不用后来再补」。因此拆分粒度**宁细勿粗**：按进程边界拆，不在梳理阶段为了呈现简洁而预先合并。合并是呈现层的事，随时可逆；补写是梳理阶段的事，成本高且容易漏引用。

同时要求呈现层控制信息量：**「动作」「依据」这类长文本字段在网页上默认折叠**，避免信息泛滥。

分工边界：

| 关注点 | 归属 | 说明 |
| --- | --- | --- |
| 步骤拆分粒度 | 梳理阶段 | 按进程边界拆（如 containerd 铺 bundle、拉起 shim、下发任务、shim 调 runc 各自成步），不预设合并 |
| 字段完整性 | 梳理阶段 | 每步保留完整的「动作」「依据」「日志定位」等，不为省篇幅截断 |
| 默认展开 / 折叠 | 呈现层（阶段 5） | 由「主干 / 分支」推导：主干默认展开，分支收进详情分组；长文本字段（动作、依据）默认折叠 |
| 合并展示 | 呈现层 | 需要时把相邻步骤合并成一个视觉节点，梳理文档不跟着改 |

梳理文档因此会比网页上看到的更细更长。这是刻意的：审阅态追求可核对，运行态追求可阅读。

## 2.4 「衍生结论」必须单列一节

从步骤推出的、对排错和变更判断有直接价值的结论，必须写进梳理文档的独立章节，不能只留在步骤描述里。用户明确要求：「这种衍生结论很重要，文档里需要有。」

判定标准：**这条结论能否直接改变一次排错动作或一次变更决策**。例如：

- shim 按 Pod 分组（不是按容器）→ `ps aux | grep containerd-shim` 的进程数约等于 **Pod 数**；一个 shim 消失 = 整个 Pod 的容器一起受影响。
- 报错文本自带层级前缀（`failed to create containerd task: failed to create shim task: OCI runtime create failed: runc create failed: ...`）→ 看到 `runc create failed` 就不必再往 kubelet / CRI 方向查。
- 升级 kubelet 会让所有容器重启，升级 containerd 不会 → 这两条不能混为一谈。

这些结论在步骤里往往只是一句「依据」，但它们是运维实际会用的判断依据，埋在步骤正文里会被淹没。格式：编号列表，每条写清结论、推论、对排错或变更的价值、依据引用。

## 2.5 题目分析的三维框架

用户要求（2026-12-08）：分析 CKA 题库时必须回答三个问题。产出的映射要能直接当作**题目 → 主页流程的跳转 tag**。

| 维度 | 问题 | 判定标准 |
| --- | --- | --- |
| ① 真实目的 | 这道题**实际在测什么** | 剥离题目表面的操作（改哪个字段、敲哪条命令），找到背后的机制判断点。一题可能涉及多个机制，但只有一个是**核心考点** |
| ② 覆盖度 | **现有知识能不能覆盖这个目的** | 对照 `src/content/knowledge.ts` 的 `topics` / `nodes` / `workflows` **实际内容**判断，不是对照标题。三档：`已覆盖` / `部分覆盖（缺什么）` / `未覆盖` |
| ③ 归属场景 | 这道题该**跳到哪个主页流程** | 按核心考点归属。同一题的不同段落可能归不同场景，但**跳转 tag 只有一个** |

**①与③的区别**：①是「题目想考什么」，③是「知识库里哪条流程讲这件事」。二者不一定相同——q16 表面考 cri-dockerd 安装，真实目的可能是「理解 kubelet 只认 CRI socket 不认 Docker」，它跳转到 `start-pod`（CRI 是该链的一环）而非一个独立的安装场景。

**②的判定纪律**：必须实际读过对应 topic 的 `views`（`.mdx` 内容）与 `selfChecks`，不能只看 topic 标题。已核实的现状（2026-12-08）：

- `control-plane-overview` 与 `service-networking` 的三个 `.mdx` 都只有 **1 行**占位内容；`cni` 节点只有一句 description。**这种状态判 `未覆盖`**，不能因为「有 CNI 这个节点」就判已覆盖。
- `pod-lifecycle`（70 行）、`deployment-rollout`（44 行）、`scheduler-filter-score`（50 行）有实质内容。
- 现有 5 个 workflow 的 steps 分别是 5 / 5 / 5 / 4 / 3 步，**都是组件级粗粒度，不是进程级**。`start-pod` 的进程级重写稿（`docs/research/start-pod.md`，420 行）已完成但**尚未转入代码**，判断覆盖度时算「即将覆盖」并标注清楚。

这道题的验收标准是「跳转到该场景后，用户需要看到哪些内容才算覆盖了」——这是给后续内容编写用的，不只是分类标签。

### 2.5.1 三维分析的结论（2026-12-08）

16 题按核心考点逐题分析后（明细见 `docs/research/cka/scenario-split.md` 第 5 节）：

| 覆盖度 | 题数 | 题号 |
| --- | ---: | --- |
| 已覆盖 | 0 | 无 |
| 部分覆盖 | 4 | Q3、q06、q12、q14 |
| 未覆盖 | 12 | Q1、Q2、Q4、q05、q07、q08、q09、q10、q11、q13、q15、q16 |

**已覆盖为 0 不意外**：`control-plane-overview` 与 `service-networking` 两个 topic 的 `.mdx` 都只有 1 行占位内容；现有 5 个 workflow 的 steps 是 5/5/5/4/3 步的组件级粗链。知识库目前只有 `pod-lifecycle`、`deployment-rollout`、`scheduler-filter-score` 三个 topic 有实质内容。

**优先补的 3 个场景**（按覆盖题数与缺口严重度）：

1. `service-traffic` —— 覆盖 4 题（Q2/q05/q09/q10），`service-networking` 三个 `.mdx` 都是占位。它是「对象存在但流量不通」的高频排错入口，Ingress / Gateway / NodePort / NetworkPolicy 共用一条链。
2. `control-plane-restore` —— 覆盖 q15，是唯一要求「脱离 kubectl 自底向上诊断」的场景；现有 `api-write-failure` 假定 API 可写，控制平面自举路径完全没有落点。
3. `storage-provision-bind-mount` —— 覆盖 Q4+q08，`knowledge.ts` 完全没有 PV/PVC/StorageClass 节点。两题共享「PVC Pending」现象但原因分支不同。

紧随其后：`hpa-autoscale-loop`（Q1，与 q14 的 request 分母相连）、`cni-dataplane`（q13+q10，Calico 事实源正在补）。

### 2.5.2 「把所有题目都分析清楚」的验收标准（2026-12-08 用户指定）

用户要求把 16 题逐题分析透彻。第 5.2 节的五段式（真实目的 / 表层操作 vs 真实考点 / 覆盖度 / 归属场景 / 应该看到什么）只覆盖了 2.5 的三维，**不足以支撑用户的两个用途**。每题必须在五段式之外补齐下列四块，缺一即未分析清楚。

| 块 | 内容 | 判定标准 | 服务哪个用途 |
| --- | --- | --- | --- |
| **A. 排错入口矩阵** | 该题涉及链路的**每个阶段**对应：可观察现象 → 判定命令 → 日志/事件位置 → 结论 | 从一条报错文本或一个异常状态出发，能落到具体一条 `journalctl` / `kubectl describe` / `crictl` / `dmesg` / 配置文件路径；写不出具体命令或路径即为不合格 | 异常进来定位到阶段 |
| **B. 变更影响半径** | 该题链路上的每个**变更作用点**（升级/重启哪个进程或组件）→ 对运行中 Pod 的可观察后果 → 分类（例行 / 不例行但重要） | 必须给出可观察后果（不销毁容器 / 容器重启 Pod 不重建 / Pod 重建 / 节点需先 drain），不写「可能受影响」；结论优先引用 `cka/change-catalog.md` 已有条目，未覆盖的写进该文件的「未确认」 | 变更前判断影响半径 |
| **C. 主干 / 分支轻重** | 该题链路上哪些阶段是必经主干、哪些是条件分支（分支写清触发条件） | 与 2.1 的唯一人工维度一致；分支不写触发条件即不合格 | 呈现层折叠 |
| **D. 跨场景复用关系** | 该题哪些段落归其他场景、复用哪个场景的哪一步 | 跳转 tag 仍只有一个（按核心考点），但复用关系要写清，避免后续铺场景时重复定义 | 铺场景时不重复造链 |

**A 的硬要求**：用户原话是「当我遇到一个异常情况时，我可以快速确认这个异常处在哪个阶段，当我到达那个阶段之后我可以根据对应的日志去排查问题」。因此矩阵的每一行必须能回答「我现在看到的东西，说明我卡在哪一层，下一步敲什么」。报错文本自带层级前缀的（如 `failed to create containerd task: failed to create shim task: OCI runtime create failed: runc create failed:`）要直接给出**从最右往回读**的判读法。

**B 的硬要求**：变更影响只写在**关键作用点**（进程边界恰好是某类变更的作用点），其余写「同 <某步>」引用，避免信息泛滥（2.2 已定）。用户明确要求的引用纪律：结论先查 `cka/change-catalog.md` 的 12 条；不在其中且事实源查不到的，写「未确认」，不用记忆补全。

**深度边界不变**：主干到进程级（containerd → containerd-shim-runc-v2 → runc），分支到软件级，**不写函数级调用链**。A 与 B 是按 2.2 的深度标准展开，不是把深度再往下推一层。

**产出的分工**：3 个子代理按题号分三组（Q1–Q4 / q05–q10 / q11–q16），各自产出 `cka/deep-a.md` / `deep-b.md` / `deep-c.md`；主代理逐条核验引用存在性后汇总进 `cka/scenario-split.md` 第 5.2 节（每题五段式 + A/B/C/D 四块）。子代理产出**不等于**已核验，引用必须抽查。

## 3. 事实源

| 类型 | 位置 | 用途 |
| --- | --- | --- |
| 官方文档 | `D:\ai-work\repos\.refs\kubernetes-website\v1.35\|v1.36\|v1.37\content\en\docs` | **基准**。机制语义、condition 与 phase 定义、跨版本差异 |
| CRI 接口定义 | `D:\ai-work\repos\.refs\kubernetes-source\staging\src\k8s.io\cri-api\pkg\apis\runtime\v1\api.proto` | **第二基准**。确认「哪个软件通过哪条接口」 |
| kubelet / scheduler 源码 | `D:\ai-work\repos\.refs\kubernetes-source\pkg\{kubelet,scheduler}` | **可选补充**。仅在前两者无法确认时查阅，不作为必做步骤 |
| containerd 源码与文档 | `D:\ai-work\repos\.refs\containerd-source`（v2.4.3 稀疏检出：`core/runtime`、`core/sandbox`、`plugins/cri`、`cmd/containerd-shim-runc-v2`、`docs`） | **进程级事实源**。shim 生命周期、containerd 重启后的重连行为、CRI 插件实现 |
| runc 源码与文档 | `D:\ai-work\repos\.refs\runc-source`（v1.6.0 稀疏检出：`libcontainer`、`docs`、`man`） | **进程级事实源**。OCI 运行时如何创建容器进程、namespace 与 cgroup 配置 |
| Calico 官方文档 | `D:\ai-work\repos\.refs\calico-docs\tigera-main`（`tigera/docs` HEAD `cf4a0c3`，稀疏检出 `calico`、`calico_versioned_docs`、`calico_versioned_sidebars`） | **CNI 数据面事实源**。`cni-dataplane` 场景、网络策略排错、calico 变更影响 |

关键事实：**官方 `kubernetes/website` 不含实现级调用链**。实测 1729 个文档中 `containerd-shim` 出现 **0 次**，`runc` 仅 16 次且全部集中在安装配置、cgroups、seccomp、RuntimeClass handler 位置，没有一处讲 kubelet → containerd → shim → runc。`RunPodSandbox` 等 CRI RPC 名称只有零散提及，没有协议级流程描述。这是引入源码事实源的原因。

唯一一条串起三层的官方证据是 `concepts/workloads/pods/user-namespaces.md` 里的一条真实报错：`failed to create containerd task: failed to create shim task: OCI runtime create failed: runc create failed: ...`。这条报错的价值在于**报错文本自带层级前缀**，排错时能直接读出卡在哪一层——但它是孤证，不足以支撑完整的进程模型。

**边界调整（2026-12-08）**：原先「追到 CRI 接口即止，不要用记忆补全 runc 这一层」的纪律已放宽。主干步骤现在要下推到 shim 与 runc 进程级，事实源由新增的 containerd v2.4.3 与 runc v1.6.0 覆盖。**「不要用记忆补全」的纪律不变**——只是可查范围扩大了。仍超出事实源的内容（如 containerd 内部如何调用 CNI `ADD`、runc 内部的 libcontainer 细节）继续在「未覆盖与存疑」中显式标注。

版本选取依据（v1.37 官方文档对运行时的硬要求）：

- `cri-pod-container-metrics.md`：containerd >= 2.2
- `user-namespaces.md`：containerd 2.0+、runc 1.2+
- `volumes.md`：containerd 2.0+、runc 1.1+
- `container-runtimes.md`：`version = 3` 配置格式由 containerd 2.0 引入

因此取 containerd v2.4.3（当前最新 2.x）与 runc v1.6.0（gitee 镜像最高，满足 1.2+）。

源码事实源获取方式：kubernetes v1.37.0 与 runc v1.6.0 经 gitee 镜像（`https://gitee.com/mirrors/kubernetes.git`、`https://gitee.com/mirrors/runc.git`）稀疏检出；containerd v2.4.3 走 GitHub —— `gitee.com/mirrors/containerd.git` 只有 14 个 tag、最高 v0.2.8（2017 年），无 v1.7 / v2.x，且 `gitee.com/containerd/containerd`、`gitcode.com/gh_mirrors/co/containerd`、`atomgit.com/mirrors/containerd` 均不存在。

Calico 文档源定位（2026-12-08 确认）：

- **Calico 文档不在源码仓库里。** `projectcalico/calico` 只有代码，没有 `docs/` 目录；其 gitee 镜像 v3.32.4 只有 7 个 md，全是仓库自身的 README/LICENSE/AUTHORS。`projectcalico/calico-docs` 仓库不存在（404）。
- **正确源是 `tigera/docs`**（`docs.tigera.io` 的 Docusaurus 源仓库）。稀疏检出 `calico/`（master，365 个 `.mdx`）与 `calico_versioned_docs/version-3.31|3.32|3.33`（349 / 361 / 365 个 `.mdx`），共 1440 个 `.mdx`。
- **扩展名是 `.mdx` 不是 `.md`**，检索时只扫 `*.md` 会漏掉全部内容（此前误报「只有 11 个 md」就是这个原因）。
- 引用统一取 `version-3.32`（对应 v3.32.4）。`calico_versions.json` 列出的版本是 3.33 / 3.32 / 3.31；3.33 是 v3.33.1，但 3.33 目录与 master 内容一致度更高，取 3.32 作为稳定基准。
- 排错导向的文档清单（39 条，按 4 个场景归类）见 `docs/research/calico-doc-index.md`。

**网络环境**：沙箱内 HTTPS 一律 SSL 失败，必须提权。本地 VPN「灵动云」的代理端口是 `127.0.0.1:7892`（HTTP 与 SOCKS5 均可用，`socks5h` 更快），`lingdongyunCore.exe` 进程即该端口监听者。下载命令形如 `curl.exe -x socks5h://127.0.0.1:7892 <url>`。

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
| 1 | 梳理规范 + `start-pod` 样板文档 | **已完成**。规范见第 2 节（进程级深度）、2.1（轻重）、2.2（日志定位与变更影响）、2.3（拆分粒度与折叠）、2.4（衍生结论）、2.5（题目三维框架）、第 3 节（事实源）。样板已重写到进程级（420 行，19 步含 12a-12e、14 条衍生结论），并已完成交叉审查（见文档末尾 `## 审查记录`） |
| 2 | 用户审阅样板，确认格式与深度 | **进行中**——用户已确认「没什么太大问题，就这么处理」，格式与深度视为通过 |
| 3 | 按确认的格式铺开其余场景 | 进行中。CKA 16 题已归并出 5 个新场景（见第 6 节），题目三维分析进行中；`cni-dataplane` 的 Calico 事实源正在补 |
| 4 | 做成 skill（生成合规 markdown）+ 转换网页（markdown → TS） | 未开始 |
| 5 | 呈现层改造：侧栏改链路图 + 详细说明、能力矩阵按原型重排 | 未开始 |

第 5 阶段的需求已在 2026-12-07 的对话中确定（侧栏加宽到 400px、链路图 + 详细说明上下排、矩阵邻居 chip + CKA `×N` + 版本标牌 + 能力域 rail 去掉下拉框），但**必须等知识梳理完成后才能实施**。第 2.3 节确定的「动作」「依据」默认折叠也归第 5 阶段实现。

## 6. 场景清单

### 6.1 现有 5 条工作流（定义在 `src/content/knowledge.ts` 的 `workflows`）

| id | 标题 | 梳理状态 |
| --- | --- | --- |
| `start-pod` | kubelet 拉起 Pod | **已完成进程级重写 + 交叉审查**，已转写为运行态数据（`src/content/workflows/start-pod.ts` 18 步 + `start-pod-sequence.ts` 三视图） |
| `deployment-rollout` | Deployment 滚动更新 | 未梳理 |
| `scheduler-filter-score` | kube-scheduler 过滤打分 | 未梳理 |
| `service-traffic` | Service 流量到 Pod | 未梳理 |
| `api-write-failure` | API 写入故障排查 | 未梳理 |

### 6.2 CKA 题库归并出的 5 个新场景

由 16 道 CKA 题归并而来（拆分依据见 `docs/research/cka/scenario-split.md`）。归并原则是「共享同一条控制链或同一个排错入口」，不是一题一场景——16 题里有 10 题跨场景复用同一条链。

| id | 标题 | 来源题 | 梳理状态 |
| --- | --- | --- | --- |
| `storage-provision-bind-mount` | PVC 从制备/绑定到 kubelet 挂载 | Q4、q08 | 证据索引已出，未梳理 |
| `hpa-autoscale-loop` | HPA 指标管线与副本决策 | Q1 | 证据索引已出，未梳理 |
| `cni-dataplane` | CNI 安装与 NetworkPolicy 数据面生效 | q13、q10 | 证据索引已出；**Calico 事实源正在补**（Calico 官方文档不在原四个事实源内） |
| `control-plane-restore` | 外部 etcd 场景下的控制平面恢复 | q15 | 证据索引已出，未梳理 |
| `runtime-endpoint-setup` | CRI endpoint 与节点前置条件配置 | q16、q13 旧 CNI 清理段 | 证据索引已出，未梳理 |

### 6.3 后续扩充

用户后续会以 **CKA 考试题库**和**另行指定的场景**继续扩充清单。因此本流程（规范、深度、审查、转换）必须可复用，不能只对单个场景有效。

题目到场景的**跳转 tag** 按第 2.5 节的三维框架判定：按核心考点归属，每题一个 tag。

## 7. 已知需要修正的现有内容

`start-pod` 梳理已发现 7 条差异（详见 `docs/research/start-pod.md` 的「与现有内容的差异」），其中 3 条严重程度为「高」：

- 步骤 3 缺少本地准入、初始状态回写、网络未就绪检查、cgroup、Pod 数据目录、Secret/ConfigMap 注册、probe 注册与 `PodReadyToStartContainers` 回调。
- 步骤 4 的 condition 前置条件遗漏卷挂载与 DRA；且「容器运行时通过 CNI」的说法掩盖了 kubelet 只调 CRI 的事实。
- 步骤 5 的 `Running` 定义不完整；`Ready=True` 还要求 `ContainersReady=True` 且所有 readinessGates 为 True。

另有一条结构问题：`start-pod` 的 `nodeIds` 包含 `kube-controller-manager`，但直接创建 Pod 的启动链路不经过它。

这些差异已在 2026-12-08 的运行态数据重写中修正（用户审阅通过），落地位置 `src/content/workflows/start-pod.ts`（18 步：1–8、8a、9–11、12a–12e、13）。

## 8. 图表呈现决策（2026-12-08）

### 8.1 皮肤：改用 diagram-design 默认风格

上一轮决策是「按 ooops 现有配色出图」，本轮**推翻**：用户判定原图「是碎的」，改用 diagram-design 自带默认皮肤。

- 颜色一律走 CSS 变量（`:root` = dark，`html[data-theme=light]` = light），主题可切换。原 `diagramSkins` / `treatmentPaint` / `diagramFonts` 已删除，`diagramSkin.ts` 只保留 `isWideCharacter` / `textWidth` / `roundUpToFour` / `hasHan` 四个测量工具。
- treatment 配色按 skill 默认：`focal`（accent-tint + accent，全图 ≤2）／`backend`（白 + ink）／`store`／`external`／`input`／`optional`（虚线 4,3）。
- `focal` 分配：主干时序图与进程边界图都只给 shim；状态图给 `running` 与 `failed`。`headline`（实线 accent）主干只给 `m13 容器进程已运行`，边界视图只给 `b10 容器进程已在宿主机运行`。

### 8.2 标签字号：统一 12px sans

放弃「Latin 8px mono register + 中文 12px」的双 register 方案，标签统一 `12px` sans（sublabel 9px mono、tag 7px mono 保持不变）。理由：① skill 要求汉字 ≥12px 不得缩小；② 双 register 在 SVG 里让标签宽度估算与实际渲染不一致，会破坏「标签不压 lifeline」的几何断言。

### 8.3 布局：左图右详情 + 缩小图幅 + 收窄留白

| 项 | 值 |
| --- | --- |
| `.workbench-main.sequence-active` | `minmax(0,1fr) 340px`（Workflow 详情固定在右） |
| `.workbench-main` | `max-width:1720px; padding:16px 20px 32px` |
| `.page-content` | `min(1360px, 100% - 40px)` |
| 主干时序图 | width `1220`（原 1320），7 lifeline / 14 消息 |
| 进程边界图 | width `796`，4 lifeline / 10 消息 |
| 状态图 | `1200 × 632`，9 状态 / 12 转移 |

三张图都在预算内：sequence 按 `AGENTS.md` 放宽后的 ≤7 lifeline / ≤20 消息，state 按 skill 默认预算。图幅缩小**没有删关键信息**——`containerd-shim-runc-v2` 全名、tag、sublabel 全部保留；移出图的是原 `detail` / `logHint` / `tone` / `fragments`，改由右侧 `StepDetail` 承载。

### 8.4 状态图：新增，`tag` 承载「置位者」

用户用途是「异常进来先确认卡在哪个阶段，再到那一层翻日志」。因此状态图的 `tag` 不是分类，而是**置位该状态的组件**：`API` / `SCHED` / `KUBELET` / `RUNTIME`；`sublabel` 给出可 grep 的字段：`nodeName=""`、`nodeName=<node>`、`ContainerCreating`、`ReadyToStart=True`、`Initialized=True`、`state.running`、`status.phase`、`Ready=True`、`phase=Failed`。

类型侧新增：`StateNode.tag`、`StateEdge.labelSide`、`WorkflowStateView.start / ends / annotations`。

### 8.5 几何校验方式

skill 的 `scripts/self_check.py` 与 `verify_geometry.py` 只适用于独立 HTML，对 React/JSX 不适用。改为仓库内 `src/ui/sequence/diagramLayout.test.ts` 做等价断言：序列预算、lifeline 间距 ≥20px、标签不压任何 lifeline、相邻标签遮罩不重叠、焦点元素 ≤2、状态预算、状态框不重叠、折线不穿非端点框、状态标签不压状态框、画布高度容纳标注与图例。

### 8.6 已知缺陷（保留，未修）

自消息 U 形环 `SELF_REACH = 20px`，受标签宽度约束不能再放大，视觉上偏小、方向感弱。已确认不影响「定位阶段」这一用途，暂不修。
