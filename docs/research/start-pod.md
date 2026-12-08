# kubectl 提交 Pod 到容器启动

## 场景边界

本场景从 `kubectl apply` 向 API Server 提交 Pod 清单开始，覆盖 API Server 接受对象、kube-scheduler 完成绑定、kubelet 调谐本节点 Pod、容器运行时经 CRI 创建沙箱和容器、kubelet 回写状态，到普通容器启动并可被 readinessProbe 判定为就绪为止。调度算法内部的 Filter/Score 插件链不在本场景范围，属于 `scheduler-filter-score` 场景；Pod 删除、终止、重启策略展开和 Service 流量转发也不在范围内。

**阅读方式**：本文按「阶段 → 进程 → 日志 → 变更影响」组织。排错时先按现象定位到步骤，再看该步的「日志定位」；变更前看该步的「变更影响」（只在关键步骤写，其余引用）。步骤拆分按进程边界刻意偏细，网页呈现时由转换器合并与折叠，见 `DECISIONS.md` 第 2.3 节。

## 参与组件

| 组件 | 角色 | 官方文档依据 | 源码依据 |
| --- | --- | --- | --- |
| `kubectl` | 序列化 Pod 清单并向 API Server 发起创建或更新请求 | doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37 | src: 待补（kubectl/client-go 源码不在当前稀疏检出） |
| `kube-apiserver` | 认证、授权、准入、持久化 Pod；向 scheduler 和 kubelet 提供 watch 数据 | doc: concepts/security/controlling-access.md @ v1.37；doc: reference/access-authn-authz/admission-controllers.md @ v1.37 | src: 待补（API Server 源码不在当前稀疏检出） |
| `etcd` | 持久保存 Pod 对象及绑定后的 `spec.nodeName` | doc: concepts/overview/components.md @ v1.37 | src: 待补（etcd 与 API Server storage 源码不在当前稀疏检出） |
| `kube-scheduler` | 从调度队列取出未绑定 Pod，完成调度周期和绑定周期 | doc: concepts/scheduling-eviction/kube-scheduler.md @ v1.37 | src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67；`scheduleOnePod`:93；`bindingCycle`:399；`bind`:1100；src: pkg/scheduler/framework/interface.go :: `RunBindPlugins`:291-296 |
| `kubelet` | watch 本节点 Pod，执行准入、卷挂载、状态和就绪判定，并调用 CRI | doc: reference/node/kubelet-sync-loop.md @ v1.37；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37 | src: pkg/kubelet/config/apiserver.go :: `NewSourceApiserver`:36-66；src: pkg/kubelet/kubelet.go :: `syncLoopIteration`:2746；`HandlePodAdditions`:2883；`SyncPod`:2053 |
| `container-runtime` | 实现 CRI 服务；containerd 守护进程是协调者，不直接启动容器——每个 Pod 由独立的 `containerd-shim-runc-v2` 进程持有容器，shim 再调用 `runc` 创建容器进程 | doc: concepts/containers/cri.md#api @ v1.37；ctd: docs/runtime-v2.md :: containerd-runtime communication 与 shim+engine Architecture；ctd: docs/cri/architecture.md | src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `SyncPod`:1583；src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox`:42；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200；ctd: core/runtime/v2/task_manager.go :: `Create`；ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `Start` |
| `cni` | 由容器运行时在创建沙箱网络时调用，为 Pod 配置网络 | doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37 | src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox` 调用 CRI `RunPodSandbox`:42-79；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`:28-30；ctd: docs/cri/architecture.md（`cri` 创建 Pod 网络命名空间后用 CNI 配置） |
| `pod` | 保存期望状态、绑定节点和回写的 `status` | doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37 | src: pkg/kubelet/kubelet_pods.go :: `generateAPIPodStatus`:1910；`getPhase`:1672 |

## 进程视角速查

排错时先确定「卡在哪个进程」。这张表是本场景涉及的全部进程边界：

| 进程 | 谁拉起它 | 它的日志在哪 | 它挂了会怎样 |
| --- | --- | --- | --- |
| `kube-apiserver` | 静态 Pod / systemd | `journalctl -u kube-apiserver`（systemd 部署）或 `kubectl logs -n kube-system kube-apiserver-<node>`（静态 Pod） | 集群 API 不可用；已运行容器不受影响 |
| `kube-scheduler` | 静态 Pod / systemd | `journalctl -u kube-scheduler` 或 `kubectl logs -n kube-system kube-scheduler-<node>` | 新 Pod 卡在 `Pending`，已有 Pod 不受影响 |
| `kubelet` | systemd | `journalctl -u kubelet` | 节点 `NotReady`；**已运行容器继续运行**（doc: reference/node/what-happens-on-restart.md @ v1.37） |
| `containerd`（守护进程） | systemd | `journalctl -u containerd` | 节点 `NotReady`、exec 探针失败、容器操作延迟；**已运行容器继续运行**，shim 独立存活（ctd: docs/runtime-v2.md；doc: reference/node/what-happens-on-restart.md @ v1.37） |
| `containerd-shim-runc-v2`（每 Pod 一个） | containerd 执行 `containerd-shim-runc-v2 start` | **无独立日志文件**，debug 消息自动进 containerd 守护进程日志，带 runtime 与 id 字段（ctd: docs/runtime-v2.md :: Debugging and Shim Logs） | 该 shim 管理的**整个 Pod 的容器**受影响，其他 Pod 不受影响（ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `groupLabels`） |
| `runc` | shim `fork`/`exec` 调用 | runc 的 stderr 经 shim 汇总进 `journalctl -u containerd`；内核层错误看 `dmesg` | 只影响**创建/启动**该容器的这一次操作；已运行容器不依赖 runc 二进制 |
| CNI 插件二进制 | containerd 在处理 `RunPodSandbox` 期间作为子进程调用 | 插件 stderr 进 containerd 日志；CNI 配置在 `/etc/cni/net.d`，插件在 `/opt/cni/bin`（ctd: docs/cri/config.md） | 该 Pod 拿不到 IP，`FailedCreatePodSandBox` |

**关键结论**：containerd 是协调者而不是容器的父进程。容器进程由 shim 持有，shim 的生命周期独立于 containerd——这决定了「重启 containerd」和「升级 kubelet」的后果完全不同（见步骤 12b、步骤 13 的变更影响）。

## 步骤

### 步骤 1：kubectl 提交 Pod 清单

- **执行者**：`kubectl`
- **入口**：`kubectl apply -f <manifest>`
- **动作**：kubectl 读取 YAML/JSON，生成 Pod 对象并向 API Server 的 Pod 资源发起 REST 创建或更新请求。请求先经过 API Server 的认证、授权和准入链，再进入持久化。kubectl 客户端内部的资源发现、序列化和 PATCH 实现待补。
- **写入/观察的状态**：API Server 接受后存在 Pod 对象；新建且未绑定时 `spec.nodeName` 为空。
- **依据**：doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37；doc: concepts/security/controlling-access.md @ v1.37；doc: reference/access-authn-authz/admission-controllers.md @ v1.37；src: 待补
- **失败表现**：kubectl 返回连接错误、`401 Unauthorized`、`403 Forbidden`、准入拒绝或请求校验错误；集群中不会出现可调度的新 Pod。
- **日志定位**：kubectl 自身的输出（`--v=6` 可看请求细节）；服务端拒绝原因看 API Server 日志 `journalctl -u kube-apiserver`（systemd）或 `kubectl logs -n kube-system kube-apiserver-<node>`（静态 Pod）；准入 webhook 拒绝时看该 webhook 的 Pod 日志。事件侧：`kubectl get events -n <ns> --sort-by=.lastTimestamp`。
- **变更影响**：不在本步骤——本步骤不涉及节点侧进程，无运行中 Pod 影响。
- **轻重**：`主干`

### 步骤 2：API Server 持久化 Pod

- **执行者**：`kube-apiserver`
- **入口**：Pod 资源的 REST create/update 请求
- **动作**：API Server 完成认证、授权和准入后，将 Pod 对象写入 etcd。对象中的 `spec.nodeName` 在绑定前为空，后续由调度器的 Binding 流程写入。API Server 内部的具体 storage、admission 和 watch 广播函数待补。
- **写入/观察的状态**：Pod 对象获得 `metadata.uid`、`metadata.resourceVersion`；`spec.nodeName` 为空，等待调度。
- **依据**：doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37；doc: concepts/overview/components.md @ v1.37；src: 待补
- **失败表现**：etcd 不可写、存储错误或准入失败时请求返回错误，Pod 未持久化；已存在对象不会进入调度队列。
- **日志定位**：`journalctl -u kube-apiserver`（或静态 Pod 日志）看 `etcdserver` 相关错误；etcd 侧 `journalctl -u etcd` 或 `etcdctl endpoint status`；对象是否落库用 `kubectl get pod <name> -o yaml` 看 `metadata.uid` 与 `resourceVersion` 是否存在。
- **变更影响**：**重启 API Server 或 etcd 不影响运行中容器**——它们只影响控制面 API 的可用性，节点上的 kubelet / containerd / shim 与容器进程都不受影响。重启窗口内进行中的 API 请求停滞；kubelet 的节点心跳暂停，节点可能被标记 `NotReady`，但已运行容器继续运行。依据：doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37（etcd 升级期间 in-flight requests stall）。
- **轻重**：`主干`

### 步骤 3：kube-scheduler 取出 Pod 并完成绑定

- **执行者**：`kube-scheduler`
- **入口**：`Scheduler.ScheduleOne`
- **动作**：`ScheduleOne` 从调度队列取出实体并调用 `scheduleOnePod`。`scheduleOnePod` 获取 Pod 对应的调度框架、跳过无需调度的 Pod，创建 `CycleState` 后同步执行 `schedulingCycle`；成功后在独立 goroutine 中执行 `bindingCycle`。`bindingCycle` 依次执行 Permit、PreBind 和 Bind，最终由 `bind` 调用 `RunBindPlugins`，Bind 插件把选中的节点写入 Pod 绑定。Filter/Score 插件链内部不在本步骤展开。
- **写入/观察的状态**：绑定成功后 Pod 的 `spec.nodeName` 指向目标节点；绑定失败时 Pod 保持未绑定并进入失败处理或重试路径。
- **依据**：src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67；`scheduleOnePod`:93-142；`bindingCycle`:399-479；`bind`:1100-1110；src: pkg/scheduler/framework/interface.go :: `RunBindPlugins`:291-296；doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37；doc: concepts/scheduling-eviction/kube-scheduler.md @ v1.37
- **失败表现**：调度周期失败时由 `FailureHandler` 处理，常见表现为 Pod 保持 `Pending` 并出现 `FailedScheduling`；绑定周期失败时不会完成 `spec.nodeName` 写入，Pod 等待重试。默认 Bind 插件的源码与绑定 subresource 的具体客户端调用待补。
- **日志定位**：`kubectl describe pod <name>` 的 Events 看 `FailedScheduling` 及具体原因（资源不足、节点亲和性、污点未容忍）；scheduler 自身日志 `journalctl -u kube-scheduler` 或 `kubectl logs -n kube-system kube-scheduler-<node>`，调高 `--v=4` 可看每个插件的过滤与打分结果；确认绑定是否成功用 `kubectl get pod <name> -o jsonpath='{.spec.nodeName}'`。
- **变更影响**：**重启 scheduler 不影响运行中容器**——它只负责把未绑定的 Pod 写到节点上。重启窗口内新 Pod 卡在 `Pending`，已绑定的 Pod 不受影响（kubelet 已在独立调谐）。依据：doc: concepts/scheduling-eviction/kube-scheduler.md @ v1.37。
- **轻重**：`主干`

### 步骤 4：kubelet watch 本节点 Pod

- **执行者**：`kubelet`
- **入口**：`NewSourceApiserver`
- **动作**：kubelet 以 `spec.nodeName=<当前节点>` 作为 field selector，对 Pod 资源建立 list/watch；Reflector 只有在节点与 API Server 完成同步后才启动。watch 到的变化经配置源转换成 Pod 更新事件。
- **写入/观察的状态**：kubelet 本地配置源和 Pod manager 获得已绑定到本节点的 Pod；不会看到绑定到其他节点的 Pod。
- **依据**：src: pkg/kubelet/config/apiserver.go :: `NewSourceApiserver`:36-66；doc: reference/node/kubelet-sync-loop.md @ v1.37
- **失败表现**：节点同步未完成时不会开始 watch；API 连接或 watch 失败时 kubelet 收不到新 Pod，Pod 在 API 中仍显示已绑定但节点侧不产生容器。
- **日志定位**：`journalctl -u kubelet` 看 watch / reflector 相关错误与 `failed to list *v1.Pod`；`kubectl get node <node>` 看 `Ready` condition；`kubectl describe node <node>` 看节点侧的 `Events` 与 `Conditions`。确认 kubelet 是否已连上 API：`curl -sS http://127.0.0.1:10255/pods`（只读端口若开启）或看 `journalctl -u kubelet | grep -i 'Starting kubelet'`。
- **变更影响**：同步骤 13（重启 kubelet 不停止已运行容器）。补充：重启后 kubelet 会重新初始化缓存并向 API Server 发起一批请求，节点在初始化完成前报 `NotReady`，此期间 scheduler 不会往该节点调度新 Pod；进行中的镜像拉取会被取消。依据：doc: reference/node/what-happens-on-restart.md @ v1.37。
- **轻重**：`主干`

### 步骤 5：SyncLoop 处理 ADD 并执行 kubelet 本地准入

- **执行者**：`kubelet`
- **入口**：`Kubelet.syncLoopIteration` → `Kubelet.HandlePodAdditions`
- **动作**：`syncLoopIteration` 收到 `ADD` 后调用 `HandlePodAdditions`。后者按创建时间排序，把 Pod 加入 Pod manager，并在 Pod 未被请求终止且不处于终态时调用 `allocationManager.AddPod` 做本地资源准入。准入失败调用 `rejectPod`，不启动 Pod；准入通过则调用 `podWorkers.UpdatePod`，更新类型为 `SyncPodCreate`。
- **写入/观察的状态**：准入失败时状态管理器缓存 `phase=Failed`、拒绝原因和 `Pod was rejected: ...` 消息；成功时 Pod 进入该 Pod 的 worker 队列。
- **依据**：src: pkg/kubelet/kubelet.go :: `syncLoopIteration`:2746；`HandlePodAdditions`:2883-2959；`rejectPod`:2640-2648
- **失败表现**：资源、卷数量或其他节点侧准入条件不满足时，Pod 事件显示拒绝原因，Pod 状态变为 `Failed`，不会创建沙箱。
- **日志定位**：`kubectl describe pod <name>` 的 Events 看 `Failed` 事件与 `Pod was rejected: ...` 消息；`journalctl -u kubelet` 搜 `rejected` 或 `admission`；节点资源是否真的不够用 `kubectl describe node <node>` 看 `Allocated resources` 段。
- **变更影响**：同步骤 13（重启 kubelet 不停止已运行容器）。补充一条官方明确的行为：重启后 kubelet 会**重新对节点上的 Pod 跑一遍准入**；如果 kubelet 停机期间节点 label 或 taint 变了，已在运行的 Pod 可能准入失败被拒。依据：doc: reference/node/what-happens-on-restart.md @ v1.37。
- **轻重**：`主干`

### 步骤 6：Pod worker 取得运行时状态并调用 Kubelet.SyncPod

- **执行者**：`kubelet`
- **入口**：`podWorkers.podWorkerLoop`
- **动作**：每个 Pod 的 worker 从更新通道取出任务，等待 PLEG 缓存提供不早于上次同步时间的 `PodStatus`，然后按工作类型调用 `SyncPod`。同步返回后执行 `postSync`，成功产生动作时请求重新列取该 Pod；错误由 worker 记录并进入后续重试。
- **写入/观察的状态**：本次同步读取运行时缓存中的沙箱和容器状态；失败时产生 `FailedSync` 事件。
- **依据**：src: pkg/kubelet/pod_workers.go :: `podWorkerLoop`:1245-1320；src: pkg/kubelet/kubelet.go :: `SyncPod`:2053
- **失败表现**：运行时状态无法取得时记录 `FailedSync`，Pod 状态可能保持上次结果；worker 不会伪造容器已启动。
- **日志定位**：`kubectl describe pod <name>` 的 Events 看 `FailedSync`；`journalctl -u kubelet` 搜该 Pod 的 uid 或 `syncPod` / `SyncPod` 相关错误；运行时侧是否可达用 `crictl version`（连不上会直接报错）与 `systemctl status containerd`。
- **变更影响**：同步骤 13（重启 kubelet 不停止已运行容器）。
- **轻重**：`主干`

### 步骤 7：Kubelet.SyncPod 生成初始状态并完成节点侧前置准备

- **执行者**：`kubelet`
- **入口**：`Kubelet.SyncPod`
- **动作**：先生成 API Pod status 并调用 `statusManager.SetPodStatus` 写入缓存；若运行时网络未就绪且不是 hostNetwork Pod，则发出 `NetworkNotReady` 并返回。随后注册 Secret/ConfigMap、创建或更新 Pod cgroup、创建 Pod 数据目录、等待卷 attach/mount 完成、读取 imagePullSecrets、向 probe manager 注册 Pod，最后调用容器运行时的 `SyncPod`。`makePodDataDirs` 创建 Pod、卷和插件目录；`WaitForAttachAndMount` 轮询直到期望卷全部挂载或卷管理器报告错误。
- **写入/观察的状态**：初始容器状态默认为 `Waiting/ContainerCreating`，有 init containers 时为 `Waiting/PodInitializing`；卷失败产生 `FailedMount`，cgroup 失败产生 `FailedCreatePodContainer`，目录失败产生 `Failed`；网络未就绪产生 `NetworkNotReady`。
- **依据**：src: pkg/kubelet/kubelet.go :: `SyncPod`:2053-2328；src: pkg/kubelet/kubelet_pods.go :: `makePodDataDirs`:1077-1089；`convertToAPIContainerStatuses` 默认等待状态:2529-2543；src: pkg/kubelet/volumemanager/volume_manager.go :: `WaitForAttachAndMount`:422-447；src: pkg/kubelet/status/status_manager.go :: `SetPodStatus`:485-509；doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37
- **失败表现**：非 hostNetwork Pod 在 CNI 未就绪时返回 `NetworkNotReady`；卷未挂载时返回并重试；Pod 数据目录或 cgroup 创建失败时记录对应事件，运行时 `SyncPod` 不会被调用。
- **日志定位**：`kubectl describe pod <name>` 的 Events 按事件名分流——`FailedMount`（卷）、`FailedCreatePodContainer`（cgroup）、`Failed`（数据目录）、`NetworkNotReady`（CNI 未就绪）；`journalctl -u kubelet` 搜该 Pod uid 看具体是哪一步返回；卷侧确认挂载状态用 `lsblk`、`mount | grep <volume>`、`kubectl get volumeattachment`；cgroup 层看 `dmesg | grep -i cgroup` 与 `systemctl status containerd`。
- **变更影响**：**本步是「卷」这一类变更的作用点**。卷相关变更（CSI 驱动升级、存储后端维护）会让**已挂载的卷保持挂载**（内核层 mount 仍在），但新 Pod 的 attach/mount 会失败或延迟，表现为 `FailedMount` 且 Pod 卡在 `ContainerCreating`。节点侧 cgroup 驱动变更（cgroup v1 → v2）属于不例行变更，官方只说明 v1.37 kubelet 默认只支持 cgroups v2 且 `FailCgroupV1` 默认 true，未给出对运行中 Pod 的迁移行为——**这条仍在「未覆盖与存疑」**。依据：doc: tasks/administer-cluster/cluster-upgrade.md @ v1.37。
- **轻重**：`主干`

### 步骤 8：运行时计算动作并创建 Pod 沙箱

- **执行者**：`container-runtime`
- **入口**：kubelet → CRI `RunPodSandbox`，随后 CRI `PodSandboxStatus`
- **动作**：kubelet 判断本 Pod 是否需要新沙箱（已有沙箱不可用或网络命名空间模式变化时需要重建），需要重建时先经 CRI `StopPodSandbox` 与 `RemovePodSandbox` 回收旧沙箱。随后生成沙箱配置（含 hostname、DNS、日志目录、端口映射与 RuntimeClass handler），调用 CRI `RunPodSandbox` 让容器运行时创建并启动 Pod 沙箱；CRI 契约要求运行时在成功返回前保证沙箱处于 ready 状态。kubelet 再调用 CRI `PodSandboxStatus`，从返回的 `PodSandboxStatus.network` 读取 Pod IP。
- **写入/观察的状态**：沙箱就绪并取得 Pod IP；沙箱创建失败记录 `FailedCreatePodSandBox`，状态查询失败记录 `FailedPodSandBoxStatus`，沙箱变化记录 `SandboxChanged`。
- **依据**：src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`、`StopPodSandbox`、`RemovePodSandbox`、`PodSandboxStatus`、`RunPodSandboxRequest`、`PodSandboxStatusResponse`；src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox`、`determinePodSandboxIPs`；src: pkg/kubelet/kuberuntime/util/util.go :: `PodSandboxChanged`；doc: concepts/workloads/pods/pod-condition.md#pod-ready-to-start-containers @ v1.37
- **失败表现**：CRI 返回错误时事件为 `FailedCreatePodSandBox`，Pod 通常保持 `Pending`，容器状态显示 `ContainerCreating` 或 `PodInitializing`；`PodSandboxStatus.network` 缺失或 IP 不可解析时 kubelet 无法上报 Pod IP。
- **日志定位**：`kubectl describe pod <name>` 的 Events 看 `FailedCreatePodSandBox` / `FailedPodSandBoxStatus` / `SandboxChanged`；CRI 侧 `crictl pods`、`crictl inspectp <sandboxID>` 看沙箱状态与 `network` 字段；containerd 侧 `journalctl -u containerd`（沙箱创建失败、pause 容器拉取失败都在这里）；确认沙箱进程是否起来用 `ps aux | grep containerd-shim`。
- **变更影响**：**本步是「沙箱 / pause 镜像 / 运行时配置」这一类变更的作用点**。沙箱是 pause 容器实现的，containerd 配置项 `sandbox_image` 指定 pause 镜像（ctd: docs/cri/config.md）。升级 containerd 或改 `config.toml` 后，**已运行的 Pod 不受影响**（shim 独立存活、pause 容器已在运行）；受影响的是此后新建或重建的 Pod——若新配置里的 pause 镜像拉不到、或 `sandboxer`/`runtime` 配置有误，新 Pod 会卡在 `FailedCreatePodSandBox`。**官方对重启运行时的一般性说明**：`exec` 探针在重启窗口内失败、`init container` 执行状态可能丢失、极少数情况下沙箱创建被中断会留下 CNI 部分初始化与资源泄漏的不一致状态。依据：doc: reference/node/what-happens-on-restart.md @ v1.37；ctd: docs/runtime-v2.md。
- **轻重**：`主干`（沙箱是所有容器的共同前提，链路必经）

### 步骤 8a：按需准备 DRA 动态资源

- **执行者**：`container-runtime`
- **入口**：kubelet 在调用 CRI `RunPodSandbox` 之前经 DRA 插件准备资源
- **动作**：启用 Dynamic Resource Allocation 时，kubelet 在创建沙箱前为 Pod 准备动态分配的资源；准备失败则中止本次沙箱创建并记录事件。
- **写入/观察的状态**：DRA 资源就绪后才进入沙箱创建；失败记录 `FailedPrepareDynamicResources`。
- **依据**：src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `PrepareDynamicResources` 调用与 `features.DynamicResourceAllocation` 门控；doc: concepts/workloads/pods/pod-condition.md#pod-ready-to-start-containers @ v1.37
- **失败表现**：事件 `FailedPrepareDynamicResources`，本次同步中止，沙箱不会创建，Pod 保持 `Pending`。
- **日志定位**：`kubectl describe pod <name>` 的 Events 看 `FailedPrepareDynamicResources`；DRA 侧 `kubectl get resourceclaims -A`、`kubectl describe resourceclaim <name>`；驱动插件日志看对应 DRA driver 的 DaemonSet Pod 日志；kubelet 侧 `journalctl -u kubelet` 搜 `dynamic` / `resourceclaim`。
- **变更影响**：不在本步骤——DRA 资源只在 Pod 启动时分配一次，变更 DRA 驱动影响的是此后新建的 Pod，不涉及已运行容器。
- **轻重**：`分支`；触发条件：集群启用 `DynamicResourceAllocation` 特性门控且 Pod 声明了动态资源请求。

### 步骤 9：容器运行时经 CNI 配置沙箱网络

- **执行者**：`container-runtime` 与 `cni`
- **入口**：CRI `RunPodSandbox`
- **动作**：kubelet 只通过 CRI 调用 `RunPodSandbox`，不直接管理 CNI。容器运行时负责加载 CNI 插件，并在处理 `RunPodSandbox` 期间为沙箱的网络命名空间配置 IP 与路由；运行时必须在返回成功前保证沙箱处于 ready 状态。kubelet 自 1.24 起不再管理 CNI（`cni-bin-dir` 与 `network-plugin` 参数已在 1.24 移除）。运行时内部如何调用 CNI `ADD`、创建 veth 与配置路由属于 containerd / CRI-O 实现，超出当前事实源。
- **写入/观察的状态**：沙箱进入 ready，`PodSandboxStatus` 返回网络命名空间与 Pod IP；后续 `PodReadyToStartContainers` 的前置网络条件满足。
- **依据**：doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`、`PodSandboxStatusResponse`；src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `determinePodSandboxIPs`；doc: concepts/workloads/pods/pod-condition.md#pod-ready-to-start-containers @ v1.37
- **失败表现**：CNI 配置失败会使 `RunPodSandbox` 返回错误，kubelet 记录 `FailedCreatePodSandBox`；Pod 没有可用 IP，不能进入容器启动阶段。
- **日志定位**：**CNI 是排错高频卡点**，按顺序查：① `kubectl describe pod <name>` 的 Events 看 `FailedCreatePodSandBox` 的具体 message（CNI 报错通常直接带在这里）；② `journalctl -u containerd` 看 CNI 插件的 stderr；③ `crictl inspectp <sandboxID>` 看 `network` 字段是否有 IP；④ 节点侧确认 CNI 二进制与配置存在：`ls /opt/cni/bin`、`ls /etc/cni/net.d`；⑤ CNI 组件自身日志（如 Calico/Cilium 的 DaemonSet Pod 日志）；⑥ `crictl info` 看 `lastCNILoadStatus` 与 `cniconfig` 段（ctd: docs/cri/crictl.md 给出该输出结构）。内核层看 `dmesg | grep -i -E 'veth|netns|iptables|nft'`。
- **变更影响**：**本步是「CNI 变更」这一类变更的作用点**。升级或更换 CNI 插件通常需要重建 Pod 网络——**运行中的 Pod 可能失去连通性，需要重建 Pod 才能拿到新插件的网络配置**。注意「必须重建 Pod」这一点官方文档无逐字表述，属推断（依据仅到「运行时负责加载 CNI、kubelet 自 1.24 起不再管理 CNI」），已列入「未覆盖与存疑」。已确认的部分：重启 containerd 期间若恰好打断沙箱创建（正在调 CNI），可能留下 CNI 只初始化一半的不一致沙箱与资源泄漏——概率低但重载节点时窗口更大。依据：doc: reference/node/what-happens-on-restart.md @ v1.37；doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37。
- **轻重**：`主干`；`hostNetwork: true` 的 Pod 绕过 CNI 插件配置，运行时使用宿主机网络命名空间，`PodSandboxStatus.network.ip` 可为空（依据：src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `determinePodSandboxIPs` 的 host networking 注释与 `IsHostNetworkPod` 分支）

### 步骤 10：置位 PodReadyToStartContainers

- **执行者**：`kubelet`
- **入口**：`Kubelet.OnPodSandboxReady`
- **动作**：运行时在沙箱创建、网络/IP 获取完成，且卷已在 kubelet 层挂载、DRA 资源已准备后调用 `OnPodSandboxReady`。回调启动 goroutine，复制当前状态，替换或追加 `PodReadyToStartContainers=True`，再调用 `statusManager.SetPodStatus`。因此 condition 的实际 API 可见时间可能晚于后续镜像拉取开始；condition 生成函数也会在无需新沙箱时判为 True。
- **写入/观察的状态**：`status.conditions` 中 `PodReadyToStartContainers=True`；沙箱尚未就绪时为 False，原因来自 `PodSandboxChanged`。该 condition 只覆盖沙箱、网络、卷挂载和 DRA 等启动前置条件，不代表镜像已拉取或容器已启动。
- **依据**：src: pkg/kubelet/kubelet.go :: `OnPodSandboxReady`:3626-3659；src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: 调用回调:1781-1789；src: pkg/kubelet/status/generate.go :: `GeneratePodReadyToStartContainersCondition`:271-291；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37；doc: concepts/workloads/pods/pod-condition.md#pod-ready-to-start-containers @ v1.37
- **失败表现**：沙箱创建失败或网络未配置时 condition 保持 False，reason 为 `PodSandboxNotReady`；回调内部状态写入失败不会中止容器创建流程，但 API 中的 condition 可能延迟或缺失。
- **日志定位**：`kubectl get pod <name> -o jsonpath='{.status.conditions}'` 或 `kubectl describe pod <name>` 看 `PodReadyToStartContainers` 的 status 与 reason；reason 为 `PodSandboxNotReady` 时回到步骤 8/9 查沙箱与 CNI；`journalctl -u kubelet` 搜该 Pod uid 的状态生成错误。注意该 condition 的 API 可见时间可能晚于镜像拉取开始，不要因为看不到 True 就断定卡在这一步。
- **变更影响**：同步骤 8（重启 containerd 不影响已运行容器）。
- **轻重**：`主干`

### 步骤 11：启动 init containers

- **执行者**：`container-runtime`
- **入口**：kubelet → CRI `PullImage`，随后 CRI `CreateContainer` 与 `StartContainer`
- **动作**：kubelet 按 `initContainers` 声明顺序逐个启动 init container，每个都必须成功完成后才开始下一个。启动单个 init container 时，kubelet 先经 CRI `PullImage` 确保镜像存在，再调用 CRI `CreateContainer`（传入 `pod_sandbox_id` 与容器配置）创建容器，最后调用 CRI `StartContainer` 启动它。全部普通 init containers 运行完成后，kubelet 才初始化并启动应用容器。
- **写入/观察的状态**：init container 状态出现在 `status.initContainerStatuses`，从等待进入创建和运行；全部普通 init containers 完成后 kubelet 置 `Initialized=True`；未完成时 Pod phase 保持 `Pending`，容器状态常显示 `PodInitializing`。
- **依据**：doc: concepts/workloads/pods/init-containers.md @ v1.37；doc: concepts/workloads/pods/pod-condition.md#built-in-pod-conditions @ v1.37；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `PullImage`、`CreateContainer`、`StartContainer`、`CreateContainerRequest`；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`；src: pkg/kubelet/status/generate.go :: `GeneratePodInitializedCondition`
- **失败表现**：镜像不存在或拉取失败、容器配置错误、CRI 创建或启动失败分别产生 `Failed`、`FailedToCreateContainer`、`FailedToStartContainer` 等事件；普通 init container 未成功完成前，普通容器不会启动，Pod 保持 `Pending`。
- **日志定位**：`kubectl describe pod <name>` 看 `Init Containers` 段的状态与 reason（`PodInitializing` / `ErrImagePull` / `ImagePullBackOff` / `CrashLoopBackOff`）；`kubectl logs <pod> -c <init-container>` 看 init container 自身输出（关键：init container 失败往往是业务初始化问题，不是 K8s 问题）；镜像侧 `crictl images`、`crictl pull <image>` 复现拉取失败；容器侧 `crictl ps -a`、`crictl inspect <containerID>` 看退出码；运行时侧 `journalctl -u containerd`。
- **变更影响**：**本步是「重启运行时打断 init container」的作用点**。官方明确：如果容器运行时重启时某个 init container 正在执行，它的执行状态可能丢失，**该 init container 会重新跑一遍**。对有副作用的初始化脚本（写数据库、迁移 schema）是实际风险点，重启 containerd 前应确认没有 init container 正在执行。依据：doc: reference/node/what-happens-on-restart.md @ v1.37。
- **轻重**：`分支`；触发条件：Pod 声明了 `initContainers`。无 init containers 时 kubelet 在创建沙箱之前就把 `Initialized` 置为 `True`（依据：doc: concepts/workloads/pods/pod-condition.md#built-in-pod-conditions @ v1.37），本步骤整步跳过。

### 步骤 12：拉取镜像并启动普通容器（进程级拆分）

原步骤在组件级只写「拉取镜像并启动普通容器」。按 `DECISIONS.md` 第 2 节下推到进程级后，这一步横跨四个进程边界，拆成 12a-12d：containerd 拉镜像铺 rootfs → containerd 拉起 shim 进程 → containerd 经 ttRPC 下发任务 → shim 调 runc 创建容器进程。

排错时这四步的报错前缀各不相同（见步骤 12d 的失败表现），可以据此快速定位卡在哪一层。

### 步骤 12a：containerd 拉取镜像并铺好 rootfs 与 bundle

- **执行者**：`container-runtime`（containerd 守护进程）
- **入口**：kubelet → CRI `PullImage`（镜像不存在时）→ containerd → CRI `CreateContainer`
- **动作**：kubelet 先经 CRI `PullImage` 确保镜像存在，containerd 用 content store 拉取镜像层。`CreateContainer` 时 containerd 用 snapshotter 把镜像层铺成容器 rootfs，生成 OCI bundle 目录与 `config.json`。**这一步全部在 containerd 守护进程内完成，还没有 shim 参与**——rootfs 与 bundle 是 containerd 的产出物，交给 shim 使用。
- **写入/观察的状态**：镜像出现在 `crictl images`；bundle 目录出现在 containerd state 目录下；此时系统里**还没有** `containerd-shim-runc-v2` 进程（shim 在 12b 才被拉起）。
- **依据**：ctd: docs/runtime-v2.md :: Architecture（containerd 铺 filesystem 与 config，再交给 runtime）；ctd: docs/cri/architecture.md（`cri` 用 containerd 拉镜像、创建容器）；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200-340；src: pkg/kubelet/images/image_manager.go :: `EnsureImageExists`:170；src: pkg/kubelet/kuberuntime/kuberuntime_image.go :: `PullImage`:33-71；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `PullImage`:251；`CreateContainer`:65-66
- **失败表现**：镜像拉取失败时容器停于 `Waiting`，reason 为 `ErrImagePull` 或 `ImagePullBackOff`；rootfs 铺设失败（磁盘满、snapshotter 错误、overlay 挂载失败）时 CRI `CreateContainer` 直接返回错误。
- **日志定位**：`kubectl describe pod <name>` 的 Events 看 `Failed` / `ErrImagePull` / `ImagePullBackOff` 的具体 message；`crictl images` 与 `crictl pull <image>` 复现拉取问题；containerd 侧 `journalctl -u containerd`（拉取、snapshot、overlay 错误都在这里）；磁盘层 `df -h /var/lib/containerd`、`dmesg | grep -i -E 'overlay|disk'`；containerd 状态目录确认 bundle。
- **变更影响**：**本步是「镜像仓库变更」这一类变更的作用点**。改 registry 地址、凭据、mirror 或代理后，**已运行的容器不受影响**（镜像已在本地铺成 rootfs）；受影响的是此后需要拉新镜像的 Pod——表现为 `ErrImagePull` / `ImagePullBackOff`。重启 containerd 期间若恰好打断镜像拉取，可能留下不一致的镜像层，导致该镜像在重新拉取前不可用（官方明确列出此风险）。依据：doc: reference/node/what-happens-on-restart.md @ v1.37。
- **轻重**：`主干`

### 步骤 12b：containerd 执行 `containerd-shim-runc-v2 start`，拉起 shim 进程

- **执行者**：`container-runtime`（containerd → shim）
- **入口**：containerd → `exec` 执行 `containerd-shim-runc-v2 start`（bundle 目录为 cwd）
- **动作**：containerd 把 `containerd-shim-runc-v2` 这个二进制作为**独立进程**拉起。shim 启动后创建 ttRPC socket 监听，把 socket 地址返回给 containerd，自身 `fork` 出的监听进程留在后台，start 进程退出。containerd 2.3+ 用 `BootstrapParams` / `BootstrapResult` protobuf 经 stdin/stdout 传递配置与监听地址（2.2 及更早用 CLI flag + 环境变量 + stdin protobuf，属已弃用的 legacy 机制）。
- **写入/观察的状态**：系统里多出一个 `containerd-shim-runc-v2` 进程；ttRPC socket 出现在 containerd socket 目录下。
- **依据**：ctd: docs/runtime-v2.md :: shim+engine Architecture 与 Flow 序列图（`Execute binary: containerd-shim-runc-v2 start` → `Respond with address`）；ctd: docs/runtime-v2.md :: `start` 与 Bootstrap protocol (2.3+)；ctd: core/runtime/v2/shim_manager.go :: `Start`；ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `Start`、`newCommand`；ctd: core/runtime/v2/task_manager.go :: `Create`（先 `manager.Start` 拉起 shim，再 `shimTask.Create`）
- **失败表现**：shim 二进制找不到时 containerd 报 `failed to start shim: failed to resolve runtime path: runtime "<name>" binary not installed "containerd-shim-<name>"`（runtime 名到二进制名的转换规则：把 `.` 换成 `-`，取最后两段，前面加 `containerd-shim`）；socket 已被占用且能连上时复用已有 shim（分组场景）。
- **分组规则**：**shim 按 Pod 分组，不是按容器。** 分组依据 label 列表 `["io.containerd.runc.v2.group", "io.kubernetes.cri.sandbox-id"]`（顺序有意义，先匹配先分组），CRI 插件给同一 Pod 的容器打上相同的 `io.kubernetes.cri.sandbox-id`，因此同一 Pod 的所有容器由**单个 shim** 处理。依据：ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `groupLabels`、`Start`；ctd: docs/runtime-v2.md :: shim+engine Relationship（明确同一 K8s Pod 的容器由单个 shim 处理）。排错推论见「衍生结论」第 1 条。
- **日志定位**：`journalctl -u containerd`（shim 拉起失败的错误在这里）；`kubectl describe pod <name>` 的 Events 看 `FailedToCreateContainer`；**确认 shim 进程是否存在用 `ps aux | grep containerd-shim`**（containerd 保留 `containerd-shim-*` 前缀正是为了方便这个操作）；确认 shim 二进制在 PATH 中用 `which containerd-shim-runc-v2`、`ls -l /usr/bin/containerd-shim*`。
- **变更影响**：**本步是「升级 / 重启 containerd」最关键的判断点，也是用户最担心的误判所在**。

  **重启或升级 containerd 守护进程不会销毁运行中的容器。** 依据链：
  - containerd 本身不直接启动容器，它是协调者（ctd: docs/runtime-v2.md :: "containerd, the daemon, does not directly launch containers"）。
  - 每个 Pod 的 shim 是独立进程，继续持有容器进程（ctd: docs/runtime-v2.md :: shim+engine Relationship）。
  - containerd 重启时经 `LoadExistingShims` 扫描 state 目录重新连上存活的 shim，源码注释明确「重连存活 shim 不需要 shim 二进制，只有清理死 shim 才需要」（ctd: core/runtime/v2/shim_load.go :: `LoadExistingShims`、`resolveLoadRuntime`）。
  - 官方文档的对应表述：「大多数与 Kubernetes 配合使用的容器运行时都采用允许重启运行时而让容器继续执行的配置」（doc: reference/node/what-happens-on-restart.md @ v1.37）。

  **受影响的是 containerd 重启期间新建或重建的 Pod**：这段时间 CRI 请求会失败，kubelet 报节点 `NotReady`、`exec` 探针失败、容器重启/初始化/状态更新被延迟。升级 containerd 时若 shim 二进制被替换，**已运行的 shim 仍用旧二进制继续服务，新拉起的 shim 用新二进制**——因此升级后应主动重建一批 Pod 验证新 shim 可用，而不是假定全部 Pod 都已切到新版本。
- **轻重**：`主干`

### 步骤 12c：containerd 经 ttRPC 向 shim 下发创建任务

- **执行者**：`container-runtime`（containerd → shim）
- **入口**：containerd → shim 的 ttRPC socket，调用 `TaskService.CreateTask`
- **动作**：containerd 用上一步拿到的 socket 地址建立 ttRPC 客户端，把容器配置、bundle 路径、rootfs mount 与 stdio fifo 路径通过 `CreateTaskRequest` 发给 shim。shim 处理后返回 task 的 PID。**containerd 从此不直接参与容器进程的管理**，后续 start / kill / wait / delete 全部经这条 ttRPC 连接下发。shim 负责把 rootfs 挂进 bundle 的 `rootfs/` 目录，并在生命周期内管理该挂载。
- **写入/观察的状态**：shim 侧生成 task 记录；containerd 拿到 task PID。
- **依据**：ctd: docs/runtime-v2.md :: Flow 序列图（`TaskService.CreateTaskRequest` → `Task PID`）；ctd: docs/runtime-v2.md :: I/O 与 Root Filesystems 两节（rootfs 由 shim 负责挂载/卸载）；ctd: core/runtime/v2/task_manager.go :: `Create`（`shimTask.Create` 失败时包装为 `failed to create shim task`）；ctd: core/runtime/v2/shim.go :: task 接口定义
- **失败表现**：ttRPC 连接建立失败或 shim 无响应时，containerd 报无法连接 shim；bundle 路径或 rootfs mount 缺失时 shim 返回错误，containerd 包装成 `failed to create shim task: ...`。
- **日志定位**：`journalctl -u containerd`（ttRPC 错误与 shim 断连警告在这里）；**shim 层没有独立日志文件**——shim 的 debug 消息自动输出到 containerd 守护进程日志，带 runtime 与 id 字段，可按 id 过滤（ctd: docs/runtime-v2.md :: Debugging and Shim Logs）；`crictl inspect <containerID>` 看容器状态与退出码；`crictl ps -a` 看容器是否停在 `CONTAINER_CREATED`。
- **变更影响**：同步骤 12b（重启 containerd 不影响运行中容器）。补充：**手动 kill 掉某个 shim 进程会影响该 shim 管理的所有容器**（同一 Pod 的全部容器，分组规则见步骤 12b），但不影响其他 Pod。
- **轻重**：`主干`

### 步骤 12d：shim 调用 runc 创建并启动容器进程

- **执行者**：`container-runtime`（shim → runc）
- **入口**：shim → `fork`/`exec` 调用 `runc` 二进制（`runc create` 后 `runc start`）
- **动作**：shim 收到 `CreateTask` 后 `fork`/`exec` 调用 runc，把 bundle 里的 `config.json` 交给它；runc 经 libcontainer 创建容器进程，配置 namespace、cgroup、mount 与 capabilities。shim 收到 `Start` 请求时再让 runc 启动容器内的 init 进程。**runc 不是 containerd 直接调用的，而是由 shim 调用**——containerd 只认 shim。shim 同时充当 sub-reaper，负责清理已退出容器与 `setns` 进程的孤儿进程。
- **写入/观察的状态**：容器进程出现在宿主机上，容器状态从 `Waiting/ContainerCreating` 转为 `Running`。
- **依据**：ctd: docs/runtime-v2.md :: runtime shim 与 runtime engine 两节（明确 runc 由 shim 调用，不是 containerd 直接调用）；ctd: docs/runtime-v2.md :: containerd-shim-runc-v2 as sub-reaper；ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `runcC.DefaultCommand` 与 `BinaryName` 解析；ctd: cmd/containerd-shim-runc-v2/process/init.go :: `Create`（失败时包装 `OCI runtime create failed`）；runc: man/runc-create.8.md；runc: man/runc-start.8.md
- **失败表现**：runc 创建失败时 shim 返回 `OCI runtime create failed: runc create failed: ...`。这类报错**自带层级前缀**，能直接读出卡在哪一层——官方文档 `user-namespaces.md` 里那条真实报错就是 `failed to create containerd task: failed to create shim task: OCI runtime create failed: runc create failed: ...` 三层全串在一起。看到 `runc create failed` 就不必再往 kubelet 或 CRI 方向查。
- **日志定位**：`journalctl -u containerd`（runc 的 stderr 经 shim 汇总到 containerd 日志）；`dmesg`（namespace / cgroup / mount 层的内核错误，如 OOM、idmap mount 不支持）；`crictl inspect <containerID>` 看退出码与原因；`kubectl describe pod <name>` 看 `FailedToCreateContainer` / `FailedToStartContainer` 事件；确认 runc 版本与能力用 `runc --version`（含 seccomp / libseccomp 版本）与 `runc features`。
- **变更影响**：**本步是「升级 runc」的作用点**。**升级 runc 二进制不影响已运行的容器**——已启动的容器进程不依赖 runc 二进制继续存在，runc 只在创建/启动时被 shim 调用。升级 runc 后，新建或重建的容器才用新二进制。

但 **runc 二进制路径或版本不兼容会让所有新建容器失败**，这是升级 runc 时最需要先在测试节点验证的点。具体风险：containerd 会在创建 task 前校验 OCI runtime features（ctd: core/runtime/v2/task_manager.go :: `validateRuntimeFeatures`），且 shim 的 `Info` 会执行 `runc features`（ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `features`），不支持该命令的运行时（如 youki）会降级处理；内核不支持某项特性（如 idmap mount）也会让 runc 创建失败。containerd 官方建议 runc 版本**等于或高于** `script/setup/runc-version` 中记录的版本（ctd: docs/RUNC.md）。
- **轻重**：`主干`

### 步骤 12e：普通容器循环与 PostStart hook

- **执行者**：`container-runtime`
- **入口**：`kubeGenericRuntimeManager.SyncPod` 的普通容器循环 → `startContainer`
- **动作**：`computePodActions` 对不存在、未运行且按策略应重启的普通容器加入 `ContainersToStart`。`startContainer` 先调用 `imagePuller.EnsureImageExists`，需要时经 CRI `PullImage` 拉取镜像；随后生成容器配置，调用 CRI `CreateContainer`、`StartContainer`（即 12a-12d 的四个进程边界），并执行 `PostStart` hook。所有普通容器按 `ContainersToStart` 顺序启动。
- **写入/观察的状态**：容器状态从 `Waiting/ContainerCreating` 转为 `Running` 或失败状态；至少一个普通容器运行且所有普通容器状态已知、没有等待中的普通容器时，`getPhase` 返回 `Running`。所有容器均已停止但 `restartPolicy=Always` 时，源码同样返回 `Running`，表示正在重启。
- **依据**：src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `SyncPod`:1954-1962；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200-340；src: pkg/kubelet/images/image_manager.go :: `EnsureImageExists`:170；src: pkg/kubelet/kuberuntime/kuberuntime_image.go :: `PullImage`:33-71；src: pkg/kubelet/kubelet_pods.go :: `getPhase`:1831-1876；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `PullImage`:251；`CreateContainer`:65-66；`StartContainer`:67-68；doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37
- **失败表现**：镜像拉取失败时容器停于 `Waiting`，常见原因为 `ErrImagePull` 或 `ImagePullBackOff`；创建或启动失败记录 `Failed` 事件；PostStart hook 失败会终止该容器并记录 `FailedPostStartHook`。Pod 在这些情况下通常保持 `Pending`，而不是 `Running`。
- **日志定位**：`kubectl describe pod <name>` 的 Events 看 `FailedPostStartHook`（hook 本身失败，容器会被终止）；`kubectl logs <pod> -c <container>` 看容器自身输出；`crictl ps -a` 与 `crictl inspect <containerID>` 看状态、退出码与 `reason`；`journalctl -u containerd` 看 CRI 层错误。
- **变更影响**：同步骤 12b（重启 containerd 不影响运行中容器）。补充：containerd 重启窗口内，容器的**重启、初始化与状态更新会被延迟**，直到运行时恢复可用。依据：doc: reference/node/what-happens-on-restart.md @ v1.37。
- **轻重**：`主干`

### 步骤 13：PLEG 刷新状态、回写 API 并判定就绪

- **执行者**：`kubelet`
- **入口**：`GenericPLEG.Relist` → `syncLoopIteration` 的 PLEG 分支 → `HandlePodSyncs` → `statusManager.syncBatch` → `syncPod`
- **动作**：PLEG 周期调用运行时 `GetPods`，比较前后 Pod/容器记录并生成生命周期事件；SyncLoop 对值得同步的事件调用 `HandlePodSyncs`，把 Pod 交给对应 worker。状态管理器把缓存状态生成补丁，通过 `PatchPodStatus` 写入 Pod 的 status subresource。生成状态时，`ContainersReady` 要求所有普通容器和可重启 init container 均已 ready；`Ready` 还要求所有 `readinessGates` condition 为 True。probe manager 为每个配置了 readinessProbe 的容器创建 worker；没有 readinessProbe 的容器默认 ready，有 probe 时只有 probe 成功才 ready。readinessProbe 失败不会重启容器，只会把容器和 Pod 标记为未就绪，并从 Service EndpointSlice 摘除。
- **写入/观察的状态**：`status.containerStatuses`、`status.initContainerStatuses`、`status.conditions` 和 `status.phase` 被回写；`Ready` 是最终就绪信号，不等同于 Pod phase 为 `Running`。
- **依据**：src: pkg/kubelet/pleg/generic.go :: `Relist`:289-326；`reconcilePodRecord`:332；src: pkg/kubelet/kubelet.go :: PLEG 分支:2798-2810；`HandlePodSyncs`:3269-3292；src: pkg/kubelet/status/status_manager.go :: `SetPodStatus`:485-509；`syncBatch`:1168-1241；`syncPod`:1244-1300；src: pkg/kubelet/status/generate.go :: `GenerateContainersReadyCondition`:51-122；`GeneratePodReadyCondition`:127-169；src: pkg/kubelet/prober/prober_manager.go :: `AddPod`:185-228；`UpdatePodStatus`:344-387；doc: concepts/workloads/pods/probes.md#readiness-probe @ v1.37；doc: concepts/workloads/pods/pod-lifecycle.md#pod-readiness-gate @ v1.37；doc: reference/node/kubelet-sync-loop.md @ v1.37
- **失败表现**：PLEG 或 CRI 状态查询失败时状态可能延迟；状态补丁失败会记录错误并在后续同步重试；readinessProbe 失败时 Pod 仍可能处于 `Running`，但 `Ready=False` 且不会接收匹配 Service 的流量。
- **日志定位**：`kubectl get pod <name> -o wide` 看 `STATUS` 与 `READY` 列（`Running` 但 `0/1` 就是就绪判定问题，不是启动问题）；`kubectl describe pod <name>` 看 `Conditions` 段与 `Warning Unhealthy` 事件；probe 失败细节看 `journalctl -u kubelet` 搜 `probe` 与该 Pod uid；PLEG 自身异常看 `journalctl -u kubelet | grep -i pleg`；确认是否已从 Service 摘除用 `kubectl get endpointslice -n <ns> -l kubernetes.io/service-name=<svc>`。**注意**：官方明确 PLEG 是轮询机制，API 上看到的状态比节点实际有轻微延迟（doc: reference/node/kubelet-sync-loop.md @ v1.37）。
- **变更影响**：**本步是「重启 / 升级 kubelet」的作用点，也是与 containerd 最容易被混为一谈的一对**。

  **重启 kubelet 本身不停止已运行的容器**——官方明确「如果只有 kubelet 重启，已运行的容器继续运行」「停止或重启 kubelet 不会让 kubelet 在自己停之前先停掉本地 Pod」。重启窗口内会发生：kubelet 重新初始化并重新同步缓存（对 API Server 产生一批请求，大节点上可能明显）；节点暂时报 `NotReady`，此期间 scheduler 不往该节点调度；节点心跳暂停，恢复后 renew Lease；**进行中的镜像拉取被取消**（重试时可能要从头开始）；启动初期镜像与容器的垃圾回收、以及节点压力驱逐会暂停一小段时间；Pod 会重新走一遍准入（kubelet 停机期间 label/taint 变了的话，已运行 Pod 可能准入失败被拒）。容器就绪状态在重启后**默认保持不变**（`ChangeContainerStatusOnKubeletRestart` 门控可退回「重启后一律置 false」的旧行为，但已弃用）。依据：doc: reference/node/what-happens-on-restart.md @ v1.37；doc: concepts/workloads/pods/pod-lifecycle.md#kubelet-restarts @ v1.37。

  **但升级 kubelet 是另一回事**：官方明确「升级后所有容器都会重启，因为 container spec hash 变了」，且 minor 版本升级 kubelet 前**必须先 drain**。这与「重启 containerd 不影响运行中容器」完全相反——**这两条不能混为一谈**。依据：doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37。

  **节点重启（reboot）是最严重的一种**：它同时包含运行时重启与 kubelet 重启，但在此之前**节点上每个容器都已经停了**。重启后 kubelet 重新创建容器；节点停机超过 toleration 周期时，只有受控制器管理的 Pod 会被替换（可能调度到别的节点），**独立 Pod 不会被重建**；容器可写层与 memory-backed `emptyDir` 的数据丢失。计划内重启应先 cordon 再 drain。依据：doc: reference/node/what-happens-on-restart.md @ v1.37。
- **轻重**：`主干`

## 状态流转

| 阶段 | 关键字段或 condition | 置位者 | 依据 |
| --- | --- | --- | --- |
| 提交前 | Pod 对象不存在，`spec.nodeName` 无值 | `kubectl` 构造请求，API Server 接受后创建对象 | doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37；src: 待补 |
| 已持久化、待调度 | `metadata.uid`、`spec.nodeName=""` | `kube-apiserver` 写入 etcd | doc: concepts/overview/components.md @ v1.37；doc: concepts/security/controlling-access.md @ v1.37；src: 待补 |
| 已绑定 | `spec.nodeName=<node>` | `kube-scheduler` 的 Bind 插件 | src: pkg/scheduler/schedule_one.go :: `bindingCycle`:399-479；`bind`:1100-1110；src: pkg/scheduler/framework/interface.go :: `RunBindPlugins`:291-296 |
| kubelet 已接受事件 | Pod 进入 Pod manager 和 worker；拒绝时 `phase=Failed` | `kubelet.HandlePodAdditions` 与 `rejectPod` | src: pkg/kubelet/kubelet.go :: `HandlePodAdditions`:2883-2959；`rejectPod`:2640-2648 |
| 初始容器状态 | `Waiting/ContainerCreating` 或 `Waiting/PodInitializing` | `kubelet.convertToAPIContainerStatuses` | src: pkg/kubelet/kubelet_pods.go :: 默认等待状态:2529-2543 |
| 调度条件已确认 | `PodScheduled=True` | `kubelet.generateAPIPodStatus` 生成 | src: pkg/kubelet/kubelet_pods.go :: 条件生成:2006-2018 |
| 沙箱和网络已就绪 | `PodReadyToStartContainers=True` | `kubelet.OnPodSandboxReady`，异步写状态 | src: pkg/kubelet/kubelet.go :: `OnPodSandboxReady`:3626-3659；src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: 回调调用:1781-1789 |
| 初始化完成 | `Initialized=True` | `kubelet` 生成 PodInitialized condition | src: pkg/kubelet/status/generate.go :: `GeneratePodInitializedCondition`:181-268；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37 |
| 普通容器启动 | `containerStatuses[].state.running` 出现，默认等待原因消失 | `container-runtime` 经 CRI `CreateContainer`、`StartContainer` 完成 | src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200-340；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `CreateContainer`:65-66；`StartContainer`:67-68 |
| Pod phase 为 Running | `status.phase=Running`：所有普通容器状态已知、`waiting==0`、至少一个运行；或全部停止且 `restartPolicy=Always` 正在重启 | `kubelet.getPhase`，随后状态管理器回写 | src: pkg/kubelet/kubelet_pods.go :: `getPhase`:1831-1876；doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37 |
| 容器组就绪 | `ContainersReady=True`：所有普通容器和可重启 init container 均 ready | `kubelet` 生成 condition；容器 readiness 由 probe manager 更新 | src: pkg/kubelet/status/generate.go :: `GenerateContainersReadyCondition`:51-122；src: pkg/kubelet/prober/prober_manager.go :: `UpdatePodStatus`:344-387 |
| Pod 就绪 | `Ready=True`：`ContainersReady=True` 且所有 `readinessGates` 为 True | `kubelet` 生成 condition | src: pkg/kubelet/status/generate.go :: `GeneratePodReadyCondition`:127-169；doc: concepts/workloads/pods/pod-lifecycle.md#pod-readiness-gate @ v1.37 |
| 状态回写 API | `status` subresource 更新成功，`metadata.resourceVersion` 前进 | `kubelet.statusManager` 经 `PatchPodStatus` 提交 | src: pkg/kubelet/status/status_manager.go :: `syncBatch`:1168-1241；`syncPod`:1244-1300 |

## 与现有内容的差异

| 现有内容位置 | 现有说法 | 梳理结论 | 依据 | 严重程度 |
| --- | --- | --- | --- | --- |
| `src/content/knowledge.ts` 的 `start-pod` 第 1 条 | kubectl 提交清单，通过认证、授权与准入后写入 etcd | 用户视角正确，但当前事实源只有官方文档，kubectl 和 API Server 的函数级实现待补；不能把这一段写成已核实的源码调用链 | doc: concepts/security/controlling-access.md @ v1.37；doc: reference/access-authn-authz/admission-controllers.md @ v1.37；src: 待补 | 中 |
| `src/content/knowledge.ts` 的 `start-pod` 第 2 条 | scheduler 执行 Filter/Score 后通过 API Server 写入绑定结果 | 调度链可细化到 `ScheduleOne → scheduleOnePod → bindingCycle → bind → RunBindPlugins`；Filter/Score 细节属于另一场景，且默认 Bind 插件实现待补 | src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67；`bindingCycle`:399；`bind`:1100；src: pkg/scheduler/framework/interface.go :: `RunBindPlugins`:291-296 | 中 |
| `src/content/knowledge.ts` 的 `start-pod` 第 3 条 | kubelet watch 到本节点 Pod，先完成卷挂载，再调用 CRI 创建沙箱 | 缺少本地准入、初始状态回写、网络未就绪检查、cgroup、Pod 数据目录、Secret/ConfigMap 注册、probe 注册和 `PodReadyToStartContainers` 回调；实际顺序是前置准备完成后才调用运行时 `SyncPod` | src: pkg/kubelet/kubelet.go :: `HandlePodAdditions`:2883-2959；`SyncPod`:2053-2328；src: pkg/kubelet/volumemanager/volume_manager.go :: `WaitForAttachAndMount`:422-447 | 高 |
| `src/content/knowledge.ts` 的 `start-pod` 第 4 条 | 容器运行时通过 CNI 配置网络；沙箱与网络就绪后 kubelet 置 `PodReadyToStartContainers=True` | condition 的前置条件还包括卷挂载和按需分配的 DRA 资源；kubelet 只调用 CRI `RunPodSandbox`，CNI 由运行时调用；回调异步写状态，且 condition 为 True 不代表镜像已拉取或容器已启动 | src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: 回调调用:1781-1789；src: pkg/kubelet/kubelet.go :: `OnPodSandboxReady`:3626-3659；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37；doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37 | 高 |
| `src/content/knowledge.ts` 的 `start-pod` 第 5 条 | 至少一个主容器运行即进入 Running，探针通过后 Ready=True | `Running` 还要求所有普通容器状态已知且没有等待中的普通容器；全部停止但 `restartPolicy=Always` 也返回 `Running`。`Ready=True` 还要求 `ContainersReady=True` 且所有 readinessGates 为 True；没有 readinessProbe 的容器默认 ready | src: pkg/kubelet/kubelet_pods.go :: `getPhase`:1831-1876；src: pkg/kubelet/status/generate.go :: `GeneratePodReadyCondition`:127-169；src: pkg/kubelet/prober/prober_manager.go :: `UpdatePodStatus`:344-387；doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37 | 高 |
| `src/content/knowledge.ts` 的 `start-pod` 节点列表 | `nodeIds` 包含 `kube-controller-manager`，但没有对应 edge | 直接创建 Pod 的启动链路不经过 controller-manager；它只在上层控制器创建 Pod 等相邻链路出现，不应作为本场景执行者 | src: pkg/kubelet/kubelet.go :: `HandlePodAdditions`:2883；src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67 | 中 |
| `src/content/knowledge.ts` 的 `start-pod` 边列表 | 同时存在 `kubelet-to-cni` 与 `runtime-to-cni` | 本链路应把 `runtime-to-cni` 作为实际调用关系；`kubelet-to-cni` 只能表示间接依赖，不能解释为 kubelet 直接执行 CNI | doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37；src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox`:42-79；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`:28-30 | 中 |

## 未覆盖与存疑

1. **kubectl 与 API Server 实现级链路待补。** 当前事实源没有 kubectl、client-go、kube-apiserver 和 etcd storage 源码，步骤 1、2 只能依据官方文档写到用户视角；具体请求构造、认证、授权、准入、etcd 写入和 watch 广播函数待补。依据：doc: concepts/security/controlling-access.md @ v1.37；doc: reference/access-authn-authz/admission-controllers.md @ v1.37；src: 待补。
2. **默认 Bind 插件和 Binding subresource 的客户端实现待补。** 当前只确认 `bindingCycle` 调用 `RunBindPlugins`，没有检出默认 Bind 插件源码，因此“哪个函数最终发出 Binding 请求”待补。依据：src: pkg/scheduler/schedule_one.go :: `bind`:1100-1110；src: pkg/scheduler/framework/interface.go :: `RunBindPlugins`:291-296。
3. **CNI `ADD` 级实现待补。** 已确认 kubelet 只调 CRI `RunPodSandbox`、containerd 的 `cri` 插件创建 Pod 网络命名空间后用 CNI 配置（ctd: docs/cri/architecture.md），CNI 二进制与配置目录来自 containerd 配置（ctd: docs/cri/config.md）。但 containerd 具体如何执行 CNI `ADD`、创建 veth、配置 IPAM 与路由，仍在 `internal/cri` 未检出的实现里。依据：ctd: docs/cri/architecture.md；ctd: docs/cri/config.md；doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37。
4. **containerd 的 CRI 服务实现未检出。** 当前检出范围是 `core/runtime`、`core/sandbox`、`plugins/cri`（仅插件注册）、`cmd/containerd-shim-runc-v2`、`docs`；`internal/cri/server`（含 `podsandbox` 控制器）不在检出内。因此沙箱创建、pause 容器拉取、容器元数据管理只能靠 `docs/sandbox-api.md` 与 `docs/cri/architecture.md` 的描述，无法追到实现。依据：ctd: docs/sandbox-api.md；ctd: docs/cri/architecture.md。
5. **状态补丁实现待补。** 已确认 `statusManager.syncPod` 调用 `statusutil.PatchPodStatus`，但该工具函数和 API Server patch 处理源码不在当前稀疏检出，无法继续追到 HTTP PATCH 的字段级处理。依据：src: pkg/kubelet/status/status_manager.go :: `syncPod`:1244-1300。
6. **镜像拉取内部实现待补。** 已确认 image manager 的 `EnsureImageExists` 和 CRI `PullImage` 边界，containerd 侧确认由 `cri` 插件用 containerd 拉镜像（ctd: docs/cri/architecture.md）；但 registry 鉴权、镜像层下载、解压与 snapshotter 落盘的实现未检出。依据：src: pkg/kubelet/images/image_manager.go :: `EnsureImageExists`:170；src: pkg/kubelet/kuberuntime/kuberuntime_image.go :: `PullImage`:33-71；ctd: docs/cri/architecture.md。
7. **`Pod phase=Unknown` 的置位路径待补。** 官方 phase 表列出 `Unknown`，但当前检出的 kubelet `getPhase` 只覆盖 Pending/Running/Succeeded/Failed；`Unknown` 的具体置位者和控制面路径未在事实源中确认，不能用记忆补全。依据：doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37；src: pkg/kubelet/kubelet_pods.go :: `getPhase`:1672-1893。
8. **probe 的具体执行机制未展开。** 已确认 probe manager 创建 worker、readiness 结果驱动状态，但没有展开 HTTP/TCP/gRPC/exec 探测器的执行实现；本场景只描述就绪判定边界。依据：src: pkg/kubelet/prober/prober_manager.go :: `AddPod`:185-228；doc: concepts/workloads/pods/probes.md#readiness-probe @ v1.37。
9. **`PodReadyToStartContainers` 的版本差异已确认但未展开。** v1.35、v1.36 将其描述为 beta，v1.37 文档标为 stable；本稿以 v1.37 为准，旧版本 feature gate 的具体默认值和迁移行为未逐一核对。依据：doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.35；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.36；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37。
10. **本稿没有展开 `kube-controller-manager`。** 对直接提交的裸 Pod，启动链路从 scheduler 绑定后直接进入 kubelet；只有由 Deployment/ReplicaSet 等控制器创建 Pod 时，controller-manager 才位于相邻的上游链路。依据：src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67；src: pkg/kubelet/kubelet.go :: `HandlePodAdditions`:2883。
11. **更换 CNI 插件是否必须重建 Pod，缺少官方逐字表述。** 「运行中 Pod 失去连通性、需要重建 Pod 才能拿到新插件网络配置」是基于「运行时负责加载 CNI、kubelet 自 1.24 起不再管理 CNI」的推断。依据：doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37。
12. **cgroup v1 → v2 对运行中 Pod 的影响未确认。** 官方只说明 v1.37 kubelet 默认只支持 cgroups v2 且 `FailCgroupV1` 默认 true，未给出对运行中 Pod 的迁移行为描述。依据：doc: tasks/administer-cluster/cluster-upgrade.md @ v1.37。
13. **证书轮换后必须重启哪些静态 Pod 未逐条核对。** 只确认 `kubeadm certs renew` 命令族存在。依据：doc: reference/setup-tools/kubeadm/generated/kubeadm_certs/kubeadm_certs_renew.md @ v1.37。

## 衍生结论

从上述步骤推出的、能直接改变排错动作或变更决策的结论。判定标准与格式见 `DECISIONS.md` 第 2.4 节。

1. **shim 按 Pod 分组，不是按容器。** `containerd-shim-runc-v2` 的分组依据是 label 列表 `["io.containerd.runc.v2.group", "io.kubernetes.cri.sandbox-id"]`（顺序有意义，先匹配先分组），CRI 插件给同一 Pod 的容器打上相同的 `io.kubernetes.cri.sandbox-id`，因此同一 Pod 的所有容器由**单个 shim** 处理。
   - **排错价值**：`ps aux | grep containerd-shim` 看到的进程数约等于 **Pod 数，不是容器数**。反过来，**一个 shim 进程消失意味着整个 Pod 的容器一起受影响**，不是只挂一个容器——看到这个现象不要按「单容器故障」处理。
   - **依据**：ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: `groupLabels`；ctd: docs/runtime-v2.md :: shim+engine Relationship（明确同一 K8s Pod 的容器由单个 shim 处理）。

2. **升级 kubelet 与升级 containerd 的影响完全相反，不能混为一谈。** 升级 kubelet 会让**所有容器重启**（container spec hash 变了），且 minor 升级前必须 drain；重启或升级 containerd **不会**销毁运行中容器。
   - **变更价值**：这是最容易误判的一对。误判方向有两个——以为升级 containerd 要停业务（导致不敢变更或选错时间窗），或以为升级 kubelet 只是重启进程（导致没 drain 就升级、全部容器无预警重建）。
   - **依据**：doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37（"All containers are restarted after upgrade, because the container spec hash value is changed"）；doc: reference/node/what-happens-on-restart.md @ v1.37；ctd: docs/runtime-v2.md；ctd: core/runtime/v2/shim_load.go :: `LoadExistingShims`。

3. **升级 runc 的风险在「新建容器」，不在「运行中容器」。** runc 只在 shim 创建/启动容器时被调用，已运行的容器进程不依赖它。
   - **变更价值**：升级 runc 的验证重点是**新建 Pod 能否成功**，而不是担心现有业务中断。风险点是版本不兼容或内核不支持某特性会让**所有新建容器失败**——所以要先在测试节点验证。
   - **依据**：ctd: docs/runtime-v2.md :: runtime engine 一节；ctd: docs/RUNC.md；ctd: core/runtime/v2/task_manager.go :: `validateRuntimeFeatures`。

4. **报错文本自带层级前缀，是定位阶段的第一抓手。** containerd → shim → runc 三层的错误会串成 `failed to create containerd task: failed to create shim task: OCI runtime create failed: runc create failed: ...`。
   - **排错价值**：看到 `runc create failed` 就知道问题在 OCI 运行时层，不必再往 kubelet 或 CRI 方向查；看到 `failed to start shim` 就知道 shim 二进制没起来（多为二进制缺失或 PATH 问题）。**读报错时从最内层（最右侧）往回看**，最内层是根因。
   - **依据**：doc: concepts/workloads/pods/user-namespaces.md @ v1.37（真实报错样例）；ctd: core/runtime/v2/task_manager.go :: `failed to start shim` / `failed to create shim task`；ctd: cmd/containerd-shim-runc-v2/process/init.go :: `OCI runtime create failed`；runc: create.go :: `createCommand.Action` 末尾 `fmt.Errorf("runc create failed: %w", err)`（最内层前缀的出处，实际创建逻辑在 runc: utils_linux.go :: `startContainer`）。

5. **shim 层没有独立日志文件。** shim 的 debug 消息自动输出到 containerd 守护进程日志，带 runtime 与 id 字段。
   - **排错价值**：排查 shim 层问题时**不要去找 shim 自己的日志文件**，应去 `journalctl -u containerd` 按容器 id 过滤。这一条能省掉大量无效搜索。
   - **依据**：ctd: docs/runtime-v2.md :: Debugging and Shim Logs 一节。

6. **containerd 保留 `containerd-shim-*` 二进制名前缀是刻意为运维设计的。** runtime 名到二进制名的转换规则：把 `.` 换成 `-`、取最后两段、前面加 `containerd-shim`（`io.containerd.runc.v2` → `containerd-shim-runc-v2`）。
   - **排错价值**：官方文档明确保留该前缀是为了让用户能 `ps aux | grep containerd-shim` 看到运行中的 shim。配置自定义 runtime 时，可用同一规则反推 containerd 会去找哪个二进制——`runtime not installed "containerd-shim-<name>"` 报错里的名字就是它要找的文件。
   - **依据**：ctd: docs/runtime-v2.md :: Invoking Runtimes（"containerd keeps the `containerd-shim-*` prefix so that users can `ps aux | grep containerd-shim` to see running shims"）。

7. **重启 containerd 期间，正在执行的 init container 会重跑一遍。** 官方明确：如果运行时重启时某个 init container 正在执行，它的执行状态可能丢失，该 init container 会重新运行。
   - **变更价值**：对有副作用的初始化脚本（写数据库、迁移 schema、注册服务）这是实际风险点。**重启 containerd 前应确认没有 init container 正在执行**。
   - **依据**：doc: reference/node/what-happens-on-restart.md @ v1.37。

8. **`exec` 探针在容器运行时重启期间必然失败，可能连带触发容器重启。** 运行时重启窗口内 kubelet 无法在容器内执行命令，`exec` 型探针全部失败。
   - **变更价值**：如果 livenessProbe 是 `exec` 型且 timeout / failureThreshold 配得很紧，**重启 containerd 可能连带触发容器重启**——这会让「重启 containerd 不影响运行中容器」的结论在特定配置下失效。变更前应检查节点上是否有 `exec` 型 livenessProbe。
   - **依据**：doc: reference/node/what-happens-on-restart.md @ v1.37。

9. **重启 kubelet 会取消进行中的镜像拉取。** 官方明确 kubelet 重启时进行中的镜像拉取被取消，重试时可能要从头开始（取决于运行时）。
   - **变更价值**：大镜像拉取期间重启 kubelet 会浪费时间与带宽，变更窗口应避开大批 Pod 正在拉镜像的时刻。
   - **依据**：doc: reference/node/what-happens-on-restart.md @ v1.37。

10. **kubelet 重启后容器就绪状态默认保持不变，但历史上不是这样。** v1.37 默认行为是重启后不改动容器 `ready` 值（`ready: true` 的容器保持 ready），这由 KEP-4781 引入；旧行为「重启后一律置 false」曾长期是默认，现由已弃用的 `ChangeContainerStatusOnKubeletRestart` 门控保留。
    - **排错价值**：如果你在旧版本集群上看到「重启 kubelet 后 Pod 全部变 NotReady、流量被摘除」，那是旧行为的正常表现，不是故障。升级到新版本后该现象消失。
    - **依据**：doc: concepts/workloads/pods/pod-lifecycle.md#kubelet-restarts @ v1.37；doc: reference/node/what-happens-on-restart.md @ v1.37。

11. **`Ready=True` 与 `phase=Running` 是两回事。** `Running` 只要求「所有容器已创建，且至少一个在运行或正在启动/重启」；`Ready` 还要求 `ContainersReady=True`（所有容器 ready）且所有 `readinessGates` 为 True。
    - **排错价值**：`Running` 但 `0/1` 时不要查启动链路，要查 probe 与 readinessGates。**没有配置 readinessProbe 的容器默认 ready**——所以容器跑了但 Pod 不 Ready，一定是有容器配了 probe 且失败，或 readinessGate 未满足。
    - **依据**：doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37；doc: concepts/workloads/pods/pod-condition.md#built-in-pod-conditions @ v1.37；src: pkg/kubelet/status/generate.go :: `GeneratePodReadyCondition`:127-169。

12. **PLEG 是轮询机制，API 状态比节点实际有延迟。** kubelet 靠 PLEG 周期性向运行时查询所有容器状态并生成事件唤醒 Sync Loop。
    - **排错价值**：`kubectl get pod` 看到的状态比节点上慢是正常的。判断「容器是否真的起来了」要看节点侧（`crictl ps`、`docker ps`、进程列表），不要只信 API 状态。PLEG relist 变慢时这个延迟会明显放大。
    - **依据**：doc: reference/node/kubelet-sync-loop.md @ v1.37。

13. **无 init container 的 Pod，`Initialized` 在沙箱创建之前就是 `True`。** 官方明确：没有 init containers 时，kubelet 在沙箱创建与网络配置**开始之前**就把 `Initialized` 置为 `True`。
    - **排错价值**：看到 `Initialized=True` **不能推断沙箱已就绪**。判断启动前置是否完成要看 `PodReadyToStartContainers`（它才覆盖沙箱、网络、卷挂载、DRA 四项）。
    - **依据**：doc: concepts/workloads/pods/pod-condition.md#pod-ready-to-start-containers @ v1.37。

14. **`PodReadyToStartContainers` 的 API 可见时间可能晚于镜像拉取开始。** kubelet 在沙箱就绪后通过 `OnPodSandboxReady` 回调**异步**写状态，而镜像拉取与容器创建发生在这个 condition 置 True 之后。
    - **排错价值**：不要因为看不到 `PodReadyToStartContainers=True` 就断定卡在沙箱阶段——它可能只是还没写回。判断卡点要看节点侧沙箱是否真的存在（`crictl pods`）。
    - **依据**：src: pkg/kubelet/kubelet.go :: `OnPodSandboxReady`:3626-3659；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37。

## 审查记录

2026-12-08 交叉审查，审查者实际打开被引用文件核对，不只检查格式。

**逐条核实的关键引用**（全部命中原文）：

| 论断 | 被引用位置 | 核实结果 |
| --- | --- | --- |
| containerd 不直接启动容器 | ctd: docs/runtime-v2.md:5 | 原文「containerd, the daemon, does not directly launch containers. Instead, it acts as a higher-level manager」 |
| 同一 Pod 的容器由单个 shim 处理 | ctd: docs/runtime-v2.md:94-98 | 原文「containers launched by Kubernetes, that are part of the same Kubernetes pod, are handled by a single shim, grouping on the `io.kubernetes.cri.sandbox-id` label set by the CRI plugin」 |
| 保留 `containerd-shim-*` 前缀是为了 `ps aux \| grep` | ctd: docs/runtime-v2.md:141 | 原文「containerd keeps the `containerd-shim-*` prefix so that users can `ps aux \| grep containerd-shim` to see running shims」 |
| 2.3+ 用 `BootstrapParams` / `BootstrapResult` | ctd: docs/runtime-v2.md:200-208 | 原文「The shim MUST read a `BootstrapParams` message from stdin and write a `BootstrapResult` message to stdout」 |
| shim 无独立日志文件 | ctd: docs/runtime-v2.md:568 | `Debugging and Shim Logs` 一节存在 |
| shim 是 sub-reaper | ctd: docs/runtime-v2.md:583-584 | 原文「The shim process takes responsibility as a sub-reaper to cleanup exited containers or setns(2) processes」 |
| 重连存活 shim 不需要 shim 二进制 | ctd: core/runtime/v2/shim_load.go:293-295 | `resolveLoadRuntime` 注释「Reconnecting to a live shim does not need its binary, only cleaning up a dead one does」 |
| `failed to start shim` / `failed to create shim task` 错误包装 | ctd: core/runtime/v2/task_manager.go:194、249 | 两处 `fmt.Errorf` 包装均存在 |
| 创建 task 前校验 runtime features | ctd: core/runtime/v2/task_manager.go:390 | `validateRuntimeFeatures` 存在 |
| 分组 label 列表与顺序 | ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go:67-69、206 | `groupLabels` 定义为两项，`Start` 内按 `groupLabels` 遍历 |
| runc 版本要求 | ctd: docs/RUNC.md:12-14 | 原文「We recommend using a version of runc that's equal to or higher than the version of runc described in `script/setup/runc-version`」 |
| 三层报错前缀 | doc: concepts/workloads/pods/user-namespaces.md:309 | 原文完整报错串存在 |
| kubelet 重启 / 运行时重启 / 节点 reboot 的影响 | doc: reference/node/what-happens-on-restart.md | 三个章节均存在，本稿引用的每条后果都能在该文件中找到对应原文 |
| `kubelet-restarts` 锚点 | doc: concepts/workloads/pods/pod-lifecycle.md:865 | 标题 `## Pod behavior during kubelet restarts {#kubelet-restarts}` 存在 |

**本轮修正**：

1. 删除文件末尾上一轮残留的「样例：进程级重写」章节（原 384-436 行，含重复的步骤 12a/12b/12c 与样例衍生结论）。
2. 修正步骤重编号后的交叉引用：进程视角速查的「见步骤 12a」改为 12b；步骤 12c 的「见步骤 12d 的分组说明」改为 12b。
3. 分组规则原本只在「衍生结论」第 1 条，步骤 12b 的失败表现里仅提了一句「复用已有 shim（分组场景）」。已在 12b 补 `分组规则` 字段——它描述的是进程边界本身，属步骤内容；排错推论仍在衍生结论。
4. `DECISIONS.md` 第 2.2 节的示例（shim 拉起 12a、runc 调用 12c、引用写法「同步骤 12a」）同步改为 12b / 12d。
5. `README.md` 的「日志定位与变更影响」原写「每步必写」，与 `DECISIONS.md` 第 2.2 节「变更影响只在关键步骤写、其余引用」冲突。已改为「日志定位每步必写；变更影响只在关键步骤写」，并补上「关键」的判定标准与引用写法示例。

**结构性结论**（不属内容错误，留给用户判断）：

- 本稿 `nodeIds` 仍含 `kube-controller-manager`，但直接提交裸 Pod 的启动链路不经过它。这是 `src/content/workflows/start-pod.ts` 的数据问题，按纪律梳理阶段不改 `src/`，待审阅通过后一并处理。
- 「与现有内容的差异」7 条（3 条严重程度为高）同样待审阅通过后才写入代码。

