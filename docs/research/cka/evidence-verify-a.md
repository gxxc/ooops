# 事实源核查：编号 2–8、19–22

### 2. `kubectl rollout restart` 通过 Pod 模板注解触发新 ReplicaSet 的官方说明
- 结论：`部分确认`
- 引用：`doc: reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart.md#synopsis @ v1.37`；`doc: concepts/workloads/controllers/deployment.md#updating-a-deployment @ v1.37`
- 逐字原文：
  > Restart a resource.
  >
  > Resource rollout will be restarted.
  >
  > [Declare the new state of the Pods](#updating-a-deployment) by updating the PodTemplateSpec of the Deployment. A new ReplicaSet is created, and the Deployment gradually scales it up while scaling down the old ReplicaSet, ensuring Pods are replaced at a controlled rate. Each new ReplicaSet updates the revision of the Deployment.
- 备注：官方文档确认该命令会重启 rollout，且确认 PodTemplateSpec 变化会触发新 ReplicaSet；但在已检索的文件中未找到“写入 `kubectl.kubernetes.io/restartedAt` 注解”这一具体机制的逐字说明。检查过 `reference/kubectl/quick-reference.md`、`reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart.md`、`concepts/workloads/controllers/deployment.md`、v1.37 官方文档目录、v1.37 稀疏源码中的 `*rollout*.go`；源码稀疏检出未包含 kubectl 命令实现。

### 3. `kubectl rollout status` / `kubectl get rs` 的官方命令条目
- 结论：`已确认`
- 引用：`doc: reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status.md#synopsis @ v1.37`；`doc: concepts/workloads/controllers/deployment.md#creating-a-deployment @ v1.37`
- 逐字原文：
  > Show the status of the rollout.
  >
  > By default 'rollout status' will watch the status of the latest rollout until it's done.
  >
  > To see the ReplicaSet (`rs`) created by the Deployment, run `kubectl get rs`. The output is similar to this:
- 备注：`kubectl rollout status` 有独立命令参考页；`kubectl get rs` 在 Deployment 官方概念页的创建和更新流程中作为命令条目出现。`kubectl rollout status` 的 `#synopsis` 锚点由 Hugo 标题 `## {{% heading "synopsis" %}}` 渲染；“watch until done”一句来自该段正文。

### 4. 滚动更新 surge 临时占用更多 requests 导致新 Pod Pending 的官方直接表述
- 结论：`部分确认`
- 引用：`doc: concepts/workloads/controllers/deployment.md#rolling-update @ v1.37`；`doc: concepts/configuration/manage-resources-containers.md#how-pods-with-resource-requests-are-scheduled @ v1.37`
- 逐字原文：
  > Kubernetes doesn't count terminating Pods when calculating the number of `availableReplicas`, which must be between `replicas - maxUnavailable` and `replicas + maxSurge`. As a result, you might notice that there are more Pods than expected during a rollout, and that the total resources consumed by the Deployment is more than `replicas + maxSurge` until the `terminationGracePeriodSeconds` of the terminating Pods expires.
  >
  > Each node has a maximum capacity for each of the resource types: the amount of CPU and memory it can provide for Pods. The scheduler ensures that, for each resource type, the sum of the resource requests of the scheduled containers is less than the capacity of the node.
  >
  > If the node where a Pod is running has enough of a resource available, it's possible (and allowed) for a container to use more resource than its `request` for that resource specifies.
- 备注：官方分别确认滚动更新期间总资源消耗可短暂超过 `replicas + maxSurge`，以及调度按 requests 总和做容量检查；但没有找到把两者直接串成“surge 占用更多 requests，因此新 Pod Pending”的单一官方句子。未找到逐字因果表述不等于该运维结论不成立。

### 5. `FailedScheduling` 事件文本在事实源中的逐字出处
- 结论：`已确认`
- 引用：`doc: concepts/configuration/manage-resources-containers.md#my-pods-are-pending-with-event-message-failedscheduling @ v1.37`；`src: pkg/scheduler/schedule_one.go :: scheduleOne`
- 逐字原文：
  > If the scheduler cannot find any node where a Pod can fit, the Pod remains
  > unscheduled until a place can be found. An
  > [Event](/docs/reference/kubernetes-api/cluster-resources/event-v1/) is produced
  > each time the scheduler fails to find a place for the Pod.
  >
  > Warning  FailedScheduling  23s   default-scheduler  0/42 nodes available: insufficient cpu
  >
  > `fwk.EventRecorder().WithLogger(logger).Eventf(pod, nil, v1.EventTypeWarning, "FailedScheduling", "Scheduling", msg)`
- 备注：文档给出完整事件行示例；源码 `scheduleOne` 给出发出 `FailedScheduling` 事件的代码。逐字原文第三句为源码摘录，去掉了前导制表符。

### 6. 「改 requests 不影响已运行 Pod 的调度」的官方直接表述
- 结论：`部分确认`
- 引用：`doc: concepts/configuration/manage-resources-containers.md#how-pods-with-resource-requests-are-scheduled @ v1.37`；`doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37`
- 逐字原文：
  > When you specify the resource _request_ for containers in a Pod, the kube-scheduler uses this information to decide which node to place the Pod on.
  >
  > `Pending` | The Pod has been accepted by the Kubernetes cluster, but one or more of the containers has not been set up and made ready to run. This includes time a Pod spends waiting to be scheduled as well as the time spent downloading container images over the network.
- 备注：第一条原文去掉了渲染模板标记 `{{< glossary_tooltip ... >}}` 及其换行，保留标题与正文的逐字文本；官方确认 requests 是调度决策输入，且“等待调度”只适用于尚未被分配到节点的 Pod；因此已运行 Pod 不会因模板中的 requests 改动而被重新调度，是对象生命周期与调度时机的推论。未找到“改 requests 不影响已运行 Pod 的调度”这一整句的官方直接表述；v1.37 的 in-place resize 文档说明 `/resize` 是运行后调整资源的路径，不等价于重写已调度 Pod 的原始调度决策。

### 7. `kubectl get endpointslice -l kubernetes.io/service-name=...` 作为排查入口的事实源出处
- 结论：`部分确认`
- 引用：`doc: concepts/services-networking/endpoint-slices.md#ownership @ v1.37`；`doc: reference/kubectl/quick-reference.md @ v1.37`
- 逐字原文：
  > In most use cases, EndpointSlices are owned by the Service that the endpoint slice object tracks endpoints for. This ownership is indicated by an owner reference on each EndpointSlice as well as a `kubernetes.io/service-name` label that enables simple lookups of all EndpointSlices belonging to a Service.
- 备注：官方确认 `kubernetes.io/service-name` 标签的用途是“简单查找属于某 Service 的所有 EndpointSlice”，这是该命令作为排查入口的对象模型依据；但 `kubectl get endpointslice -l kubernetes.io/service-name=...` 这条完整命令未在官方文档中逐字命中。检查过 `reference/kubectl/quick-reference.md`、`concepts/services-networking/endpoint-slices.md` 和 v1.37 官方文档目录。

### 8. Gateway 的 `Accepted` / `Programmed` 与 HTTPRoute 的 `ResolvedRefs` 状态条件在官方 `gateway.md` 中的逐字出处
- 结论：`无法确认`
- 引用：无
- 逐字原文：无
- 备注：检查了 v1.37 的 `concepts/services-networking/gateway.md`，以及 v1.35、v1.36 同名文档；三份文件都只出现小写动词 `programmed`，没有 `Accepted`、`Programmed` 状态条件或 `ResolvedRefs`。另检索了 v1.37 `reference/kubernetes-api/` 与 Calico 文档集合，也未找到这三个状态条件名的逐字出处。`gateway.md` 末尾把详细字段定义指向 Gateway API 上游规范，但该规范站点不在本轮只读事实源内。

### 19. HPA 更新目标 `scale` 子资源而非直接创建 Pod 的事实源表述
- 结论：`部分确认`
- 引用：`doc: reference/kubernetes-api/autoscaling/horizontal-pod-autoscaler-v2.md#horizontalpodautoscaler @ v1.37`；`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md#how-does-a-horizontalpodautoscaler-work @ v1.37`
- 逐字原文：
  > HorizontalPodAutoscaler is the configuration for a horizontal pod autoscaler, which automatically manages the replica count of any resource implementing the scale subresource based on the metrics specified.
  >
  > HorizontalPodAutoscaler to a single Deployment. The HorizontalPodAutoscaler
  > manages the `replicas` field of the Deployment. The deployment controller is responsible
  > for setting the `replicas` of the underlying ReplicaSets so that they add up to a suitable
  > number during the rollout and also afterwards.
- 备注：官方 API 文档确认 HPA 管理实现 `scale` 子资源的任意资源的副本数，概念页确认它找到 `scaleTargetRef` 并管理目标 Deployment 的 `replicas`，由 Deployment 控制器间接管理 ReplicaSet；但没有找到“HPA 调用 `/scale` 写入且从不直接创建 Pod”的完整逐字表述。v1.37 稀疏源码未包含 `pkg/controller/podautoscaler/`。

### 20. HPA 利用率以 CPU request 为分母的算法表述
- 结论：`已确认`
- 引用：`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md#support-for-resource-metrics @ v1.37`；`doc: reference/kubernetes-api/autoscaling/horizontal-pod-autoscaler-v2.md#metrictarget @ v1.37`
- 逐字原文：
  > With this metric the HPA controller will keep the average utilization of the pods in the scaling target at 60%. Utilization is the ratio between the current usage of resource to the requested resources of the pod.
  >
  > averageUtilization is the target value of the average of the resource metric across all relevant pods, represented as a percentage of the requested value of the resource for the pods.
  >
  > Then, if a target utilization value is set, the controller calculates the utilization
  > value as a percentage of the equivalent
  > [resource request](/docs/concepts/configuration/manage-resources-containers/#requests-and-limits)
  > on the containers in each Pod.
- 备注：概念页给出明确比值定义，API 参考给出“按 Pod 请求资源百分比”的字段语义。第三条来自 `#how-does-a-horizontalpodautoscaler-work` 段，补充了每个 Pod 内容器的计算口径。

### 21. `describe hpa` Conditions/Events 与 `kubectl get --raw /apis/metrics.k8s.io/...` 的事实源出处
- 结论：`部分确认`
- 引用：`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md#support-for-horizontalpodautoscaler-in-kubectl @ v1.37`；`doc: reference/kubernetes-api/autoscaling/horizontal-pod-autoscaler-v2.md#horizontalpodautoscalercondition @ v1.37`；`doc: tasks/debug/debug-cluster/resource-metrics-pipeline.md#metrics-api @ v1.37`
- 逐字原文：
  > You can create a new autoscaler using `kubectl create` command.
  > You can list autoscalers by `kubectl get hpa` or get detailed description by `kubectl describe hpa`.
  >
  > conditions is the set of conditions required for this autoscaler to scale its target, and indicates whether or not those conditions are met.
  >
  > Here is an example of the Metrics API request for a `minikube` node piped through `jq` for easier reading:
  > ```shell
  > kubectl get --raw "/apis/metrics.k8s.io/v1/nodes/minikube" | jq '.'
  > ```
- 备注：`describe hpa`、HPA Conditions 字段语义和 `kubectl get --raw /apis/metrics.k8s.io/...` 请求示例分别有官方出处；但未找到把 `describe hpa` 的 Events 段与“Conditions/Events 联合诊断”串起来的逐字段落。第三条稍作排版：保留原文命令代码行，省略了代码块外的空行。

### 22. metrics-server 采集周期与 kubelet restart 对采集的影响
- 结论：`部分确认`
- 引用：`doc: tasks/debug/debug-cluster/resource-metrics-pipeline.md#metrics-server @ v1.37`；`doc: reference/node/what-happens-on-restart.md#impact-of-a-kubelet-restart @ v1.37`；`doc: reference/instrumentation/node-metrics.md @ v1.37`
- 逐字原文：
  > The metrics-server fetches resource metrics from the kubelets and exposes them in the Kubernetes API server through the Metrics API for use by the HPA and VPA.
  >
  > The [kubelet](/docs/reference/command-line-tools-reference/kubelet/)
  > gathers metric statistics at the node, volume, pod and container level,
  > and emits this information in the
  > [Summary API](/docs/reference/kubelet-api/stats.v1alpha1/).
  >
  > If only the kubelet restarts, the containers that are already running **continue to run**. The kubelet re-establishes its view of the Node, and reconciles the running containers with the desired state.
- 备注：官方确认 metrics-server 从 kubelet 采集资源指标，且 kubelet 负责汇总指标；kubelet 重启文档说明容器继续运行且 kubelet 重建视图。未找到 metrics-server 的默认采集周期，也没有“kubelet restart 必然导致采集暂时失败/数据缺口”的逐字官方表述。检查过 `tasks/debug/debug-cluster/resource-metrics-pipeline.md`、`reference/instrumentation/node-metrics.md`、`reference/node/what-happens-on-restart.md` 和 v1.37 官方文档目录。
