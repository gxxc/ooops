# kubectl 提交 Pod 到容器启动

## 场景边界

本场景从 `kubectl apply` 向 API Server 提交 Pod 清单开始，覆盖 API Server 接受对象、kube-scheduler 完成绑定、kubelet 调谐本节点 Pod、容器运行时经 CRI 创建沙箱和容器、kubelet 回写状态，到普通容器启动并可被 readinessProbe 判定为就绪为止。调度算法内部的 Filter/Score 插件链不在本场景范围，属于 `scheduler-filter-score` 场景；Pod 删除、终止、重启策略展开和 Service 流量转发也不在范围内。

## 参与组件

| 组件 | 角色 | 官方文档依据 | 源码依据 |
| --- | --- | --- | --- |
| `kubectl` | 序列化 Pod 清单并向 API Server 发起创建或更新请求 | doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37 | src: 待补（kubectl/client-go 源码不在当前稀疏检出） |
| `kube-apiserver` | 认证、授权、准入、持久化 Pod；向 scheduler 和 kubelet 提供 watch 数据 | doc: concepts/security/controlling-access.md @ v1.37；doc: reference/access-authn-authz/admission-controllers.md @ v1.37 | src: 待补（API Server 源码不在当前稀疏检出） |
| `etcd` | 持久保存 Pod 对象及绑定后的 `spec.nodeName` | doc: concepts/overview/components.md @ v1.37 | src: 待补（etcd 与 API Server storage 源码不在当前稀疏检出） |
| `kube-scheduler` | 从调度队列取出未绑定 Pod，完成调度周期和绑定周期 | doc: concepts/scheduling-eviction/kube-scheduler.md @ v1.37 | src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67；`scheduleOnePod`:93；`bindingCycle`:399；`bind`:1100；src: pkg/scheduler/framework/interface.go :: `RunBindPlugins`:291-296 |
| `kubelet` | watch 本节点 Pod，执行准入、卷挂载、状态和就绪判定，并调用 CRI | doc: reference/node/kubelet-sync-loop.md @ v1.37；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37 | src: pkg/kubelet/config/apiserver.go :: `NewSourceApiserver`:36-66；src: pkg/kubelet/kubelet.go :: `syncLoopIteration`:2746；`HandlePodAdditions`:2883；`SyncPod`:2053 |
| `container-runtime` | 实现 CRI 服务，创建并启动沙箱和容器，拉取镜像 | doc: concepts/containers/cri.md#api @ v1.37 | src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `SyncPod`:1583；src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox`:42；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200 |
| `cni` | 由容器运行时在创建沙箱网络时调用，为 Pod 配置网络 | doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37 | src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox` 调用 CRI `RunPodSandbox`:42-79；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`:28-30 |
| `pod` | 保存期望状态、绑定节点和回写的 `status` | doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37 | src: pkg/kubelet/kubelet_pods.go :: `generateAPIPodStatus`:1910；`getPhase`:1672 |

## 步骤

### 步骤 1：kubectl 提交 Pod 清单

- **执行者**：`kubectl`
- **入口**：`kubectl apply -f <manifest>`
- **动作**：kubectl 读取 YAML/JSON，生成 Pod 对象并向 API Server 的 Pod 资源发起 REST 创建或更新请求。请求先经过 API Server 的认证、授权和准入链，再进入持久化。kubectl 客户端内部的资源发现、序列化和 PATCH 实现待补。
- **写入/观察的状态**：API Server 接受后存在 Pod 对象；新建且未绑定时 `spec.nodeName` 为空。
- **依据**：doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37；doc: concepts/security/controlling-access.md @ v1.37；doc: reference/access-authn-authz/admission-controllers.md @ v1.37；src: 待补
- **失败表现**：kubectl 返回连接错误、`401 Unauthorized`、`403 Forbidden`、准入拒绝或请求校验错误；集群中不会出现可调度的新 Pod。

### 步骤 2：API Server 持久化 Pod

- **执行者**：`kube-apiserver`
- **入口**：Pod 资源的 REST create/update 请求
- **动作**：API Server 完成认证、授权和准入后，将 Pod 对象写入 etcd。对象中的 `spec.nodeName` 在绑定前为空，后续由调度器的 Binding 流程写入。API Server 内部的具体 storage、admission 和 watch 广播函数待补。
- **写入/观察的状态**：Pod 对象获得 `metadata.uid`、`metadata.resourceVersion`；`spec.nodeName` 为空，等待调度。
- **依据**：doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37；doc: concepts/overview/components.md @ v1.37；src: 待补
- **失败表现**：etcd 不可写、存储错误或准入失败时请求返回错误，Pod 未持久化；已存在对象不会进入调度队列。

### 步骤 3：kube-scheduler 取出 Pod 并完成绑定

- **执行者**：`kube-scheduler`
- **入口**：`Scheduler.ScheduleOne`
- **动作**：`ScheduleOne` 从调度队列取出实体并调用 `scheduleOnePod`。`scheduleOnePod` 获取 Pod 对应的调度框架、跳过无需调度的 Pod，创建 `CycleState` 后同步执行 `schedulingCycle`；成功后在独立 goroutine 中执行 `bindingCycle`。`bindingCycle` 依次执行 Permit、PreBind 和 Bind，最终由 `bind` 调用 `RunBindPlugins`，Bind 插件把选中的节点写入 Pod 绑定。Filter/Score 插件链内部不在本步骤展开。
- **写入/观察的状态**：绑定成功后 Pod 的 `spec.nodeName` 指向目标节点；绑定失败时 Pod 保持未绑定并进入失败处理或重试路径。
- **依据**：src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67；`scheduleOnePod`:93-142；`bindingCycle`:399-479；`bind`:1100-1110；src: pkg/scheduler/framework/interface.go :: `RunBindPlugins`:291-296；doc: concepts/workloads/pods/_index.md#pod-subresources @ v1.37；doc: concepts/scheduling-eviction/kube-scheduler.md @ v1.37
- **失败表现**：调度周期失败时由 `FailureHandler` 处理，常见表现为 Pod 保持 `Pending` 并出现 `FailedScheduling`；绑定周期失败时不会完成 `spec.nodeName` 写入，Pod 等待重试。默认 Bind 插件的源码与绑定 subresource 的具体客户端调用待补。

### 步骤 4：kubelet watch 本节点 Pod

- **执行者**：`kubelet`
- **入口**：`NewSourceApiserver`
- **动作**：kubelet 以 `spec.nodeName=<当前节点>` 作为 field selector，对 Pod 资源建立 list/watch；Reflector 只有在节点与 API Server 完成同步后才启动。watch 到的变化经配置源转换成 Pod 更新事件。
- **写入/观察的状态**：kubelet 本地配置源和 Pod manager 获得已绑定到本节点的 Pod；不会看到绑定到其他节点的 Pod。
- **依据**：src: pkg/kubelet/config/apiserver.go :: `NewSourceApiserver`:36-66；doc: reference/node/kubelet-sync-loop.md @ v1.37
- **失败表现**：节点同步未完成时不会开始 watch；API 连接或 watch 失败时 kubelet 收不到新 Pod，Pod 在 API 中仍显示已绑定但节点侧不产生容器。

### 步骤 5：SyncLoop 处理 ADD 并执行 kubelet 本地准入

- **执行者**：`kubelet`
- **入口**：`Kubelet.syncLoopIteration` → `Kubelet.HandlePodAdditions`
- **动作**：`syncLoopIteration` 收到 `ADD` 后调用 `HandlePodAdditions`。后者按创建时间排序，把 Pod 加入 Pod manager，并在 Pod 未被请求终止且不处于终态时调用 `allocationManager.AddPod` 做本地资源准入。准入失败调用 `rejectPod`，不启动 Pod；准入通过则调用 `podWorkers.UpdatePod`，更新类型为 `SyncPodCreate`。
- **写入/观察的状态**：准入失败时状态管理器缓存 `phase=Failed`、拒绝原因和 `Pod was rejected: ...` 消息；成功时 Pod 进入该 Pod 的 worker 队列。
- **依据**：src: pkg/kubelet/kubelet.go :: `syncLoopIteration`:2746；`HandlePodAdditions`:2883-2959；`rejectPod`:2640-2648
- **失败表现**：资源、卷数量或其他节点侧准入条件不满足时，Pod 事件显示拒绝原因，Pod 状态变为 `Failed`，不会创建沙箱。

### 步骤 6：Pod worker 取得运行时状态并调用 Kubelet.SyncPod

- **执行者**：`kubelet`
- **入口**：`podWorkers.podWorkerLoop`
- **动作**：每个 Pod 的 worker 从更新通道取出任务，等待 PLEG 缓存提供不早于上次同步时间的 `PodStatus`，然后按工作类型调用 `SyncPod`。同步返回后执行 `postSync`，成功产生动作时请求重新列取该 Pod；错误由 worker 记录并进入后续重试。
- **写入/观察的状态**：本次同步读取运行时缓存中的沙箱和容器状态；失败时产生 `FailedSync` 事件。
- **依据**：src: pkg/kubelet/pod_workers.go :: `podWorkerLoop`:1245-1320；src: pkg/kubelet/kubelet.go :: `SyncPod`:2053
- **失败表现**：运行时状态无法取得时记录 `FailedSync`，Pod 状态可能保持上次结果；worker 不会伪造容器已启动。

### 步骤 7：Kubelet.SyncPod 生成初始状态并完成节点侧前置准备

- **执行者**：`kubelet`
- **入口**：`Kubelet.SyncPod`
- **动作**：先生成 API Pod status 并调用 `statusManager.SetPodStatus` 写入缓存；若运行时网络未就绪且不是 hostNetwork Pod，则发出 `NetworkNotReady` 并返回。随后注册 Secret/ConfigMap、创建或更新 Pod cgroup、创建 Pod 数据目录、等待卷 attach/mount 完成、读取 imagePullSecrets、向 probe manager 注册 Pod，最后调用容器运行时的 `SyncPod`。`makePodDataDirs` 创建 Pod、卷和插件目录；`WaitForAttachAndMount` 轮询直到期望卷全部挂载或卷管理器报告错误。
- **写入/观察的状态**：初始容器状态默认为 `Waiting/ContainerCreating`，有 init containers 时为 `Waiting/PodInitializing`；卷失败产生 `FailedMount`，cgroup 失败产生 `FailedCreatePodContainer`，目录失败产生 `Failed`；网络未就绪产生 `NetworkNotReady`。
- **依据**：src: pkg/kubelet/kubelet.go :: `SyncPod`:2053-2328；src: pkg/kubelet/kubelet_pods.go :: `makePodDataDirs`:1077-1089；`convertToAPIContainerStatuses` 默认等待状态:2529-2543；src: pkg/kubelet/volumemanager/volume_manager.go :: `WaitForAttachAndMount`:422-447；src: pkg/kubelet/status/status_manager.go :: `SetPodStatus`:485-509；doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37
- **失败表现**：非 hostNetwork Pod 在 CNI 未就绪时返回 `NetworkNotReady`；卷未挂载时返回并重试；Pod 数据目录或 cgroup 创建失败时记录对应事件，运行时 `SyncPod` 不会被调用。

### 步骤 8：运行时计算动作并创建 Pod 沙箱

- **执行者**：`container-runtime`
- **入口**：`kubeGenericRuntimeManager.SyncPod` → `computePodActions` → `createPodSandbox`
- **动作**：`SyncPod` 调用 `computePodActions`，由 `PodSandboxChanged` 判断是否需要新建沙箱；需要重建时先终止旧 Pod/容器。随后准备 Dynamic Resource Allocation 资源，生成沙箱配置和日志目录，解析 RuntimeClass handler，并调用 CRI `RunPodSandbox`。成功后调用 CRI `PodSandboxStatus`，从返回的 sandbox network 信息确定 Pod IP；非 hostNetwork Pod 使用该 IP，之后调用 `OnPodSandboxReady`。
- **写入/观察的状态**：创建沙箱并取得 Pod IP；沙箱创建失败记录 `FailedCreatePodSandBox`，状态查询失败记录 `FailedPodSandBoxStatus`，沙箱变化记录 `SandboxChanged`。
- **依据**：src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `SyncPod`:1583-1790；`computePodActions`:1279-1420；src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox`:42-79；`determinePodSandboxIPs`:289-319；src: pkg/kubelet/kuberuntime/util/util.go :: `PodSandboxChanged`:31-69；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`:28-30；`PodSandboxStatus`:48
- **失败表现**：沙箱未存在、多个沙箱 ready、沙箱非 ready、网络命名空间模式变化或非 hostNetwork 沙箱没有 IP 时都会判定需要新沙箱；CRI 返回错误时事件为 `FailedCreatePodSandBox`，Pod 通常保持 `Pending`，容器状态显示 `ContainerCreating` 或 `PodInitializing`。

### 步骤 9：容器运行时经 CNI 配置沙箱网络

- **执行者**：`container-runtime` 与 `cni`
- **入口**：CRI `RunPodSandbox`
- **动作**：kubelet 只通过 CRI 调用 `RunPodSandbox`；CRI 规范要求运行时在返回成功前确保 sandbox 处于 ready 状态。Kubernetes 文档说明容器运行时负责加载 CNI 插件并在沙箱创建期间配置 Pod 网络，kubelet 自 1.24 起不再管理 CNI。运行时内部具体如何调用 CNI `ADD`、创建 veth 和路由待补。
- **写入/观察的状态**：沙箱进入 ready，`PodSandboxStatus` 返回网络命名空间和 Pod IP；后续 `PodReadyToStartContainers` 的前置网络条件满足。
- **依据**：src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`:28-30；src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox`:42-79；src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `PodSandboxStatus` 与 IP 判定:1757-1779；doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37；doc: concepts/containers/cri.md#api @ v1.37
- **失败表现**：CNI 配置失败会使 `RunPodSandbox` 返回错误，kubelet 记录 `FailedCreatePodSandBox`；Pod 没有可用 IP，不能进入容器启动阶段。

### 步骤 10：置位 PodReadyToStartContainers

- **执行者**：`kubelet`
- **入口**：`Kubelet.OnPodSandboxReady`
- **动作**：运行时在沙箱创建、网络/IP 获取完成，且卷已在 kubelet 层挂载、DRA 资源已准备后调用 `OnPodSandboxReady`。回调启动 goroutine，复制当前状态，替换或追加 `PodReadyToStartContainers=True`，再调用 `statusManager.SetPodStatus`。因此 condition 的实际 API 可见时间可能晚于后续镜像拉取开始；condition 生成函数也会在无需新沙箱时判为 True。
- **写入/观察的状态**：`status.conditions` 中 `PodReadyToStartContainers=True`；沙箱尚未就绪时为 False，原因来自 `PodSandboxChanged`。该 condition 只覆盖沙箱、网络、卷挂载和 DRA 等启动前置条件，不代表镜像已拉取或容器已启动。
- **依据**：src: pkg/kubelet/kubelet.go :: `OnPodSandboxReady`:3626-3659；src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: 调用回调:1781-1789；src: pkg/kubelet/status/generate.go :: `GeneratePodReadyToStartContainersCondition`:271-291；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37；doc: concepts/workloads/pods/pod-condition.md#pod-ready-to-start-containers @ v1.37
- **失败表现**：沙箱创建失败或网络未配置时 condition 保持 False，reason 为 `PodSandboxNotReady`；回调内部状态写入失败不会中止容器创建流程，但 API 中的 condition 可能延迟或缺失。

### 步骤 11：启动 init containers

- **执行者**：`container-runtime`
- **入口**：`kubeGenericRuntimeManager.SyncPod` 的 init-container 循环 → `startContainer`
- **动作**：`computePodActions` 在需要新沙箱且存在 init containers 时把第一个 init container 放入待启动列表。`SyncPod` 对每个待启动 init container 调用 `startContainer`：先通过 image manager 的 `EnsureImageExists` 检查或拉取镜像，再生成容器配置，调用 CRI `CreateContainer` 和 `StartContainer`，最后执行 `PostStart` hook。普通 init container 启动失败会中止后续初始化；可重启 init container 失败则继续处理。
- **写入/观察的状态**：init container 从等待进入创建和运行；全部普通 init containers 完成后 `Initialized` 可置为 True；未完成时 Pod phase 保持 `Pending`，容器状态常显示 `PodInitializing`。
- **依据**：src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `SyncPod`:1917-1937；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200-340；src: pkg/kubelet/images/image_manager.go :: `EnsureImageExists`:170；src: pkg/kubelet/kuberuntime/kuberuntime_image.go :: `PullImage`:33-71；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `PullImage`:251；`CreateContainer`:65-66；`StartContainer`:67-68；src: pkg/kubelet/status/generate.go :: `GeneratePodInitializedCondition`:181-268
- **失败表现**：镜像不存在、镜像拉取失败、容器配置错误、CRI 创建或启动失败、PostStart hook 失败分别产生 `Failed`、`FailedToCreateContainer`、`FailedToStartContainer`、`FailedPostStartHook` 等事件；非可重启 init container 失败后普通容器不会启动。

### 步骤 12：拉取镜像并启动普通容器

- **执行者**：`container-runtime`
- **入口**：`kubeGenericRuntimeManager.SyncPod` 的普通容器循环 → `startContainer`
- **动作**：`computePodActions` 对不存在、未运行且按策略应重启的普通容器加入 `ContainersToStart`。`startContainer` 先调用 `imagePuller.EnsureImageExists`，需要时经 CRI `PullImage` 拉取镜像；随后生成容器配置，调用 CRI `CreateContainer`、`StartContainer`，并执行 `PostStart` hook。所有普通容器按 `ContainersToStart` 顺序启动。
- **写入/观察的状态**：容器状态从 `Waiting/ContainerCreating` 转为 `Running` 或失败状态；至少一个普通容器运行且所有普通容器状态已知、没有等待中的普通容器时，`getPhase` 返回 `Running`。所有容器均已停止但 `restartPolicy=Always` 时，源码同样返回 `Running`，表示正在重启。
- **依据**：src: pkg/kubelet/kuberuntime/kuberuntime_manager.go :: `SyncPod`:1954-1962；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200-340；src: pkg/kubelet/images/image_manager.go :: `EnsureImageExists`:170；src: pkg/kubelet/kuberuntime/kuberuntime_image.go :: `PullImage`:33-71；src: pkg/kubelet/kubelet_pods.go :: `getPhase`:1831-1876；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `PullImage`:251；`CreateContainer`:65-66；`StartContainer`:67-68；doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37
- **失败表现**：镜像拉取失败时容器停于 `Waiting`，常见原因为 `ErrImagePull` 或 `ImagePullBackOff`；创建或启动失败记录 `Failed` 事件；PostStart hook 失败会终止该容器并记录 `FailedPostStartHook`。Pod 在这些情况下通常保持 `Pending`，而不是 `Running`。

### 步骤 13：PLEG 刷新状态、回写 API 并判定就绪

- **执行者**：`kubelet`
- **入口**：`GenericPLEG.Relist` → `syncLoopIteration` 的 PLEG 分支 → `HandlePodSyncs` → `statusManager.syncBatch` → `syncPod`
- **动作**：PLEG 周期调用运行时 `GetPods`，比较前后 Pod/容器记录并生成生命周期事件；SyncLoop 对值得同步的事件调用 `HandlePodSyncs`，把 Pod 交给对应 worker。状态管理器把缓存状态生成补丁，通过 `PatchPodStatus` 写入 Pod 的 status subresource。生成状态时，`ContainersReady` 要求所有普通容器和可重启 init container 均已 ready；`Ready` 还要求所有 `readinessGates` condition 为 True。probe manager 为每个配置了 readinessProbe 的容器创建 worker；没有 readinessProbe 的容器默认 ready，有 probe 时只有 probe 成功才 ready。readinessProbe 失败不会重启容器，只会把容器和 Pod 标记为未就绪，并从 Service EndpointSlice 摘除。
- **写入/观察的状态**：`status.containerStatuses`、`status.initContainerStatuses`、`status.conditions` 和 `status.phase` 被回写；`Ready` 是最终就绪信号，不等同于 Pod phase 为 `Running`。
- **依据**：src: pkg/kubelet/pleg/generic.go :: `Relist`:289-326；`reconcilePodRecord`:332；src: pkg/kubelet/kubelet.go :: PLEG 分支:2798-2810；`HandlePodSyncs`:3269-3292；src: pkg/kubelet/status/status_manager.go :: `SetPodStatus`:485-509；`syncBatch`:1168-1241；`syncPod`:1244-1300；src: pkg/kubelet/status/generate.go :: `GenerateContainersReadyCondition`:51-122；`GeneratePodReadyCondition`:127-169；src: pkg/kubelet/prober/prober_manager.go :: `AddPod`:185-228；`UpdatePodStatus`:344-387；doc: concepts/workloads/pods/probes.md#readiness-probe @ v1.37；doc: concepts/workloads/pods/pod-lifecycle.md#pod-readiness-gate @ v1.37；doc: reference/node/kubelet-sync-loop.md @ v1.37
- **失败表现**：PLEG 或 CRI 状态查询失败时状态可能延迟；状态补丁失败会记录错误并在后续同步重试；readinessProbe 失败时 Pod 仍可能处于 `Running`，但 `Ready=False` 且不会接收匹配 Service 的流量。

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
3. **CNI `ADD` 级实现待补。** 当前只确认 kubelet 调用 CRI `RunPodSandbox`，以及官方说明容器运行时负责加载和调用 CNI；containerd/CRI-O 如何执行 CNI `ADD`、创建 veth、配置 IPAM 和路由不在当前事实源。依据：src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `RunPodSandbox`:28-30；doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md#installation @ v1.37。
4. **`runc` 与 OCI 运行时层超出当前事实源。** `RunPodSandbox`、`CreateContainer`、`StartContainer` 之后的 containerd 内部执行、OCI bundle 生成、runc 创建进程和 namespace 配置均未覆盖。依据：src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: `createPodSandbox`:42-79；src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: `startContainer`:200-340。
5. **状态补丁实现待补。** 已确认 `statusManager.syncPod` 调用 `statusutil.PatchPodStatus`，但该工具函数和 API Server patch 处理源码不在当前稀疏检出，无法继续追到 HTTP PATCH 的字段级处理。依据：src: pkg/kubelet/status/status_manager.go :: `syncPod`:1244-1300。
6. **镜像拉取内部实现待补。** 已确认 image manager 的 `EnsureImageExists` 和 CRI `PullImage` 边界，但 registry 鉴权、镜像层下载、解压和本地存储由运行时实现，当前事实源未覆盖。依据：src: pkg/kubelet/images/image_manager.go :: `EnsureImageExists`:170；src: pkg/kubelet/kuberuntime/kuberuntime_image.go :: `PullImage`:33-71；src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api.proto :: `PullImage`:251。
7. **`Pod phase=Unknown` 的置位路径待补。** 官方 phase 表列出 `Unknown`，但当前检出的 kubelet `getPhase` 只覆盖 Pending/Running/Succeeded/Failed；`Unknown` 的具体置位者和控制面路径未在事实源中确认，不能用记忆补全。依据：doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37；src: pkg/kubelet/kubelet_pods.go :: `getPhase`:1672-1893。
8. **probe 的具体执行机制未展开。** 已确认 probe manager 创建 worker、readiness 结果驱动状态，但没有展开 HTTP/TCP/gRPC/exec 探测器的执行实现；本场景只描述就绪判定边界。依据：src: pkg/kubelet/prober/prober_manager.go :: `AddPod`:185-228；doc: concepts/workloads/pods/probes.md#readiness-probe @ v1.37。
9. **`PodReadyToStartContainers` 的版本差异已确认但未展开。** v1.35、v1.36 将其描述为 beta，v1.37 文档标为 stable；本稿以 v1.37 为准，旧版本 feature gate 的具体默认值和迁移行为未逐一核对。依据：doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.35；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.36；doc: concepts/workloads/pods/pod-lifecycle.md#pod-ready-to-start-containers @ v1.37。
10. **本稿没有展开 `kube-controller-manager`。** 对直接提交的裸 Pod，启动链路从 scheduler 绑定后直接进入 kubelet；只有由 Deployment/ReplicaSet 等控制器创建 Pod 时，controller-manager 才位于相邻的上游链路。依据：src: pkg/scheduler/schedule_one.go :: `ScheduleOne`:67；src: pkg/kubelet/kubelet.go :: `HandlePodAdditions`:2883。
