# CKA 题库拆分：题目 → 机制主题 → 场景

输入：`D:\ai-work\home\docs\CKA题库原理与运维指南.md`（16 题，1778 行；同目录有 `.docx`）。**题库不在 ooops 仓库下**，引用时用该绝对路径。拆分只服务两个用途：**异常进来定位到阶段**、**变更前判断影响半径**。轻重只有 `主干 / 分支` 一个维度，分支注明触发条件；不设「必须掌握 / 可查」。

## 1. 题目 → 机制主题映射

能力域沿用原指南「五个能力域」的划分（`D:\ai-work\home\docs\CKA题库原理与运维指南.md` 第 31–41 行）。「涉及进程/组件」只写到进程或软件边界，不写函数级调用链。

| 题号 | 考察的机制 | 涉及进程/组件 | 能力域 |
| --- | --- | --- | --- |
| Q1 | HPA 控制循环：metrics-server 采集 → `metrics.k8s.io` → HPA controller 算 `desiredReplicas` → 目标 `scale` 子资源 → Deployment/ReplicaSet；稳定窗口、容忍度、三个不同时间尺度 | kube-controller-manager 内 HPA controller、metrics-server、kube-apiserver、Deployment/ReplicaSet controller | 工作负载、配置与调度 |
| Q2 | Ingress 声明与 IngressClass 选择；controller 监听 Ingress/Service/EndpointSlice 并生成代理配置；host+path 匹配、后端 Service 端口语义 | Ingress controller（Pod）、kube-apiserver、EndpointSlice controller、后端 Pod | 流量、路由与隔离 |
| Q3 | Pod 模板变更 → Deployment 滚动更新；同 Pod 内 `emptyDir` 共享；sidecar 把文件搬到 stdout；`kubectl logs -c` 取容器流 | Deployment/ReplicaSet controller、kubelet、containerd → shim → runc（沿用 `start-pod`）、容器 stdout | 工作负载、配置与调度 |
| Q4 | StorageClass 的 provisioner、`volumeBindingMode: WaitForFirstConsumer`、默认类注解；PVC 制备/绑定与调度顺序耦合 | PV controller / external-provisioner、kube-scheduler、kubelet | 存储与数据生命周期 |
| q05 | 容器端口声明与发布分离；Service selector → EndpointSlice（仅 Ready Pod）→ kube-proxy 编程 NodePort DNAT | Deployment/ReplicaSet controller、EndpointSlice controller、每节点 kube-proxy | 流量、路由与隔离 |
| q06 | PriorityClass → 准入写入 `spec.priority` → scheduler 排队顺序；资源不足时抢占评估、`nominatedNodeName` | kube-apiserver 准入、kube-scheduler、被抢占 Pod 的控制器 | 工作负载、配置与调度 |
| q07 | Helm 客户端渲染与 release 管理：`template` 只渲染，`install` 创建 release（Secret/ConfigMap）并提交资源；chart/version/values/namespace/release 名一致 | helm 客户端、kube-apiserver、Argo CD 的 Deployment/StatefulSet | 集群与扩展运维 |
| q08 | PVC 静态绑定现有 PV（容量/accessMode/class/claimRef/nodeAffinity 匹配）；两个等待点：PVC 绑定等待与 Pod 调度等待；kubelet 挂载 | PV controller、kube-scheduler、kubelet、容器运行时 | 存储与数据生命周期 |
| q09 | Gateway API 两层状态机：Gateway 的 `Accepted`/`Programmed`/addresses 与 HTTPRoute 的 `Accepted`/`ResolvedRefs`；迁移时先建新路径再删旧路径 | Gateway controller、kube-apiserver、数据面（Service/LB/代理）、EndpointSlice | 流量、路由与隔离 |
| q10 | NetworkPolicy 允许列表并集语义、ingress/egress 方向独立、被选中即隔离；执行者是 CNI 数据面而非 kube-proxy | CNI 插件数据面（如 Felix/eBPF/iptables）、kube-apiserver | 流量、路由与隔离 |
| q11 | CRD 的 API discovery；`kubectl get crd` 服务端表格输出；`kubectl explain` 读 OpenAPI schema；Established 状态与版本限定 | kube-apiserver（apiextensions）、kubectl 客户端 | 集群与扩展运维 |
| q12 | ConfigMap 注入的两种路径（volume 投影 / env）；配置变化不会让进程自动重读；`rollout restart` 换 Pod 才生效；`immutable` 与 `subPath` 的更新边界 | kube-apiserver、kubelet、Deployment controller、NGINX 进程 | 工作负载、配置与调度 |
| q13 | CNI 在 Pod sandbox 阶段配置网络；NetworkPolicy 依赖 CNI 数据面；Calico operator → `Installation` CR → calico-node/Felix；IP pool 与 Pod CIDR 对齐 | kubelet/CRI → 容器运行时 → CNI、tigera-operator、calico-node（Felix） | 集群与扩展运维 |
| q14 | requests 而非实际用量参与调度；Capacity vs Allocatable；Pod 有效 requests 的 init/sidecar 计算；资源变化触发滚动更新时 surge 临时双重占额 | kube-scheduler（NodeResourcesFit）、kubelet（Allocatable）、Deployment controller | 工作负载、配置与调度 |
| q15 | 控制平面自举：kubelet（systemd）读静态 Pod 清单 → 经 CRI 起 apiserver/scheduler/controller-manager；外部 etcd 的 endpoint 与 TLS；迁移后 IP/证书 SAN/kubeconfig 连带失效 | kubelet（systemd）、kube-apiserver/ scheduler/controller-manager（静态 Pod）、外部 etcd | 控制平面故障恢复 |
| q16 | Docker 不是 CRI；cri-dockerd 作 gRPC 适配器（`/var/run/cri-dockerd.sock` → `/var/run/docker.sock`）；kubeadm `--cri-socket`；cgroup driver 一致；sysctl 持久化需内核模块 | kubelet、cri-dockerd、Docker Engine、systemd、内核模块 | 集群与扩展运维 |

## 2. 场景归并

已有五个场景（`start-pod`、`deployment-rollout`、`scheduler-filter-score`、`service-traffic`、`api-write-failure`）不重复定义。本轮把 16 题归入 **5 个新场景**（场景 A–E）：完全命中已有场景的题只登记归属，不另造场景。

### 2.1 命中已有场景的题

| 已有场景 id | 归属题 | 合并理由 |
| --- | --- | --- |
| `start-pod` | q16、q13（CRI/CNI 段）、q15（静态 Pod 经 CRI 启动段） | 都落在 kubelet → CRI → 运行时 → shim → runc 这条拉起链上；q16 决定 kubelet 连哪个 CRI socket，q13 决定 sandbox 阶段调哪个 CNI，q15 是同一条链拉起控制平面静态 Pod。q16/q13/q15 的其余段落归入下面的专属场景。 |
| `deployment-rollout` | Q3、q12、q14（滚动更新段）、q06（priorityClassName 变更段） | 都是「改 Pod 模板 → 新 ReplicaSet → 新 Pod → readiness → EndpointSlice」同一条链。差异只在改哪个字段：sidecar/volumeMounts、引用 ConfigMap 或 immutable、requests、priorityClassName。q05 中 `kubectl edit Deployment` 的那一段也复用此链。 |
| `scheduler-filter-score` | q06、q14、Q4/q08（WFFC 与卷节点亲和性段） | 共享 kube-scheduler 的过滤/打分入口：q06 改排队顺序与抢占，q14 改 `NodeResourcesFit` 的输入 requests，Q4/q08 让卷绑定与节点选择互相约束。失败现象都收在 Pod Events 的 `FailedScheduling`。 |
| `service-traffic` | q05、Q2、q09、q10 | 共享「请求 → 入口（NodePort/Ingress/Gateway）→ Service → EndpointSlice → Pod」链；q10 是这条链上被 CNI 数据面拦截的分支。四题的排错入口都是先查 EndpointSlice/后端 Ready，再查入口层。 |
| `api-write-failure` | q11、q07、q12（immutable 写入段） | 共享 apiserver 的写入/发现边界：q11 读 discovery 与 OpenAPI schema，q07 是 Helm 客户端提交资源，q12 是 immutable 拒绝写入。失败都先看对象状态与 API 返回，而不是看容器运行时。 |

### 2.2 归并出的新场景

#### 场景 A

- **建议 id**：`storage-provision-bind-mount`
- **标题**：PVC 从制备/绑定到 kubelet 挂载的完整数据路径
- **一句话边界**：从 PVC 对象创建开始，到容器在目标节点看到挂载点结束；覆盖 provisioner、绑定、卷节点亲和性、kubelet 挂载；不覆盖容器内数据库应用自身的数据恢复。
- **包含题**：Q4、q08（两题的滚动更新与调度段分别复用 `deployment-rollout`、`scheduler-filter-score`）
- **为什么合并**：两题是同一条链的正反两面——Q4 配置链上游（StorageClass 的 provisioner / WFFC / 默认类），q08 验证链下游（PVC 匹配现有 PV、绑定、节点亲和性、挂载点）。共同排错入口是 `kubectl get pvc -o wide` 看 `STATUS/VOLUME` 与 PVC Events；「PVC Pending」这个现象必须在同一条链上区分「等 first consumer」「匹配不到 PV」「provisioner 缺失」三种原因。

#### 场景 B

- **建议 id**：`hpa-autoscale-loop`
- **标题**：HPA 指标管线与副本决策
- **一句话边界**：从 metrics-server 采集 kubelet 指标开始，到目标工作负载 `spec.replicas` 改变为止；不覆盖新 Pod 为何 Pending（那就是 `scheduler-filter-score`）。
- **包含题**：Q1
- **为什么合并**：单题场景，但仍独立于 `deployment-rollout`——HPA 只改 `scale` 子资源，不碰 Pod 模板；排错入口是 `describe hpa` 的 Conditions/Events 与 `kubectl get --raw /apis/metrics.k8s.io/...`，和模板滚动更新的入口不同。保留为独立场景，便于之后把 Q1 与 q14 的 requests 分母串起来（CPU request 是利用率的分母）。

#### 场景 C

- **建议 id**：`cni-dataplane`
- **标题**：CNI 安装与 NetworkPolicy 数据面生效
- **一句话边界**：从 CNI 清单/operator 安装开始，到 Pod 跨节点互通且策略实际阻断/放行为止；不覆盖 CNI 被谁调用（那是 `start-pod` 的 sandbox 段）。
- **包含题**：q13、q10（策略语义段）
- **为什么合并**：q13 建立数据面，q10 在数据面上执行允许列表；共同失败现象是「对象存在但流量没变化」，共同入口是 CNI 组件状态（如 `tigerastatus`、calico-node Pod）+ 正反两个方向的连通性测试。`api-write-failure` 只到 API 接受对象为止，本场景从 API 之后接手。

#### 场景 D

- **建议 id**：`control-plane-restore`
- **标题**：外部 etcd 场景下的控制平面恢复
- **一句话边界**：从 `kubectl` 超时或 Node NotReady 开始，到 apiserver/etcd/TLS/静态 Pod 全部恢复、Node 与系统 Pod Ready 为止；不覆盖普通工作负载排错。
- **包含题**：q15
- **为什么合并**：单题场景。独立成场景是因为排错顺序与其他场景相反——apiserver 不可用时必须先脱离 `kubectl`，用节点上的 `crictl`、`journalctl`、`ss`、`curl` 自底向上定位；这条排错入口不属于 `api-write-failure`（后者假定 API 可写）。

#### 场景 E

- **建议 id**：`runtime-endpoint-setup`
- **标题**：CRI endpoint 与节点前置条件配置
- **一句话边界**：从安装/选择 CRI 适配器开始，到 `crictl info` 与 kubelet 的 CRI 连通且 cgroup driver 一致为止；不覆盖 Pod 拉起过程。
- **包含题**：q16、q13（旧 CNI conflist 清理段）
- **为什么合并**：同为「节点级前置条件未就绪」类故障——q16 是 kubelet 找不到/选错 CRI socket，q13 是节点残留旧 CNI 配置导致新 Pod 仍用旧插件。共同入口是节点上的 systemd/socket/文件状态与 `journalctl -u kubelet`，不是 API 对象。**注意 q13 分支的边界**：残留 conflist 由容器运行时读取（`ctd: docs/cri/config.md :: conf_dir`），清理后要确认运行时重新加载，不是重启 kubelet。

### 2.3 归并结果一览

| 场景 id | 状态 | 题 |
| --- | --- | --- |
| `start-pod` | 已有 | q16/q13/q15 的拉起段 |
| `deployment-rollout` | 已有 | Q3、q12、q14/q06 的模板变更段、q05 的 edit 段 |
| `scheduler-filter-score` | 已有 | q06、q14、Q4/q08 的卷约束段 |
| `service-traffic` | 已有 | q05、Q2、q09、q10 |
| `api-write-failure` | 已有 | q11、q07、q12 |
| `storage-provision-bind-mount` | 新 | Q4、q08 |
| `hpa-autoscale-loop` | 新 | Q1 |
| `cni-dataplane` | 新 | q13、q10 |
| `control-plane-restore` | 新 | q15 |
| `runtime-endpoint-setup` | 新 | q16、q13（旧 CNI 清理） |

共 5 个新场景；按题计，除 Q1/Q2/Q3/Q7/Q11/Q15 单题单链外，其余 10 题都跨场景复用同一条链。

## 3. 每题的「排错与变更」价值

「现象」是可观察到的报错/状态；「变更」是会触发这类问题的操作类型。两者都按运维视角写，不按考试动作写。

| 题 | 生产排错中会用到它的现象 | 对应变更类型 |
| --- | --- | --- |
| Q1 | `TARGETS` 显示 `<unknown>`、副本数在某个值不动、指标可用但 `ScalingActive=False` | 改 HPA 对象（阈值/窗口/策略）、升级或重启 metrics-server、改目标工作负载的 CPU request |
| Q2 | 请求 404/503/连接拒绝；Ingress 对象存在但没有流量入口；`ingressClassName` 与集群不符 | 新增/修改 Ingress 规则、升级或重启 Ingress controller、改后端 Service 端口 |
| Q3 | sidecar `CrashLoopBackOff`、共享卷看不到文件、`kubectl logs -c` 无输出、滚动更新卡住 | 改 Deployment Pod 模板（加容器/卷）、换 sidecar 镜像；emptyDir 随 Pod 重建丢失是预期后果 |
| Q4 | PVC 一直 Pending 且事件是 `waiting for first consumer`；出现两个默认 StorageClass；Pod 调度不到 PV 所在节点 | 新增/切换默认 StorageClass（影响之后新建的 PVC）；**`volumeBindingMode` 不可原地改**（源码 `an update to volume binding mode is not allowed`），要换绑定模式只能新建 StorageClass 替代 |
| q05 | EndpointSlice 为空、`targetPort` 错、ClusterIP 通但 NodePort 不通、改了 Deployment 但 Pod 没更新 | 改 Service selector/端口、改 Pod 标签、改 NodePort；kube-proxy 规则编程依赖 Service/EndpointSlice 变化 |
| q06 | 新 Pod Pending 且事件 `Insufficient cpu/memory` 或 preemption；其他 Deployment 的 Pod 变 Terminating | 新建 PriorityClass、修改 Deployment 的 `priorityClassName`（会触发滚动更新）；抢占会连累其他工作负载 |
| q07 | `helm install` 报 release 已存在 / namespace 不存在 / CRD already exists；Pod 存在但不是 Ready | Helm release 的安装、升级、回滚；`template` 与 `install` 配置不一致会导致渲染结果不可复现 |
| q08 | PVC Pending（匹配不上/绑错 PV）、PVC Bound 但 Pod Pending、`Multi-Attach error`、数据看起来丢失 | 恢复/重建 Deployment、重建 PVC 指向指定 PV；static provisioner 下绑错 PV 通常要删 PVC 重建（前提是确认数据不在新卷） |
| q09 | Gateway `Accepted=False` / `Programmed=False`、HTTPRoute `ResolvedRefs=False`、TLS 握手失败、仍打到旧 Ingress | Ingress → Gateway API 迁移；删除顺序错误会造成 HTTPS 中断，状态门槛通过前不能删旧 Ingress |
| q10 | frontend 到 backend 超时、只有 ingress allow 仍不通、DNS 不通但 Pod IP 通、从任何 Pod 都能访问 | 新增/修改 NetworkPolicy、切换或升级 CNI；策略是允许列表并集，改一条策略不会「覆盖」另一条 |
| q11 | `kubectl explain` 找不到类型、CRD 未 Established、文件为空 | 安装/升级带 CRD 的 Operator（cert-manager）；CRD schema 与版本决定 explain 能否解析 |
| q12 | 改了 ConfigMap 但 Pod 仍用旧配置、`field is immutable`、NGINX `CrashLoopBackOff`、TLS1.1 仍能连上 | 改 ConfigMap + `rollout restart`；设 immutable 后只能删除重建或换名字；`subPath` 挂载不会收到更新 |
| q13 | 新 Pod 用旧 CNI、`calico-node` CrashLoop、`tigerastatus` Degraded、Pod 有 IP 但跨节点不通、策略不生效 | 安装/切换 CNI、改 IP pool CIDR；清理旧 conflist 后要确认容器运行时重新读取（**不是重启 kubelet**，见下）；网络中断影响所有 Pod |
| q14 | Pod Pending 且 `Insufficient cpu/memory`、Running 但 NotReady、OOMKilled、缩容再扩容期间新 Pod Pending | 调整 requests（不改 limits）；先缩 0 再改模板再扩回是为了释放 surge 双重占额；改小 requests 会改变调度装箱和 OOM 评分 |
| q15 | `kubectl` 直接超时、apiserver 日志 `connection refused` / `x509`、Node NotReady、scheduler CrashLoop | 集群迁移（IP/主机名变化）、改 etcd endpoint/TLS、改静态 Pod 清单；静态 Pod 清单由 kubelet 周期扫描发现，不靠 `systemctl daemon-reload`（**该表述是机制推论，无官方逐字原句，见未确认 32**） |
| q16 | `systemctl status cri-docker` 不 active、`crictl info` connection refused、kubeadm 找到多个 CRI endpoint、cgroup driver 不一致、sysctl 重启后丢失 | 安装 cri-dockerd、指定 `--cri-socket`、改 Docker cgroup driver、加载内核模块并持久化 sysctl；影响整个节点的 Pod 拉起 |

## 4. 衍生结论（从控制链直接推出、能改变排错动作或变更决策）

- 每个 Pod 一个 `containerd-shim-runc-v2` 独立进程（按 sandbox-id 分组），所以 `ps aux | grep containerd-shim` 的进程数约等于节点上的 Pod 数；重启 containerd 后这些进程仍在（`ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: groupLabels`；`ctd: docs/runtime-v2.md`）。
- 报错文本从外到内叠加，排查要从最右边最内层读：`failed to create containerd task: failed to create shim task: OCI runtime create failed: runc create failed: ...`（`doc: concepts/workloads/pods/user-namespaces.md @ v1.37`；`ctd: cmd/containerd-shim-runc-v2/process/init.go :: Init.Create`；`runc: create.go` 的 `createCommand.Action` 末尾 `fmt.Errorf("runc create failed: %w", err)`，实际创建逻辑在 `runc: utils_linux.go :: startContainer`）。
- shim 没有独立日志文件，debug 消息进 containerd 守护进程日志并带 runtime/id 字段，所以「找不到 shim 日志」不是故障（`ctd: docs/runtime-v2.md :: Debugging and Shim Logs`）。
- CPU request 是 HPA 利用率的分母：没有 request 且没有默认化机制时，HPA 对该指标不动作；因此 q14 改 requests 会同时改变 Q1 的扩缩行为。
- `containerPort` 只是声明性元数据，不打开端口；端口可达性要看 Service/EndpointSlice 与容器内实际监听（`D:\ai-work\home\docs\CKA题库原理与运维指南.md` q05 控制链）。
- NetworkPolicy 是 CNI 数据面执行，不是 kube-proxy；「策略 apply 成功」不等于流量被拦截，必须做正反连通性测试。
- 改 ConfigMap 不重启进程；带 `subPath` 的挂载连文件更新都不接收，所以「配置改了但没生效」要先判断注入方式。
- **抢占的代价跨工作负载**：PriorityClass 提高某个 Deployment 的优先级后，资源不足时被抢占的受害者**可能是另一个毫不相关的 Deployment 的 Pod**——受害者的 `spec` 没被改过，它变 Terminating 纯粹是抢占副作用。因此改 `priorityClassName` 的影响半径不限于自己这个 Deployment，必须先确认同节点上还有谁（`kubectl get pods -o wide` + `describe pod` 的 preemption 事件）。这决定「改优先级」是例行变更还是需要窗口的变更。
- **`volumeBindingMode` 不可原地修改**：源码注释是 `an update to volume binding mode is not allowed`（`src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange`）。所以它不是「改了对已绑定 PVC 无影响」，而是**根本不能原地改**，要换绑定模式只能新建 StorageClass 替代。排错时看到 WFFC 与 Immediate 混用的集群，不要试图改现有 StorageClass。
- **NetworkPolicy 的语义是 CNI 通用契约，执行细节是插件特有**：隔离/允许列表并集/方向独立由 Kubernetes 规范定义（`doc: concepts/services-networking/network-policies.md`），任何合规 CNI 都要实现；但 Felix、`kube-controllers`、Log action、eBPF 数据面是 **Calico 特有**，flannel 不实现 NetworkPolicy。**用户的实验集群是 flannel v0.28.11（VXLAN，`--iface=ens224`），不是 Calico**——在实验环境验证 NetworkPolicy 会得到「策略创建成功但流量没变化」的假结论。`cni-dataplane` 场景必须写清这个边界。
## 4.1 题目分析的三维框架（2026-12-08 用户指定）

分析每道题时必须回答三个问题，缺一不可。产出的 `题目 → 场景` 映射要能直接当作跳转 tag 使用。

| 维度 | 问题 | 判定标准 | 产出物 |
| --- | --- | --- | --- |
| ① 真实目的 | 这道题**实际在测什么** | 剥离题目表面的操作（改哪个字段、敲哪条命令），找到它背后的机制判断点。一题可能同时考多个机制，但只有一个是**核心考点** | 一句话「真实目的」+ 核心机制 |
| ② 覆盖度 | **现有知识能不能覆盖这个目的** | 对照 `src/content/knowledge.ts` 的 `topics` / `nodes` / `workflows` 实际内容判断，不是对照标题。三档：`已覆盖` / `部分覆盖（缺什么）` / `未覆盖` | 覆盖度 + 具体缺口 |
| ③ 归属场景 | 这道题该**跳到哪个主页流程** | 该题的核心机制落在哪条控制链上。同一题的不同段落可能归不同场景，但**跳转 tag 只有一个**（按核心考点归属） | 场景 id（现有 5 个 + 本轮新增） |

**关键区分**：①是「题目想考什么」，③是「知识库里哪条流程讲这件事」。二者不一定相同——例如 q16 表面考 cri-dockerd 安装，但真实目的可能是「理解 kubelet 只认 CRI socket 不认 Docker」，它跳转到 `start-pod`（CRI 是该链的一环）而非一个独立的安装场景。

**②的判定纪律**：必须实际读过 `knowledge.ts` 里对应 topic 的 `views`（`.mdx` 内容）与 `selfChecks`，不能只看 topic 标题。当前 `service-networking` 的三个 `.mdx` 都只有 1-3 行占位内容，`cni` 节点只有一句 description——这种状态判为 `未覆盖`，不能因为「有 CNI 这个节点」就判已覆盖。
## 5. 三维分析：题目 → 真实目的 → 覆盖度 → 场景跳转

依据：`D:\ai-work\home\docs\CKA题库原理与运维指南.md` 16 题原文；覆盖度按 `src/content/knowledge.ts` 的 topic/node/workflow 与其 `.mdx` 正文实际内容判断；事实与引用沿用 `evidence-index.md`，不重新论证。`start-pod` 的 `docs/research/start-pod.md`（420 行进程级重写稿）计为「即将覆盖」，不是已上线内容。**每题的 A/B/C/D 四块深度分析见 `cka/deep-a.md` / `deep-b.md` / `deep-c.md`，索引与核验状态见本文件 5.4 节。**

### 5.1 总表

| 题号 | 真实目的（一句话） | 核心机制 | 覆盖度 | 跳转 tag | 需新增场景? |
| --- | --- | --- | --- | --- | --- |
| Q1 | 测 HPA 是以 request 为分母的闭环控制，而非即时伸缩命令 | metrics → 利用率 → desiredReplicas → scale 子资源 + 稳定窗口 | 未覆盖 | `hpa-autoscale-loop` | 是（B） |
| Q2 | 测 Ingress 对象只是规则，流量入口由 controller 按 host/path/class 解析后端 Service/EndpointSlice 产生 | IngressClass 选择 + controller 侧匹配 + Service port/targetPort 边界 | 未覆盖 | `service-traffic` | 否 |
| Q3 | 测同 Pod 内容器共享卷与 stdout 日志边界，而非单纯写 sidecar YAML | emptyDir 的 Pod 级生命周期 + volumeMounts 双侧挂载 + `kubectl logs -c` | 部分覆盖 | `deployment-rollout` | 否 |
| Q4 | 测本地卷的制备/绑定时机必须受 Pod 调度约束 | WaitForFirstConsumer 把卷制备推迟到 first consumer + 默认类边界 | 未覆盖 | `storage-provision-bind-mount` | 是（A） |
| q05 | 测 Service 的 selector→EndpointSlice→kube-proxy 链路，containerPort 本身不发布端口 | Ready Pod → EndpointSlice → kube-proxy NodePort DNAT | 未覆盖 | `service-traffic` | 否 |
| q06 | 测优先级改变的是调度排队和抢占，不是资源配额或 QoS | PriorityClass 准入写 `spec.priority` + scheduler 抢占评估 | 部分覆盖 | `scheduler-filter-score` | 否 |
| q07 | 测 Helm 客户端渲染与 release 提交是两个不同边界 | `template` 纯客户端渲染 vs `install` 创建 release + 提交资源 | 未覆盖 | `api-write-failure` | 否 |
| q08 | 测 PVC 要精确命中现有 PV，并且卷的节点亲和性会约束 Pod 调度 | 静态绑定匹配字段 + `volumeName` + local PV nodeAffinity | 未覆盖 | `storage-provision-bind-mount` | 是（A） |
| q09 | 测 Gateway API 的双层状态机是切换流量的门槛 | Gateway `Accepted/Programmed` 与 HTTPRoute `Accepted/ResolvedRefs` | 未覆盖 | `service-traffic` | 否 |
| q10 | 测 NetworkPolicy 是 CNI 数据面的允许列表并集，API 接受不等于流量变化 | ingress/egress 独立隔离 + peer 内 AND / 数组 OR + CNI 执行 | 未覆盖 | `cni-dataplane` | 是（C） |
| q11 | 测 API discovery 与 OpenAPI schema 是 `get`/`explain` 的数据来源 | CRD Established → discovery/schema → kubectl 输出格式 | 未覆盖 | `api-write-failure` | 否 |
| q12 | 测 ConfigMap 注入方式与进程重读边界，immutable 是不可逆写入边界 | volume/env 注入差异 + rollout restart + immutable 拒绝写入 | 部分覆盖 | `deployment-rollout` | 否 |
| q13 | 测 NetworkPolicy 的执行者是 CNI 数据面，装对组件才算生效 | CNI 安装顺序 + IP pool/CIDR 对齐 + 实际阻断/放行 | 未覆盖 | `cni-dataplane` | 是（C） |
| q14 | 测调度用 requests 而非实际用量，且 init/sidecar 有有效 requests 算法 | Allocatable − 已分配 requests + effective pod requests + surge 双重占额 | 部分覆盖 | `scheduler-filter-score` | 否 |
| q15 | 测控制平面自举顺序与 apiserver→etcd 依赖，kubectl 失效时要脱离 kubectl 诊断 | 静态 Pod 由 kubelet 管理 + etcd endpoint/TLS + 迁移后地址/证书 | 未覆盖 | `control-plane-restore` | 是（D） |
| q16 | 测 kubelet 只认 CRI socket，Docker 不是 CRI；节点前置条件须持久化 | CRI socket 选择 + cgroup driver 一致 + sysctl/模块持久化 | 未覆盖 | `runtime-endpoint-setup` | 是（E） |

### 5.2 逐题展开

#### Q1

- **真实目的**：测 HPA 是一个带观测延迟和控制策略的反馈回路，不是“设 50% 就立刻伸缩”的开关。核心在于利用率以 CPU request 为分母、指标经 metrics-server/metrics.k8s.io 供给、控制器再按 `desiredReplicas` 公式和稳定窗口决定动作。稳定窗口 30 秒是回看推荐值，不是采样周期——这三个时间尺度被混淆时，排错方向会完全错。
- **表层操作 vs 真实考点**：表层是创建 `autoscaling/v2` HPA、写 `averageUtilization: 50`、`min/max` 与 `behavior.scaleDown.stabilizationWindowSeconds: 30`；真实考点是 `<unknown>` 先查 metrics 管线、`missing request for cpu` 查 request、副本不动查容忍度/窗口/策略，以及 HPA 调大后 Pending 是调度问题。
- **覆盖度**：`未覆盖`。`knowledge.ts` 有 `metrics-server` 节点（topicId `control-plane-overview`，description「提供 CPU 和内存资源使用指标」）和边 `metrics-to-apiserver`，但 `control-plane-overview/mechanism.mdx` 只有 1 行，讲 kubectl→API→etcd，完全没有 HPA 控制循环；`cka.mdx`/`operations.mdx` 也各 1 行。没有 HPA 节点、workflow 或 selfCheck。缺口：metrics 管线、`scale` 子资源、稳定窗口/容忍度/同步周期三个时间尺度、request 分母、Conditions/Events 诊断入口。
- **归属场景**：`hpa-autoscale-loop`。虽然 `metrics-server` 挂在 `control-plane-overview`、`Deployment` 挂在 `deployment-rollout`，但本题核心的「算副本数」既不是 API 写入，也不是 Pod 模板滚动更新；它是独立闭环。`evidence-index.md` 未确认项 19–22 列出该场景的事实源缺口。
- **跳转到该场景后应该看到什么**：一条 metrics-server → metrics.k8s.io → HPA controller → `scale` 子资源 → Deployment/ReplicaSet 的流程图；HPA 同步周期、metrics 采集周期、稳定窗口三段时间的对照；`desiredReplicas = ceil(currentReplicas × current / target)` 与 request 分母；`describe hpa` 的 Conditions/Events、`kubectl top`、`get --raw /apis/metrics.k8s.io/...` 三层诊断入口；明确「HPA 调大但 Pod Pending 不属于本场景」。

#### Q2

- **真实目的**：测 Ingress 的声明与执行分离：apiserver 只保存规则，真正决定能否访问的是 IngressClass 选择与 controller 侧的 host/path 匹配，以及 controller 解析后端 Service 端口后落到 EndpointSlice。核心考点是「对象存在 ≠ 流量入口存在」，以及 404/503/连接拒绝分别对应 class+host/path、后端 Endpoint、入口 Service 三层。
- **表层操作 vs 真实考点**：表层是写 `ingressClassName`、`rules[].host`、`paths[].path/pathType: Prefix`、`backend.service.port.number: 8080`；真实考点是 8080 是 Service port 不是 containerPort/targetPort，Host 头不匹配会 404，后端 Ready 才决定 503，IngressClass 必须由 `kubectl get ingressclass` 现场确认。
- **覆盖度**：`未覆盖`。`knowledge.ts` 有 `external-traffic` 和 `ingress-controller` 节点、`external-to-ingress`/`ingress-to-proxy` 边与 `service-traffic` workflow，但 `service-networking` 三个 `.mdx` 都是 1 行占位：`mechanism.mdx` 只说「普通 Service 提供稳定的 ClusterIP，CoreDNS 提供相应的 DNS 名称。Service 的实现根据 EndpointSlice 将流量转发到可用后端」，没有 IngressClass、host/path 或 controller；`cka.mdx` 只给 `get svc` 与 `get endpointslice` 命令；`operations.mdx` 只说分别测试 Service 域名/ClusterIP/Pod IP。按判断纪律不能因节点存在就判覆盖。
- **归属场景**：`service-traffic`。核心是外部流量经入口到 Service/Pod 的链路。事实源支持 Ingress 语义（`evidence-index.md` service-traffic 节），但 `Accepted` 类状态等在 Q9 中另有未确认项 8。
- **跳转到该场景后应该看到什么**：客户端 → Ingress controller → Service → EndpointSlice → Pod 的进程/对象链路；Ingress 只是规则、controller 才监听 Ingress/Service/EndpointSlice；`ingressClassName` 与 IngressClass 的现场核对；`Prefix` 按 `/` 分段、`backend.service.port.number` 与 `targetPort` 的区别；404/503/连接拒绝三分诊断表。

#### Q3

- **真实目的**：测 Pod 级共享存储与容器日志的边界，而不是 sidecar 命令本身。核心是 `emptyDir` 生命周期绑定 Pod 而非容器，两个容器必须各自挂载同一个卷才能看到同一文件；`kubectl logs` 读的是容器 stdout，所以 sidecar 的 `tail -f` 是把文件搬到 stdout 的适配层。
- **表层操作 vs 真实考点**：表层是在 Deployment 模板加 `busybox:stable` sidecar、`command/args`、两个 `volumeMounts` 和一个 `emptyDir`；真实考点是容器重启/Pod 重建/滚动更新时数据是否还在、普通容器启动竞态会 CrashLoop、多容器日志必须 `-c sidecar`，以及 `2/2 Running` 不等于真的读到日志。
- **覆盖度**：`部分覆盖`。`pod-lifecycle/mechanism.mdx` 讲「kubelet 挂载卷并调用 CRI」「Pod phase 与容器状态不是一回事」，`pod-lifecycle/operations.mdx` 有 Running≠Ready、CrashLoopBackOff 的排错；`knowledge.ts` 的 `pod` 节点 symptoms 有 `CrashLoopBackOff`。但 `deployment-rollout` 的 `.mdx` 只讲模板哈希、maxSurge/maxUnavailable，没有多容器、`emptyDir`、共享卷或 `kubectl logs -c`；`pod-lifecycle` 的卷段只到「挂载卷」，没有同 Pod 内多个 `volumeMounts` 或日志 stdout 边界。缺口：emptyDir 生命周期矩阵（容器重启保留 / Pod 删除丢失 / 滚动更新换新卷）、双侧挂载必要性、容器日志流模型与 `-c` 用法、普通 sidecar 启动竞态。
- **归属场景**：`deployment-rollout`。核心动作是改 Deployment Pod 模板触发滚动更新；`start-pod` 重写稿的步骤 7 讲卷挂载，但它是通用 kubelet 阶段，不覆盖日志 sidecar 语义。跨场景段落：滚动更新推进归 `deployment-rollout`，卷挂载阶段归 `start-pod`，唯一跳转 tag 为 `deployment-rollout`。
- **跳转到该场景后应该看到什么**：Pod 模板变更 → 新 RS → 新 Pod → Ready 的推进链；「新增容器/卷挂载也是模板变更」的提示；多容器 Pod 的验证入口（`rollout status`、`logs -c sidecar --previous`、进入两个容器对比 `/var/log`）；emptyDir 随 Pod 重建丢失是预期后果，不能当持久化日志方案。

#### Q4

- **真实目的**：测 local-path 类存储下「先有 Pod 落点，才有卷制备」的因果顺序，以及默认 StorageClass 不是互斥开关。核心是 `WaitForFirstConsumer` 让 PVC 在消费者出现前合理 Pending，避免卷制备在与 Pod 调度不同的节点；默认类注解的清理是变更影响半径问题。
- **表层操作 vs 真实考点**：表层是创建 `ran-local-path`、写 `provisioner`、`volumeBindingMode: WaitForFirstConsumer`、打 `storageclass.kubernetes.io/is-default-class: "true"`；真实考点是 PVC Pending 要区分 WFFC 正常等待、provisioner 不存在、默认类注解类型错误，以及两个 `(default)` 并存时新 PVC 选「最近创建」的隐含时间依赖。
- **覆盖度**：`未覆盖`。`knowledge.ts` 没有任何 StorageClass/PVC/PV 节点或 workflow；`service-networking`/`control-plane-overview` 的 `.mdx` 不涉及存储；`pod-lifecycle/mechanism.mdx` 与 `start-pod.md` 步骤 7 只提到「等待卷 attach/mount 完成」「FailedMount」，不区分制备、绑定与调度顺序。**未确认项 16 已核查为 0 命中**：事件文本 `waiting for first consumer to be created before binding` 在 v1.37 全部 1729 个 `.md` 与稀疏源码中都没有，**不要引用**，改用 PVC Events 实际输出。**未确认项 17 结论反转**：源码注释是 `an update to volume binding mode is not allowed`（`src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange`），说明该字段**不可原地改**，比原命题更强。缺口：StorageClass 字段（provisioner/WFFC/默认注解）、多默认类规则、`nodeName` 绕过调度器的陷阱、PV nodeAffinity 与 Pod 调度耦合。
- **归属场景**：`storage-provision-bind-mount`（上一轮新增 A）。Q4 的核心在制备/绑定阶段，不是 Pod 模板滚动更新；其调度段复用 `scheduler-filter-score`，但跳转按核心考点归存储链。
- **跳转到该场景后应该看到什么**：一条 StorageClass → PVC → provisioner/WFFC → PV 绑定 → 调度 → kubelet 挂载的流程图；Immediate 与 WFFC 时间线对照；provisioner 缺失 / WFFC 等待 / 类匹配失败三类 PVC Pending 分支；默认类唯一性与注解值必须是字符串；`get sc`/`get pvc -o wide`/PVC Events 的验收口径。

#### q05

- **真实目的**：测 Service 抽象如何把 Pod 标签与 Ready 状态翻译成 EndpointSlice，再由 kube-proxy 编程 NodePort DNAT；`containerPort` 只是声明，不打开端口也不发布服务。核心是「端口可达性由 Service selector + EndpointSlice + kube-proxy 决定」，而非 Deployment 名字或 YAML 写了 ports。
- **表层操作 vs 真实考点**：表层是给 nginx 容器加 `80/TCP`、`kubectl expose --type=NodePort --port=80 --target-port=80`；真实考点是 Service selector 匹配 Pod 标签、EndpointSlice 只含 Ready Pod、ClusterIP 通但 NodePort 不通要看 kube-proxy/防火墙/`externalTrafficPolicy: Local`，以及 `edited` 不等于 rollout 完成。
- **覆盖度**：`未覆盖`。`knowledge.ts` 有 `kube-proxy` 节点和 `service-traffic` workflow 4 步，但 `service-networking/mechanism.mdx` 只有一句「普通 Service 提供稳定的 ClusterIP，CoreDNS 提供相应的 DNS 名称。Service 的实现根据 EndpointSlice 将流量转发到可用后端」，没有 selector→EndpointSlice 的 Ready 过滤、`port`/`targetPort`/`nodePort` 语义或 kube-proxy 编程；`operations.mdx` 只给三层测试命令；`cka.mdx` 只有 `get svc` 与 `get endpointslice` 两条命令。缺口：containerPort 与 Service port/targetPort/nodePort 对照、EndpointSlice 为空的 selector/readiness 排查、NodePort 的 kube-proxy/防火墙/流量策略分支。
- **归属场景**：`service-traffic`。核心链路就是外部请求 → Service → EndpointSlice → Pod；改 Deployment 的那段复用 `deployment-rollout`，但不是跳转目标。
- **跳转到该场景后应该看到什么**：Service selector → EndpointSlice（仅 Ready Pod IP:targetPort）→ kube-proxy 编程 NodePort DNAT 的链路；四个端口字段的对照表；`get endpointslice -l kubernetes.io/service-name=...` 作为入口；`ClusterIP 通/NodePort 不通`、`EndpointSlice 为空`、`后端端口错`三种分支；明确 `containerPort` 不会发布端口。

#### q06

- **真实目的**：测 PriorityClass 的两条独立作用——准入阶段把类名解析成 `spec.priority`、scheduler 用它决定排队顺序并在资源不足时评估抢占。核心是「优先级不是额外资源，也不是 QoS，抢占不是保证」；因此高优先级 Pod 仍可能因无受害者、PDB、残留约束而 Pending。
- **表层操作 vs 真实考点**：表层是排除 `system-*` 后找最大用户值减一、创建 `high-priority`、在 Deployment 模板写 `priorityClassName`；真实考点是 `.spec.priority` 由准入写入、改 Pod 模板触发滚动更新、旧 Pod 可能成为抢占对象、其他 Deployment 的 Pod 被驱逐是抢占副作用而不是改了它们的 spec。
- **覆盖度**：`部分覆盖`。`knowledge.ts` 有 `kube-scheduler` 节点（symptoms 含 `FailedScheduling`）、`scheduler-filter-score` topic 与 workflow 第 5 步「PostFilter 可尝试抢占」；`scheduler-filter-score/mechanism.mdx` 的「关键分支：可行节点集合为空」和 `operations.mdx` 的 `Insufficient cpu/memory` 行可支撑资源不足部分。但没有 PriorityClass 节点、没有准入写 `spec.priority`、没有排队顺序/受害者选择/`nominatedNodeName`/`preemptionPolicy`，也没有 Priority 与 QoS 的区别；`evidence-index.md` 未确认项 5 指出 FailedScheduling 文本缺逐字出处。缺口：优先级准入写入、抢占评估流程与副作用、PriorityClass 值边界和 `globalDefault` 唯一性。
- **归属场景**：`scheduler-filter-score`。核心在 scheduler 的排队与 PostFilter 抢占；改 `priorityClassName` 的模板更新段归 `deployment-rollout`，但不作为跳转。
- **跳转到该场景后应该看到什么**：Filter/Score/PostFilter 的完整调度周期；PriorityClass → 准入写 `spec.priority` → 队列顺序 → 抢占评估的分支；抢占不是保证的四类原因；`describe pod` 的 `FailedScheduling` 与 preemption 事件、被抢占 Pod 的 Terminating 属预期；Priority 与 QoS/节点压力驱逐的边界说明。

#### q07

- **真实目的**：测 Helm 的客户端渲染与集群提交是两个边界：`template` 只渲染 YAML、不建 release；`install` 才创建 release 记录并向 apiserver 提交资源。核心是「一致性指输入一致」——release 名、namespace、chart 版本、values 相同，但因 hook、随机 Secret 等，输出文件与集群 manifest 不会逐字节相同。
- **表层操作 vs 真实考点**：表层是 `repo add/update`、`helm template ... > argo-helm.yaml`、`helm install ...`；真实考点是 `crds.install=false` 与 `--skip-crds` 的区别、namespace 不存在要 `--create-namespace`、release 已存在要先 `helm list -A`、`helm status deployed` 不等于工作负载 Ready。
- **覆盖度**：`未覆盖`。`knowledge.ts` 的 `api-write-failure` workflow 只有 3 步：kubectl 确认写入失败 → API Server 就绪/etcd 日志 → etcd 法定多数；`control-plane-overview` 三个 `.mdx` 各 1 行，只讲 kubectl/API/etcd。`kubectl-to-apiserver` 边没有 Helm 节点。Helm 完全不在内容里，CRD 也只有 q11 的 API discovery 角度可用。`evidence-index.md` 未确认项 12 明确 Helm 不在事实源内。缺口：Helm chart/version/release/repo 概念、`template` vs `install` 边界、release 存储与幂等、CRD 开关差异。
- **归属场景**：`api-write-failure`。按可用 id 中 core 落点，Helm 的终点是把资源提交给 apiserver；虽然失败多发生在客户端 repo/render 阶段，但它不是 Pod 启动或调度问题。若要精确表达，可后续为「包管理与发布」新增场景，但本题不强行新增，现有 10 个 id 中 `api-write-failure` 最接近。
- **跳转到该场景后应该看到什么**：客户端工具（kubectl/Helm）→ API Server → etcd 的写入边界；`template` 不产生 release 与 `install` 创建 release 的对照；`helm list/status/get values` 与 `kubectl get pods/deploy/statefulset` 两层验收；release 名/namespace/chart version/values 的一致性清单；CRD 选项与已存在 CRD 的处理边界。

#### q08

- **真实目的**：测 PVC 与现有 PV 的静态命中条件，以及卷节点亲和性对 Pod 调度的反向约束。核心是「必须使用现有 PV」时 class+容量不够，必须用 `volumeName`/`claimRef` 等证据保证绑到正确对象；PVC Bound 与 Pod 能落到 PV 所在节点是两个等待点。
- **表层操作 vs 真实考点**：表层是创建 250Mi/RWO PVC、改 Deployment 的 `volumes`/`volumeMounts`；真实考点是 `storageClassName: ""` 与省略的区别、`claimRef`/`Released` 的命中限制、`volumeName` 固定现有 PV、RWO 是节点级而非单 Pod、local PV 的 nodeAffinity 会让 Pod Pending 或 Multi-Attach。
- **覆盖度**：`未覆盖`。`knowledge.ts` 无 PVC/PV/StorageClass 节点或边；`pod-lifecycle/mechanism.mdx` 第 3 段只说 kubelet「挂载所需卷」，`operations.mdx` 故障影响域表没有卷相关行；`start-pod.md` 步骤 7 有 `FailedMount`/`WaitForAttachAndMount`，但明确不含 PV/PVC 匹配规则。缺口：PV/PVC 静态绑定匹配字段、`volumeName` 约束、两个等待点（绑定等待与调度等待）、RWO 语义、Multi-Attach 与数据风险边界。`evidence-index.md` 未确认项 14–18 列出缺少的逐字出处。
- **归属场景**：`storage-provision-bind-mount`。核心在 PVC→PV 命中与 kubelet 挂载；`deployment-rollout`/`scheduler-filter-score` 只复用其模板和调度段。
- **跳转到该场景后应该看到什么**：PVC 对象匹配 PV 的字段清单（capacity/accessModes/storageClassName/volumeMode/claimRef/nodeAffinity）与 `volumeName` 的用法；`get pvc -o wide` 看 `STATUS/VOLUME` 和 Events 的入口；Immediate 与 WFFC 两个等待点的时序；local PV 节点约束导致的 Pending 与 Multi-Attach；「数据像丢了」先确认挂的是目标 PV 而非 emptyDir/新动态卷。

#### q09

- **真实目的**：测 Gateway API 的迁移安全性来自控制器写入的状态机，而不是对象被 API 接受。核心是 Gateway 的 `Accepted/Programmed/addresses` 与 HTTPRoute 的 `Accepted/ResolvedRefs` 都通过，且用 Gateway 地址实测 HTTPS 后，才能删除旧 Ingress；否则会中断流量且失去回滚路径。
- **表层操作 vs 真实考点**：表层是创建 Gateway `web-gateway`、HTTPRoute `web-route`、最后 `kubectl delete ingress web`；真实考点是 listener hostname/TLS 与 Route hostname 交集、`parentRefs.sectionName`、`allowedRoutes`、`certificateRefs` 与 `backendRefs` 的状态条件；`tls.mode: Terminate` 不是 mTLS，证书错误也不是成功标志。
- **覆盖度**：`未覆盖`。`knowledge.ts` 只有 `ingress-controller` 节点（description「根据 Ingress 配置 HTTP(S) 路由」）和 `external-to-ingress`/`ingress-to-proxy` 边；没有 GatewayClass/Gateway/HTTPRoute 节点；`service-networking` 三个 `.mdx` 都是 1 行占位，没有状态条件。**未确认项 8 已核查为无法确认**：v1.35/v1.36/v1.37 的 `gateway.md` 都只有小写动词 `programmed`，`Accepted`/`Programmed`/`ResolvedRefs` 三个状态条件名指向 Gateway API 上游规范，不在事实源内——**文档里不要引用这三个条件名**，改为「以 `kubectl get gateway/httproute -o yaml` 的 `status.conditions` 实际输出为准」。缺口：GatewayClass→Gateway→HTTPRoute 两层状态机、TLS/listener/ParentRef 的字段语义、迁移门槛与正向流量验证入口。
- **归属场景**：`service-traffic`。核心仍是外部流量进入 Service/Pod 的链路，只是入口层从 Ingress 换成 Gateway；若后续 Gateway 内容变多可再拆场景，当前不新增。
- **跳转到该场景后应该看到什么**：GatewayClass/Gateway/HTTPRoute 的对象关系图；**状态判据以 `kubectl get gateway/httproute -o yaml` 的 `status.conditions` 实际输出为准**（`Accepted`/`Programmed`/`ResolvedRefs` 这三个条件名是题面与上游 Gateway API 规范的表述，不在 v1.35/36/37 官方文档事实源内，不得作为官方引用）+ 常用 jsonpath 抽取写法；Ingress TLS/host/path/backend 到 Gateway/HTTPRoute 的字段映射；「状态通过 → Gateway 地址实测 → 删除 Ingress → 复测」的迁移顺序；404/503/TLS 握手失败/仍打旧 Ingress 的分支。

#### q10

- **真实目的**：测 NetworkPolicy 的允许列表并集语义和执行位置。核心是被策略选中后某方向进入隔离状态，放行只来自所有相关策略允许条目的并集；ingress 与 egress 独立计算，执行者是 CNI 数据面而不是 kube-proxy，所以 API 创建成功不等于流量行为变化。
- **表层操作 vs 真实考点**：表层是从样本里挑一份 NetworkPolicy 并 apply；真实考点是 `podSelector` 选的是 Pod 而非 Deployment、peer 内 `namespaceSelector`+`podSelector` 是 AND、数组中多个 peer 是 OR、`policyTypes` 省略会同时隔离两个方向、`namespaceSelector: {}` 过宽、`ports.port` 是容器端口，以及必须做正反连通性测试。
- **覆盖度**：`未覆盖`。`knowledge.ts` 的 `cni` 节点只有一句 description「为 Pod 配置网络接口和地址」，症状只有「Pod 网络未就绪」「跨节点 Pod 不通」；没有 NetworkPolicy 节点或策略语义；`service-networking/mechanism.mdx` 1 行只讲 Service/EndpointSlice，`operations.mdx` 1 行讲域名/ClusterIP/Pod IP 三段测试。按纪律判未覆盖。缺口：隔离与允许列表并集、方向独立性、peer 组合 AND/OR、CNI 执行而非 kube-proxy、正反流量验证。事实源有 isolation 语义支持（`evidence-index.md` service-traffic 节），但 Calico/策略执行组件细节在未确认项 23–25。
- **归属场景**：`cni-dataplane`。NetworkPolicy 是 CNI 数据面的行为，不是 Service 转发本身的规则匹配；跨场景段落：Service selector/EndpointSlice 排错归 `service-traffic`，CNI 安装归 q13，但本题跳转为 `cni-dataplane`。
- **跳转到该场景后应该看到什么**：策略对象 → CNI 控制器监听 → eBPF/iptables 编程 → 流量放行/丢弃的链路；ingress/egress 独立隔离图；peer 内 AND 与数组 OR 的示例；default-deny 与 allow 并集的正确心智模型；正向/负向连通性测试的验收标准，以及 DNS egress 被拦的分支。

#### q11

- **真实目的**：测 kubectl 的输出来自 apiserver 的发现文档与 OpenAPI schema，而不是本地字典或文件后缀。核心是 CRD 定义 schema/组别版本，`kubectl get crd` 用服务端默认表格，`kubectl explain` 按 schema 路径解析字段；CRD 未 Established 或版本不明确时，explain 会失败。
- **表层操作 vs 真实考点**：表层是 `kubectl get crd | grep cert-manager > resources.yaml`、`kubectl explain certificate.spec.subject > subject.yaml`；真实考点是 grep 客户端过滤仍保留默认输出、加 `-o name` 反而改变格式、`explain` 输出是纯文本而非 YAML、`--api-version` 与 `--recursive` 的作用，以及 CRD/CR 的区别。
- **覆盖度**：`未覆盖`。`knowledge.ts` 有 `kubectl`/`kube-apiserver` 节点和 `kubectl-to-apiserver` 边；`control-plane-overview/mechanism.mdx` 只有 1 行「kubectl 根据 kubeconfig 选择集群并将资源请求发送给 API Server。请求通过认证、授权与准入检查后，API Server 将对象状态写入 etcd」，没有 discovery/schema；`selfChecks` 只问 kubeconfig 和 etcd；`operations.mdx` 只讲写入失败。没有 CRD/CR、OpenAPI、`explain` 或输出格式节点。`evidence-index.md` 未确认项 9–13 也说明这些命令行为缺事实源出处。缺口：API discovery/OpenAPI schema 来源、CRD Established 前置、`get` 默认表格与显式 `-o` 的区别、`explain` 路径与版本限定。
- **归属场景**：`api-write-failure`。这里是 API 读取/发现边界，不是写入失败；但在可用 id 中它最接近「kubectl 与 apiserver 的交互」，`api-write-failure` 的 `kubectl`→`kube-apiserver` 起点可复用。若后续 API discovery 内容变多可单独拆场景，当前不新增。
- **跳转到该场景后应该看到什么**：kubectl 的请求来源（kubeconfig/context）与服务端 discovery/schema 的关系；CRD→CR 概念边界与 Established 状态；`get crd` 默认表格 vs `-o name/-o yaml`；`explain certificate.spec.subject` 的字段路径、`--api-version`、`--recursive`；文件后缀不改变输出格式，以及空文件/找不到类型/权限错误的诊断入口。

#### q12

- **真实目的**：测 ConfigMap 注入后配置生效的边界：改对象不会让已运行进程重读，volume/env/subPath 三种注入路径的更新行为不同；`immutable: true` 是不可逆的 API 写入边界，之后只能删除重建或换名。核心是「配置对象变了」和「进程用了新配置」之间隔着 Pod 重建。
- **表层操作 vs 真实考点**：表层是修改 `ssl_protocols`、设 `immutable: true`、`rollout restart`；真实考点是顶层 `immutable` 不能写进 `data`、volume 投影有延迟但 `subPath` 不更新、env 完全不更新、重启容器进程不等于换 Pod，以及 TLS 负向测试才能证明旧协议已禁用。
- **覆盖度**：`部分覆盖`。`deployment-rollout/mechanism.mdx` 讲模板哈希、`maxSurge/maxUnavailable` 与「模板一变，哈希就变」，其 `operations.mdx` 讲新 Pod 不 Ready 时不要缩旧副本；`pod-lifecycle/operations.mdx` 有 Running≠Ready。但 `knowledge.ts` 没有 ConfigMap 节点（只作为 `start-pod.md` 步骤 7 的 Secret/ConfigMap 注册），`evidence-index.md` deployment-rollout 节虽有 ConfigMap 官方依据和 immutable 命中，却没有进入 `.mdx`；`rollout restart` 的注解机制在未确认项 2。缺口：volume/env/subPath 更新差异、进程不重读、`immutable` 位置与不可逆性、`rollout restart` 如何触发新 RS、TLS 正负向验证。
- **归属场景**：`deployment-rollout`。核心动作是 `rollout restart` 改 Pod 模板注解触发新 ReplicaSet；immutable 写入失败段归 `api-write-failure`，但不作为跳转。
- **跳转到该场景后应该看到什么**：`rollout restart` → Pod 模板注解 → 新 RS → 新 Pod 重载配置的链路；ConfigMap volume/env/subPath 三种注入更新对照；immutable 的不可逆边界与删除重建步骤；`kubectl exec ... nginx -T`、正负向 TLS 测试的验收口径；明确「只改 ConfigMap 不重启 Pod 不会生效」。

#### q13

- **真实目的**：测 NetworkPolicy 的数据面执行者是谁，以及安装 CNI 时「对象/组件存在」与「数据面真的可用」的差距。核心是 CNI 必须在 sandbox 阶段被调用、必须实现 NetworkPolicy、IP pool 与 Pod CIDR 对齐，且旧 conflist 残留会让新 Pod 继续用旧插件。
- **表层操作 vs 真实考点**：表层是选 Calico 3.28.2、apply `tigera-operator.yaml` 和 `custom-resources.yaml`；真实考点是前者含 CRD/operator、后者是 `Installation`/`APIServer` CR，NetworkPolicy 需要支持它的网络插件（**「Flannel 单独不满足策略」是题库机制描述，事实源只确认「需要支持 NetworkPolicy 的插件」与「Calico 自己支持」，无 Flannel 的逐字表述**），CIDR 不一致会导致 Pod 有 IP 但跨节点不通，`tigerastatus` 与实际正反流量测试才算验收。
- **覆盖度**：`未覆盖`。`knowledge.ts` 的 `cni` 节点只有「为 Pod 配置网络接口和地址」，`kubelet-to-cni`/`runtime-to-cni` 边只表达依赖；`service-networking` 三个 `.mdx` 都是 1 行占位，没有 CNI 安装、Calico/tigera-operator、IP pool 或 `tigerastatus`。`start-pod.md` 步骤 9 覆盖「运行时在 sandbox 阶段经 CNI 配网」并算即将覆盖，但不覆盖本场景的安装与策略执行。**未确认项 23、24 已销项**（Calico 安装顺序/`tigerastatus`/IP pool 对齐均有原文）；**26 被推翻**（见下）。缺口：CNI 选型与安装顺序、CRD vs CR、CIDR 对齐、数据面健康判据。
- **已销项的事实源**（`evidence-index.md` 2026-12-08 节）：Calico 由 operator 安装，先 `tigera-operator.yaml`（含 CRD）再 `custom-resources.yaml`（`Installation`/`APIServer` CR），健康判据是 `kubectl get tigerastatus` 各组件 `AVAILABLE` 为 True（`calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx`）。IP pool 落在 cluster CIDR 之外会 `lose network connectivity` 并可能触发不必要的 NAT（`calico: calico_versioned_docs/version-3.32/networking/ipam/migrate-pools.mdx`）。
- **⚠ 已推翻的旧结论**：原先写「清理旧 conflist 后需重启 kubelet」，**没有官方依据且方向错了**。官方明确 `Prior to Kubernetes 1.24, the CNI plugins could also be managed by the kubelet using the cni-bin-dir and network-plugin command-line parameters. These command-line parameters were removed in Kubernetes 1.24, with management of the CNI no longer in scope for kubelet.`（`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`）。**读 `/etc/cni/net.d` conflist 的是容器运行时**：containerd 的 CRI 插件配置项是 `conf_dir = '/etc/cni/net.d'` + `max_conf_num = 1`（`ctd: docs/cri/config.md`），Calico 的 `Installation.spec.cni.confDir` 也要求与容器运行时配置指向同一目录（`calico: calico_versioned_docs/version-3.32/reference/installation/_api.mdx`）。排错入口是 containerd 配置与日志，不是 kubelet。
- **⚠ 防误用**：题库 q13 的实施步骤原文里出现过 `systemctl restart kubelet` 与清理 conflist 并置。**照抄题库命令会做无用功**——CNI 配置的生效对象是容器运行时，正确的验证动作是确认 containerd 的 `conf_dir` 指向 `/etc/cni/net.d` 且已重新读取配置，而不是重启 kubelet。写场景内容时不要把这两个动作放在同一步。
- **归属场景**：`cni-dataplane`。核心是安装能被 NetworkPolicy 编程的数据面，不是 CRI socket 选择；跨场景段落：sandbox 阶段调 CNI 归 `start-pod`（即将覆盖），旧 conflist 清理归 `runtime-endpoint-setup`，唯一跳转 tag 为 `cni-dataplane`。
- **跳转到该场景后应该看到什么**：CNI 安装/选择 → CRD/operator → Installation CR → calico-node/Felix 的组件链；Pod CIDR/IP pool 对齐检查；`tigera-operator`/`calico-system` Pod、`tigerastatus`、跨节点 Pod 互通与 NetworkPolicy 正反测试四层验收；Flannel 单独不满足 NetworkPolicy 的边界；旧 conflist 残留的识别与清理顺序。

#### q14

- **真实目的**：测调度决策的输入是 requests 与实际用量的区别、节点可分配量的计算口径，以及 init/sidecar 存在时的有效 requests 算法。核心是「公平分配」要用 `Allocatable - 已分配 requests - 余量` 算预算，而不是把 requests 改得越小越好；先缩 0 是因为 surge 期间新旧 Pod 会双重占额。
- **表层操作 vs 真实考点**：表层是 scale 0 → `edit deploy` 改 containers 和 initContainers 的 requests → scale 3；真实考点是 effective pod requests 的 max/sum 公式、RWO/PVC/HPA/LimitRange/ResourceQuota 的旁支约束、requests 与 limits/QoS 的职责差异，以及 Running≠Ready、OOMKilled 不能靠继续调小 requests 掩盖。
- **覆盖度**：`部分覆盖`。`knowledge.ts` 有 `scheduler-score` 节点、`scheduler-filter-score` topic 的 workflow 第 2 步「Filter 阶段逐节点检查资源」，`.mdx` 的 `Insufficient cpu/memory` 行与「手动删除后旧 Pod Terminating 占用资源」；`evidence-index.md` scheduler-filter-score 节有 Allocatable 与有效 requests 的官方依据。但内容里没有 `NodeResourcesFit` 名称、没有 `Capacity` vs `Allocatable` 的扣减项、没有 init/sidecar 有效 requests 公式、没有 surge 双重占额解释；`deployment-rollout/cka.mdx` 虽有 `R+S`/`R-U` 副本上下界，但没有连接到 requests 预算。缺口：资源模型细节、effective requests 算法、变更顺序的资源原因、稳定性余量的依据。
- **归属场景**：`scheduler-filter-score`。核心在 scheduler 的资源过滤输入；改 requests 触发滚动更新段归 `deployment-rollout`，唯一跳转 tag 为 `scheduler-filter-score`。
- **跳转到该场景后应该看到什么**：`Capacity → Allocatable`（扣 kubeReserved/systemReserved/evictionHard）→ 已分配 requests → 候选 Pod effective requests 的算式；init/sidecar 的 max/sum 示例；`Insufficient cpu/memory` 事件定位；`scale 0 → 改模板 → scale 回` 与 surge 双重占额的因果；requests/limits/QoS 的分工与「越小越安全」的反例。

#### q15

- **真实目的**：测控制平面组件的启动依赖和迁移后的自举顺序：kubelet（systemd）读静态 Pod 清单并经 CRI 起 apiserver/scheduler/controller-manager；apiserver 再通过 `--etcd-servers` 与 TLS 连外部 etcd。核心是 kubectl 依赖 apiserver，apiserver 挂了必须脱离 kubectl，用节点侧证据自底向上定位。
- **表层操作 vs 真实考点**：表层是修 kube-apiserver 静态 Pod 清单的 etcd endpoint 和 scheduler 的 CPU request；真实考点是外部 etcd 不等于 `127.0.0.1`、etcd TLS 三件套必须匹配、静态 Pod 由 kubelet 扫描而非 `systemctl daemon-reload` 管理、迁移还会破坏 advertise 地址/证书 SAN/kubeconfig server/`--node-ip`/CNI。
- **覆盖度**：`未覆盖`。`knowledge.ts` 有 `kube-apiserver`/`etcd`/`kubelet` 节点，但都挂在 `control-plane-overview` 或 `pod-lifecycle`，`.mdx` 中 `control-plane-overview/mechanism.mdx` 仅 1 行说 kubectl→API→etcd，`cka.mdx` 仅 1 行说 context 与 `/readyz`，`operations.mdx` 仅 1 行说写入失败时查 API/etcd；没有静态 Pod、kubelet systemd、外部 etcd 拓扑或节点侧诊断。`api-write-failure` workflow 假定 API 可写，不适用本场景。`evidence-index.md` control-plane-restore 节有静态 Pod/etcd 参数的官方依据，但未确认项 27–33 列出大量缺口。缺口：静态 Pod 自举链、外部 etcd 配置与 TLS、脱离 kubectl 的诊断顺序、迁移后的地址/证书连带失效。
- **归属场景**：`control-plane-restore`（上一轮新增 D）。跨场景段落：静态 Pod 经 CRI 拉起归 `start-pod`，但本题核心是控制平面恢复路径，跳转为 `control-plane-restore`。
- **跳转到该场景后应该看到什么**：从 `kubectl` 超时开始，先用 `crictl ps -a`/`journalctl -u kubelet`/`ss`/`curl`/`etcdctl` 的排错树；kubelet（systemd）→ 静态 Pod 清单 → CRI → apiserver 的自举图；外部 etcd endpoint 与 `--etcd-cafile/certfile/keyfile` 的核对清单；`daemon-reload` 与静态 Pod 目录的边界；迁移后 advertise/SAN/kubeconfig/`node-ip`/CNI 的连带检查；Node 与系统 Pod Ready 的验收标准。
- **⚠ 两条不能写成官方保证**（本组 C 核验后确认）：
  - 「`systemctl daemon-reload` 不重读静态 Pod 清单」**无官方逐字原句**（未确认 32）。可写的机制表述是：静态 Pod 清单改动由 kubelet 周期扫描发现（`src: pkg/kubelet/config/file.go` 的 `FileCheckFrequency`），且 `Updating a file in /etc/kubernetes/manifests will tell the kubelet to restart the static Pod for the corresponding component.`（`doc: tasks/administer-cluster/kubeadm/kubeadm-reconfigure.md @ v1.37`）。
  - 「apiserver 恢复后 scheduler/controller-manager 自动恢复」**只是部分确认**（未确认 33）。依据是 kubelet 会重启失败的静态 Pod（`doc: concepts/workloads/pods/static-pods.md`），因此有机会自动恢复，**不要写成官方保证**；排错时仍要单独确认这两个组件的静态 Pod 状态。
- **外部 etcd 用 `127.0.0.1` 的边界**：只有 etcd 确实监听本机回环、且证书 SAN 包含 `127.0.0.1` / `localhost` 时才成立。外部 etcd 场景下写 `127.0.0.1` 是题库原答案纠偏点。

#### q16

- **真实目的**：测 kubelet 只通过 CRI socket 与运行时对话，Docker Engine 本身不是 CRI；节点前置条件（socket、cgroup driver、内核模块与 sysctl）必须在重启后仍成立。核心是 kubelet 的调用边界，而不是安装 `cri-dockerd` 这个动作本身。
- **表层操作 vs 真实考点**：表层是 `dpkg -i cri-dockerd...deb`、`systemctl enable --now cri-docker`、写四个 sysctl；真实考点是 `/var/run/cri-dockerd.sock` 与 `/var/run/docker.sock` 的区别、多 CRI endpoint 时 kubeadm 必须显式 `--cri-socket`、Docker cgroup driver 要与 kubelet 一致、`br_netfilter`/`nf_conntrack` 模块持久化和 `sysctl --system` 与 `sysctl -p` 的区别。
- **覆盖度**：`未覆盖`。`knowledge.ts` 有 `container-runtime` 节点（description「通过 CRI 创建 Pod 沙箱和容器」）与 `kubelet-to-runtime` 边；`pod-lifecycle/mechanism.mdx` 第 3 段说 kubelet 调用 CRI，第 5 段有容器状态；`start-pod.md` 步骤 8/9 即将覆盖 CRI `RunPodSandbox` 与 CNI 调用。但现有内容完全没有 CRI socket 选择、Docker/cri-dockerd/containerd 的边界、kubeadm `--cri-socket`、cgroup driver 或 sysctl/模块持久化。按纪律，`start-pod.md` 只算即将覆盖，不改变本场景的「未覆盖」判定。`evidence-index.md` runtime-endpoint-setup 节有 CRI 概念与 kubeadm 参数依据，未确认项 34–38 列出 cgroup/sysctl/socket 细节缺口。缺口：CRI endpoint 选择与验证、socket 激活与 `fd://`、cgroup driver 一致性、节点前置条件持久化。
- **归属场景**：`runtime-endpoint-setup`（上一轮新增 E）。跨场景段落：CRI 是 `start-pod` 的一环、旧 CNI conflist 清理归本场景的 q13 分支，但本题核心是 kubelet 连接哪个 CRI endpoint 及节点前置条件，跳转为 `runtime-endpoint-setup`。
- **跳转到该场景后应该看到什么**：kubelet → CRI socket → cri-dockerd → Docker Engine 的调用方向图；containerd/cri-dockerd/Docker socket 三者对照；`--cri-socket`/`nodeRegistration.criSocket`/`--container-runtime-endpoint` 的适用时机；`crictl info`/`crictl ps`、`ss -xl`、`journalctl -u kubelet` 的验证入口；cgroup driver 一致性与 sysctl/模块持久化的节点验收清单。
- **⚠ 事实源强弱必须分开**（本组 C 核验后确认，避免把题库操作知识写成官方原文）：
  - **有官方出处**：`cri-dockerd` 是 adapter、kubelet 经 CRI socket 调用（`doc: concepts/containers/cri.md`）；kubeadm 的 `--cri-socket` / `nodeRegistration.criSocket`（`doc: reference/setup-tools/kubeadm/generated/kubeadm_init/_index.md`、`doc: setup/production-environment/tools/kubeadm/install-kubeadm.md`）；cgroup driver 必须一致（`doc: setup/production-environment/container-runtimes.md#systemd-cgroup-driver`）；sysctl 与模块加载的原则（`doc: tasks/administer-cluster/sysctl-cluster.md`）。
  - **只有题库知识、事实源 0 命中**：`cri-docker.service` 与 `cri-docker.socket` 的 socket 激活与 `fd://` 语义（未确认 38）；Docker 的 `native.cgroupdriver=systemd` 这个具体 flag（未确认 34 只确认「必须一致」的原则）；`br_netfilter` / `nf_conntrack` 具体模块名与 `/etc/modules-load.d` 持久化写法（未确认 35 只确认「某些网络实现要求加载模块」）；`ss -xl | grep cri-dockerd` 这类验证命令（未确认 37）；`sysctl -p` 与 `sysctl --system` 的区别（题库操作知识，无逐字出处）。
  - 写场景内容时，后者**不要加官方引用**，按题库/操作知识标注。cri-dockerd 项目文档未下载，是这些缺口的根因。

### 5.3 覆盖度汇总

统计口径：只按 16 题的**核心考点**计一档；`start-pod.md` 进程级重写稿计为即将覆盖，不计已覆盖。

| 档位 | 题数 | 题号 |
| --- | ---: | --- |
| 已覆盖 | 0 | 无 |
| 部分覆盖 | 4 | Q3、q06、q12、q14 |
| 未覆盖 | 12 | Q1、Q2、Q4、q05、q07、q08、q09、q10、q11、q13、q15、q16 |

最该优先补的 3 个场景：

1. `service-traffic`：覆盖 4 题（Q2/q05/q09/q10），现有 workflow 只有 4 步组件级粗链，而 `service-networking` 三个 `.mdx` 都是 1 行占位。它是「对象存在但流量不通」的高频排错入口，且 Ingress/Gateway/NodePort/NetworkPolicy 共用一个链，补齐收益最大。
2. `control-plane-restore`：覆盖 q15，现有 `control-plane-overview` 三个 `.mdx` 都是 1 行占位，`api-write-failure` workflow 又假定 API 可写。这是唯一要求「脱离 kubectl 自底向上」的场景，缺失时整个控制平面故障路径没有落点。
3. `storage-provision-bind-mount`：覆盖 Q4+q08，`knowledge.ts` 完全没有 PV/PVC/StorageClass 节点。两题共享「PVC Pending」现象但原因分支不同，且 WFFC 与 local PV 节点亲和性是生产变更高频坑，优先建链能同时服务两题。

紧随其后的是 `hpa-autoscale-loop`（Q1，独立闭环且与 q14 的 request 分母相连）和 `cni-dataplane`（q13+q10，但 Calico 细节事实源缺口较多，见 `evidence-index.md` 未确认项 23–26）。

**2026-12-08 销项后的变化**（40 条未确认点逐条核查，详见 `evidence-index.md` 的「2026-12-08 销项结果」节）：

- `cni-dataplane` 的事实源缺口**已大幅收窄**：未确认项 23（Calico 安装顺序/`Installation` CR/`tigerastatus`）、24（IP pool 与 Pod CIDR 对齐）都有原文可引，26 被推翻（读 conflist 的是容器运行时，不是 kubelet）。这个场景现在可以直接开写。
- `service-traffic` 仍缺 Gateway 状态条件名（未确认项 8 无法确认，指向 Gateway API 上游规范），写 q09 时改用 `status.conditions` 实际输出，不引用 `Accepted`/`Programmed`/`ResolvedRefs` 字面名。
- `storage-provision-bind-mount` 的 WFFC 事件文本（16）0 命中、`volumeBindingMode`（17）结论反转为「不可原地改」——写 Q4/q08 时按新结论，避免把 PVC 事件文本当官方原文引用。
- `control-plane-restore` 的「`daemon-reload` 不重读 manifests」（32）无官方原句，改用 kubelet 周期扫描 `FileCheckFrequency` 的机制描述。

### 5.4 深度分析（A/B/C/D 四块）落盘位置与核验状态

按 `DECISIONS.md` 2.5.2 的验收标准，16 题的五段式之外已补齐四块。**四块内容不在本文件内**（本文件只保留三维分析与跨题结论），逐题明细在三个分组文件：

| 文件 | 覆盖题 | 大小 | A 矩阵行数 | B 条目数 |
| --- | --- | --- | --- | --- |
| `cka/deep-a.md` | Q1–Q4 | 32 KB / 171 行 | 33 行（Q1 7 / Q2 7 / Q3 7 / Q4 8） | 5/5/6/8 |
| `cka/deep-b.md` | q05–q10 | 47 KB / 276 行 | 49 行 | 六题齐全 |
| `cka/deep-c.md` | q11–q16 | 61 KB / 272 行 | 48 行 | 六题齐全 |

四块的定义（完整判定标准见 `DECISIONS.md` 2.5.2）：

- **A. 排错入口矩阵**：阶段 → 可观察现象（报错文本/状态）→ 判定命令 → 日志/事件位置 → 结论（卡在哪一层）。每行必须能回答「我看到的东西说明我卡在哪一层，下一步敲什么」。
- **B. 变更影响半径**：变更作用点 → 对运行中 Pod 的可观察后果 → 分类（例行 / 不例行但重要）→ 依据。后果必须具体，不写「可能受影响」。优先引用 `cka/change-catalog.md`（本轮已从 12 条扩到 **14 条**，新增镜像仓库变更与节点内核升级）。
- **C. 主干 / 分支轻重**：唯一人工维度，分支必须写触发条件。
- **D. 跨场景复用关系**：唯一跳转 tag（按核心考点）+ 复用哪个场景的哪一步。

**主代理核验结果（2026-12-08）**：三组产出的引用路径已逐条 `Test-Path` 核验——A 组 14 个路径、B 组 21 个唯一引用（17 个 `doc:` + 1 个 `src:` + 3 个 `calico:` 省略形式已还原为完整路径后核验）、C 组 48 个唯一引用（32 个 `doc:` + 4 个 `src:` + 4 个 `ctd:` + 3 个 `calico:`，含 anchor 的已剥离 anchor 后核验）。**全部存在，0 missing**。关键原文抽查（A 组的 HPA request 分母 L90–95 / 同步周期 L79 / 容忍度 0.1 L146、B 组的 NetworkPolicy isolation 段、C 组的 effective pod requests max/sum 与 static Pod 由 kubelet 管理）均逐字命中。

**三组对 5.2 提出的纠正已全部落实到本文件**（不是记录在子代理文件里就算完成）：

| # | 题 | 纠正内容 | 落实位置 |
| --- | --- | --- | --- |
| 1 | q06 | 漏了「抢占会连累其他 Deployment 的 Pod」这一跨工作负载后果 | 第 4 节衍生结论新增 1 条 |
| 2 | Q4 / q08 | 「改 `volumeBindingMode` 影响之后新建的 PVC」是错的，实际**不可原地改**，只能新建 StorageClass 替代 | 第 3 节表格 + 第 4 节衍生结论 |
| 3 | q09 | `Accepted`/`Programmed`/`ResolvedRefs` 是题面表述不是官方引用 | 5.2 q09「应该看到什么」已改为以 `status.conditions` 实际输出为准 |
| 4 | q10 | 漏了「Calico 特有机制 vs CNI 通用契约」的边界（用户实验集群是 flannel v0.28.11） | 第 4 节衍生结论新增 1 条 |
| 5 | q13 | 题库实施段 `systemctl restart kubelet` 与清理 conflist 并置易误导 | 5.2 q13 新增「防误用」条 |
| 6 | q15 | `daemon-reload` 无官方原句；scheduler 自动恢复只是部分确认；外部 etcd 用 `127.0.0.1` 有前提 | 第 3 节表格 + 5.2 q15 新增「两条不能写成官方保证」 |
| 7 | q16 | `fd://` / `native.cgroupdriver` / `br_netfilter` / `ss -xl` / `sysctl -p` 均事实源 0 命中 | 5.2 q16 新增「事实源强弱必须分开」条 |
| 8 | q13 | 「Flannel 单独不满足策略」无逐字官方表述 | 5.2 q13 表层操作段已标注 |

**子代理产出的已知弱点**（写内容时注意）：部分表格行引用的是题库原文（`指南 qXX`）而非官方事实源，三个子代理都在各自文件的「引用与未确认」段做了区分，但**汇总时不要把题库知识当官方引用**。C 组另有一处需注意：`kube-proxy` 升级、Ingress/Gateway controller 升级、PVC 重建的数据风险、Calico 特有字段逐字表述均如实标为未确认。
