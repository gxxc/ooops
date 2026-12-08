# 未确认点核查（编号 9–18、27–33）

核查范围：`docs/research/cka/evidence-index.md`「未确认」节中的 16 条。本文件只记录本地事实源中实际命中的原文及其路径；没有逐字原文支撑的条目标为「部分确认」或「无法确认」。

### 9. `kubectl get crd` 服务端表格输出与 `kubectl explain` 读 OpenAPI schema 的行为出处
- 结论：`部分确认`
- 引用：`doc: reference/kubectl/_index.md#server-side-columns @ v1.37`；`doc: reference/kubectl/generated/kubectl_explain/_index.md @ v1.37`
- 逐字原文：
> `kubectl` supports receiving specific column information from the server about objects.
> This means that for any given resource, the server will return columns and rows relevant to that resource, for the client to print.
> Information about each field is retrieved from the server in OpenAPI format.
- 备注：分别确认了「服务端返回列/行给客户端打印」和「explain 从服务端取 OpenAPI 信息」。事实源没有把这两句话和 `kubectl get crd` / CRD 表格输出直接连起来的表述；也检索了 `concepts/extend-kubernetes/api-extension/custom-resources.md` 与 CRD 任务页，未命中 `kubectl get crd` 的专门说明。此条只能作为通用机制引用，不能声称是 CRD 专属逐字出处。

### 10. CRD 未 Established 时 `kubectl explain` 失败的官方前置条件表述
- 结论：`部分确认`
- 引用：`doc: tasks/extend-kubernetes/custom-resources/custom-resource-definitions.md @ v1.37`；`doc: reference/kubectl/generated/kubectl_explain/_index.md @ v1.37`
- 逐字原文：
> It might take a few seconds for the endpoint to be created.
> Once the `Established` condition of your CustomResourceDefinition becomes true and this is observed by the handling code, the endpoint serving starts.
> Information about each field is retrieved from the server in OpenAPI format.
- 备注：确认了 CRD endpoint 在 `Established=true` 后才开始服务，以及 explain 依赖服务端 OpenAPI；但没有命中「CRD 未 Established 时 `kubectl explain` 失败」的直接官方句子。检索了 CRD 任务页、`reference/kubectl/generated/kubectl_explain/_index.md` 和 OpenAPI 概览页，均未出现该命令失败条件。

### 11. 安装/升级 CRD 是否自动改写已存在 CR 的官方表述
- 结论：`部分确认`
- 引用：`doc: tasks/extend-kubernetes/custom-resources/custom-resource-definitions.md#defaulting @ v1.37`
- 逐字原文：
> Defaults applied when reading data from etcd are not automatically written back to etcd.
> An update request via the API is required to persist those defaults back into etcd.
- 备注：只命中「从 etcd 读取时应用的新 default 不会自动写回」这一明确边界，不能据此概括所有 CRD 安装/升级场景。检索了 `tasks/extend-kubernetes/custom-resources/custom-resource-definitions.md` 的 validation/defaulting/pruning 段、`concepts/extend-kubernetes/api-extension/custom-resources.md` 及 `reference/kubernetes-api/apiextensions/custom-resource-definition-v1.md`，未找到「安装/升级 CRD 会自动或不会自动改写已存在 CR」的逐字总述。

### 13. `kubectl explain` 的 `--api-version` 参数行为
- 结论：`已确认`
- 引用：`doc: reference/kubectl/generated/kubectl_explain/_index.md @ v1.37`
- 逐字原文：
> kubectl explain TYPE [--recursive=FALSE|TRUE] [--api-version=api-version-group] [-o|--output=plaintext|plaintext-openapiv2]
> # Get the explanation for deployment in supported api versions
> `kubectl explain deployments --api-version=apps/v1`
> Get different explanations for particular API version (API group/version)
- 备注：命令 synopsis、示例与 options 表三处互相印证：该参数用于选择特定 API group/version 的解释。

### 14. PVC/PV 绑定字段（`volumeName`、`claimRef`、`accessModes`、`storageClassName`）匹配规则的逐字出处
- 结论：`已确认`
- 引用：`doc: concepts/storage/persistent-volumes.md @ v1.37`；`doc: reference/kubernetes-api/core/persistent-volume-claim-v1.md @ v1.37`
- 逐字原文：
> By specifying a PersistentVolume in a PersistentVolumeClaim, you declare a binding between that specific PV and PVC. If the PersistentVolume exists and has not reserved PersistentVolumeClaims through its `claimRef` field, then the PersistentVolume and PersistentVolumeClaim will be bound.
> Kubernetes uses volume access modes to match PersistentVolumeClaims and PersistentVolumes.
> Claims can use the `volumeName` field to explicitly bind to a specific PersistentVolume.
> Only PVs of the requested class, ones with the same `storageClassName` as the PVC, can be bound to the PVC.
- 备注：逐字原文分别命中 persistent-volumes.md 的 Reserving/Access Modes/Volume Name/Class 段；API 参考页也将 `claimRef` 描述为 PV 与 PVC 的双向绑定，并称 `claim.VolumeName` 是权威绑定。预绑定场景官方明确写明：即使有 node affinity 等匹配条件，仍会检查 storage class、access modes 与请求大小。

### 15. local PV 的 nodeAffinity 如何影响 Pod 调度的逐字出处
- 结论：`已确认`
- 引用：`doc: concepts/storage/persistent-volumes.md @ v1.37`；`doc: reference/kubernetes-api/core/persistent-volume-v1.md @ v1.37`
- 逐字原文：
> A PV can specify node affinity to define constraints that limit what nodes this volume can be accessed from. Pods that use a PV will only be scheduled to nodes that are selected by the node affinity.
> `nodeAffinity` defines constraints that limit what nodes this volume can be accessed from. This field influences the scheduling of pods that use this volume.
- 备注：概念页把 local volume 列为必须显式设置该字段的卷类型；API reference 的 `VolumeNodeAffinity` 字段也明确说影响使用该卷的 Pod 调度。

### 16. PVC 事件 `waiting for first consumer to be created before binding` 的逐字出处
- 结论：`无法确认`
- 引用：无
- 逐字原文：无
- 备注：在 v1.37 全部 1729 个 `.md` 中检索 `waiting for first consumer`、`first consumer to be created`、`first consumer`，命中 0；在 k8s v1.37.0 稀疏源码中检索相同字符串，也命中 0。官方文档只确认 WFFC 会「delay the binding and provisioning ... until a Pod using the PersistentVolumeClaim is created」（`doc: concepts/storage/storage-classes.md#volume-binding-mode @ v1.37`），但不是该事件文本的逐字出处。按用户给出的事实源，不能把这条标为已确认。

### 17. 改 `volumeBindingMode` 只影响尚未绑定 PVC 的边界表述
- 结论：`无法确认`
- 引用：`src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange`
- 逐字原文：
> Note that an update to volume binding mode is not allowed and we don't have to consider while examining the update event.
- 备注：这条源码注释只说明 `volumeBindingMode` 更新不被允许，并没有说明「改变只影响尚未绑定 PVC」。官方文档 `concepts/storage/storage-classes.md` 只定义该字段控制何时发生 binding/provisioning，也没有已绑定/未绑定 PVC 的边界句。检索过 v1.37 文档与稀疏 Kubernetes 源码中的 `volumeBindingMode`、`updates to ...`、`immutable` 等组合，未找到目标表述。因此尽管源码命中一条相关注释，目标命题本身仍无法按原文确认。

### 18. 删除/重建 PVC 指向指定 PV 的数据风险与操作边界
- 结论：`部分确认`
- 引用：`doc: concepts/storage/persistent-volumes.md#reclaiming @ v1.37`；`doc: concepts/storage/persistent-volumes.md @ v1.37`
- 逐字原文：
> When the PersistentVolumeClaim is deleted, the PersistentVolume still exists and the volume is considered "released". But it is not yet available for another claim because the previous claimant's data remains on the volume.
> 2. Delete the PVC. Since PV has `Retain` reclaim policy - we will not lose any data when we recreate the PVC.
> 4. Re-create the PVC with smaller size than PV and set `volumeName` field of the PVC to the name of the PV. This should bind new PVC to existing PV.
- 备注：确认了 Retain 下删除 PVC 不会丢数据、重建 PVC 用 `volumeName` 指向既有 PV 的官方步骤；但这只是特定 reclaim policy 场景。没有找到一条通用表述覆盖所有删除/重建 PVC 场景的数据风险与操作边界，因此标为部分确认。

### 27. 静态 Pod 明确「绕过 kube-scheduler」的逐字出处
- 结论：`部分确认`
- 引用：`doc: concepts/workloads/pods/static-pods.md @ v1.37`
- 逐字原文：
> _Static Pods_ are managed directly by the kubelet daemon on a specific node, without the API server observing them.
> Static Pods are not managed by the control plane, so they cannot be rolled out, rolled back, or scaled using standard Kubernetes mechanisms.
> Static Pods are started by the kubelet before the API server is available, which makes them suitable for bootstrapping control plane components.
- 备注：这些原文足以证明静态 Pod 由 kubelet 管理、不由控制面管理，也没有走 Deployment 这类标准控制面机制；但事实源中没有「static Pod bypasses kube-scheduler」或同义的逐字句子。检索过 `static-pods.md`、`tasks/configure-pod-container/static-pod.md`、术语页及全量文档中的 `static Pod.*scheduler` 等组合，未命中目标句。

### 28. kubelet 由 systemd 管理及其 unit 细节
- 结论：`已确认`
- 引用：`doc: reference/node/kubelet-files.md @ v1.37`；`doc: setup/production-environment/tools/kubeadm/kubelet-integration.md @ v1.37`
- 逐字原文：
> When kubelet is running as a systemd unit, some kubelet configuration may be declared in systemd unit settings file. Typically it includes:
> - command line arguments to run kubelet
> - environment variables, used by kubelet or configuring golang runtime
> After marshalling these two files to disk, kubeadm attempts to run the following two commands, if you are using systemd:
> `systemctl daemon-reload && systemctl restart kubelet`
- 备注：确认了「kubelet 可作为 systemd unit 运行」、unit settings 里通常包含命令行参数与环境变量，以及 kubeadm 在 systemd 系统上写配置后通过 daemon-reload + restart 加载新配置。

### 29. 节点侧 `crictl ps -a`、`journalctl -u kubelet`、`ss`、`curl` 脱离 kubectl 诊断的官方顺序
- 结论：`部分确认`
- 引用：`doc: tasks/debug/debug-cluster/crictl.md @ v1.37`；`doc: concepts/cluster-administration/logging.md @ v1.37`
- 逐字原文：
> `crictl` is a command-line interface for CRI-compatible container runtimes.
> You can use it to inspect and debug container runtimes and applications on a Kubernetes node.
> On Linux nodes that use systemd, the kubelet and container runtime write to journald by default. You use `journalctl` to read the systemd journal; for example: `journalctl -u kubelet`.
- 备注：`tasks/debug/debug-cluster/crictl.md` 的示例命令包含 `crictl ps -a`；日志页明确给出 `journalctl -u kubelet`。但没有官方页面把 `crictl ps -a`、`journalctl -u kubelet`、`ss`、`curl` 串成「脱离 kubectl 的诊断顺序」。检索全量 v1.37 文档中的 `ss -`、`curl` 与这些命令组合，未找到顺序性说明。

### 30. apiserver `/readyz?verbose` 的官方说明
- 结论：`已确认`
- 引用：`doc: reference/using-api/health-checks.md @ v1.37`
- 逐字原文：
> For all endpoints, you can use the `verbose` parameter to print out the checks and their status.
> This can be useful for a human operator to debug the current status of the API server, it is not intended to be consumed by a machine:
> `kubectl get --raw='/readyz?verbose'`
- 备注：同一页还明确 `readyz` 用于判断 API server 是否 ready to accept traffic，且 verbose 输出面向人工调试、不应由机器消费。

### 31. 迁移 IP/主机名破坏 apiserver advertise、证书 SAN、kubelet `--node-ip`、kubeconfig server、CNI 的逐条官方表述
- 结论：`部分确认`
- 引用：`doc: reference/config-api/kubeadm-config.v1beta4.md @ v1.37`；`doc: reference/command-line-tools-reference/kubelet.md @ v1.37`；`doc: concepts/overview/kubectl.md @ v1.37`；`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`
- 逐字原文：
> LocalAPIEndpoint, that represents the endpoint of the instance of the API server to be deployed on this node; use it e.g. to customize the API server advertise address.
> `<code>certSANs</code> sets extra Subject Alternative Names (SANs) for the API Server signing`
> `certificate.`
> IP address (or comma-separated dual-stack IP addresses) of the node. If unset, kubelet will use the node's default IPv4 address, if any, or its default IPv6 address if it has no IPv4 addresses.
> When you run `kubectl` from outside a cluster, it uses the kubeconfig file to find the API server address and credentials.
> A Container Runtime, in the networking context, is a daemon on a node configured to provide CRI Services for kubelet. In particular, the Container Runtime must be configured to load the CNI plugins required to implement the Kubernetes network model.
- 备注：这些是各配置项/机制的官方定义，可支撑「IP/主机名进入哪些配置面」；但没有找到一句官方表述明确列出「迁移 IP/主机名会破坏这五处」。其中 kubelet `--node-ip` 的逐字文本来自 `reference/command-line-tools-reference/kubelet.md` 的 flag 表；CNI 官方只说明 runtime 负责加载 CNI 插件、配置文件默认在 `/etc/cni/net.d`，没有把 IP 迁移与 CNI 配置损坏直接关联。因此只能部分确认。

### 32. `systemctl daemon-reload` 不重读 `/etc/kubernetes/manifests` 的官方表述
- 结论：`无法确认`
- 引用：无
- 逐字原文：无
- 备注：本地事实源没有这句「daemon-reload 不重读 /etc/kubernetes/manifests」的官方表述。命中的相邻事实是：`doc: setup/production-environment/tools/kubeadm/kubelet-integration.md @ v1.37` 中 kubeadm 写 kubelet 配置后执行 `systemctl daemon-reload && systemctl restart kubelet`；`doc: tasks/administer-cluster/kubeadm/kubeadm-reconfigure.md @ v1.37` 说 `Updating a file in /etc/kubernetes/manifests will tell the kubelet to restart the static Pod for the corresponding component.`；`src: pkg/kubelet/config/file.go :: sourceFile.run` 和 `src: pkg/kubelet/kubelet.go :: makePodSourceConfig` 显示 static Pod 目录由 kubelet 按 `FileCheckFrequency` 周期扫描。可以据此说明两者机制不同，但不是目标命题的逐字官方表述。

### 33. apiserver 恢复后 scheduler/controller-manager 自动恢复的行为
- 结论：`部分确认`
- 引用：`doc: concepts/workloads/pods/static-pods.md @ v1.37`
- 逐字原文：
> the kubelet watches each static Pod and restarts it if it fails.
> For example, kubeadm uses static Pods to run `kube-apiserver`, `kube-controller-manager`, `kube-scheduler`, and `etcd` on control plane nodes.
- 备注：可以确认 kubeadm 把 scheduler/controller-manager 作为静态 Pod 运行，且 kubelet 会重启失败的静态 Pod；但没有找到「apiserver 恢复后 scheduler/controller-manager 自动恢复」的直接官方句子。检索过 `concepts/architecture/self-healing.md`、kubeadm 升级/排障页、`kubeadm-certs.md` 和全量文档中的 `apiserver.*recover` 等组合，未命中目标表述。
