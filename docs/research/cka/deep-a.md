# CKA 深度分析 A：Q1–Q4

本文件补齐 `scenario-split.md` 第 5.2 节五段式之外的 A/B/C/D 四块，判定标准见 `DECISIONS.md` 第 2.5.2 节。事实源与引用前缀见 `README.md`；`evidence-index.md` 中已销项的结论直接复用，不重新论证。

引用路径已在写作时逐条用 `Test-Path` / `Select-String` 核验；关键英文摘录给出行号以便主代理抽查。行号随版本漂移，正式文档引用只写路径与符号。

## Q1 HPA：apache-server 的 CPU 50%、1–4 个副本、缩容稳定窗口 30 秒

### A. 排错入口矩阵

| 阶段 | 可观察现象（报错文本/状态） | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| 1. 客户端提交 HPA | `error: the server doesn't have a resource type "horizontalpodautoscaler"`；`unknown flag: --cpu` | `kubectl -n autoscale get hpa apache-server -o yaml`；`kubectl autoscale --help` | 客户端 stderr | API 版本或客户端旗标问题，尚未进入控制循环。`behavior` 属 `autoscaling/v2`；`kubectl autoscale` 旗标随版本变化，题库原文明确要求先查 help |
| 2. metrics-server 采集 | `kubectl top pods` 报 `error: Metrics API not available` | `kubectl get apiservice v1beta1.metrics.k8s.io`；`kubectl -n kube-system get pod -l k8s-app=metrics-server` | `kubectl -n kube-system logs deploy/metrics-server` | 卡在指标采集/APIService 注册；HPA 尚未拿到指标。依据：HPA 读 `metrics.k8s.io`（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37`） |
| 3. HPA 读取目标与指标 | `TARGETS` 显示 `<unknown>/50%` | `kubectl -n autoscale get hpa apache-server`；`kubectl get --raw /apis/metrics.k8s.io/v1beta1/namespaces/autoscale/pods` | `kubectl -n autoscale describe hpa apache-server` 的 Conditions/Events | 卡在 metrics API 或目标对象，非扩缩策略。官方明确缺少 request 时 CPU utilization 未定义且 autoscale 不动作（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37` L98–101） |
| 4. 利用率分母 | `failed to get cpu utilization` / `missing request for cpu` | `kubectl -n autoscale get deploy apache-server -o yaml` 看容器 `resources.requests.cpu` | HPA Events | 卡在 Pod 资源定义：利用率按 request 的百分比计算，不是绝对核数或 limit 百分比（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37` L90–95） |
| 5. HPA 计算 desiredReplicas | 指标正常但副本数不动 | `kubectl -n autoscale describe hpa` 看 `ScalingActive` / `AbleToScale`；`kubectl -n autoscale get hpa -o jsonpath='{.status.currentReplicas} {.status.desiredReplicas}'` | HPA Conditions/Events | 卡在容忍度、min/max、稳定窗口回看或 `policies` 限制。默认容忍度 0.1（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37` L146）；同步周期默认 15s（同文件 L79 + `doc: reference/command-line-tools-reference/kube-controller-manager.md @ v1.37` 的 `--horizontal-pod-autoscaler-sync-period`）；稳定窗口是回看推荐值（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37` L488） |
| 6. HPA 写 `scale` 子资源 | `describe hpa` 出现 `failed to update scale` / scale subresource unavailable | `kubectl -n autoscale get deploy apache-server -o jsonpath='{.spec.replicas}'`；`kubectl -n autoscale get hpa apache-server -o yaml` 核对 `.status` | HPA Events；`kubectl get --raw /apis/apps/v1/namespaces/autoscale/deployments/apache-server/scale` | 卡在 scale 子资源写入。HPA 只更新目标 `scale` 子资源，不直接创建 Pod，也不改 Pod 模板（题库原文 q1 控制链；**事实源未命中逐字表述，归「未确认」**） |
| 7. Deployment/ReplicaSet 生成 Pod | Deployment 副本数已变但只 Running 2/4 | `kubectl -n autoscale get deploy,rs,pod -o wide`；`kubectl -n autoscale describe pod <name>` | Pod Events（`FailedScheduling` / `Insufficient cpu`） | **不属于本场景**，转 `scheduler-filter-score` 或 `storage-provision-bind-mount`。复用关系见 D 节 |

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 改 HPA 对象（阈值/窗口/策略） | 不直接改动任何 Pod；后续决策按新参数执行，副本数不会立刻跳变 | 例行 | 稳定窗口与容忍度决定决策时机（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37`）；沿用 `evidence-index.md` hpa 段「只影响后续决策」 |
| 改目标 Pod 的 CPU request | 运行中 Pod 不会被重新调度或重建；利用率分母变化影响 HPA 后续判断。若 request 改在 Pod 模板里，会走滚动更新 → 旧 Pod 被替换（Pod 重建）；直接改运行中 Pod 的 request 通常不可行 | 例行（模板变更）；不例行（分母语义变化改变扩缩行为） | request 是利用率分母（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37` L90–95）；改 Pod 模板触发新 RS（`doc: concepts/workloads/controllers/deployment.md @ v1.37` L36） |
| 升级/重启 kubelet（不改版本） | 已运行容器继续运行，节点临时 NotReady；readiness 默认保持。metrics-server 采集短时受影响无逐字出处 | 例行 | `doc: reference/node/what-happens-on-restart.md @ v1.37 :: Impact of a kubelet restart`（L20–）；`change-catalog.md` 条目 10。metrics 采集影响归「未确认」 |
| 升级 kubelet（minor） | 所有容器重启（container spec hash 变），必须先 drain；Pod 被驱逐重建 | 例行（标准流程），但影响面为全节点 | `doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37` L44/L53；`change-catalog.md` 条目 2 |
| 升级/重启 containerd | 不销毁运行中容器；重启窗口内 `exec` 探针失败、init container 可能重跑，节点临时 NotReady。HPA 指标管线不受直接影响 | 例行（重启）；升级属不例行但重要 | `change-catalog.md` 条目 8 + `doc: reference/node/what-happens-on-restart.md @ v1.37 :: Impact of a container runtime restart` |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| HPA 对象创建与字段校验 | 主干 | — | 题库原文 q1 |
| metrics-server 采集 → APIService `metrics.k8s.io` | 主干 | — | HPA 读 metrics API 是前提（`doc: concepts/workloads/autoscaling/horizontal-pod-autoscale.md @ v1.37`） |
| HPA controller 读取指标并算利用率 | 主干 | — | 同文件 L88–95 |
| 利用率以 request 为分母（缺 request 则不动作） | 分支 | 仅当 `metrics[].target.type: Utilization` 且目标容器无 request 时触发「不动作」 | 同文件 L98–101 |
| 容忍度判断（比值接近 1.0 跳过） | 主干 | — | 同文件 L146 |
| 缩容稳定窗口回看推荐值 | 分支 | 仅 scaleDown 时生效 | 同文件 L488；`behavior.scaleDown` 由题目显式指定 |
| `behavior.scaleDown.policies` 限制单次变化 | 分支 | 仅配置了 policies 时生效 | 题库原文 q1（默认伸缩无限制）；事实源见同文件 L533 附近 |
| 写 `scale` 子资源 → Deployment/ReplicaSet | 主干 | — | 题库原文 q1 控制链（逐字引用归未确认） |
| 新 Pod 调度与卷绑定 | 分支 | 仅当 HPA 实际增加副本且新 Pod Pending 时进入本分支；归其他场景 | 题库原文 q1 诊断分支第 5 条 |

### D. 跨场景复用关系

- **跳转 tag（唯一）**：`hpa-autoscale-loop`。核心考点是「指标 → 利用率 → desiredReplicas → scale 子资源」闭环，不是 API 写入或 Pod 模板滚动更新。
- **复用 start-pod**：HPA 调大副本后新 Pod 的拉起链复用 `start-pod` 的步骤 1–13（进程级到 shim/runc）。本场景不重复定义。
- **复用 scheduler-filter-score**：新 Pod Pending 且 `FailedScheduling` 时转 `scheduler-filter-score`，复用其 Filter/Score/PostFilter 链。
- **复用 storage-provision-bind-mount**：新 Pod 因 PVC Pending 卡住时转该场景，复用 WFFC 等待分支。
- **复用 deployment-rollout**：如果 request 改在 Pod 模板里，会触发滚动更新，复用其「模板哈希 → 新 RS → 新 Pod」链；但 HPA 本身不改 Pod 模板。

### E. 现有五段式的补充与纠正

无。`scenario-split.md` Q1 五段式对「三个时间尺度」「request 分母」「HPA 调大后 Pending 不属于本场景」的判断均准确。本次新增的实际命令入口（`kubectl top`、`get --raw`、`describe hpa` Conditions）已补入 A 节。

## Q2 Ingress：example.org/echo 转发到 echoserver-service:8080

### A. 排错入口矩阵

| 阶段 | 可观察现象（报错文本/状态） | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| 1. Ingress 对象写入 | `error: the server doesn't have a resource type "ingress"`；`unknown field "pathType"` | `kubectl -n sound-repeater get ingress echo -o yaml` | kubectl stderr / API 返回 | 卡在 API 版本或字段校验；尚未进入 controller。`pathType` 必填，漏写校验失败（`doc: concepts/services-networking/ingress.md @ v1.37` L186–188） |
| 2. IngressClass 选择 | Ingress 存在但 controller 没加载；`describe ingress` Events 无规则加载记录 | `kubectl get ingressclass -o custom-columns=NAME:.metadata.name,CONTROLLER:.spec.controller`；`kubectl -n sound-repeater get ingress echo -o jsonpath='{.spec.ingressClassName}'` | `kubectl -n <ingress-ns> logs deploy/<controller>` 的 watch/同步日志 | 卡在 class 匹配。Ingress 要工作必须有 controller，且 controller 只处理自己负责的类（`doc: concepts/services-networking/ingress-controllers.md @ v1.37` L5；`doc: concepts/services-networking/ingress.md @ v1.37` L111） |
| 3. 外部入口可达性 | `Connection refused` / 超时 | `kubectl -n <ingress-ns> get svc <controller-svc>`；`ss -lntp | grep <port>` | controller Pod 日志；节点防火墙 | 卡在 controller 的 Service/NodePort/LoadBalancer，不是 Ingress 规则。题库原文 q2 诊断分支第 3 条 |
| 4. Host + Path 匹配 | HTTP 404 | `curl -v -H 'Host: example.org' http://<INGRESS_ADDR>/echo`；`curl --resolve example.org:80:<ADDR> http://example.org/echo` | controller access log / error log | 卡在 host/path 或 class 不匹配。未匹配时流量走默认后端或返回 404（`doc: concepts/services-networking/ingress.md @ v1.37` L151）；`Prefix` 按 `/` 分段匹配 |
| 5. Service 端口解析 | 404/503 且规则已加载 | `kubectl -n sound-repeater describe svc echoserver-service` | controller 日志中的后端解析错误 | 卡在 Service `port` vs `targetPort`。Ingress backend 写的是 Service port，Service 再映射到 targetPort（`doc: concepts/services-networking/service.md @ v1.37` L130–131） |
| 6. EndpointSlice / Pod Ready | HTTP 503 Service Unavailable | `kubectl -n sound-repeater get endpointslice -l kubernetes.io/service-name=echoserver-service`；`kubectl -n sound-repeater get pod -o wide` | Pod Events；controller 日志的 upstream 错误 | 卡在后端无可用 Endpoint。Kubernetes 随 Service selector 匹配的 Pod 变化更新 EndpointSlice（`doc: concepts/services-networking/service.md @ v1.37` L91/L123） |
| 7. 后端 Pod 实际监听 | 502 / connection refused（Endpoint 有 IP 但不监听） | `kubectl -n sound-repeater exec <pod> -- netstat -lntp` 或 `curl <podIP>:<targetPort>` | 容器 stdout/stderr | 卡在应用进程，不在 K8s 对象层。题库原文 q2 未展开，但属于「Service 端口语义」的末端；依据 `doc: concepts/services-networking/service.md @ v1.37` 的端口映射语义 |

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 新增/修改 Ingress 规则 | 不改动任何 Pod；只改变 controller 的代理配置与后续流量匹配 | 例行 | Ingress 只是规则，controller 才实现流量入口（`doc: concepts/services-networking/ingress-controllers.md @ v1.37` L5）；沿用 `evidence-index.md` service-traffic 段「改 Ingress 不重启 Pod」 |
| 升级/重启 Ingress controller | 不重启后端业务 Pod；重启窗口内入口流量中断或 503，规则重新加载后恢复 | 例行（controller 通常是 Deployment） | controller 本身是工作负载，升级走 `deployment-rollout`；业务 Pod 不受影响是 controller 与后端解耦的直接结果。题库原文 q2 明确 controller 是独立 Pod |
| 改 Service selector / port | 不重启 Pod；selector 变化会改变 EndpointSlice，port 变化改变后端解析，可能立刻造成 503 | 例行 | EndpointSlice 随 selector 匹配变化更新（`doc: concepts/services-networking/service.md @ v1.37` L123） |
| 改后端 Deployment（标签/镜像/配置） | 触发滚动更新，旧 Pod 被替换（Pod 重建）；Ingress 本身不变 | 例行 | `doc: concepts/workloads/controllers/deployment.md @ v1.37` L36；复用 `deployment-rollout` |
| 升级/重启 kubelet 或 containerd | kubelet 重启：容器继续运行、readiness 默认保持；containerd 重启：不销毁容器但 `exec` 探针失败可让 readiness flapping，从而把 Pod 短暂摘出 EndpointSlice | 例行（重启） | `doc: reference/node/what-happens-on-restart.md @ v1.37`；`change-catalog.md` 条目 8/10 |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| Ingress 对象写入 apiserver | 主干 | — | 题库原文 q2 |
| IngressClass 选择与 controller watch | 主干 | — | `doc: concepts/services-networking/ingress-controllers.md @ v1.37` L5 |
| controller 生成代理配置 | 主干 | — | 题库原文 q2 控制链；controller 实现细节不写函数级 |
| `host` + `path` 匹配 | 主干 | — | `doc: concepts/services-networking/ingress.md @ v1.37` L151 |
| `defaultBackend` 兜底 | 分支 | 仅 Ingress 无规则或未匹配时 | `doc: concepts/services-networking/ingress.md @ v1.37` L141/L151；本题未要求 |
| Service port → targetPort 映射 | 主干 | — | `doc: concepts/services-networking/service.md @ v1.37` L130–131 |
| EndpointSlice Ready 过滤 | 主干 | — | `doc: concepts/services-networking/service.md @ v1.37` L91/L123 |
| TLS / rewrite | 分支 | 仅配置 TLS 或 controller 特定注解时；本题明确不要求 | 题库原文 q2「没有要求 TLS，也没有要求 rewrite」 |
| 后端 Pod 实际端口监听 | 主干（末端） | — | 端口映射语义的终点；不写实现级细节 |

### D. 跨场景复用关系

- **跳转 tag（唯一）**：`service-traffic`。核心是外部流量经入口到 Service/Pod 的链路。
- **复用 service-traffic 的 Service → EndpointSlice → Pod 段**：Q2 的 5–7 阶段就是 q05 的 Service 链，不在本场景重复定义。
- **复用 api-write-failure**：阶段 1 的 API 校验/写入失败归该场景。
- **复用 deployment-rollout**：controller 自身升级或后端 Deployment 改动触发滚动更新时复用。
- **与 q09 的关系**：q09 是同一条 `service-traffic` 链把入口层从 Ingress 换成 Gateway，不另造场景（`scenario-split.md` 2.1 已定）。

### E. 现有五段式的补充与纠正

无。现有五段式对 404/503/连接拒绝三层判断、Service port 语义、IngressClass 现场核对均准确。本次补入的具体命令入口已写入 A 节。

## Q3 Sidecar：为 synergy-leverager 增加日志流式容器

### A. 排错入口矩阵

| 阶段 | 可观察现象（报错文本/状态） | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| 1. Deployment 模板变更 | `edited` 但新 Pod 未出现；`rollout status` 卡住 | `kubectl -n <ns> get deploy synergy-leverager -o yaml`；`kubectl -n <ns> rollout status deployment/synergy-leverager` | `kubectl -n <ns> describe deploy synergy-leverager` 的 Events | 卡在模板变更是否生效。更新 PodTemplateSpec 会创建新 ReplicaSet 并受控替换 Pod（`doc: concepts/workloads/controllers/deployment.md @ v1.37` L36） |
| 2. 新 Pod 创建（多容器 + 卷） | Pod 不是 `2/2 Running`；`FailedMount` / `ImagePullBackOff` | `kubectl -n <ns> describe pod <pod>`；`kubectl -n <ns> get pod -o wide` | Pod Events；`journalctl -u kubelet`（节点侧挂载失败） | 卡在 kubelet/运行时拉起阶段，复用 `start-pod`。题库原文 q3 诊断分支第 1 条 |
| 3. emptyDir 双侧挂载 | sidecar `can't open ... No such file or directory`；两个容器 `/var/log` 内容不同 | `kubectl -n <ns> exec <pod> -c sidecar -- ls -l /var/log`；`kubectl -n <ns> exec <pod> -c <app> -- ls -l /var/log`；`kubectl -n <ns> get pod <pod> -o jsonpath='{.spec.volumes}{"\n"}{.spec.containers[*].volumeMounts}{"\n"}'` | 容器 stdout/stderr | 卡在卷定义或挂载点：emptyDir 在 Pod 分配到节点时初始化，Pod 从节点移除时删除；容器崩溃时卷内容保留（`doc: concepts/storage/volumes.md @ v1.37` L137、L41）。两个容器必须各自挂载同一个卷 |
| 4. 普通 sidecar 启动竞态 | sidecar `CrashLoopBackOff`；`--previous` 日志显示文件不存在 | `kubectl -n <ns> logs <pod> -c sidecar --previous`；`kubectl -n <ns> logs <pod> -c <app> --tail=20` | sidecar 容器 stdout/stderr | 卡在启动顺序：`tail -f` 遇到不存在的文件会退出；普通 `containers` 不保证顺序。原生 sidecar 是 init container 的特例且 v1.29 起默认启用（`doc: concepts/workloads/pods/sidecar-containers.md @ v1.37` L25/L31），但本题要求普通容器 |
| 5. sidecar 搬运日志到 stdout | sidecar Running 但 `kubectl logs -c sidecar` 没内容 | `kubectl -n <ns> exec <pod> -c <app> -- sh -c 'echo cka-sidecar-test >> /var/log/synergy-leverager.log'`；`kubectl -n <ns> logs <pod> -c sidecar --tail=5` | 容器 stdout；节点日志代理 | 卡在文件内容/缓冲/轮转/容器选择。流式 sidecar 从文件读日志并写到自己的 stdout，kubectl logs 由 kubelet 处理 stdout/stderr（`doc: concepts/cluster-administration/logging.md @ v1.37` L284–310） |
| 6. 多容器日志读取 | `kubectl logs` 报需指定容器，或默认读到主容器 | `kubectl -n <ns> logs <pod> -c sidecar --tail=20` | — | 卡在命令层：多容器 Pod 必须 `-c` 指定；不属于 K8s 控制链故障 |
| 7. emptyDir 生命周期误判 | 滚动更新或 Pod 删除后旧日志消失 | `kubectl -n <ns> get pod -o wide` 对比新旧 Pod UID | — | 不是故障：emptyDir 随 Pod 从节点移除而删除；滚动更新产生新 Pod，得到新卷。需要跨 Pod 保留时用 PVC 或集中日志，不能靠 emptyDir（`doc: concepts/storage/volumes.md @ v1.37` L137） |

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 改 Deployment Pod 模板（加容器/卷挂载） | 旧 Pod 被新 Pod 替换（Pod 重建），emptyDir 随之丢失；`maxSurge`/`maxUnavailable` 控制替换节奏 | 例行 | `doc: concepts/workloads/controllers/deployment.md @ v1.37` L36；`doc: concepts/storage/volumes.md @ v1.37` L137 |
| 换 sidecar 镜像（如 `busybox:stable` 改 tag） | 同上，属于 Pod 模板变更 → Pod 重建 | 例行 | 同上 |
| 改 sidecar 命令但不改 Pod 模板 | 运行中 Pod 不受影响，不可行；需要重建 Pod 才生效 | — | 容器 command 在 Pod spec 中，运行中不随对象外修改变化；题库原文 q3「除必要卷挂载外不修改现有容器」 |
| 升级/重启 containerd | 不销毁运行中容器；重启窗口内 `exec` 探针失败、init container 可能重跑。对多容器 Pod 的每个 shim 分组容器同理 | 例行（重启） | `change-catalog.md` 条目 8；shim 按 Pod 分组（`ctd: cmd/containerd-shim-runc-v2/manager/manager_linux.go :: groupLabels`） |
| 节点 reboot | 节点上所有容器先停止；disk-backed emptyDir 在 Pod 未被驱逐/删除时可存活，memory-backed emptyDir 总是丢失 | 不例行但重要；需 cordon + drain | `change-catalog.md` 条目 11（含 emptyDir 分支） |
| 升级 kubelet（minor） | 所有容器重启（spec hash 变），必须先 drain；Pod 重建时 emptyDir 丢失 | 例行（标准流程） | `doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37` L53；`change-catalog.md` 条目 2 |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| Deployment 模板变更 → 新 RS | 主干 | — | `doc: concepts/workloads/controllers/deployment.md @ v1.37` L36 |
| kubelet 拉起新 Pod（含卷挂载） | 主干 | — | 内部到 shim/runc 的进程级段复用 `start-pod` |
| emptyDir 在 Pod 级创建 | 主干 | — | `doc: concepts/storage/volumes.md @ v1.37` L137 |
| 两个容器各自 `volumeMounts` 引用同一卷 | 主干 | — | 题库原文 q3；只给 sidecar 挂载会看不到文件 |
| 普通容器启动竞态 | 分支 | 主容器未先创建文件时 `tail -f` 退出 | `doc: concepts/workloads/pods/sidecar-containers.md @ v1.37` L25/L31 说明原生 sidecar 是有序特例 |
| 日志轮转（rename 方式） | 分支 | 应用按 rename 轮转时，`tail -f` 继续读旧 inode | 题库原文 q3「题目命令固定为 -f」，属容器运行细节；未额外引入事实源 |
| `2/2 Running` 后的写入验证 | 主干（验收） | — | 题库原文 q3 验证分支 |
| 跨 Pod 日志保留 | 分支 | 仅在讨论持久化方案时触发；本题不涉及 | `doc: concepts/storage/volumes.md @ v1.37` L137 |

### D. 跨场景复用关系

- **跳转 tag（唯一）**：`deployment-rollout`。核心动作是改 Deployment Pod 模板触发滚动更新。
- **复用 start-pod 步骤 7（卷挂载）与 12a–12d（镜像拉取 → shim → runc）**：新 Pod 的拉起链不重复定义，只在这里登记。
- **复用 scheduler-filter-score**：滚动更新期间新 Pod Pending 且 `FailedScheduling` 时转该场景。
- **与 storage-provision-bind-mount 的边界**：emptyDir 是 Pod 级临时卷，不走 PVC/PV 绑定链；本题不归存储场景。

### E. 现有五段式的补充与纠正

无。现有五段式对 emptyDir 生命周期、双侧挂载、`kubectl logs -c`、竞态的说明均准确。本次把每类现象补上具体判定命令与日志位置。

## Q4 StorageClass：ran-local-path、WaitForFirstConsumer、默认类

### A. 排错入口矩阵

| 阶段 | 可观察现象（报错文本/状态） | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| 1. StorageClass 对象写入 | apply 报注解类型错误；`error: cannot convert "true" to boolean` | `kubectl get storageclass ran-local-path -o yaml`；`kubectl get storageclass ran-local-path -o jsonpath='{.provisioner}{" "}{.volumeBindingMode}{"\n"}'` | kubectl stderr / API 返回 | 卡在对象字段：默认类注解值必须是字符串 `"true"`；`provisioner` / `volumeBindingMode` 必须准确。题库原文 q4 强调注解加引号 |
| 2. 默认类唯一性 | `kubectl get sc` 出现两个 `(default)` | `kubectl get sc`；`kubectl get sc -o jsonpath='{range .items[?(@.metadata.annotations.storageclass\.kubernetes\.io/is-default-class=="true")]}{.metadata.name}{"\n"}{end}'` | — | 卡在默认类管理：多个默认类并存时，未指定 `storageClassName` 的 PVC 使用**最近创建**的默认类（`doc: concepts/storage/storage-classes.md @ v1.37` L60–63） |
| 3. provisioner 是否真的存在 | PVC 一直 Pending，事件提示 provisioner 不存在/制备失败 | `kubectl get deploy -A | grep local-path`；`kubectl get sc ran-local-path -o jsonpath='{.provisioner}'` | provisioner Pod 日志 | 卡在 provisioner 未安装：StorageClass 只是声明，创建它不会自动安装 provisioner（题库原文 q4；事实源见 `doc: concepts/storage/storage-classes.md @ v1.37` 的 provisioner 字段语义） |
| 4. PVC 类选择 | PVC Pending，事件提示 `storageclass not found` 或类不匹配 | `kubectl get pvc -A`；`kubectl get pvc <name> -o jsonpath='{.spec.storageClassName}'` | PVC Events | 卡在类绑定：省略 `storageClassName` 可被默认类填充；显式 `""` 表示无类，绕过默认（题库原文 q4） |
| 5. WFFC 等待 first consumer | PVC Pending，无消费者 → 正常等待；**不要引用题库里那条未经官方核实的事件文本** | `kubectl get pvc -A`；`kubectl describe pvc <name>` 看 Events 实际输出 | PVC Events（以现场实际文本为准） | 卡在 WFFC 的预期等待：官方只确认 WFFC 会 `delay the binding and provisioning ... until a Pod using the PersistentVolumeClaim is created`（`doc: concepts/storage/storage-classes.md @ v1.37` L183）。`waiting for first consumer to be created before binding` 在事实源 0 命中（evidence-index #16），不作为原文引用 |
| 6. Pod 用 `nodeName` 绕过调度器 | PVC 一直 Pending，即使有 Pod 使用也不制备 | `kubectl get pod <name> -o jsonpath='{.spec.nodeName}{"\n"}'` | Pod Events / PVC Events | 卡在 WFFC + nodeName 组合：官方明确 WFFC 时不要用 `nodeName`，会绕过调度器且 PVC 保持 pending（`doc: concepts/storage/storage-classes.md @ v1.37` L203–205） |
| 7. 制备/绑定后的卷拓扑约束 | PVC Bound 但 Pod 调度不到 PV 所在节点 | `kubectl get pv -o wide`；`kubectl describe pv <name>` 看 nodeAffinity；`kubectl describe pod <name>` 看 `FailedScheduling` | Pod Events | 卡在 local PV 的 nodeAffinity 与 Pod 调度耦合；转 `scheduler-filter-score`。WFFC 按拓扑选择/制备卷（`doc: concepts/storage/storage-classes.md @ v1.37` L185–193）；nodeAffinity 细节未逐字命中（evidence-index 未确认），按已确认的「按拓扑制备」写 |
| 8. kubelet 挂载 | Pod `FailedMount` / `WaitForAttachAndMount` | `kubectl describe pod <name>`；`journalctl -u kubelet` | Pod Events + kubelet 日志 | 卡在 kubelet 挂载阶段，复用 `start-pod` 步骤 7。题库原文 q4 只是 StorageClass 配置，不展开挂载链 |

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 新建 StorageClass | 不改动任何 PVC/Pod；只影响此后引用该类或未指定类走默认的 PVC | 例行 | 依据题库原文 q4；官方默认类语义见 `doc: concepts/storage/storage-classes.md @ v1.37` L60–63 |
| 新增/切换默认 StorageClass | 只影响之后创建且未显式指定类的 PVC；已有 PVC 不被主动改写 | 例行 | `doc: concepts/storage/storage-classes.md @ v1.37` L60–63；沿用 `evidence-index.md` storage 段结论 |
| 改 `volumeBindingMode` | **该字段不可原地改**（源码注释 `an update to volume binding mode is not allowed`）；只能删旧类重建，影响之后新建的 PVC | 不例行但重要（字段不可变 + 影响后续制备） | `src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange`（evidence-index #17 结论反转，已核验） |
| 改 provisioner / reclaimPolicy / allowVolumeExpansion 等字段 | 运行中 Pod 不受影响；后续制备行为按新字段执行 | 例行 | StorageClass 是制备策略对象，不直接持有运行中 Pod；依据 `doc: concepts/storage/storage-classes.md @ v1.37` 的字段语义 |
| 删除/重建 PVC 指向指定 PV | 会影响正在使用该卷的工作负载，存在数据风险；需先确认数据归属 | 不例行但重要（数据风险） | 沿用 `evidence-index.md` storage 段「有数据风险的操作」；官方逐字表述未命中，归未确认 |
| 升级/重启 kubelet | 运行中容器继续运行；不会重新触发 PVC 绑定 | 例行 | `doc: reference/node/what-happens-on-restart.md @ v1.37 :: Impact of a kubelet restart`；change-catalog 条目 10 |
| 升级 kubelet（minor） | 所有容器重启（spec hash 变），必须先 drain；Pod 重建时原卷重新挂载 | 例行（标准流程） | `doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37` L53；change-catalog 条目 2 |
| 升级/重启 containerd | 不销毁运行中容器；重启窗口 `exec` 探针失败、init container 可能重跑，卷挂载操作被延迟 | 例行（重启） | `change-catalog.md` 条目 8；`doc: reference/node/what-happens-on-restart.md @ v1.37` |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| StorageClass 对象创建与字段校验 | 主干 | — | 题库原文 q4 |
| 默认类注解设置与旧默认清理 | 分支 | 仅当集群已有默认 StorageClass 时触发清理 | 题库原文 q4「不要假定新默认会自动替换旧默认」；多默认规则见 `doc: concepts/storage/storage-classes.md @ v1.37` L60–63 |
| PVC 创建（省略类走默认 / 显式类 / 显式 `""`） | 主干 | — | 题库原文 q4；默认类填充与无类静态绑定二分 |
| provisioner 观察 PVC 并制备 PV | 主干 | — | `doc: concepts/storage/storage-classes.md @ v1.37` 的 provisioner 字段语义 |
| WFFC 等待 first consumer | 主干 | — | `doc: concepts/storage/storage-classes.md @ v1.37` L183 |
| Pod 调度触发制备/绑定 | 主干 | — | 同文件 L183–193（按拓扑选择/制备卷） |
| `nodeName` 绕过调度器 | 分支 | 仅当 Pod spec 用 `nodeName` 指定节点时 | `doc: concepts/storage/storage-classes.md @ v1.37` L203–205 |
| local PV nodeAffinity 约束 Pod 落点 | 分支 | 仅当 PV 带 nodeAffinity 时影响调度 | 同文件 L185–193 的拓扑结论；逐字细节未命中 |
| kubelet 挂载 | 分支 | 仅在 Pod 落到节点后，归 `start-pod` | 题库原文 q4 不展开挂载链 |

### D. 跨场景复用关系

- **跳转 tag（唯一）**：`storage-provision-bind-mount`。核心是制备/绑定时机与默认类管理，不是模板滚动更新或通用调度。
- **复用 scheduler-filter-score**：卷制备/绑定与 Pod 调度耦合段（阶段 6–7）；q08 的静态绑定与 nodeAffinity 段同样复用该场景。
- **复用 start-pod 步骤 7**：kubelet 挂载卷段，不重复定义。
- **复用 deployment-rollout**：若 PVC 被某个 Deployment 使用且模板变更触发滚动更新，新 Pod 会再次走制备/绑定链；但 Q4 本题「不得修改现有 Deployment 和 PVC」，不触发。
- **与 q08 的关系**：Q4 是链上游（StorageClass 配置），q08 是链下游（PVC 静态命中现有 PV + 挂载），两题共用同一跳转场景，不是两个场景。

### E. 现有五段式的补充与纠正

无。`scenario-split.md` Q4 五段式已包含两条重要纠正（#16 事件文本 0 命中、#17 `volumeBindingMode` 不可原地改），本次严格沿用；补入的具体判定命令与日志位置写入 A 节。

## 未确认与待主代理抽查

1. Q1 阶段 6「HPA 更新 `scale` 子资源而非直接创建 Pod」沿用题库原文 q1 控制链，四个事实源未命中逐字表述（`evidence-index.md` 未确认项 19）。已在 A 节标注，未当官方原文引用。
2. Q1 阶段 2/3 的 `kubectl top`、`kubectl get --raw /apis/metrics.k8s.io/...`、`describe hpa` Conditions/Events 为题库原文 q1 的诊断命令，四个事实源未逐字命中（`evidence-index.md` 未确认项 21）。作为「判定命令」保留，不作为官方机制原文。
3. Q1 变更表中「metrics-server 采集受 kubelet 重启短期影响」没有逐字事实源（`evidence-index.md` 未确认项 22）；本文未写为断言，只在依据栏标注归未确认。
4. Q2 阶段 1 的 API 报错文本、阶段 7 的 `netstat` 命令来自题库原文 q2 与通用排错常识，非官方逐字出处。已标为判定命令而非机制依据。
5. Q3 日志轮转（rename + `tail -f` 旧 inode）来自题库原文 q3，未额外引入事实源；已标为分支细节。
6. Q4 PVC 事件文本 `waiting for first consumer to be created before binding` 在事实源 0 命中（evidence-index #16）。本文明确写「不要引用」，改用「以 PVC Events 实际输出为准」。
7. Q4 `volumeBindingMode` 字段不可原地改来自源码注释（evidence-index #17），比原命题更强；本文按「不可原地改」写，未写「只影响未绑定 PVC」的无出处版本。

所有新写入的命令与字段名均来自题库原文或已核验文档；未新增未经核实的官方引用。
