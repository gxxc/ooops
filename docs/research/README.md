# 场景知识梳理规范

本目录存放**审阅态**的场景梳理文档。每份文档对应一个 Kubernetes 运行时场景，产出经用户审阅后，才转写为 `src/content/workflows/<id>.ts` 的运行态数据。

梳理阶段不修改 `src/` 下任何代码。

## 事实源

| 类型 | 位置 | 引用格式 |
| --- | --- | --- |
| 官方文档 | `D:\ai-work\repos\.refs\kubernetes-website\v1.35\|v1.36\|v1.37\content\en\docs` | `doc: <相对路径>#<anchor> @ v1.37` |
| Kubernetes 源码 | `D:\ai-work\repos\.refs\kubernetes-source`（v1.37.0 稀疏检出） | `src: <相对路径> :: <接口名或类型名>` |
| containerd 源码与文档 | `D:\ai-work\repos\.refs\containerd-source`（v2.4.3 稀疏检出） | `ctd: <相对路径> :: <接口名或类型名>` |
| runc 源码与文档 | `D:\ai-work\repos\.refs\runc-source`（v1.6.0 稀疏检出） | `runc: <相对路径> :: <接口名或类型名>` |
| Calico 官方文档 | `D:\ai-work\repos\.refs\calico-docs\tigera-main`（`tigera/docs`，HEAD `cf4a0c3`） | `calico: <相对路径>` |

官方文档定位是用户视角，**不含实现级调用链**。实测 1729 个文档中 `containerd-shim` 出现 0 次，`runc` 仅 16 次且集中在安装配置位置。进程级内容必须引 containerd / runc 事实源。

Calico 文档按版本分目录：`calico/`（master）、`calico_versioned_docs/version-3.31|3.32|3.33`。**文件扩展名是 `.mdx`**，检索时不要只扫 `*.md`。引用统一取 `version-3.32`（对应 v3.32.4），跨版本差异另行标注。排错导向的文档清单见 `calico-doc-index.md`。

## 深度要求

服务对象是 Linux 运维工程师，专注排错与维护。深度由两个用途决定：异常进来能定位到阶段并找到对应日志；变更前能判断影响半径。

**主干步骤写到进程级，分支步骤写到软件级。** 不追软件内部的函数名与行号。

| 层级 | 例子 | 判定 |
| --- | --- | --- |
| 组件级 | scheduler 把 Pod 绑定到节点，kubelet 拉起容器 | ✗ 太浅 |
| 软件级 | kubelet 通过 CRI 的 `RunPodSandbox` 让容器运行时创建 Pod 沙箱；运行时在此期间调用 CNI 插件为沙箱网络命名空间配置 IP 与路由 | ✓ 分支步骤够用 |
| **进程级** | containerd 收到 CRI 请求后拉起 `containerd-shim-runc-v2` 进程；shim 经 ttRPC 监听 containerd 的命令，再 `fork`/`exec` 调用 `runc` 创建容器进程。每个 Pod 一个 shim，shim 独立于 containerd 存活 | ✓ **主干目标** |
| 函数级 | `kubeGenericRuntimeManager.SyncPod` → `computePodActions` → `createPodSandbox`，行号 1583-1790 | ✗ 过深 |

不合格与合格的写法对比：

| 不合格 | 合格 |
| --- | --- |
| scheduler 把 Pod 绑定到节点 | kube-scheduler 从调度队列取出未绑定 Pod，完成过滤与打分后，通过 API Server 的 `binding` 子资源写回 `spec.nodeName` |
| kubelet 拉起容器 | kubelet 确认 Pod 可在本节点运行并完成卷挂载后，通过 CRI 的 `RunPodSandbox` 创建沙箱，再经 `CreateContainer` 与 `StartContainer` 启动容器 |
| 运行时配置网络 | 容器运行时在处理 `RunPodSandbox` 期间调用 CNI 插件，为沙箱网络命名空间配置 IP 与路由 |
| 运行时创建容器 | containerd 收到 CRI `CreateContainer` 后铺好 rootfs 与 bundle，执行 `containerd-shim-runc-v2 start` 拉起 shim 进程并取得 ttRPC socket 地址；随后经 ttRPC 下发 `CreateTask`，shim 再 `fork`/`exec` 调用 `runc create` 创建容器进程 |

判断标准：**能否指出哪个进程通过哪条接口在做事，以及它的日志在哪里**。只说组件名不算达标；软件内部的函数调用链不需要写。

必须写：接口契约（CRI 的 `RunPodSandbox` / `CreateContainer` / `StartContainer` / `PullImage`、API Server 的 `binding` 子资源）、进程边界（谁拉起谁、谁的生命周期独立于谁）、日志位置。不写：实现这些接口的内部函数名与行号。

## 文档结构

每份文档固定如下章节：

```markdown
# <场景标题>

## 场景边界
一句话说明这条链路从什么事件开始、到什么状态结束，以及不在本场景范围内的相邻链路。

## 参与组件
表格：组件 | 角色 | 官方文档依据 | 源码依据

## 步骤
### 步骤 N：<动作名>
- **执行者**：<组件 id>（必须是架构图节点 id）
- **入口**：<进程 + 接口，如 kubelet → CRI `RunPodSandbox`；主干需写到 containerd → shim → runc>
- **动作**：<做了什么，主干写到进程级，分支写到软件级>
- **写入/观察的状态**：<具体的 API 字段、condition 或事件>
- **依据**：doc: ... / src: ... / ctd: ... / runc: ...
- **失败表现**：<这一步断裂时观察到什么>
- **日志定位**：<去哪个日志或命令确认这一步，例：`journalctl -u containerd`、`kubectl describe pod` 的 Events、`crictl inspectp`、`dmesg`>
- **变更影响**：<重启或升级这一步涉及的组件，对运行中 Pod 的可观察后果>
- **轻重**：<主干 | 分支>；标为分支时写清触发条件

## 状态流转
表格：阶段 | 关键字段/condition | 置位者 | 依据

## 与现有内容的差异
表格：现有内容的位置 | 现有说法 | 梳理结论 | 依据 | 严重程度

## 未覆盖与存疑
列出当前事实源无法确认、需要额外资料或需要用户裁决的点。
```

## 轻重标注

内容正确不等于可用。每一步必须标注轻重，否则呈现层无法组织出主次，学习者看到的是一堆不分轻重的信息。

| 维度 | 取值 | 含义 |
| --- | --- | --- |
| 主次 | `主干` / `分支` | 链路必经，还是仅在特定条件下发生（如 DRA 资源申请、init container、hostNetwork 绕过 CNI） |

`分支` 必须写清触发条件。呈现层的展开与折叠由本维度推导：主干默认展开，分支收进详情分组。

不标注「必须掌握 / 可查」（由用户自行判断，后续 CKA 题库覆盖）与「默认展开 / 折叠」（由转换器推导）。理由与背景见 `DECISIONS.md` 第 2.1 节。

## 步骤拆分粒度与呈现层折叠

**宁细勿粗**：按进程边界拆步骤，不为了呈现简洁预先合并。用户确认「拆的细一点可以后续再使用，而不用后来再补」——合并随时可逆，补写成本高且容易漏引用。

呈现层控制信息量：「动作」「依据」这类长文本字段在网页上**默认折叠**，由「主干 / 分支」推导展开层级。梳理文档不为此截断内容。分工见 `DECISIONS.md` 第 2.3 节。

## 日志定位与变更影响

两者直接服务排错与变更决策，理由见 `DECISIONS.md` 第 2.2 节。**日志定位每步必写**；**变更影响只在关键步骤写，其余引用同一结论**（用户明确要求避免信息泛滥）。

「关键」的判定标准：这一步的进程边界恰好是某类变更的作用点。纯中间态步骤改为引用，如 `- **变更影响**：同步骤 12b（重启 containerd 不影响运行中容器）`。

**日志定位**写具体排查入口，不写「看日志」这种笼统说法。shim 层没有独立日志文件——shim 的 debug 消息自动输出到 containerd 守护进程日志，带 runtime 与 id 字段（依据：`ctd: docs/runtime-v2.md` 的 Debugging and Shim Logs 一节）。

**变更影响**写可观察后果，不写「可能受影响」：

- 不影响运行中容器（仅影响此期间新建或重建的 Pod）
- 容器重启但 Pod 不重建
- Pod 重建
- 节点不可用，需先 drain

已确认的两条关键结论，写相关步骤时必须沿用：

- 重启或升级 **containerd 不会销毁运行中的容器**——shim 是独立进程并继续持有容器进程，containerd 重启后经 `LoadExistingShims` 重新连上（依据：`ctd: docs/runtime-v2.md`、`ctd: core/runtime/v2/shim_load.go`）。
- 升级 **kubelet** 会让所有容器重启，因为 container spec hash 变了（依据：`doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md` @ v1.37）。

变更清单的完整分类见 `docs/research/cka/change-catalog.md`（12 条 + 8 条未确认）。

## 引用纪律

- 每条论断必须带 `doc:` / `src:` / `ctd:` / `runc:` / `calico:` 引用。**没有引用的论断一律视为未验证**。
- 引用官方文档时必须标版本号；跨版本行为差异要同时引两个版本。
- 源码引用给「文件路径 :: 接口名或类型名」，**不要求行号**（行号随版本漂移，维护成本高于收益）。引用内部函数名仅在说明「该行为由哪个接口的实现承担」时使用，不作为深度指标。
- 事实源里查不到的内容，写进「未覆盖与存疑」，**不要用记忆补全**。

## 事实源的使用优先级

1. **官方文档为基准**：机制语义、condition 定义、phase 定义、跨版本差异以官方文档为准。
2. **CRI 接口定义为第二基准**：`staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto` 给出运行时接口契约，用于确认「哪个软件通过哪条接口」。
3. **containerd 源码与文档为进程级事实源**：shim 生命周期、containerd 重启后的重连行为、CRI 插件实现只能从这里确认。
4. **runc 源码与文档为进程级事实源**：OCI 运行时如何创建容器进程、namespace 与 cgroup 配置。
5. **Calico 文档为 CNI 数据面事实源**：仅用于 `cni-dataplane` 与网络策略排错，不用于通用 K8s 语义。
6. **kubelet 与 scheduler 源码为可选补充**：仅在前五者都无法确认时查阅，不作为梳理的必做步骤。

仍超出事实源的内容（如 containerd 内部如何调用 CNI `ADD`、runc 内部的 libcontainer 细节），在「未覆盖与存疑」中显式标注，**不要用记忆补全**。

## 衍生结论

每份文档末尾必须有 `## 衍生结论` 一节，收录从步骤推出的、能直接改变排错动作或变更决策的结论。判定标准与格式见 `DECISIONS.md` 第 2.4 节。

## 审查流程

1. 子代理 A 依据本规范产出草稿。
2. 子代理 B 对照事实源交叉审查，逐条核实引用是否真实存在、论断是否被引用支撑、深度是否达标。
3. 审查结论写入文档末尾 `## 审查记录`。
4. 用户审阅最终版，确认后才进入转写阶段。

审查者不得只检查格式。必须实际打开被引用的文件与函数，确认内容存在且支撑该论断。
