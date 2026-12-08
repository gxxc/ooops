# 生产级 Kubernetes 常见变更清单

用途：确定梳理文档「变更影响」字段的边界。服务对象是 Linux 运维工程师，导向排错与维护。

事实源：`D:\ai-work\repos\.refs\kubernetes-website\v1.37\content\en\docs`（下文 `doc:` 路径相对此目录）。
每条论断带 `doc:` 引用；查不到的写进「未确认」，不以记忆补全。

## 分类框架

| 类别 | 判定标准 | 说明 |
| --- | --- | --- |
| 例行性变更 | 有官方标准流程、有明确回退路径、计划窗口内常态执行 | 例如补丁版本升级、证书轮换、节点 drain 维护 |
| 不例行但重要 | 频率低、影响面大或不可轻易回退，通常是响应重大安全事件或架构调整 | 例如跨大版本升级、运行时替换、CNI 更换、大版本内核升级 |

分类依据说明：区分标准是「执行频率」与「失败后果和回退难度」，而不是「风险高低」。例行性变更也可能影响 Pod，但影响是可预期的、有既有流程兜住的；不例行变更的危害在于流程不熟、回退成本高。

## 变更条目

### 1. 升级 Kubernetes 控制面（minor 版本）

- **变更内容**：按 etcd → kube-apiserver → kube-controller-manager → kube-scheduler →（如使用）cloud controller manager 的顺序升级控制面组件。
- **触及组件**：etcd、kube-apiserver、kube-controller-manager、kube-scheduler、cloud controller manager。
- **对运行中 Pod 的影响**：`kubeadm upgrade` 不改动工作负载，只碰 Kubernetes 内部组件；但升级过程可能包含 etcd 升级，此时 kube-apiserver 静态 Pod 仍在运行，进行中的请求会停滞到新 etcd 静态 Pod 重启完成。
- **依据**：doc: tasks/administer-cluster/cluster-upgrade.md（manual deployments 顺序）；doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md（`kubeadm upgrade` does not touch your workloads；etcd 升级时 in-flight requests stall 与 `killall -s SIGTERM kube-apiserver` 缓解手段）。
- **分类**：例行性变更（有 `kubeadm upgrade` 标准流程与 `upgrade plan` 预检）。

### 2. 升级工作节点 kubelet（minor 版本）

- **变更内容**：先 `kubectl drain` 驱逐工作负载，再升级 kubelet 与 kubectl 包，`systemctl daemon-reload` 后 `systemctl restart kubelet`，最后 `kubectl uncordon`。
- **触及组件**：kubelet、kubectl、节点上的容器运行时。
- **对运行中 Pod 的影响**：**Pod 会被驱逐并重新调度；且升级后所有容器都会重启，因为 container spec hash 值发生变化。** 这是最容易误判的一条——即使 Pod 没换节点，容器也会重建。
- **依据**：doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md（minor 版本升级 kubelet 前 **必须** 先 drain；"All containers are restarted after upgrade, because the container spec hash value is changed"；drain → 升级 → restart kubelet → uncordon 步骤）。
- **补充依据**：doc: tasks/administer-cluster/cluster-upgrade.md（manual 方式先 drain 再升级 kubelet；提示 drain 后再升级可确保 Pod 被重新 admit、容器被重建）；doc: tasks/administer-cluster/kubeadm/upgrading-linux-nodes.md（drain → 升级 → 重启 kubelet → uncordon）。
- **分类**：例行性变更（标准 kubeadm 流程）；但如果对 kubelet 版本跨越较大或涉及 cgroup v1 → v2，风险与回退难度上升，见条目 3。

### 3. 节点 kubelet 升级涉及的 cgroup 版本变更

- **变更内容**：升级到 Kubernetes v1.37 时，Linux 节点上 kubelet 默认只支持 cgroups v2，且 `FailCgroupV1` 配置项默认为 `true`。
- **触及组件**：kubelet、节点 OS、容器运行时。
- **对运行中 Pod 的影响**：官方文档未直接描述该配置对运行中 Pod 的影响，只给出默认值变化与弃用说明。**具体影响需在「未确认」中标注。**
- **依据**：doc: tasks/administer-cluster/cluster-upgrade.md（note：kubelet defaults to supporting only cgroups v2，`FailCgroupV1` 默认 true）；doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md（同一条 note）。
- **分类**：不例行但重要（默认值翻转属破坏性变更，回退需要改 kubelet 配置）。

### 4. 节点维护：cordon / drain / uncordon

- **变更内容**：`kubectl cordon` 标记节点不可调度；`kubectl drain` 在 cordon 基础上驱逐 Pod；维护完成后 `kubectl uncordon` 恢复调度。
- **触及组件**：kube-scheduler（不再往该节点调度）、kube-apiserver（eviction 子资源）、kubelet、工作负载控制器（Deployment/ReplicaSet/StatefulSet 重建 Pod）。
- **对运行中 Pod 的影响**：被驱逐的 Pod 优雅终止并按控制器策略重建到其他节点；**受 PodDisruptionBudget 约束**，PDB 不满足时 drain 会阻塞。DaemonSet Pod 被 `--ignore-daemonsets` 跳过，**在维护期间继续运行**。
- **依据**：doc: tasks/administer-cluster/safely-drain-node.md（`kubectl drain` 安全驱逐、尊重 PDB、优雅终止；DaemonSet Pod 继续运行；DaemonSet 控制器忽略 unschedulable taint）。
- **分类**：例行性变更（标准维护动作，有 PDB 兜底与明确回退 `uncordon`）。

### 5. etcd 升级

- **变更内容**：升级 etcd 集群成员。手动部署时 etcd 是控制面升级的第一步。
- **触及组件**：etcd、kube-apiserver。
- **对运行中 Pod 的影响**：etcd 重启期间 kube-apiserver 连接中断，进行中的 API 请求停滞；不会直接重启工作负载容器，但控制面 API 不可用期间无法创建/更新/删除对象。
- **依据**：doc: tasks/administer-cluster/cluster-upgrade.md（manual 顺序 etcd 优先）；doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md（etcd 升级期间 in-flight requests stall，建议提前 SIGTERM kube-apiserver 以减少中断）。
- **分类**：例行性变更（补丁升级）；主版本升级或成员重建属不例行。

### 6. 证书轮换（kubeadm certs renew）

- **变更内容**：对控制面与 etcd 证书执行 `kubeadm certs renew`，轮换后需重启对应静态 Pod。
- **触及组件**：kube-apiserver、kube-controller-manager、kube-scheduler、etcd、kubelet 客户端证书。
- **对运行中 Pod 的影响**：静态 Pod 会重启（apiserver/controller-manager/scheduler/etcd），工作负载 Pod 不直接受影响；但控制面重启窗口内 API 短暂不可用。
- **依据**：**部分未确认**。已确认存在 `kubeadm certs renew` 系列命令文档：doc: reference/setup-tools/kubeadm/generated/kubeadm_certs/kubeadm_certs_renew.md 及各子命令（apiserver、etcd-server、controller-manager.conf、scheduler.conf 等）。「轮换后必须重启哪些静态 Pod」的官方原文尚未逐条核对，列入「未确认」。
- **分类**：例行性变更（证书到期前的标准动作）。

### 7. 升级或更换 CNI 插件

- **变更内容**：升级或替换节点上的 CNI 插件（Calico、Cilium、Flannel 等）。
- **触及组件**：CNI 插件、容器运行时、kubelet（间接）、Pod 网络。
- **对运行中 Pod 的影响**：**变换插件通常要重建 Pod 网络**，运行中 Pod 可能失去连通性，需要重建 Pod 才能获得新插件的网络配置。
- **依据**：**部分未确认**。已确认：容器运行时负责加载 CNI 插件（doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation）；kubelet 自 1.24 起不再管理 CNI（同文件 note）。「更换插件是否必须重建 Pod」未有官方逐字表述，列入「未确认」。
- **分类**：不例行但重要（更换插件影响全集群网络，回退成本高）。

### 8. 升级或重启 containerd 守护进程

- **变更内容**：`systemctl restart containerd`（改 `config.toml` 后重启、升级 containerd 包后重启）。
- **触及组件**：containerd 守护进程、`containerd-shim-runc-v2`（每 Pod 一个）、kubelet（经 CRI）。
- **对运行中 Pod 的影响**：**不销毁运行中的容器。** 依据链：
  - containerd 本身不直接启动容器，它是协调者；每个 Pod 的 shim 是独立进程并继续持有容器进程（ctd: docs/runtime-v2.md :: "containerd, the daemon, does not directly launch containers" 与 shim+engine Relationship）。
  - containerd 重启时经 `LoadExistingShims` 扫描 state 目录重新连上存活的 shim；源码注释明确「重连存活 shim 不需要 shim 二进制，只有清理死 shim 才需要」（ctd: core/runtime/v2/shim_load.go :: `resolveLoadRuntime`）。
  - 官方文档对应表述：「大多数与 Kubernetes 配合使用的容器运行时都采用允许重启运行时而让容器继续执行的配置」（doc: reference/node/what-happens-on-restart.md @ v1.37）。同一文档也提示 Kubernetes 本身不定义运行时重启行为，个别运行时可能停止或重启全部本地容器。
- **重启窗口内可观察的后果**（均为官方原文，doc: reference/node/what-happens-on-restart.md @ v1.37）：
  - `exec` 探针在整个重启窗口内失败——kubelet 无法在容器内执行命令。**timeout 与 failureThreshold 配得紧时，失败的 livenessProbe 会导致容器被重启**，失败的 readinessProbe 会让 Pod 抖出 `Ready`。这是「重启 containerd 不影响运行中容器」在特定配置下的失效点。
  - 节点被 kubelet 报为 `NotReady`，阻塞新 Pod 调度到该节点。
  - 容器的重启、初始化与状态更新被延迟，直到运行时恢复可用。
  - **如果重启时某个 init container 正在执行，其执行状态可能丢失，该 init container 会重跑一遍。** 对有副作用的初始化脚本（写库、迁移 schema）是实际风险点。
  - 极少数在精确时刻打断操作会留下不一致状态：镜像拉取被打断可能留下不一致镜像层（重新拉取前该镜像不可用）；沙箱创建在 CNI 或 NRI 调用中途被打断可能留下 CNI 只初始化一半的沙箱并泄漏资源。高负载节点上操作更慢，命中概率更高。
- **升级 containerd 的额外注意**：若 shim 二进制被替换，**已运行的 shim 仍用旧二进制继续服务，新拉起的 shim 用新二进制**——升级后应主动重建一批 Pod 验证新 shim 可用，不能假定全部 Pod 都已切到新版本（依据同 shim 独立进程结论）。
- **分类**：例行性变更（重启）；版本升级属不例行但重要（跨版本可能变更 shim bootstrap 协议，例如 2.3+ 改用 `BootstrapParams`/`BootstrapResult` protobuf，ctd: docs/runtime-v2.md）。

### 9. 升级 runc

- **变更内容**：替换节点上的 `runc` 二进制（升级包或重新编译）。
- **触及组件**：`runc` 二进制、`containerd-shim-runc-v2`（调用方）、containerd（features 校验）。
- **对运行中 Pod 的影响**：**不影响已运行的容器**——已启动的容器进程不依赖 runc 二进制继续存在，runc 只在 shim 创建/启动容器时被 `fork`/`exec` 调用（ctd: docs/runtime-v2.md :: runtime shim 与 runtime engine 两节；ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `runcC.DefaultCommand`）。
- **风险集中在「新建容器」**：
  - containerd 在创建 task 前校验 OCI runtime features（ctd: core/runtime/v2/task_manager.go :: `validateRuntimeFeatures`）；shim 的 `Info` 会执行 `runc features`，不支持该命令的运行时（如 youki）会降级处理（ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `features`）。
  - 内核不支持某项特性（如 idmap mount）会让 runc 创建失败，报错形如 `OCI runtime create failed: runc create failed: ...`。
  - containerd 官方建议 runc 版本**等于或高于** `script/setup/runc-version` 记录的版本，并要求遇到运行时错误时先确认 runc 版本同步（ctd: docs/RUNC.md）。
- **变更前必做**：先在测试节点验证**新建 Pod 能否成功**，而不是评估现有业务中断。用 `runc --version`（含 seccomp / libseccomp 版本）与 `runc features` 确认能力。
- **分类**：不例行但重要（回退需换回二进制；版本不兼容会让该节点所有新建容器失败）。

### 10. 重启 kubelet（不改版本）

- **变更内容**：`systemctl restart kubelet`（改 kubelet 配置、节点排障、kubelet 崩溃后恢复）。
- **触及组件**：kubelet、API Server（watch 与心跳）、容器运行时（间接）。
- **对运行中 Pod 的影响**：**已运行的容器继续运行**，kubelet 重建对 Node 的视图并把运行中容器与期望状态调谐（doc: reference/node/what-happens-on-restart.md @ v1.37）。窗口内可观察后果（均为官方原文）：
  - kubelet 重新初始化并重新同步缓存，向 API Server 发起一批请求；**大节点上 Pod 多时这批请求量可观**。
  - 节点在 kubelet 完成初始化前临时报 `NotReady`，期间 scheduler 不往该节点调度新 Pod。
  - 节点心跳暂停，kubelet 重启并完成初始化后恢复（续租 `Lease` 并重新上报节点状态）。
  - **kubelet 重启后保持运行中容器的 readiness 不变**（KEP-4781）。理由是 readiness 驱动 EndpointSlice / Endpoints 与下游配置（Gateway、Ingress），每次重启都重置会冲击 API Server 并可能把健康 Pod 短暂摘出负载均衡。「重启后一律置 `false`」曾长期是默认行为，`ChangeContainerStatusOnKubeletRestart` 门控可回退到旧行为，但它是**已弃用的遗留开关，不要依赖**。
  - **启动初期镜像与容器的垃圾回收、以及节点压力驱动的 Pod 驱逐被暂停**，并在主启动流程完成后继续暂停一小段宽限期——这会拖慢节点对内存或磁盘压力的反应。
  - **进行中的镜像拉取被取消**，重试时可能要从头开始（取决于运行时）。
  - **kubelet 会把节点上的 Pod 重新跑一遍准入**。如果 kubelet 停机期间节点 label 或 taint 变了，**已经在运行的 Pod 可能准入失败被拒**（官方注明这是既有行为，是否算 bug 仍在讨论）。
  - 改 kubelet 配置后重启，**大部分配置项不会动态应用到已运行的 Pod**，只对新建 Pod 生效。
- **与「升级 kubelet」的区别（不要混为一谈）**：本条目只重启进程，容器继续运行；**升级 kubelet 版本会让所有容器重启**，因为 container spec hash 变了，且 minor 版本升级前必须先 drain（见条目 2）。
- **分类**：例行性变更（重启）；但大集群、超分节点上重新初始化负载与暂停的 GC/驱逐可能加剧不稳定。

### 11. 节点 reboot

- **变更内容**：重启整个节点（内核升级、硬件维护、OS 补丁）。
- **触及组件**：节点上全部组件。
- **对运行中 Pod 的影响**：**最具破坏性——节点上每个容器都会先停止。** reboot 同时包含运行时重启与 kubelet 重启，但后果更重；节点起来后 kubelet 与运行时在没有任何容器实际运行的状态下启动（doc: reference/node/what-happens-on-restart.md @ v1.37）。
  - kubelet 会在节点恢复时重建容器。**若节点停机超过配置的容忍时间，只有被控制器管理的 Pod（Deployment / StatefulSet / DaemonSet）会拿到替换 Pod**，替换 Pod 可能调度到别的节点；**独立 Pod（无控制器管理）删除后不会被重建**。
  - 节点续租并调谐状态，在 kubelet、容器运行时与网络就绪前报 `NotReady`；期间可能被加 `node.kubernetes.io/not-ready` taint，超过容忍时间后控制面可驱逐不容忍它的 Pod。
  - kubelet 对分配到该节点的 Pod 重新跑准入，label/taint 相关的后果同 kubelet 重启条目。
  - 请求设备的 Pod，kubelet 会再次调用相关 device plugin 确认设备分配；**device plugin 必须在 reboot 后重新向 kubelet 注册**。
  - 与容器或 Pod 生命周期绑定的本地存储会丢：容器的可写层在容器重建时丢弃；memory-backed `emptyDir`（`medium: Memory`）**总是丢失**（存在 RAM 里）；disk-backed `emptyDir` 在 Pod 未被驱逐或删除的前提下可存活。
- **计划内 reboot 的前置动作**：先 `kubectl cordon` 阻止新 Pod 调度，再 `kubectl drain` 优雅驱逐；启用 graceful node shutdown 时，kubelet 检测到节点关机还会尝试干净地停止运行中 Pod（doc: reference/node/what-happens-on-restart.md @ v1.37；doc: concepts/cluster-administration/node-shutdown/）。
- **分类**：不例行但重要（内核升级属此类）。

### 12. RuntimeClass 变更

- **变更内容**：修改 Pod 使用的 RuntimeClass，或修改 RuntimeClass 的 handler 定义。
- **触及组件**：kube-apiserver（RuntimeClass 对象）、kubelet、容器运行时（按 handler 选择 runtime）。
- **对运行中 Pod 的影响**：RuntimeClass 的 `handler` 字段不可变（immutable），已运行的 Pod 不会因 RuntimeClass 对象更新而切换运行时；要切换必须重建 Pod。
- **依据**：doc: concepts/containers/runtime-class-v1.md（handler 由 CRI 实现解释、必须小写并符合 RFC 1123、**immutable**）。
- **分类**：不例行但重要（切换运行时需重建 Pod，且新运行时行为可能不同）。

### 13. 镜像仓库变更（registry 地址 / 凭据 / imagePullSecrets）

- **变更内容**：改 registry 地址或 mirror、轮换 registry 凭据、增删 Pod/ServiceAccount 上的 `imagePullSecrets`、改 containerd 的 registry 配置。
- **触及组件**：kubelet（镜像拉取决策与 `imagePullSecrets` 解析）、容器运行时（实际拉取）、kube-apiserver（Secret/ServiceAccount 对象）。
- **对运行中 Pod 的影响**：**已运行的容器不受影响**——镜像已铺成容器 rootfs，拉取只发生在容器创建阶段。受影响的是此后需要拉新镜像的 Pod 与重建的容器，表现为容器停于 `Waiting` 且 reason 为 `ErrImagePull` / `ImagePullBackOff`。
- **依据**：doc: concepts/containers/images.md#imagepullbackoff @ v1.37（`ImagePullBackOff` 意味着容器无法启动，因为 Kubernetes 拉不到镜像，原因包括镜像名无效、缺 `imagePullSecret` 访问私有仓库；`BackOff` 表示会按递增延迟持续重试，上限为编译内置的 300 秒）；doc: concepts/containers/images.md#using-a-private-registry @ v1.37（节点级凭据与 Pod 级 `imagePullSecrets` 两条路径）；doc: concepts/configuration/secret.md#using-imagepullsecrets @ v1.37（`imagePullSecrets` 必须是**同 namespace** 内的 Secret；挂在 ServiceAccount 上可自动附加到 Pod）。
- **排错入口**：`kubectl describe pod <name>` 的 Events 看 `Failed` / `ErrImagePull` / `ImagePullBackOff` 的具体 message；`kubectl get events --sort-by=.lastTimestamp`；`crictl images` 与 `crictl pull <image>` 在节点侧复现；containerd 侧 `journalctl -u containerd`（拉取、认证、snapshot 错误）；`kubectl get pod <name> -o jsonpath='{.spec.imagePullSecrets}'` 与 `kubectl get sa <name> -o yaml` 核对凭据是否挂上；Secret 跨 namespace 引用必然失败。
- **易错点**：`imagePullSecrets` 只对**该 Pod 之后创建或重建的容器**生效，已运行容器不会重新拉取（除非 `imagePullPolicy: Always` 且容器重建）；`imagePullPolicy: Always` 会让每次容器重建都回源，registry 不可用时会把已恢复的 Pod 再次打回 `ImagePullBackOff`。
- **分类**：例行性变更（凭据轮换、mirror 调整）；更换 registry 平台属不例行但重要（回退需改回全部引用点）。

### 14. 节点内核升级

- **变更内容**：升级节点 Linux 内核（`uname -r` 变化），通常需 reboot 生效。
- **触及组件**：节点 OS 与内核、kubelet、容器运行时、全部运行中容器。
- **对运行中 Pod 的影响**：**必须先 drain 再 reboot**，后果等同节点 reboot（条目 11）——节点上每个容器都会先停止。官方把「reboot into a new kernel version」直接作为 drain 的示例场景：drain 驱逐 Pod，控制器在其他节点创建替换 Pod，节点 cordon 期间新 Pod 不会落回该节点。
- **依据**：doc: concepts/workloads/pods/disruptions.md @ v1.37（明确以 `reboot into a new kernel version to fix a bug in the kernel` 为例说明 drain + PDB 的行为）；doc: concepts/workloads/controllers/daemonset.md @ v1.37 与 doc: concepts/workloads/controllers/replicaset.md @ v1.37（把 kernel upgrade 列为「disruptive node maintenance」，这正是需要控制器而非裸 Pod 的理由）；doc: reference/node/kernel-version-requirements.md @ v1.37（内核版本下限：Pod user namespace 需 6.5+、PSI 需 4.20+，且明确「仅看内核版本号可能不够」）。
- **升级前的额外检查**：内核版本决定可用特性，回退需重启回旧内核。`cgroups.md` 记录 cgroup v2 默认启用的内核版本条件（5.8+），与 kubelet v1.37 默认只支持 cgroups v2（`FailCgroupV1` 默认 true，见条目 3）叠加——内核升级可能同时触发 cgroup 驱动语义变化，需与条目 3 一起评估。
- **分类**：不例行但重要（不可原地回退，需 reboot；跨 cgroup 语义变化时影响面覆盖整个节点）。

## 未确认

1. **cgroup v1 → v2 对运行中 Pod 的具体影响**：官方文档只说明 v1.37 kubelet 默认只支持 cgroups v2、`FailCgroupV1` 默认为 true，未给出运行中 Pod 的迁移行为描述。需要补充 containerd/kubelet 侧的说明材料。
2. **证书轮换后必须重启哪些静态 Pod**：只确认了 `kubeadm certs renew` 命令族存在，轮换后的重启要求未逐条核对原文。
3. **更换 CNI 插件是否必须重建 Pod**：只确认运行时负责加载 CNI、kubelet 不再管理 CNI；「必须重建 Pod」的说法缺少官方原文支撑。
4. **升级 containerd 时 shim 二进制的实际替换行为**：已确认「已运行 shim 继续用旧二进制、新拉起 shim 用新二进制」这一推论来自 shim 独立进程 + `resolveLoadRuntime` 注释，但**官方文档没有逐字表述升级场景下新旧 shim 并存**。目前按推论写入，标为待验证。
5. **containerd 内部如何调用 CNI `ADD`**：containerd 稀疏检出不含 `internal/cri/server`（podsandbox 控制器），无法确认调用细节。
6. **升级 runc 后新旧 runc 并存的验证方法**：`runc features` 与 `validateRuntimeFeatures` 的具体校验项未逐条核对。
7. **registry mirror / 代理配置的官方表述**：条目 13 只覆盖了 registry 地址与 `imagePullSecrets` 凭据两条路径；containerd 侧 mirror、代理、证书信任（`/etc/containerd/certs.d`）的配置项未在事实源中核对，属 containerd 文档范围。
8. **`imagePullPolicy: Always` 触发重新拉取的边界**：条目 13 的易错点按「容器重建时回源」表述，但 `imagePullPolicy` 各取值与 digest 的交互未逐条核对原文。

## 下一步（增量补充）

已完成：containerd 重启/升级（条目 8）、runc 升级（条目 9）、kubelet 重启（条目 10）、节点 reboot（条目 11）——正是用户最关心的误判点；镜像仓库变更（条目 13）、节点内核升级（条目 14）本轮补齐。

剩余优先级：证书轮换后必须重启哪些静态 Pod（未确认 2）、cgroup v1 → v2 对运行中 Pod 的影响（未确认 1）、更换 CNI 是否必须重建 Pod（未确认 3）。三者都是「变更影响半径」的高价值缺口，但都需要额外事实源（kubeadm 证书文档、containerd cgroup 文档、CNI 插件文档）。
