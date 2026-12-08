# CKA 场景事实源证据索引

事实源与引用前缀：`doc:` = Kubernetes 官方文档（v1.37，除非另注）；`src:` = Kubernetes 源码（v1.37.0，稀疏检出 `pkg/kubelet`、`pkg/scheduler`、`staging/src/k8s.io/cri-api`）；`ctd:` = containerd v2.4.3（稀疏检出 `core/runtime`、`core/sandbox`、`plugins/cri`、`cmd/containerd-shim-runc-v2`、`docs`）；`runc:` = runc v1.6.0（稀疏检出 `docs`、`libcontainer` + 顶层 Go 文件）。

索引只列实际在文件中命中过的路径与符号；未命中的一律进末尾 `## 未确认`，不补写记忆内容。

## 全局可复用结论（直接引用，不重新论证）

| 结论 | 引用 |
| --- | --- |
| 重启/升级 containerd 不销毁运行中容器：containerd 是协调者；shim 持有容器并独立于 containerd；重启经 `LoadExistingShims` 重连存活 shim | `ctd: docs/runtime-v2.md`、`ctd: core/runtime/v2/shim_load.go :: LoadExistingShims`、`ctd: core/runtime/v2/task_manager.go`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 重连存活 shim 不需要 shim 二进制，只有清理死 shim 才需要 | `ctd: core/runtime/v2/shim_load.go :: resolveLoadRuntime` |
| shim 按 Pod 分组不是按容器：label `io.containerd.runc.v2.group`、`io.kubernetes.cri.sandbox-id`（顺序有关） | `ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: groupLabels`；`ctd: docs/runtime-v2.md` |
| 升级 kubelet 会让所有容器重启（container spec hash 改变），minor 升级前必须 drain | `doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37` |
| 升级 runc 的风险在新建容器：`validateRuntimeFeatures` 在创建 task 时校验 runc 版本支持特性；版本要求见 RUNC.md | `ctd: core/runtime/v2/task_manager.go :: validateRuntimeFeatures`；`ctd: docs/RUNC.md`；`ctd: docs/runtime-v2.md` |
| 报错文本从外到内嵌套，从最右边最内层读 | `doc: concepts/workloads/pods/user-namespaces.md @ v1.37`；`ctd: core/runtime/v2/task_manager.go`；`ctd: cmd/containerd-shim-runc-v2/process/init.go :: Init.Create`；`runc: create.go :: startContainer` |
| shim 无独立日志文件，debug 消息进 containerd 守护进程日志并带 runtime/id 字段 | `ctd: docs/runtime-v2.md :: Debugging and Shim Logs` |
| 重启 kubelet：运行中容器继续运行；镜像拉取取消、GC/驱逐暂停、Pod 重跑准入、ready 状态默认保持 | `doc: reference/node/what-happens-on-restart.md @ v1.37 :: Impact of a kubelet restart` |
| 重启 containerd：`exec` 探针失败（可连带触发容器重启）、init container 可能重跑、极低概率留下不一致镜像层或半初始化 CNI 沙箱 | `doc: reference/node/what-happens-on-restart.md @ v1.37 :: Impact of a container runtime restart` |

## 场景 start-pod（已有，本轮证据补充）

**关键接口/进程/控制链**

- kubelet 调 CRI：`RunPodSandbox` / `CreateContainer` / `StartContainer` 接口契约在 `src: staging/src/k8s.io/cri-api/pkg/apis/services.go :: RuntimeService`；kubelet 侧调用点在 `src: pkg/kubelet/kuberuntime/kuberuntime_sandbox.go :: createPodSandbox`、`src: pkg/kubelet/kuberuntime/kuberuntime_container.go :: startContainer`。
- containerd 不直接启动容器：先铺 rootfs 与配置、再调用 shim 暴露 socket 并监听 ttRPC、shim 再 `fork`/`exec` 调 runc（`ctd: docs/runtime-v2.md`）。
- shim 执行体：`containerd-shim-runc-v2` 由 containerd 执行，启动 ttRPC listener；runc 引擎由 shim 调用（`ctd: docs/runtime-v2.md :: Invoking Runtimes`、`ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: newCommand`）。
- shim 调 runc 创建：`p.runtime.Create(...)` 失败包装为 `OCI runtime create failed`（`ctd: cmd/containerd-shim-runc-v2/process/init.go :: Init.Create`）；runc 侧 `runc create failed` 文本来自 `runc: create.go :: startContainer`。
- runc 真正进容器：`libcontainer` 的 `linuxStandardInit.Init()` 与 `initProcess.start()`（`runc: libcontainer/standard_init_linux.go`、`runc: libcontainer/process_linux.go`）。
- 分组：`ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: groupLabels`；官方说明见 `ctd: docs/runtime-v2.md`（K8s 按 `io.kubernetes.cri.sandbox-id` 分组）。

**日志定位入口依据**

- kubelet：`journalctl -u kubelet` 与 Pod Events 是官方通用诊断入口（`doc: concepts/workloads/pods/pod-lifecycle.md @ v1.37` 的 kubelet 重启段讨论容器状态与事件）。
- containerd 与 shim：`journalctl -u containerd`；shim debug 消息自动进 containerd 守护进程日志（`ctd: docs/runtime-v2.md :: Debugging and Shim Logs`）。
- CRI 侧状态：`crictl ps` / `crictl inspectp` / `crictl inspect` 属于 CRI 客户端的标准用法，但**当前四个事实源中未找到明确文档条目**，归 `## 未确认`。

**变更类型与影响**

- 重启/升级 containerd：不销毁运行中容器；`exec` 探针短暂失败、init container 可能重跑（`doc: reference/node/what-happens-on-restart.md @ v1.37`；`ctd: core/runtime/v2/shim_load.go :: resolveLoadRuntime`）。
- 重启 kubelet：运行中容器继续运行；镜像拉取取消、GC/驱逐暂停、Pod 重跑准入（同上）。
- 升级 kubelet：所有容器重启，minor 升级前 drain（`doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37`）。
- 升级 runc：风险在新建容器，不在运行中容器（`ctd: core/runtime/v2/task_manager.go :: validateRuntimeFeatures`；`ctd: docs/RUNC.md`）。
- 节点 reboot：所有容器先停止，需 cordon + drain（`doc: reference/node/what-happens-on-restart.md @ v1.37 :: Impact of a node reboot`）。

## 场景 deployment-rollout（已有，本轮证据补充）

**关键接口/进程/控制链**

- Deployment 自动滚动更新与 ReplicaSet 关系：`doc: concepts/workloads/controllers/deployment.md @ v1.37 :: Automated rollouts and rollbacks`。
- 滚动更新期间 surge 会临时超出目标副本数：指南 q14 的「先缩 0 再改模板」即为此；事实源中命中 `doc: concepts/workloads/controllers/deployment.md @ v1.37`，但「surge 临时占用更多 requests」这一资源后果**未在官方文档中直接命中**，归 `## 未确认`。
- ConfigMap 注入的两条路径：`doc: concepts/configuration/configmap.md @ v1.37`（mounted ConfigMaps 自动更新；`subPath` 挂载不接收更新，命中 L208）。
- immutable 不可改回：`doc: concepts/configuration/configmap.md @ v1.37`（immutable 字段段，命中 L59）。
- Pod 有效 requests 的 init/sidecar 规则：`doc: concepts/resource-management/effective-pod-requests-limits.md @ v1.37`（sidecar 在初始化后继续运行，命中 L22）。
- `kubectl rollout restart` 通过 Pod 模板注解触发新 ReplicaSet：指南 q12 控制链描述；当前事实源中未命中该命令的官方说明条目，归 `## 未确认`。

**日志定位入口依据**

- `kubectl describe pod` 的 Events 是 kubelet 上报的状态来源：`doc: concepts/workloads/pods/pod-lifecycle.md @ v1.37`。
- `kubectl rollout status` / `kubectl get rs` 为指南 q3/q12 的验收入口；事实源未命中对应官方命令条目，归 `## 未确认`。

**变更类型与影响**

- 改 Pod 模板（sidecar/volumeMounts、requests、`priorityClassName`、ConfigMap 引用）：触发滚动更新，旧 Pod 被新 Pod 替换；证据同上 `doc: concepts/workloads/controllers/deployment.md @ v1.37`。
- 改 ConfigMap 本身：volume 投影最终更新（有延迟），`subPath` 不更新，进程不会自动重读（`doc: concepts/configuration/configmap.md @ v1.37`）。
- 设 immutable：API 拒绝后续修改，只能删除重建或换名（同上）。
- 重启 kubelet 对已运行容器：继续运行、ready 默认保持（`doc: reference/node/what-happens-on-restart.md @ v1.37`）。

## 场景 scheduler-filter-score（已有，本轮证据补充）

**关键接口/进程/控制链**

- scheduler 从调度队列取 Pod、过滤打分后写 binding：源码概述 `src: pkg/scheduler/scheduler.go`（`nodes that they fit on and writes bindings back to the api server`）；binding cycle 入口 `src: pkg/scheduler/schedule_one.go :: runBindingCycle`。
- 资源过滤插件 `NodeResourcesFit`：`src: pkg/scheduler/apis/config/v1/default_plugins.go`（默认注册并带权重）、`src: pkg/scheduler/apis/config/types_pluginargs.go :: NodeResourcesFitArgs`。
- kubelet 计算 Allocatable（扣 kubeReserved/systemReserved/evictionHard）：`doc: tasks/administer-cluster/reserve-compute-resources.md @ v1.37`。
- 有效 requests 规则：`doc: concepts/resource-management/effective-pod-requests-limits.md @ v1.37`。
- 优先级与抢占：准入写 `spec.priority`、高优先级 Pod 选受害者、`nominatedNodeName` 写入（`doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37`）；scheduler 源码侧 `src: pkg/scheduler/schedule_one.go :: runBindingCycle`、抢占相关判定见 `src: pkg/scheduler/schedule_one_podgroup.go`（PodGroup 抢占逻辑）、`src: pkg/scheduler/eventhandlers.go`。
- WFFC 卷绑定：`doc: concepts/storage/storage-classes.md @ v1.37`（WaitForFirstConsumer 段）、`doc: concepts/storage/storage-capacity.md @ v1.37`。

**日志定位入口依据**

- FailedScheduling 事件是调度失败的可观察入口：指南 q06/q14 的诊断分支使用 `kubectl describe pod` 与 `get events`；事实源中 `doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37` 描述 `nominatedNodeName` 与抢占结果，但「FailedScheduling 事件文本」未逐字命中，归 `## 未确认`。

**变更类型与影响**

- 改 requests、`priorityClassName`、StorageClass 的 WFFC：影响的是之后新建/重新调度的 Pod；已在集群中运行的 Pod 不会因 requests 定义变化而被重新调度（此结论**未在事实源中直接命中**，归 `## 未确认`）。
- 抢占会驱逐低优先级 Pod，其控制器通常重建（指南 q06）；源码侧存在抢占处理与受害者 nominate 逻辑（`src: pkg/scheduler/eventhandlers.go`）。

## 场景 service-traffic（已有，本轮证据补充）

**关键接口/进程/控制链**

- Service → EndpointSlice → kube-proxy 的链路：`doc: concepts/services-networking/service.md @ v1.37`（kube-proxy 不支持虚拟 IP 的段落命中 L259）；`doc: concepts/services-networking/service.md @ v1.37 :: Type NodePort`。
- Ingress 只是规则，需要 IngressClass 与 controller；后端是 Service 端口：`doc: concepts/services-networking/ingress.md @ v1.37`（`IngressClass` 命中 L10，NodePort/LoadBalancer 段命中 L73）。
- Gateway API：`GatewayClass` 定义由哪个控制器管理一组 Gateway（`doc: concepts/services-networking/gateway.md @ v1.37 :: GatewayClass`，命中 L44）；Gateway 被编程后监听 HTTP（`doc: concepts/services-networking/gateway.md @ v1.37`，命中 L118）。
- NetworkPolicy 是 CNI/网络插件的数据面职责，CNI 不支持时被忽略：`doc: concepts/cluster-administration/addons.md @ v1.37`、`doc: concepts/security/multi-tenancy.md @ v1.37`。隔离语义：`doc: concepts/services-networking/network-policies.md @ v1.37`（isolated 段命中 L55）。

**日志定位入口依据**

- EndpointSlice 与 Service 是排错入口：指南 q05/q09 使用 `kubectl get endpointslice -l kubernetes.io/service-name=...`；事实源中 `doc: concepts/services-networking/service.md @ v1.37` 与 `doc: concepts/services-networking/network-policies.md @ v1.37` 支持对象语义，但该具体命令未逐字命中，归 `## 未确认`。
- readiness 驱动 EndpointSlice 与下游 Gateway/Ingress 配置：`doc: reference/node/what-happens-on-restart.md @ v1.37`（kubelet 重启段 L40–47 明确说明）。

**变更类型与影响**

- 改 Service selector/port、Ingress/Gateway/HTTPRoute 规则、NetworkPolicy：影响新流量的匹配与转发，不直接重启已有 Pod。
- 升级/重启 kubelet：readiness 默认保持，healthy Pod 不会短暂从 Service 负载均衡中移除（`doc: reference/node/what-happens-on-restart.md @ v1.37`）。
- 重启 containerd：`exec` 探针失败可让 readiness flapping，间接影响 EndpointSlice（同上，Impact of a container runtime restart）。
- Gateway API 的 `Accepted` / `Programmed` / `ResolvedRefs` 状态条件：指南 q09 使用，官方 `gateway.md` 中 `Accepted` 未逐字命中，归 `## 未确认`。

## 场景 api-write-failure（已有，本轮证据补充）

**关键接口/进程/控制链**

- CRD 与 apiextensions：`doc: concepts/extend-kubernetes/api-extension/custom-resources.md @ v1.37`。
- `kubectl get crd` 服务端表格输出、`kubectl explain` 读 OpenAPI schema：指南 q11 控制链；事实源中 `doc: concepts/overview/kubernetes-api.md @ v1.37` 说明 OpenAPI 描述，但这两个命令的行为未逐字命中，归 `## 未确认`。
- Helm 客户端渲染与 release 创建：指南 q07 控制链；**Helm 不在本轮四个事实源内**，归 `## 未确认`。
- immutable ConfigMap：`doc: concepts/configuration/configmap.md @ v1.37`（命中 L59）。

**日志定位入口依据**

- CRD Established 状态是 `kubectl explain` 可用的前置条件之一：指南 q11 诊断分支；事实源中未命中该前置条件的明确表述，归 `## 未确认`。

**变更类型与影响**

- 把 ConfigMap 设为 immutable：之后 `data` 修改被 API 拒绝，需删除重建或换名（同上）。
- 安装/升级 CRD：影响 API discovery 与 schema；已创建 CR 不受 schema 自动改写（此后果未命中，归 `## 未确认`）。

## 场景 storage-provision-bind-mount（新，Q4 + q08）

**关键接口/进程/控制链**

- StorageClass 的 provisioner 与 `WaitForFirstConsumer`：`doc: concepts/storage/storage-classes.md @ v1.37`（命中 L183：先调度 Pod 再制备卷）。
- 默认 StorageClass 与注解：`doc: concepts/storage/storage-classes.md @ v1.37`（命中 L42）。
- 卷绑定与调度插件：`src: pkg/scheduler/apis/config/register.go :: VolumeBindingArgs`、`src: pkg/scheduler/apis/config/types_pluginargs.go :: VolumeBindingArgs`。
- PVC/PV 的静态与动态绑定语义：`doc: concepts/storage/persistent-volumes.md @ v1.37`（指南 q08 官方参考链接；本轮未逐字核对绑定字段细节，关键结论标为未确认，见下）。
- local PV 的 nodeAffinity 影响 Pod 调度：`doc: concepts/storage/storage-classes.md @ v1.37` 的 WFFC 段支持顺序结论；nodeAffinity 细节未逐字命中，归 `## 未确认`。

**日志定位入口依据**

- PVC 事件 `waiting for first consumer to be created before binding`：指南 q4/q8 诊断分支；官方 `doc: concepts/storage/storage-classes.md @ v1.37` 支持机制，但该事件文本未逐字命中，归 `## 未确认`。
- `kubectl describe pod` 的 Events：`doc: concepts/workloads/pods/pod-lifecycle.md @ v1.37`（通用入口）。

**变更类型与影响**

- 新增/切换默认 StorageClass：只影响之后创建且未显式指定类的 PVC（`doc: concepts/storage/storage-classes.md @ v1.37`）。
- 改 `volumeBindingMode`：影响尚未绑定的 PVC；已绑定卷不受影响（此边界未逐字命中，归 `## 未确认`）。
- 删除/重建 PVC 指向指定 PV：会影响正在使用该卷的工作负载，属于有数据风险的操作（指南 q8；事实源未直接覆盖，归 `## 未确认`）。

## 场景 hpa-autoscale-loop（新，Q1）

**关键接口/进程/控制链**

- HPA 同步周期参数：`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37`（命中 L77）；默认值 15s 见 `doc: reference/command-line-tools-reference/kube-controller-manager.md @ v1.37`（`--horizontal-pod-autoscaler-sync-period` 命中 L567）。
- 缩容稳定窗口：`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37`（`stabilizationWindowSeconds` 命中 L488）；API 字段见 `doc: reference/kubernetes-api/autoscaling/horizontal-pod-autoscaler-v2.md @ v1.37`（命中 L325）。
- metrics API 暴露：`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37`（HPA 读取 metrics.k8s.io 的前提）。
- HPA 更新 `scale` 子资源而非直接创建 Pod：指南 q1 控制链；事实源未命中该子资源写入的明确表述，归 `## 未确认`。

**日志定位入口依据**

- `describe hpa` 的 Conditions/Events 与 `kubectl get --raw /apis/metrics.k8s.io/...`：指南 q1 诊断分支；四个事实源未逐字命中这两个命令，归 `## 未确认`。

**变更类型与影响**

- 改 HPA 对象：只影响后续决策；已存在的副本数不会立刻跳变（稳定窗口/容忍度的作用，`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37`）。
- 改目标 Pod 的 CPU request：改变利用率分母，从而影响 HPA 的扩缩判断（指南 q1；事实源未直接给出分母公式，归 `## 未确认`）。
- 重启/升级 kubelet 对 metrics 采集的短期影响：镜像拉取取消、GC/驱逐暂停等见 `doc: reference/node/what-happens-on-restart.md @ v1.37`；metrics-server 采集行为未命中，归 `## 未确认`。

## 场景 cni-dataplane（新，q13 + q10）

**关键接口/进程/控制链**

- CNI 由运行时在 sandbox 阶段调用：`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`（指南 q13 官方参考；本轮未逐字核对调用时序，时序结论沿用 `start-pod` 的 `ctd:` 证据）。
- NetworkPolicy 依赖支持它的网络插件：`doc: concepts/cluster-administration/addons.md @ v1.37`、`doc: concepts/security/multi-tenancy.md @ v1.37`。
- 隔离与允许列表语义：`doc: concepts/services-networking/network-policies.md @ v1.37`（isolated 段命中 L55）。
- Calico/tigera-operator 的安装顺序、`Installation` CR、`tigerastatus`：指南 q13 控制链；**Calico 与 Tigera 文档不在本轮四个事实源内**，全部归 `## 未确认`。
- IP pool CIDR 与 Pod CIDR 对齐：指南 q13；事实源未覆盖，归 `## 未确认`。

**日志定位入口依据**

- `journalctl -u kubelet | grep -i cni` 与 `/etc/cni/net.d`：指南 q13 诊断分支；事实源未逐字命中，归 `## 未确认`。
- `kubectl describe pod` 的 Events：`doc: concepts/workloads/pods/pod-lifecycle.md @ v1.37`（通用入口）。

**变更类型与影响**

- 安装/切换 CNI：影响所有新 Pod 的网络；旧 CNI conflist 残留会让新 Pod 仍用旧插件（指南 q13；事实源未覆盖，归 `## 未确认`）。
- 重启 kubelet：运行中容器继续运行，但 `journalctl -u kubelet` 可观察 CNI 调用（`doc: reference/node/what-happens-on-restart.md @ v1.37`）。
- 重启 containerd：中断在 CNI/NRI 调用中间时可能留下半初始化沙箱（`doc: reference/node/what-happens-on-restart.md @ v1.37` L125–127）。
- 改 NetworkPolicy：影响匹配 Pod 的流量放行，不重启 Pod（`doc: concepts/services-networking/network-policies.md @ v1.37`）。

## 场景 control-plane-restore（新，q15）

**关键接口/进程/控制链**

- 静态 Pod 由 kubelet 直接管理，mirror Pod 出现在 API 中但 apiserver 不能控制它：`doc: tasks/configure-pod-container/static-pod @ v1.37`（mirror Pod 命中 L167）；`src: pkg/kubelet/types/pod_update.go :: IsStaticPod`（判定方式：`GetPodSource` 返回的来源不是 `ApiserverSource` 即为静态 Pod；同文件 `IsMirrorPod` 靠 `ConfigMirrorAnnotationKey` 注解判定）、`src: pkg/kubelet/apis/config/types.go :: StaticPodPath`。
- apiserver 用 `--etcd-servers` 与 `--etcd-cafile/certfile/keyfile` 连 etcd：`doc: reference/command-line-tools-reference/kube-apiserver @ v1.37`。
- 外部 etcd 拓扑：`doc: setup/production-environment/tools/kubeadm/ha-topology @ v1.37`。
- etcd 升级与运维：`doc: tasks/administer-cluster/configure-upgrade-etcd @ v1.37`。
- 静态 Pod 绕开调度器：`src: pkg/kubelet/types/pod_update.go :: IsStaticPod` 表明由 kubelet 管理；具体「不经过 scheduler」结论未在事实源中逐字命中，归 `## 未确认`。
- kubelet 由 systemd 管理：指南 q15；事实源中 `doc: reference/node/what-happens-on-restart.md @ v1.37` 讨论 kubelet 重启行为，systemd unit 细节未命中，归 `## 未确认`。

**日志定位入口依据**

- 节点侧 `crictl ps -a`、`journalctl -u kubelet`、`ss`、`curl`：指南 q15 的诊断顺序；事实源中 `doc: reference/node/what-happens-on-restart.md @ v1.37` 支持 kubelet 重启时的可观察现象，但这些具体命令未逐字命中，归 `## 未确认`。
- apiserver 的 `/readyz`：`doc: reference/node/what-happens-on-restart.md @ v1.37` 未覆盖；指南 q15 使用，归 `## 未确认`。

**变更类型与影响**

- 迁移节点 IP/主机名：可能破坏 apiserver advertise 地址、证书 SAN、kubelet `--node-ip`、kubeconfig server、etcd endpoint 与 CNI（指南 q15）；事实源仅覆盖 etcd endpoint 与 kubelet 重启行为，其余未逐字命中，归 `## 未确认`。
- `systemctl daemon-reload` 不重读静态 Pod 目录：指南 q15；事实源未命中，归 `## 未确认`。
- 修好 apiserver 后 scheduler/controller-manager 通常自动恢复：指南 q15；事实源未命中，归 `## 未确认`。

## 场景 runtime-endpoint-setup（新，q16 + q13 旧 CNI 清理段）

**关键接口/进程/控制链**

- Docker Engine 不是 CRI 实现；kubelet 通过 CRI socket 调容器运行时：`doc: concepts/containers/cri.md @ v1.37`（升级 Kubernetes 时 kubelet 重启的段落命中 L38）。
- kubeadm 的 `--cri-socket` 参数：`doc: reference/setup-tools/kubeadm/generated/kubeadm_init/_index.md @ v1.37`（命中 L125）；`doc: reference/setup-tools/kubeadm/generated/kubeadm_join/_index.md @ v1.37`（命中 L129）。
- CRI 接口契约：`src: staging/src/k8s.io/cri-api/pkg/apis/services.go :: RuntimeService`、gRPC 方法见 `src: staging/src/k8s.io/cri-api/pkg/apis/runtime/v1/api_grpc.pb.go`。
- cgroup driver：指南 q16 引用 `doc: setup/production-environment/container-runtimes @ v1.37`；本轮四个事实源中未逐字命中 `native.cgroupdriver`，归 `## 未确认`。
- sysctl 持久化与 `br_netfilter` / `nf_conntrack`：指南 q16 引用 `doc: setup/production-environment/container-runtimes @ v1.37`；事实源中 `doc: tasks/administer-cluster/sysctl-cluster.md @ v1.37` 说明 sysctl 与节点重启的关系（命中 L283），模块加载细节未命中，归 `## 未确认`。

**日志定位入口依据**

- `journalctl -u kubelet`：指南 q16；`doc: reference/node/what-happens-on-restart.md @ v1.37` 支持 kubelet 重启可观察现象。
- `crictl info` / `crictl ps` 验证 CRI 可用：指南 q16；四个事实源未逐字命中，归 `## 未确认`。
- `ss -xl | grep cri-dockerd`、`ls -l /var/run/cri-dockerd.sock`：指南 q16；事实源未命中，归 `## 未确认`。

**变更类型与影响**

- 安装/启用 cri-dockerd、指定 `--cri-socket`：影响该节点所有 Pod 的拉起；kubelet 重启时运行中容器继续运行（`doc: reference/node/what-happens-on-restart.md @ v1.37`）。
- 改 Docker cgroup driver 需重启 Docker 与 kubelet：指南 q16；事实源未命中，归 `## 未确认`。
- 改 sysctl 与内核模块：影响节点网络转发行为；`sysctl` 改动不会动态重配已运行 Pod（`doc: tasks/administer-cluster/sysctl-cluster.md @ v1.37`）。

## 未确认

以下点在本轮四个事实源中未命中或直接超出事实源范围。**未确认不等于不成立**，只是本轮没有可用引用；后续补资料后再逐条销项。

### 2026-12-08 销项结果

Calico 事实源补齐后，40 条已逐条核查（明细见 `evidence-verify-a.md` / `-b.md` / `-c.md`，三组共 45 个唯一引用已全部核验存在）。

| 结论 | 条数 | 编号 |
| --- | ---: | --- |
| 已确认 | 11 | 3、5、13、14、15、20、23、24、28、30、36 |
| 部分确认 | 22 | 1、2、4、6、7、9、10、11、12、18、19、21、22、25、27、29、31、33、34、35、37、38 |
| 无法确认 | 7 | 8、16、17、26、32、39、40 |

**「部分确认」的统一含义**：命题的机制部分有官方原文支撑，但缺少把整句连起来的逐字表述。写作时必须按「已确认的那一半」写，把未确认的部分留在本节，不要写成断言。

**三条需要改写现有结论**（不是补引用，是原判断有误）：

1. **#26「清理旧 CNI conflist 后需重启 kubelet」——原判断被推翻。** 官方原文是 `Prior to Kubernetes 1.24, the CNI plugins could also be managed by the kubelet using the cni-bin-dir and network-plugin command-line parameters. These command-line parameters were removed in Kubernetes 1.24, with management of the CNI no longer in scope for kubelet.`（`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`）。**读 conflist 的是容器运行时，不是 kubelet**：containerd 的 CRI 插件配置项是 `conf_dir = '/etc/cni/net.d'` 与 `max_conf_num = 1`（`ctd: docs/cri/config.md`），Calico 的 `Installation.spec.cni.confDir` 说明也要求「ensure that this field points to the same directory as specified in the container runtime settings」（`calico: calico_versioned_docs/version-3.32/reference/installation/_api.mdx`）。因此残留 conflist 的正确影响对象是**容器运行时**，排错入口是 containerd 配置与日志，不是 `systemctl restart kubelet`。
2. **#16 PVC 事件文本 0 命中。** `waiting for first consumer to be created before binding` 在 v1.37 全部 1729 个 `.md` 与稀疏源码中均 0 命中。官方只确认 WFFC 会 `delay the binding and provisioning ... until a Pod using the PersistentVolumeClaim is created`（`doc: concepts/storage/storage-classes.md#volume-binding-mode @ v1.37`）。**不要在文档里引用这条事件文本**，改用 PVC Events 的实际输出或上述机制描述。
3. **#32「`daemon-reload` 不重读 manifests」无官方表述。** 相邻事实是 `Updating a file in /etc/kubernetes/manifests will tell the kubelet to restart the static Pod for the corresponding component.`（`doc: tasks/administer-cluster/kubeadm/kubeadm-reconfigure.md @ v1.37`），以及 static Pod 目录由 kubelet 按 `FileCheckFrequency` 周期扫描（`src: pkg/kubelet/config/file.go :: sourceFile.run`）。**可写「静态 Pod 清单改动由 kubelet 周期扫描发现，不靠 `systemctl daemon-reload`」**，但不能声称这是官方原话。

**其余无法确认项的处理**：

- #8 Gateway `Accepted` / `Programmed` / `ResolvedRefs`：v1.35/v1.36/v1.37 的 `gateway.md` 都只有小写动词 `programmed`，状态条件名指向 Gateway API 上游规范，不在事实源内。写 `service-traffic` 时不引用这三个条件名，改为「以 `kubectl get gateway/httproute -o yaml` 的 `status.conditions` 实际输出为准」。
- #17 `volumeBindingMode` 变更边界：源码注释只说 `an update to volume binding mode is not allowed`（`src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange`），**这反而说明该字段不可原地改**，比原命题更强，写文档时按「不可原地修改」表述。
- #39 / #40：containerd 稀疏检出未含 `internal/cri/server`，进程级结论全部依赖 `ctd:` / `runc:`，无官方对应表述——这两条维持原状，`start-pod.md` 已如此标注。

1. `crictl ps` / `crictl inspectp` / `crictl inspect` 作为 `日志定位` 取值的官方/源码依据（start-pod）。
2. `kubectl rollout restart` 通过 Pod 模板注解触发新 ReplicaSet 的官方说明（deployment-rollout）。
3. `kubectl rollout status` / `kubectl get rs` 的官方命令条目（deployment-rollout）。
4. 滚动更新 surge 临时占用更多 requests 导致新 Pod Pending 的官方直接表述（deployment-rollout）。
5. `FailedScheduling` 事件文本在事实源中的逐字出处（scheduler-filter-score）。
6. 「改 requests 不影响已运行 Pod 的调度」的官方直接表述（scheduler-filter-score）。
7. `kubectl get endpointslice -l kubernetes.io/service-name=...` 作为排查入口的事实源出处（service-traffic）。
8. Gateway 的 `Accepted` / `Programmed` 与 HTTPRoute 的 `ResolvedRefs` 状态条件在官方 `gateway.md` 中的逐字出处（service-traffic）。
9. `kubectl get crd` 服务端表格输出与 `kubectl explain` 读 OpenAPI schema 的行为出处（api-write-failure）。
10. CRD 未 Established 时 `kubectl explain` 失败的官方前置条件表述（api-write-failure）。
11. 安装/升级 CRD 是否自动改写已存在 CR 的官方表述（api-write-failure）。
12. Helm 的 `template` / `install` / release 语义：Helm 文档不在本轮四个事实源内（api-write-failure）。
13. `kubectl explain` 的 `--api-version` 参数行为（api-write-failure，q11 依赖）。
14. PVC/PV 绑定字段（`volumeName`、`claimRef`、`accessModes`、`storageClassName`）匹配规则的逐字出处（storage-provision-bind-mount）。
15. local PV 的 nodeAffinity 如何影响 Pod 调度的逐字出处（storage-provision-bind-mount）。
16. PVC 事件 `waiting for first consumer to be created before binding` 的逐字出处（storage-provision-bind-mount）。
17. 改 `volumeBindingMode` 只影响尚未绑定 PVC 的边界表述（storage-provision-bind-mount）。
18. 删除/重建 PVC 指向指定 PV 的数据风险与操作边界（storage-provision-bind-mount）。
19. HPA 更新目标 `scale` 子资源而非直接创建 Pod 的事实源表述（hpa-autoscale-loop）。
20. HPA 利用率以 CPU request 为分母的算法表述（hpa-autoscale-loop）。
21. `describe hpa` Conditions/Events 与 `kubectl get --raw /apis/metrics.k8s.io/...` 的事实源出处（hpa-autoscale-loop）。
22. metrics-server 采集周期与 kubelet restart 对采集的影响（hpa-autoscale-loop）。
23. Calico / tigera-operator 的安装顺序、`Installation` CR、`tigerastatus` 健康判据：Calico 文档不在本轮四个事实源内（cni-dataplane）。
24. Calico IP pool CIDR 与 kubeadm Pod CIDR 对齐的后果（cni-dataplane）。
25. `journalctl -u kubelet | grep -i cni` 与 `/etc/cni/net.d` 残留 conflist 的事实源出处（cni-dataplane）。
26. 旧 CNI conflist 清理后需重启 kubelet 的官方表述（cni-dataplane、runtime-endpoint-setup）。
27. 静态 Pod 明确「绕过 kube-scheduler」的逐字出处（control-plane-restore）。
28. kubelet 由 systemd 管理及其 unit 细节（control-plane-restore）。
29. 节点侧 `crictl ps -a`、`journalctl -u kubelet`、`ss`、`curl` 脱离 kubectl 诊断的官方顺序（control-plane-restore）。
30. apiserver `/readyz?verbose` 的官方说明（control-plane-restore）。
31. 迁移 IP/主机名破坏 apiserver advertise、证书 SAN、kubelet `--node-ip`、kubeconfig server、CNI 的逐条官方表述（control-plane-restore）。
32. `systemctl daemon-reload` 不重读 `/etc/kubernetes/manifests` 的官方表述（control-plane-restore）。
33. apiserver 恢复后 scheduler/controller-manager 自动恢复的行为（control-plane-restore）。
34. Docker `native.cgroupdriver=systemd` 与 kubelet 匹配的官方出处（runtime-endpoint-setup）。
35. `br_netfilter` / `nf_conntrack` 模块加载与 `/etc/modules-load.d` 持久化的官方出处（runtime-endpoint-setup）。
36. `crictl info` / `crictl ps` 验证 CRI 可用性的事实源出处（runtime-endpoint-setup）。
37. `ss -xl | grep cri-dockerd`、`ls -l /var/run/cri-dockerd.sock` 的事实源出处（runtime-endpoint-setup）。
38. `cri-docker.service` 与 `cri-docker.socket` 的 socket 激活与 `fd://` 语义（cri-dockerd 项目文档不在本轮四个事实源内，runtime-endpoint-setup）。
39. containerd 稀疏检出未包含 `internal/cri/server`（podsandbox 控制器），因此 CRI 请求进入 containerd 后如何转给 shim 的源码级链路未确认。
40. 官方文档 v1.37 中 `containerd-shim` 出现 0 次、`runc` 仅 16 次；进程级结论全部依赖 `ctd:` / `runc:` 事实源，无官方对应表述。
