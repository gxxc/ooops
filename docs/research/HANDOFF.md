# 知识梳理交接（2026-12-08）

新会话接手前先读本文件，再读 `DECISIONS.md`（决策）与 `README.md`（规范）。

## 当前状态

分支 `feat/knowledge-research`，`docs/research/` 下改动未提交。梳理阶段**不改 `src/` 下任何代码**。

| 阶段 | 状态 |
| --- | --- |
| 1 梳理规范 + `start-pod` 样板 | **已完成**。样板 420 行进程级，已交叉审查 |
| 2 用户审阅 | **已通过**——用户确认「没什么太大问题，就这么处理」 |
| 3 铺开其余场景 | 进行中。CKA 16 题已拆解、三维分析做完、**深度分析（A/B/C/D 四块）也已全部落盘并核验** |
| 4 做成 skill + markdown → TS 转换 | 未开始 |
| 5 呈现层改造 | 未开始 |

**事实源已全部就位**（5 个：k8s 文档 / k8s 源码 / containerd / runc / Calico）。第 3 阶段不再被下载卡住。

## 用户是谁，决定了所有取舍

**Linux 运维工程师，专注排错与维护，不是 Kubernetes 研发。** 两个用途决定深度：

1. **异常进来能快速定位到阶段** → 去那一层翻对应日志。
2. **变更前能判断影响半径** → 升级/重启某服务前，知道会不会连累运行中的 Pod。

用户明确举例的误判：不知道 containerd-shim 这一层，就会误判「升级 containerd 会导致所有 Pod 被销毁或重启」——真实代价是不敢变更，或选错时间窗。

深度规则：**主干深到进程级，分支只到软件级，不写函数级**。判定标准是「能否指出哪个进程通过哪条接口在做事，以及它的日志在哪里」。

## 已定决策（详见 `DECISIONS.md`）

| 节 | 决策 |
| --- | --- |
| 2 | 主干进程级、分支软件级；不写函数调用链与行号 |
| 2.1 | 人工标注维度**只有「主干 / 分支」**。用户明确否掉「必须掌握 / 可查」（他自己用考试题判断），也不标「默认展开 / 折叠」（由转换器推导） |
| 2.2 | 每步必写**日志定位**；**变更影响只在关键步骤写，其余引用同一结论**（用户要求避免信息泛滥）。「关键」= 这一步的进程边界恰好是某类变更的作用点 |
| 2.3 | 步骤拆分**宁细勿粗**（用户：「拆的细一点可以后续再使用，而不用后来再补」）；「动作」「依据」等长文本在网页**默认折叠**。拆分粒度归梳理阶段，折叠归呈现层 |
| 2.4 | **衍生结论必须单列一节**（用户：「这种衍生结论很重要，文档里需要有」）。判定标准：能否直接改变一次排错动作或变更决策 |
| 2.5 | 题目分析三维框架：①真实目的 ②现有知识能否覆盖 ③归属哪个场景（跳转 tag） |

## 事实源

| 源 | 路径 | 引用前缀 |
| --- | --- | --- |
| k8s 官方文档 | `D:\ai-work\repos\.refs\kubernetes-website\v1.35\|v1.36\|v1.37\content\en\docs` | `doc:` |
| k8s 源码 | `D:\ai-work\repos\.refs\kubernetes-source`（v1.37.0） | `src:` |
| containerd | `D:\ai-work\repos\.refs\containerd-source`（v2.4.3） | `ctd:` |
| runc | `D:\ai-work\repos\.refs\runc-source`（v1.6.0） | `runc:` |
| Calico | `D:\ai-work\repos\.refs\calico-docs\tigera-main`（`tigera/docs` HEAD `cf4a0c3`，1440 个 `.mdx`） | `calico:` |

**纪律**：每条论断必须带引用；查不到写进「未覆盖与存疑」，**绝对禁止用记忆补全**。

关键事实：官方文档**不含实现级调用链**——实测 1729 个 md 中 `containerd-shim` 出现 **0 次**，`runc` 仅 16 次且集中在安装配置。所以进程级结论必须查 containerd/runc 源码与文档。

containerd 是**稀疏检出**：`internal/cri/server`（含 podsandbox 控制器）**未检出**，只有 `core/runtime`、`core/sandbox`、`plugins/cri`（仅插件注册）、`cmd/containerd-shim-runc-v2`、`docs`。

## 已确认的关键结论（不要重新论证，直接引用）

这些是用户最关心的误判点，依据已逐条核实。

**重启或升级 containerd 不销毁运行中的容器。**

- containerd 是协调者，不直接启动容器（`ctd: docs/runtime-v2.md:5`）。
- 每个 Pod 的 `containerd-shim-runc-v2` 是独立进程，继续持有容器进程（`ctd: docs/runtime-v2.md` :: shim+engine Relationship）。
- containerd 重启经 `LoadExistingShims` 重连存活 shim；源码注释明确「重连存活 shim 不需要 shim 二进制，只有清理死 shim 才需要」（`ctd: core/runtime/v2/shim_load.go:293-295` :: `resolveLoadRuntime`）。
- 官方表述：「大多数与 Kubernetes 配合使用的容器运行时都采用允许重启运行时而让容器继续执行的配置」（`doc: reference/node/what-happens-on-restart.md @ v1.37`）。
- **但重启窗口内有实际风险**：`exec` 探针必然失败（timeout/failureThreshold 紧时**可能连带触发容器重启**）；**正在执行的 init container 会重跑**；极少数留下不一致镜像层或半初始化 CNI 沙箱。
- 升级 containerd 若替换了 shim 二进制，**已运行 shim 仍用旧二进制、新拉起 shim 用新二进制**——升级后应主动重建一批 Pod 验证。

**shim 按 Pod 分组，不是按容器。**

- 分组依据 label `["io.containerd.runc.v2.group", "io.kubernetes.cri.sandbox-id"]`（顺序有意义，先匹配先分组）（`ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go:67-69` :: `groupLabels`）。
- 官方原文：「containers launched by Kubernetes, that are part of the same Kubernetes pod, are handled by a single shim」（`ctd: docs/runtime-v2.md:94-98`）。
- 排错推论：`ps aux | grep containerd-shim` 的进程数约等于 **Pod 数，不是容器数**；一个 shim 消失 = 整个 Pod 的容器一起受影响，不要按单容器故障处理。
- containerd 保留 `containerd-shim-*` 前缀是**刻意为运维设计的**，就是为了能 `ps aux | grep`（`ctd: docs/runtime-v2.md:141`）。

**升级 kubelet 与升级 containerd 后果相反，不能混为一谈。**

- 升级 kubelet 会让**所有容器重启**（container spec hash 变了），minor 升级前必须 drain（`doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37`）。
- 重启 kubelet（不改版本）**容器继续运行**（`doc: reference/node/what-happens-on-restart.md @ v1.37`）：进行中镜像拉取被取消、GC 与驱逐暂停、Pod 重跑准入（label/taint 变了可能被拒）、**容器 ready 状态默认保持不变**（KEP-4781；旧行为「一律置 false」由已弃用的 `ChangeContainerStatusOnKubeletRestart` 门控保留）。

**升级 runc 的风险在「新建容器」，不在运行中容器。**

- runc 只在 shim 创建/启动容器时被 `fork`/`exec` 调用。
- containerd 创建 task 前校验 features（`ctd: core/runtime/v2/task_manager.go:390` :: `validateRuntimeFeatures`）；shim 的 `Info` 会执行 `runc features`。
- 官方建议 runc 版本等于或高于 `script/setup/runc-version`（`ctd: docs/RUNC.md:12-14`）。

**报错文本自带层级前缀，是定位阶段的第一抓手。**

`failed to create containerd task: failed to create shim task: OCI runtime create failed: runc create failed: ...`

**读报错从最内层（最右）往回看**，最内层是根因。出处：`doc: concepts/workloads/pods/user-namespaces.md:309`（真实报错）；`ctd: core/runtime/v2/task_manager.go:194、249`；`ctd: cmd/containerd-shim-runc-v2/process/init.go:161`；`runc: create.go:73`（`fmt.Errorf("runc create failed: %w", err)`）。

**shim 层没有独立日志文件。** debug 消息自动进 containerd 守护进程日志，带 runtime 与 id 字段（`ctd: docs/runtime-v2.md:568`）。排查 shim 问题**不要去找 shim 自己的日志**，去 `journalctl -u containerd` 按 id 过滤。

## 2026-12-08 销项：三条被推翻的旧结论

40 条未确认点已逐条核查（明细见 `cka/evidence-verify-a.md` / `-b.md` / `-c.md`，共 45 个唯一引用全部核验存在）。结论：已确认 11 / 部分确认 22 / 无法确认 7。其中**三条不是补引用，是原判断有误**，写文档时必须按新结论：

**1. 「清理旧 CNI conflist 后需重启 kubelet」——方向错了。**

读 `/etc/cni/net.d` conflist 的是**容器运行时，不是 kubelet**。官方原文：`Prior to Kubernetes 1.24, the CNI plugins could also be managed by the kubelet using the cni-bin-dir and network-plugin command-line parameters. These command-line parameters were removed in Kubernetes 1.24, with management of the CNI no longer in scope for kubelet.`（`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`）。containerd 侧的对应配置是 `conf_dir = '/etc/cni/net.d'` + `max_conf_num = 1`（`ctd: docs/cri/config.md`）；Calico 的 `Installation.spec.cni.confDir` 也要求与容器运行时配置指向同一目录（`calico: calico_versioned_docs/version-3.32/reference/installation/_api.mdx`）。排错入口是 containerd 配置与日志。

**2. PVC 事件文本 `waiting for first consumer to be created before binding` 在事实源中 0 命中。** 官方只确认 WFFC 会 `delay the binding and provisioning ... until a Pod using the PersistentVolumeClaim is created`（`doc: concepts/storage/storage-classes.md#volume-binding-mode @ v1.37`）。**不要引用这条事件文本**，改用 PVC Events 实际输出。

**3. 「`systemctl daemon-reload` 不重读 `/etc/kubernetes/manifests`」无官方原句。** 可写的相邻事实：`Updating a file in /etc/kubernetes/manifests will tell the kubelet to restart the static Pod for the corresponding component.`（`doc: tasks/administer-cluster/kubeadm/kubeadm-reconfigure.md @ v1.37`），以及静态 Pod 目录由 kubelet 按 `FileCheckFrequency` 周期扫描（`src: pkg/kubelet/config/file.go :: sourceFile.run`）。按「由 kubelet 周期扫描发现」写，不声称是官方原话。

另有两条「无法确认」需要改写法：**#8** Gateway 的 `Accepted`/`Programmed`/`ResolvedRefs` 状态条件名在 v1.35/36/37 都没有（指向 Gateway API 上游规范，不在事实源内）——改为「以 `status.conditions` 实际输出为准」；**#17** `volumeBindingMode` 源码注释是 `an update to volume binding mode is not allowed`（`src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange`），**这反而说明该字段不可原地改**，比原命题更强。

**「部分确认」的统一含义**：机制部分有官方原文，但缺少把整句连起来的逐字表述。写作时只写已确认的那一半，未确认部分留在 `evidence-index.md`。

## 场景清单

现有 5 条 workflow（`src/content/knowledge.ts` 的 `workflows`）：`start-pod`（**已重写**）、`deployment-rollout`、`scheduler-filter-score`、`service-traffic`、`api-write-failure`。

CKA 16 题归并出 5 个新场景（`docs/research/cka/scenario-split.md`）：

| id | 来源题 |
| --- | --- |
| `storage-provision-bind-mount` | Q4、q08 |
| `hpa-autoscale-loop` | Q1 |
| `cni-dataplane` | q13、q10 |
| `control-plane-restore` | q15 |
| `runtime-endpoint-setup` | q16、q13 旧 CNI 清理段 |

归并原则是「共享同一条控制链或同一个排错入口」，不是一题一场景——16 题里 10 题跨场景复用同一条链。

## 三维分析结论（`docs/research/cka/scenario-split.md` 第 5 节）

| 覆盖度 | 题数 | 题号 |
| --- | --- | --- |
| 已覆盖 | 0 | 无 |
| 部分覆盖 | 4 | Q3、q06、q12、q14 |
| 未覆盖 | 12 | Q1、Q2、Q4、q05、q07、q08、q09、q10、q11、q13、q15、q16 |

**已覆盖为 0 的原因**：`control-plane-overview` 与 `service-networking` 两个 topic 的 `.mdx` 都只有 **1 行**占位内容；现有 5 个 workflow 的 steps 是 5/5/5/4/3 步的**组件级粗链**。只有 `pod-lifecycle`（70 行）、`deployment-rollout`（44 行）、`scheduler-filter-score`（50 行）有实质内容。

**判断纪律**：不能因为「有 `cni` 这个节点」就判已覆盖——`cni` 节点只有一句 description。

**优先补的 3 个场景**：

1. `service-traffic` —— 覆盖 4 题（Q2/q05/q09/q10），`service-networking` 全是占位。「对象存在但流量不通」是高频排错入口。
2. `control-plane-restore` —— 覆盖 q15，唯一要求「脱离 kubectl 自底向上诊断」的场景；现有 `api-write-failure` 假定 API 可写。
3. `storage-provision-bind-mount` —— 覆盖 Q4+q08，`knowledge.ts` **完全没有** PV/PVC/StorageClass 节点。

## 变更清单（`docs/research/cka/change-catalog.md`）

**14 条**（本轮从 12 条扩充）：控制面升级、kubelet 升级、cgroup 版本变更、cordon/drain/uncordon、etcd 升级、证书轮换、CNI 更换、**containerd 重启/升级**、**runc 升级**、**kubelet 重启**、**节点 reboot**、RuntimeClass 变更、**镜像仓库变更**（新增）、**节点内核升级**（新增）。

分类框架：例行性变更（有标准流程、有回退路径）/ 不例行但重要（频率低、影响面大或不可轻易回退）。区分标准是「执行频率」与「失败后果和回退难度」，不是「风险高低」。

8 条未确认，主要是 cgroup v1→v2 对运行中 Pod 的影响、证书轮换后必须重启哪些静态 Pod、更换 CNI 是否必须重建 Pod、registry mirror/代理配置、`imagePullPolicy: Always` 的回源边界。

## 深度分析（2026-12-08 完成，16 题 A/B/C/D 四块）

验收标准见 `DECISIONS.md` 2.5.2。四块内容**不在 `scenario-split.md` 内**，逐题明细在三个分组文件：

| 文件 | 覆盖题 | 大小 | A 矩阵行数 |
| --- | --- | --- | --- |
| `cka/deep-a.md` | Q1–Q4 | 32 KB / 171 行 | 33 行 |
| `cka/deep-b.md` | q05–q10 | 47 KB / 276 行 | 49 行 |
| `cka/deep-c.md` | q11–q16 | 61 KB / 272 行 | 48 行 |

- **A. 排错入口矩阵**：阶段 → 现象（报错文本/状态）→ 判定命令 → 日志/事件位置 → 卡在哪一层。
- **B. 变更影响半径**：变更作用点 → 对运行中 Pod 的可观察后果 → 分类 → 依据。后果必须具体，不写「可能受影响」。
- **C. 主干 / 分支轻重**：唯一人工维度，分支必须写触发条件。
- **D. 跨场景复用关系**：唯一跳转 tag + 复用哪个场景的哪一步。

**核验状态**：主代理已逐条 `Test-Path` 核验三组引用（A 14 个 / B 21 个唯一 / C 48 个唯一，含 anchor 的剥离后核验），**全部存在，0 missing**；关键原文抽查逐字命中。**三组对 5.2 提出的 8 条纠正已全部落实到 `scenario-split.md`**（明细见该文件 5.4 节的纠正表），不是留在子代理文件里。

**写内容时的已知弱点**：部分表格行引用的是题库原文（`指南 qXX`）而非官方事实源，三个子代理都做了区分，但汇总时**不要把题库知识当官方引用**。q16 的 `fd://` / `native.cgroupdriver` / `br_netfilter` / `ss -xl` / `sysctl -p` 与 q15 的 `daemon-reload` 均事实源 0 命中或无逐字原句，已在 5.2 逐条标注。

**⚠ 题库原文路径**：是 `D:\ai-work\home\docs\CKA题库原理与运维指南.md`（1778 行，同目录有 `.docx`），**不在 ooops 仓库下**。上一版交接记的 `docs/CKA题库原理与运维指南.md` 是错的。

## 待办（按优先级）

1. **`start-pod.md` 转写为 `src/content/workflows/start-pod.ts`** —— 用户已审阅通过，这是下一步。
2. 按三维分析结论铺开场景，优先级见上。`cni-dataplane` 可直接用 `calico-doc-index.md` 的清单。**铺场景时直接从 `cka/deep-*.md` 的 A/B/C/D 取料**，不要重新推导。
3. 做成 skill（生成合规 markdown）+ markdown → TS 转换器。
4. 呈现层改造（侧栏 400px、链路图 + 详细说明上下排、矩阵邻居 chip、长文本字段默认折叠）。

**Helm 文档**用户说后续再补，目前不在事实源内。

**已知的 `src/` 问题**（审阅通过后一并处理）：

- `start-pod` 的 `nodeIds` 含 `kube-controller-manager`，但直接提交裸 Pod 的启动链路不经过它。
- 「与现有内容的差异」7 条，其中 3 条严重程度高：步骤 3 缺本地准入与多项前置准备；步骤 4 的 `PodReadyToStartContainers` 前置条件遗漏卷挂载与 DRA，且「容器运行时通过 CNI」掩盖了 kubelet 只调 CRI；步骤 5 的 `Running` 定义不完整。

## Calico 事实源（已就位）

`cni-dataplane` 场景需要的 Calico 文档已下载完整（Helm 文档用户说后续再补）。

- **源是 `tigera/docs`**，不是 `projectcalico/calico`（后者只有代码，无 `docs/`）也不是 `projectcalico/calico-docs`（不存在，404）。
- **扩展名是 `.mdx`**。此前误报「只有 11 个 md」是检索时只扫 `*.md` 造成的假象——实际有 1440 个 `.mdx`。
- 引用统一取 `calico_versioned_docs/version-3.32`（对应 v3.32.4）。
- 排错导向清单（39 条 / 33 个唯一引用，已逐条核验存在）见 `docs/research/calico-doc-index.md`。

**注意**：用户当前实验集群用的是 **flannel v0.28.11（VXLAN）**，不是 Calico（见 `D:\ai-work\home\k8s-lab\操作手册.md`）。Calico 文档服务于「生产环境可能用 Calico」以及 CKA 题库里的网络场景，梳理时要标明这一层差别。

## 约束

- **禁止运行任何 WSL 相关命令**（`wsl.exe`、distro 命令、`--install`、`--shutdown`）——会导致宿主 VMware 虚拟机崩溃。
- 环境 Windows PowerShell 7.7。**没有 `head`**；`Select-String -Path "**\*.md"` 通配不生效，须先 `Get-ChildItem -Recurse -Filter *.md` 拿列表再 `-LiteralPath`。输出必须 byte-capped。
- `apply_patch` 以 cwd 为根，仓库在 `D:\ai-work\repos\ooops`（不在 cwd 时须用绝对路径）。
- 梳理阶段**不改 `src/`**。
- 子代理 `workbuddy/hy4flash-free` 可用；**已知它会在中间状态交回**，需核验其产出。本轮已发现它 2 处引用位置写错（`IsStaticPod` 实际在 `pkg/kubelet/types/pod_update.go:152`；`runc create failed` 出处在 `runc: create.go:73` 而非 `startContainer`）——**引用必须抽查**。
- **沙箱内 HTTPS 一律 SSL 失败**，网络请求必须提权。本地 VPN「灵动云」代理端口 `127.0.0.1:7892`（HTTP / SOCKS5 均可用，`socks5h` 更快）：`curl.exe -x socks5h://127.0.0.1:7892 <url>`。
