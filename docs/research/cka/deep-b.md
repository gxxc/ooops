# CKA 题目深度分析 B：q05–q10

本文件补齐 `scenario-split.md` 第 5.2 节五段式之外的四块（验收标准见 `DECISIONS.md` §2.5.2）：

- **A. 排错入口矩阵**：现象 → 判定命令 → 日志/事件位置 → 卡在哪一层
- **B. 变更影响半径**：变更作用点 → 对运行中 Pod 的可观察后果 → 分类 → 依据
- **C. 主干 / 分支轻重**：唯一人工维度是 `主干` / `分支`，分支必须写触发条件
- **D. 跨场景复用关系**：跳转 tag 只有一个，但写清段落复用
- **E. 现有五段式的补充与纠正**：只写 5.2 的错漏

引用约定：`doc:` 为 Kubernetes 官方文档（默认 v1.37，`D:\ai-work\repos\.refs\kubernetes-website\v1.37\content\en\docs`）；`calico:` 为 `D:\ai-work\repos\.refs\calico-docs\tigera-main` 的 `calico_versioned_docs/version-3.32` 目录（扩展名 `.mdx`）。`change-catalog #N` 指 `cka/change-catalog.md` 的条目编号；`指南 qXX` 指用户提供的 `D:\ai-work\home\docs\CKA题库原理与运维指南.md`。**指南与题库原文是用户提供的合法输入，但不等同官方事实源；凡是官方事实源未逐字命中的命令或行为，均在表后「引用与未确认」段明确标注，不伪装成已确认。**

已知结论直接沿用 `evidence-index.md`，不重新论证。特别注意：

- Gateway 的 `Accepted` / `Programmed` / `ResolvedRefs` 三个状态条件名在 v1.35/36/37 的 `gateway.md` 中均未逐字命中（未确认 #8），本文件的 q09 **不把它们当作官方条件名引用**，统一写为「Gateway/Route 的 `status.conditions`，以实际输出为准」。
- Helm 文档不在本轮事实源内（未确认 #12），q07 的 Helm 命令语义以「指南 q07」标注，不虚构成官方引用。
- PVC 事件文本 `waiting for first consumer to be created before binding` 0 命中（未确认 #16），q08 不引用该文本。

---

## q05 Service：声明容器端口并用 NodePort 暴露

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志 / 事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| ① 模板变更 | `deployment.apps/front-end edited`，但 Pod 没换 | `kubectl -n spline-reticulator rollout status deployment/front-end`；`kubectl -n spline-reticulator get rs -l app=front-end` | `kubectl -n spline-reticulator describe deployment front-end` 的 Events | `edited` 只是 API 接受写操作；滚动更新未完成，后面所有 Service 排错都提前失败。`指南 q05` |
| ② 容器声明端口 | Service 有了，但容器内没监听 80 | `kubectl -n spline-reticulator exec <pod> -- ss -lntp`；`kubectl -n spline-reticulator logs <pod> -c nginx` | 容器 stdout：`kubectl logs <pod> -c nginx` | `containerPort` 只是声明性元数据，不打开端口、不改防火墙；真正监听的是 nginx 进程。`doc: concepts/services-networking/service.md @ v1.37` |
| ③ selector 匹配 | Service 存在但 EndpointSlice 为空 | `kubectl -n spline-reticulator get pods --show-labels`；`kubectl -n spline-reticulator get service front-end-svc -o jsonpath='{.spec.selector}'`；`kubectl -n spline-reticulator get endpointslice -l kubernetes.io/service-name=front-end-svc` | `kubectl describe service front-end-svc`（无直接日志，靠对象状态） | selector 写错或 Pod 标签不符 → EndpointSlice 无后端；Service 按 selector 维护后端集合（`doc: concepts/services-networking/service.md @ v1.37`）。 |
| ④ Ready 过滤 | Pod Running 但 EndpointSlice 仍无该 Pod 地址 | `kubectl -n spline-reticulator get pods -o custom-columns=NAME:.metadata.name,READY:.status.containerStatuses[*].ready`；`kubectl -n spline-reticulator describe pod <pod>` | Pod Events；`journalctl -u kubelet` | EndpointSlice 只收 Ready Pod；`Running` 不等于 `Ready`。`指南 q05`；readiness 驱动 EndpointSlice 的官方表述见 `doc: reference/node/what-happens-on-restart.md @ v1.37`。 |
| ⑤ kube-proxy 编程 | ClusterIP 通，NodePort 不通 | `kubectl -n kube-system get pods -l k8s-app=kube-proxy -o wide`；`curl -sS -m 5 http://<clusterIP>:80/`；`curl -sS -m 5 http://<nodeIP>:<nodePort>/` | `kubectl -n kube-system logs -l k8s-app=kube-proxy`；`journalctl -u kubelet`（节点级错误） | ClusterIP 规则已编程但 NodePort 未生效或被拦截，查 kube-proxy、节点防火墙/安全组。`doc: concepts/services-networking/service.md @ v1.37 :: Type NodePort` |
| ⑥ 流量策略 | 只有部分节点能访问 NodePort | `kubectl -n spline-reticulator get service front-end-svc -o jsonpath='{.spec.externalTrafficPolicy}'`；逐节点 curl | `kubectl -n kube-system logs -l k8s-app=kube-proxy` | `externalTrafficPolicy: Local` 时无本地 Endpoint 的节点不转发；`指南 q05`，`doc: concepts/services-networking/service.md @ v1.37` 的 NodePort 段支撑策略存在。 |
| ⑦ 后端端口 | EndpointSlice 有地址，但连接被拒绝 | `kubectl -n spline-reticulator get endpointslice <name> -o yaml` 看 `ports[].port`；`kubectl -n spline-reticulator exec <pod> -- ss -lntp` | 容器 stdout | `targetPort` 错或应用只监听 `127.0.0.1`；`port` 是 Service 虚拟端口，`targetPort` 才是 Pod 侧端口。`指南 q05` |

**引用与未确认**：

- `kubectl get endpointslice -l kubernetes.io/service-name=...` 作为具体排查入口、`journalctl -u kubelet` 与 `kubectl logs -l k8s-app=kube-proxy` 作为日志位置，**均未在四个事实源中逐字命中**，出处是 `指南 q05` 与运维常识；`evidence-index.md` 未确认 #7 已登记。按纪律不作为官方引用，但作为可执行的排错入口保留。
- Service selector / NodePort / externalTrafficPolicy 的对象语义有 `doc: concepts/services-networking/service.md @ v1.37` 支撑（selector 段 L68/L122，Type NodePort 段），「EndpointSlice 只收 Ready Pod」的逐字表述未命中，标为 `指南 q05`。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 修改 Deployment Pod 模板（`containerPort`） | **Pod 重建**（新 ReplicaSet → 新 Pod → 旧 Pod Terminating），但 Service 的后端要等新 Pod Ready 才恢复 | 例行（标准滚动更新） | `指南 q05`；`change-catalog` 未收录「改 Pod 模板」这一类 → 按「未确认」处理，不虚构 change-catalog 条目 |
| 改 Service `selector` / `port` / `targetPort` | **不重启 Pod**；只改变新流量的匹配与转发，旧连接靠既有 conntrack 维持（后者事实源未逐字命中，标未确认） | 例行 | `doc: concepts/services-networking/service.md @ v1.37`；`evidence-index.md` service-traffic 变更段 |
| 升级/重启 kube-proxy | **不直接重启 Pod**；新连接转发短暂中断，已有连接是否保持未在事实源中确认 | 未确认 | `change-catalog` 无 kube-proxy 条目，事实源未覆盖 → 未确认 |
| 重启 kubelet（不改版本） | **容器继续运行**；默认保持 readiness，健康 Pod 不会被短暂摘出 EndpointSlice / 负载均衡 | 例行 | `change-catalog #10`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 升级 kubelet（minor） | **所有容器重启**（container spec hash 变）+ 必须 drain；与「重启 kubelet」后果相反 | 例行（标准 kubeadm 流程） | `change-catalog #2`；`doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37` |
| 重启/升级 containerd | **不销毁运行中容器**；但重启窗口 `exec` 探针必然失败，readiness 可抖出 EndpointSlice（紧阈值下 liveness 失败会连带重启容器） | 例行（重启）/ 不例行但重要（跨版本升级） | `change-catalog #8`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |

### C. 主干 / 分支轻重

| 阶段 | 主干 / 分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| Deployment 模板改动 → 滚动更新 | 主干 | — | `指南 q05` |
| selector 匹配 Pod 标签 | 主干 | — | `doc: concepts/services-networking/service.md @ v1.37` |
| Ready 过滤 → EndpointSlice | 主干 | — | `指南 q05`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| kube-proxy 编程 ClusterIP / NodePort | 主干 | — | `doc: concepts/services-networking/service.md @ v1.37` |
| `externalTrafficPolicy: Local` | 分支 | Service 为 NodePort/LoadBalancer 且显式设为 `Local` | `指南 q05` |
| 命名 `targetPort` | 分支 | `targetPort` 写的是端口名而非数字 | `指南 q05` |
| `hostPort` | 分支 | 题目或现有清单显式写了 hostPort；本 CKA 题不涉及 | `指南 q05` |

### D. 跨场景复用关系

- **核心考点归属场景（唯一跳转 tag）**：`service-traffic`。
- **复用 `deployment-rollout`**：阶段①「改 Pod 模板 → 新 RS → 新 Pod → Ready」，复用其「模板哈希变化触发滚动更新」步骤；不重复定义。
- **复用 `pod-lifecycle` / `start-pod`**：阶段④「Running ≠ Ready」复用 `pod-lifecycle` 的 readiness 段；容器真正拉起过程复用 `start-pod` 步骤 12a–12e，本题不展开。
- **不归 `api-write-failure`**：`kubectl edit` 返回 `edited` 只是 API 接受写入，不是本题核心考点；写入边界在 q11/q12 处理。

### E. 现有五段式的补充与纠正

- 5.2 的 q05「跳转到该场景后应该看到什么」漏了 `externalTrafficPolicy: Local` 的节点级差异和 NodePort 受防火墙/安全组影响这一分支，应在 `service-traffic` 场景补上。
- 5.2 已写「ClusterIP 通但 NodePort 不通要看 kube-proxy/防火墙/`externalTrafficPolicy: Local`」，与本节 A/B 一致，无需纠正。

---

## q06 PriorityClass：最高用户优先级减一并让 Deployment 使用

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志 / 事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| ① 枚举现有类 | 直接取第一行减一，误把 `system-*` 算进去 | `kubectl get priorityclass -o custom-columns=NAME:.metadata.name,VALUE:.value,GLOBAL:.globalDefault` | 无日志（纯 API 读取） | `指南 q06`：先排除 `system-*` 再找用户定义最大值；PriorityClass 是集群级对象，不随 namespace。 |
| ② 创建类被拒绝 | value 越界、非整数、globalDefault 冲突 | `kubectl create priorityclass high-priority --value=999999999 --description=...`；`kubectl get priorityclass high-priority -o yaml` | 命令 stdout / stderr | 用户定义类有取值上限，`globalDefault` 全集群只能一个。`指南 q06`；`doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37` |
| ③ 模板引用 | Pod 没换，`.spec.priority` 没变 | `kubectl -n priority patch deployment busybox-logger --type=merge -p '{"spec":{"template":{"spec":{"priorityClassName":"high-priority"}}}}'`；`kubectl -n priority rollout status deployment/busybox-logger` | `kubectl -n priority describe deployment busybox-logger` 的 Events | 写错层级（写在 Deployment 顶层而非 `spec.template.spec`）不会生效；`priorityClassName` 必须落在 Pod 模板。`指南 q06` |
| ④ 准入解析 | `priorityclass not found` 或 `.spec.priority` 为 0 | `kubectl -n priority get pods -o custom-columns=NAME:.metadata.name,CLASS:.spec.priorityClassName,PRIORITY:.spec.priority` | API 返回错误（kubectl stderr） | 准入把类名解析为整数 `spec.priority`；查不到类时 Pod 会被拒绝或保持默认值。`指南 q06` |
| ⑤ 排队顺序 | 新 Pod 仍 Pending，事件 `Insufficient cpu/memory` | `kubectl -n priority describe pod <pod>`；`kubectl -n priority get events --sort-by=.lastTimestamp` | Pod Events 的 `FailedScheduling` | 优先级只改排队顺序，不增加资源；查 requests / allocatable。`指南 q06`；`doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37` |
| ⑥ 抢占评估 | 事件出现 preemption，但 Pod 仍 Pending | `kubectl -n priority describe pod <pod>` 看 `FailedScheduling` 详细 reason；`kubectl -n priority get pods` | kube-scheduler 日志；Pod Events | 没有合适受害者 / 受害者受 PDB 保护 / 终止未完成 / 腾空后仍不满足 affinity、taint、PVC → 继续 Pending。`指南 q06`；`doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37` |
| ⑦ 抢占副作用 | 其他 Deployment 的 Pod 变 Terminating | `kubectl -n priority get pods -o wide`；`kubectl get events -A --sort-by=.lastTimestamp` | 被抢占 Pod 的 Events；kube-scheduler 日志 | 抢占会驱逐低优先级 Pod，由它们的控制器重建；这不是「改了其他 Deployment 的 spec」。`指南 q06` |

**引用与未确认**：

- `doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37` 已核对存在，覆盖 PriorityClass / priorityClassName / preemption 语义（L32–L39）；`FailedScheduling` 事件的逐字出处见 `evidence-verify-a.md` 未确认 #5（已确认）。
- `globalDefault` 唯一性、用户类取值上限、`preemptionPolicy: Never` 的具体行为在官方文件中未逐字命中，出处是 `指南 q06`，标为未逐字确认。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 创建新的 PriorityClass | **不追溯已有 Pod**；只影响之后提交/重建的 Pod（该边界事实源未逐字命中，标未确认） | 例行 | `指南 q06`；`change-catalog` 无对应条目 → 未确认 |
| 改 Deployment 的 `priorityClassName` | **Pod 重建**（新 RS → 新 Pod）；旧 Pod 保留旧优先级，可能成为新 Pod 的抢占对象 | 例行 | `指南 q06`；`change-catalog` 未收录「改 Pod 模板」→ 未确认 |
| 抢占发生（scheduler 驱逐低优先级 Pod） | **受害 Pod 被重建**（由控制器重建），高优先级 Pod 不一定成功调度 | 例行调度行为，但影响面跨工作负载 | `指南 q06`；`doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37` |
| 升级 scheduler 组件 | 事实源未覆盖对运行中 Pod 的直接影响 | 未确认 | `change-catalog` 仅覆盖控制面整体升级（#1），未单列 scheduler → 未确认 |

### C. 主干 / 分支轻重

| 阶段 | 主干 / 分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 枚举并创建 PriorityClass | 主干 | — | `指南 q06` |
| 准入写 `spec.priority` | 主干 | — | `指南 q06` |
| scheduler 按优先级排队 | 主干 | — | `doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37` |
| 抢占评估（PostFilter） | 分支 | 资源不足导致 `Filter` 无可行节点 | `指南 q06`；`evidence-index.md` scheduler-filter-score 段 |
| `globalDefault` 默认类 | 分支 | Pod 未指定 `priorityClassName`；本题不应设置 | `指南 q06` |
| `preemptionPolicy: Never` | 分支 | 显式设为 `Never`，只排队不驱逐 | `指南 q06` |
| 受害者终止宽限期 | 分支 | 抢占已选中受害者，等待优雅终止 | `指南 q06` |

### D. 跨场景复用关系

- **核心考点归属场景（唯一跳转 tag）**：`scheduler-filter-score`。
- **复用 `deployment-rollout`**：③「改 Pod 模板触发滚动更新」复用其模板哈希段；旧 Pod 成为抢占对象这一后果是本场景的衍生结论，不写入 deployment-rollout。
- **复用 `api-write-failure`**：②「创建类被 API 拒绝」复用其写入边界，但本题核心不在此。
- **与 `pod-lifecycle` 的边界**：抢占由 scheduler 发起，kubelet 节点压力驱逐是另一套机制；两者都表现为 Pod 被删，但不能混为一谈。`doc: concepts/scheduling-eviction/pod-priority-preemption.md @ v1.37`

### E. 现有五段式的补充与纠正

- 5.2 q06 已指出「抢占不是保证的四类原因」，与本节一致；但**漏了「抢占会连累其他 Deployment 的 Pod」这一跨工作负载后果**，应补进衍生结论。
- 5.2 写「PriorityClass 值边界和 globalDefault 唯一性」为缺口，本文件确认这些细节在官方事实源中未逐字命中，维持缺口判定。

---

## q07 Helm：渲染 Argo CD 模板并用相同配置安装

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志 / 事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| ① repo 配置 | `repo add` 失败、URL 错、同名 repo 已存在 | `helm repo list`；`helm repo add argo https://argoproj.github.io/argo-helm`；`helm repo update` | helm 客户端 stdout / stderr | 纯客户端本地配置，尚未触碰集群。`指南 q07` |
| ② chart 版本解析 | 找不到 7.7.3，把 appVersion 当成 chart 版本 | `helm search repo argo/argo-cd --versions \| grep '7.7.3'` | helm 客户端 stdout | `--version` 是 chart 版本，不是 Argo CD 应用版本。`指南 q07` |
| ③ 客户端渲染 | 模板文件为空、仍含 CRD | `helm template argocd argo/argo-cd --namespace argocd --version 7.7.3 --set crds.install=false > /home/student/argo-helm.yaml`；`test -s <file>`；`grep -n '^kind: CustomResourceDefinition' <file>` | 命令 stdout / 退出码 | `template` 只渲染、不建 release、不提交资源；文件为空通常是重定向前命令失败。`指南 q07` |
| ④ release 创建 | `release: already exists` | `helm list -A`；`helm status argocd -n argocd`；`helm get values argocd -n argocd` | helm 客户端 stdout | `install` 才创建 release 记录并向 apiserver 提交资源；`template` 不会。`指南 q07` |
| ⑤ namespace / CRD 前置 | `namespace not found`、`CRD already exists` | `kubectl get ns argocd`；`kubectl get crd applications.argoproj.io appprojects.argoproj.io` | API 返回错误 | install 加 `--create-namespace`；CRD 已存在时不要删除，保持 `crds.install=false`。`指南 q07` |
| ⑥ 工作负载 Ready | `helm status` 为 deployed，但 Pod `ImagePullBackOff` / Pending | `kubectl -n argocd get pods,deploy,statefulset,service`；`kubectl -n argocd describe pod <pod>` | Pod Events；容器 stdout | Helm release 状态 ≠ 工作负载 Ready；必须再看 kubectl 侧。`指南 q07` |

**引用与未确认**：

- Helm 文档不在本轮五个事实源内（未确认 #12）。本表全部命令与行为均标注 `指南 q07`，**没有官方 `doc:` 引用支撑**，按纪律不虚构。
- 唯一可挂接的官方事实源是 CRD 对象语义：`doc: concepts/extend-kubernetes/api-extension/custom-resources.md @ v1.37`（已核对存在），用于说明为什么要检查 CRD 已存在；但它不解释 `crds.install=false` 与 `--skip-crds` 的区别。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| `helm template` | **完全不触碰集群**，对运行中 Pod 无影响（由「只渲染、不建 release、不提交资源」推出；Helm 文档不在事实源内，标未确认） | 无集群变更 | `指南 q07` |
| `helm install` 首次安装 | **新建 Pod**（提交 Deployment/StatefulSet 等资源后由控制器创建）；不影响无关 Pod | 例行 | `指南 q07`；`change-catalog` 无 Helm 条目 → 未确认 |
| `helm upgrade` 改 values | 取决于 chart：若改到 Pod 模板则 **Pod 重建**；是否重建由具体渲染结果决定，事实源未覆盖 → 未确认 | 未确认 | `指南 q07` 未涉及 upgrade 的影响半径 |
| 安装/升级 chart 携带的 CRD | 影响 API discovery 与 `kubectl explain`；是否已创建 CR 被自动改写的事实源未确认（未确认 #11） | 不例行但重要 | `doc: concepts/extend-kubernetes/api-extension/custom-resources.md @ v1.37`；`evidence-index.md` api-write-failure 段 |

### C. 主干 / 分支轻重

| 阶段 | 主干 / 分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| `repo add` / `repo update` | 主干 | — | `指南 q07` |
| `helm template` 渲染 + 文件检查 | 主干 | — | `指南 q07` |
| `helm install` 创建 release + 提交资源 | 主干 | — | `指南 q07` |
| `--create-namespace` | 分支 | namespace 不存在 | `指南 q07` |
| `--skip-crds` | 分支 | chart 的 `crds/` 目录含 CRD 且需要跳过 | `指南 q07` |
| `crds.install=false` | 分支 | chart values 提供该开关（Argo chart 特有） | `指南 q07` |
| 随机 Secret / hook 导致 template 与 install 输出不同 | 分支 | chart 使用 `randAlphaNum` 或 hook；一致性指**输入一致**而非逐字节相同 | `指南 q07` |

### D. 跨场景复用关系

- **核心考点归属场景（唯一跳转 tag）**：`api-write-failure`。Helm 的终点是把渲染后的资源提交给 apiserver，现有 id 中该场景最接近「客户端工具 → API Server → etcd」的写入边界；失败多发生在客户端 repo/render 阶段这一点在场景内注明。
- **复用 `api-write-failure`**：④「release 已存在 / 对象已存在」复用其 API 写入边界。
- **复用 `pod-lifecycle`**：⑥「Pod 存在但 ImagePullBackOff / Pending」复用其 pod 状态诊断，不在本场景重复定义。
- **与 q11 共享 API discovery 段落**：CRD 存在性检查用 `doc: concepts/extend-kubernetes/api-extension/custom-resources.md @ v1.37`，q11 会展开 discovery/schema，本题不展开。

### E. 现有五段式的补充与纠正

- 5.2 q07 的「未覆盖」判定正确，且已写明 Helm 不在事实源内，无需纠正。
- 本节补充了 5.2 未展开的「Helm 变更影响半径」：`helm upgrade` 是否触发 Pod 重建取决于 chart 渲染结果，不能一概而论——这是 B 块新增结论，不是对 5.2 的纠正。

---

## q08 PVC：恢复 MariaDB Deployment 并复用现有 PV

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志 / 事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| ① 现有 PV 参数核对 | 直接写 `storageClassName: local-path`，但 PV 实际无类或别的类 → PVC Pending | `kubectl get pv`；`kubectl get pv <pv-name> -o yaml`；`kubectl get storageclass` | 无日志（对象读取） | 静态绑定要求容量 ≥ request、accessModes 兼容、storageClassName 一致、volumeMode 一致。`指南 q08`；`doc: concepts/storage/persistent-volumes.md @ v1.37`（`claimRef` 段 L103/L337/L359 已核对） |
| ② PV 已被占用 | PVC Pending，PV 处于 `Released` 或 `claimRef` 指向别的 PVC | `kubectl get pv <pv> -o jsonpath='{.spec.claimRef}{"\n"}{.status.phase}'`；`kubectl -n mariadb describe pvc mariadb` | PVC Events | `claimRef` 是 PV 与 PVC 的双向绑定记录；`Released` 的 PV 不能直接给新 PVC 使用。`指南 q08`；`doc: concepts/storage/persistent-volumes.md @ v1.37` |
| ③ 固定目标 PV | PVC Bound 到了新动态创建的 PV | `kubectl -n mariadb get pvc mariadb -o wide` 看 `VOLUME`；`kubectl -n mariadb get pvc mariadb -o jsonpath='{.spec.volumeName}'` | `kubectl -n mariadb describe pvc mariadb` | 题目要求「必须使用现有 PV」时，`storageClassName` + 容量不够，需 `volumeName` 固定。`指南 q08`；`doc: concepts/storage/persistent-volumes.md @ v1.37 :: volumeName`（L352 已核对） |
| ④ 绑定等待（WFFC） | PVC 一直 Pending，StorageClass 为 WaitForFirstConsumer | `kubectl get storageclass <sc> -o jsonpath='{.volumeBindingMode}'`；`kubectl -n mariadb describe pvc mariadb` | PVC Events 的实际输出 | WFFC 会延迟绑定和制备直到有 Pod 使用 PVC；这是预期行为。**不要引用事件文本 `waiting for first consumer to be created before binding`（0 命中）**。`doc: concepts/storage/storage-classes.md @ v1.37`；未确认 #16 |
| ⑤ 调度等待（local PV） | PVC 已 Bound，但 Pod Pending | `kubectl -n mariadb get pod -o wide`；`kubectl -n mariadb describe pod <pod>`；`kubectl get pv <pv> -o yaml` 看 `nodeAffinity` | Pod Events 的 `FailedScheduling` | local PV 的 nodeAffinity 会约束 Pod 落点；`指南 q08`，WFFC 顺序有 `doc: concepts/storage/storage-classes.md @ v1.37` 支撑，nodeAffinity 逐字表述未命中（未确认 #15）。 |
| ⑥ RWO 多节点冲突 | `Multi-Attach error` | `kubectl -n mariadb get pods -o wide`；`kubectl get pv <pv> -o jsonpath='{.spec.accessModes}'` | Pod Events | `ReadWriteOnce` 是**节点级**而非单 Pod 级；跨节点第二个 Pod 挂载会 Multi-Attach。`指南 q08`；`doc: concepts/storage/persistent-volumes.md @ v1.37`（accessModes 段 L48） |
| ⑦ 挂载到容器 | Pod Running 但 MariaDB CrashLoop 或数据像丢了 | `kubectl -n mariadb exec <pod> -- df -h /var/lib/mysql`；`kubectl -n mariadb logs <pod> --tail=50` | 容器 stdout；`journalctl -u kubelet`（挂载错误）；`dmesg`（mount / filesystem 错误） | 先确认挂到的是目标 PV 而非 emptyDir/新动态卷；再看权限、旧数据版本与 `volumeMounts` 路径。`指南 q08` |

**引用与未确认**：

- `doc: concepts/storage/persistent-volumes.md @ v1.37` 已核对存在，覆盖 `claimRef`（L103/L337/L359）、`volumeName`（L352）、accessModes（L48）；**未逐字命中**完整匹配规则清单（capacity / accessModes / storageClassName / volumeMode 如何同时匹配）→ 按 `evidence-index.md` 未确认 #14 处理。
- `doc: concepts/storage/storage-classes.md @ v1.37` 已核对存在，覆盖默认类与 WFFC 段；`volumeBindingMode` 不可原地改的源码结论来自 `evidence-index.md` 未确认 #17 反转（`src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange`）。
- `kubectl get pvc -o wide` 的 `STATUS/VOLUME` 列作为排错入口、`kubectl exec ... df -h` 作为验证命令，出处是 `指南 q08`；事实源未逐字命中，标为未确认但保留可执行性。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 新增/切换默认 StorageClass | **只影响之后创建且未显式指定类的 PVC**；已绑定卷不受影响 | 例行 | `doc: concepts/storage/storage-classes.md @ v1.37`；`evidence-index.md` storage 段 |
| 改 `volumeBindingMode` | **不能原地改**（源码注释 `an update to volume binding mode is not allowed`）；如需变更只能新建 StorageClass 并迁移 | 不例行但重要 | `evidence-index.md` 未确认 #17 反转；`src: pkg/scheduler/framework/plugins/volumebinding/volume_binding.go :: isSchedulableAfterStorageClassChange` |
| 删除/重建 PVC 指向指定 PV | **会中断正在使用该卷的工作负载**；若 PV `persistentVolumeReclaimPolicy: Delete`，删 PVC 可能连带删数据，属有数据风险的操作 | 不例行但重要 | `指南 q08`；事实源未直接覆盖（未确认 #18），按纪律标注 |
| 改 Deployment 的 `volumes` / `volumeMounts` | **Pod 重建**，挂载点随之变化；旧 Pod Terminating 期间卷仍被持有 | 例行 | `指南 q08`；`change-catalog` 无对应条目 → 未确认 |
| 重启/升级 kubelet | **容器继续运行**，已挂载卷不会卸载；重启不会重挂卷 | 例行 | `change-catalog #10`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 节点 reboot | **节点上每个容器停止**；disk-backed emptyDir 可存活，memory-backed emptyDir 总是丢失；有控制器管理的 Pod 会被重建 | 不例行但重要 | `change-catalog #11`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |

### C. 主干 / 分支轻重

| 阶段 | 主干 / 分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| PVC 创建与 PV 匹配 | 主干 | — | `doc: concepts/storage/persistent-volumes.md @ v1.37` |
| PVC ↔ PV 绑定（Bound） | 主干 | — | `指南 q08` |
| Pod 调度考虑卷 nodeAffinity | 主干 | — | `指南 q08`；WFFC 顺序见 `doc: concepts/storage/storage-classes.md @ v1.37` |
| kubelet 挂载卷到容器 | 主干 | — | `指南 q08`；`start-pod.md` 步骤 7 |
| `volumeName` 固定现有 PV | 分支 | 题目要求「必须使用现有 PV」或动态 provisioner 存在时 | `指南 q08`；`doc: concepts/storage/persistent-volumes.md @ v1.37 :: volumeName` |
| WFFC 绑定等待 | 分支 | StorageClass `volumeBindingMode: WaitForFirstConsumer` | `doc: concepts/storage/storage-classes.md @ v1.37` |
| local PV 节点约束 | 分支 | PV 使用 local 卷并带 `nodeAffinity` | `指南 q08`（逐字表述未命中，未确认 #15） |
| RWO Multi-Attach | 分支 | RWO 卷被跨节点第二个 Pod 挂载 | `指南 q08`；`doc: concepts/storage/persistent-volumes.md @ v1.37` |
| `storageClassName: ""` | 分支 | PV 无 class 时需显式空字符串，省略会被默认类注入 | `指南 q08`；`doc: concepts/storage/storage-classes.md @ v1.37`（默认类段） |

### D. 跨场景复用关系

- **核心考点归属场景（唯一跳转 tag）**：`storage-provision-bind-mount`。
- **复用 `scheduler-filter-score`**：⑤「PVC Bound 但 Pod Pending（卷 nodeAffinity）」复用其 `FailedScheduling` 分支；两等待点要在本场景区分，不能混写。
- **复用 `deployment-rollout`**：⑥「改 Deployment volumes/volumeMounts → 新 RS → 新 Pod」复用其模板哈希段。
- **复用 `start-pod`**：⑦「kubelet 挂载卷」复用其步骤 7（`Kubelet.SyncPod` 前置准备），本题不展开 CRI 细节。
- **与 Q4 的分工**：Q4 是同一条链的上游（StorageClass / WFFC / 默认类），q08 是下游（静态绑定字段 / 两个等待点 / 挂载）；跳转都归 `storage-provision-bind-mount`，但入口命令不同。

### E. 现有五段式的补充与纠正

- 5.2 q08 已写明 #16/#17 的事实源纠正，与本节一致；无需纠正。
- 本节新增了 5.2 未展开的「变更影响半径」，其中 **改 `volumeBindingMode` 不可原地改** 是对 5.2「改绑定模式影响之后新建 PVC」的收紧：不是「只影响新 PVC」，而是根本不能原地改；5.2 的措辞应改为「新建 StorageClass 替代」。

---

## q09 Gateway：从 Ingress 迁移到 Gateway API 并保持 HTTPS

### A. 排错入口矩阵

> 状态条件名纪律：`Accepted` / `Programmed` / `ResolvedRefs` 三个条件名在 v1.35/36/37 的 `gateway.md` 中均未逐字命中（未确认 #8）。下表写「`status.conditions` 的实际输出」，不把这三个名字当官方引用；`指南 q09` 中出现的条件名仅作题面描述。

| 阶段 | 可观察现象 | 判定命令 | 日志 / 事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| ① Ingress 配置枚举 | 只迁移了一条 path/一个 TLS host | `kubectl get ingress web -o yaml`；`kubectl get ingress web -o jsonpath='{.spec.tls[*].secretName}{"\n"}'` | 无日志（对象读取） | 迁移前必须完整记录 TLS secret、host、path、pathType、backend service/port。`指南 q09` |
| ② API 资源可用性 | `api-resources` 找不到 gateway 资源 | `kubectl api-resources \| grep gateway.networking.k8s.io`；`kubectl get gatewayclass nginx` | API 返回错误 | GatewayClass 定义由哪个控制器管理一组 Gateway。`doc: concepts/services-networking/gateway.md @ v1.37 :: GatewayClass`（L44/L58 已核对） |
| ③ Gateway listener 校验 | 对象创建成功但无 address，`status.conditions` 不通过 | `kubectl get gateway web-gateway -o yaml`；`kubectl describe gateway web-gateway` | Gateway Events；Gateway controller Pod 日志 | GatewayClass 未 Accepted、listener 非法、hostname/证书引用不合法；看 `status.conditions` 实际输出。`指南 q09`（条件名未逐字命中） |
| ④ 数据面编程 | `status.conditions` 通过但无 `status.addresses` | `kubectl get gateway web-gateway -o jsonpath='{.status.addresses[*].value}{"\n"}'`；`kubectl -n <controller-ns> get pods` | Gateway controller Pod 日志 | 控制器无法创建数据面（Service/LB/代理）；有对象不等于有入口。`doc: concepts/services-networking/gateway.md @ v1.37` |
| ⑤ HTTPRoute 附着 | Route 无 parent 或附着条件不通过 | `kubectl get httproute web-route -o yaml`；`kubectl describe httproute web-route` | Route Events；Gateway controller 日志 | `parentRefs` 名字/namespace/`sectionName` 错、Route hostname 与 listener 无交集、`allowedRoutes` 不允许该 namespace。`指南 q09`；`allowedRoutes` 的双向信任模型见 `doc: concepts/services-networking/gateway.md @ v1.37`（L61） |
| ⑥ 后端引用解析 | 路由附着成功但 503 | `kubectl get httproute web-route -o yaml` 看 `status.parents[].conditions`；`kubectl get endpointslice -l kubernetes.io/service-name=<backend>` | 后端 Pod Events；Gateway controller 日志 | backend Service 不存在/端口错/无 Ready Endpoint；`backendRefs.port` 是 Service port，不是 targetPort。`指南 q09` |
| ⑦ TLS 与流量 | 证书错误、`curl -k` 有响应但不能证明成功 | `GW_ADDR=$(kubectl get gateway web-gateway -o jsonpath='{.status.addresses[0].value}')`；`curl -vk --resolve gateway.web.k8s.local:443:${GW_ADDR} https://gateway.web.k8s.local/`；`openssl s_client -servername gateway.web.k8s.local -connect ${GW_ADDR}:443` | curl / openssl 输出；Gateway 数据面日志 | 证书 Secret 不在 Gateway namespace、缺 `tls.crt/key`、SAN 不覆盖 hostname、listener protocol/mode 错。不能用「出现证书错误」证明成功。`指南 q09` |
| ⑧ 迁移切换 | 仍访问到旧 Ingress | `kubectl get ingress web`；对比 Ingress 与 Gateway 的 address | 无独立日志（DNS/地址指向问题） | 在删除 Ingress 前先用 Gateway 地址做隔离测试；状态通过 → Gateway 地址实测 → 删 Ingress → 复测。`指南 q09` |

**引用与未确认**：

- `doc: concepts/services-networking/gateway.md @ v1.37` 已核对存在，覆盖 GatewayClass（L44）、Gateway 与 GatewayClass 关联（L58）、listener/route 附着与 `allowedRoutes`（L61）；**未覆盖** `certificateRefs` / `sectionName` / `backendRefs` 的具体字段语义，出处是 `指南 q09`，标为未逐字确认。
- `kubectl wait --for=condition=Programmed gateway/...` 与 jsonpath 中 condition 名均依赖未确认 #8 的条件名，本文件仅作「指南提供的命令」记录，**不作为官方引用**。
- eBPF 模式下 NodePort 排错可补 `calico: calico_versioned_docs/version-3.32/operations/ebpf/troubleshoot-ebpf.mdx`（已 `Test-Path` 确认存在，见 `calico-doc-index.md` §1-12），但它是 Calico 特有，不是 Gateway API 通用机制。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 创建 Gateway / HTTPRoute | **不重启 Pod**；只新增流量入口与路由规则，旧 Ingress 仍在工作 | 例行 | `doc: concepts/services-networking/gateway.md @ v1.37`；`evidence-index.md` service-traffic 变更段 |
| 删除 Ingress（迁移最后一步） | **不重启 Pod**；但删除过早且新路径未就绪会造成 HTTPS 中断，且失去回滚路径 | 不例行但重要（迁移切流） | `指南 q09`；事实源未逐字覆盖切换风险，标未确认 |
| 改 Gateway listener / TLS / Route backendRefs | **不重启 Pod**；只改变新流量匹配与转发 | 例行 | `doc: concepts/services-networking/gateway.md @ v1.37` |
| 改后端 Service selector / port | **不重启 Pod**；通过 EndpointSlice 影响可转发后端 | 例行 | `doc: concepts/services-networking/service.md @ v1.37` |
| 重启 kubelet | **容器继续运行**，默认保持 readiness，健康 Pod 不摘出负载均衡 | 例行 | `change-catalog #10`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 升级/重启 Ingress/Gateway controller（Pod） | **不重启业务 Pod**；但控制面空窗期间新路由/配置不更新，是否影响已有数据面连接未在事实源中确认 | 未确认 | `change-catalog` 无对应条目 → 未确认 |

### C. 主干 / 分支轻重

| 阶段 | 主干 / 分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 枚举现有 Ingress 配置 | 主干 | — | `指南 q09` |
| GatewayClass → Gateway listener/TLS | 主干 | — | `doc: concepts/services-networking/gateway.md @ v1.37` |
| HTTPRoute 附着 + 后端引用 | 主干 | — | `doc: concepts/services-networking/gateway.md @ v1.37` |
| 状态通过 → Gateway 地址实测 → 删 Ingress → 复测 | 主干 | — | `指南 q09` |
| `allowedRoutes` 跨 namespace 附着 | 分支 | Route 与 Gateway 不同 namespace | `doc: concepts/services-networking/gateway.md @ v1.37`（L61 双向信任） |
| `certificateRefs` 跨 namespace | 分支 | 证书 Secret 与 Gateway 不同 namespace，需 ReferenceGrant | `指南 q09`（逐字表述未命中） |
| NodePort 暴露 Gateway | 分支 | 无 LoadBalancer，用 NodePort 测 Gateway | `指南 q09` |
| `tls.mode: Passthrough` | 分支 | 需要 TLS 透传，改用 TLSRoute 而非 HTTPRoute | `指南 q09` |
| Ingress 注解（rewrite/redirect/timeout）迁移 | 分支 | 原 Ingress 有注解，需映射到 filters 或控制器扩展 | `指南 q09` |

### D. 跨场景复用关系

- **核心考点归属场景（唯一跳转 tag）**：`service-traffic`。Gateway API 只是入口层从 Ingress 换成 Gateway，核心仍是外部流量 → Service → EndpointSlice → Pod。
- **复用 `service-traffic` 的 Ingress 段**：①「声明与执行分离」与 q02 共享；本文件不重复定义 host/path/class 语义。
- **复用 `service-traffic` 的 Service/EndpointSlice 段**：⑥「503 / 后端无 Ready Endpoint」与 q05 共享；不重复定义 selector → EndpointSlice 链路。
- **与 `cni-dataplane` 的边界**：q10 的 NetworkPolicy 才会拦截/放行流量；q09 只处理入口层路由与 TLS，若流量被策略拦截，跳到 `cni-dataplane`。
- **与 `api-write-failure` 的边界**：对象创建被 API 拒绝可归该场景，但 q09 核心是「状态通过才算切流」，不是写入失败。

### E. 现有五段式的补充与纠正

- 5.2 q09 已准确记录未确认 #8（Gateway 条件名 0 命中），与本节一致；无需纠正。
- 5.2 写「Gateway 应出现 `Accepted/Programmed`、HTTPRoute 应 `Accepted/ResolvedRefs`」是在描述题面，**不是官方事实源引用**；本节 A 块已按纪律改写为「`status.conditions` 实际输出」，汇总进 scenario-split 时应同步这句话。

---

## q10 NetworkPolicy：选择一份样本，允许 frontend 到 backend 且不过宽

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志 / 事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| ① 标签与现有策略枚举 | 按 namespace/Deployment 名字猜标签，或只看 backend | `kubectl get namespace frontend backend --show-labels`；`kubectl -n frontend get pods --show-labels`；`kubectl -n backend get networkpolicy -o yaml`；`kubectl -n frontend get networkpolicy -o yaml` | 无独立日志（对象读取） | `podSelector` 选的是 Pod 标签，不是 Deployment 名字；ingress 与 egress **独立隔离**，必须看两个 namespace、两个方向。`doc: concepts/services-networking/network-policies.md @ v1.37`（L51–L59 已核对） |
| ② 样本字段核对 | 只按「哪个更窄」挑，忽略 policyTypes / 端口 / peer 组合 | `for f in /home/student/netpol/*.yaml; do echo "===== $f"; cat "$f"; done` | 无日志 | 逐项核对 namespace、podSelector、policyTypes、from/to、ports、宽松度。`指南 q10` |
| ③ 策略方向 | 只有 backend ingress allow，frontend 仍不通 | `kubectl -n frontend get networkpolicy -o yaml` 看是否有 egress default-deny；`kubectl -n backend get networkpolicy -o yaml` | CNI 数据面日志（取决于插件） | 一个方向的 allow 不能修复另一方向的 deny。`doc: concepts/services-networking/network-policies.md @ v1.37` |
| ④ peer 组合语义 | 把同 peer 的 `namespaceSelector` + `podSelector` 当成 OR | 直接读样本 YAML：同一 `from`/`to` 元素内是 AND，数组中多个元素是 OR | 无独立日志（策略语义） | 同 peer 内 AND、数组间 OR；`namespaceSelector: {}` = 所有 namespace，过宽。`指南 q10`；`doc: concepts/services-networking/network-policies.md @ v1.37` |
| ⑤ API 接受 ≠ 数据面生效 | `kubectl apply` 返回 created，但流量无变化 | `kubectl -n backend get networkpolicy`；`kubectl -n backend describe networkpolicy <name>`；`kubectl -n calico-system get pods`（Calico 时） | `kubectl -n calico-system logs -l k8s-app=calico-node`；`calico: .../operations/troubleshoot/component-logs.mdx` | 策略由 CNI/网络插件执行；CNI 不支持时策略被忽略。`doc: concepts/cluster-administration/addons.md @ v1.37`、`doc: concepts/security/multi-tenancy.md @ v1.37`；Calico 策略同步由 kube-controllers → datastore → Felix 执行，见 `calico: calico_versioned_docs/version-3.32/reference/kube-controllers/configuration.mdx`（已核对存在） |
| ⑥ 正向测试 | frontend 到 backend 超时 | `kubectl -n frontend exec <pod> -- wget -qO- --timeout=3 http://<backend-service>/`（无 wget 用 `nc -vz <pod-ip> <port>`） | 容器 stdout；`calico: .../network-policy/policy-rules/log-rules.mdx` 的 Log action 输出 | 先确认 frontend egress 是否隔离，再看 from 标签、后端端口、DNS（53 端口是否被 egress deny）。`指南 q10` |
| ⑦ 反向/负向测试 | 从无关 Pod 也能访问 backend | `kubectl -n <other> exec <pod> -- wget -qO- --timeout=3 http://<backend-service>/`；从 frontend 访问未放行端口 | 同上 | 策略过宽（空 selector / 无端口限制）或 CNI 未执行；必须做正反两个方向验证。`指南 q10` |
| ⑧ DNS egress 被拦 | DNS 解析失败但 Pod IP 可通 | `kubectl -n frontend exec <pod> -- nslookup <backend-service>`；`kubectl -n frontend get networkpolicy -o yaml` 看 egress 53 放行 | CoreDNS Pod 日志；CNI 数据面日志 | egress default-deny 拦住 53/UDP、53/TCP；只放行必要 DNS，不因此放开所有 egress。`指南 q10` |

**引用与未确认**：

- `doc: concepts/services-networking/network-policies.md @ v1.37` 已核对存在，覆盖 ingress/egress 两类隔离（L51–L59）；`doc: concepts/cluster-administration/addons.md @ v1.37` 与 `doc: concepts/security/multi-tenancy.md @ v1.37` 已核对存在，支撑「策略依赖支持它的网络插件」。
- Calico 路径已逐一 `Test-Path` 确认存在；引用统一取 `version-3.32`。**Calico 特有机制（Felix / kube-controllers / Log action）不能当所有 CNI 的共性**，用户实验集群是 flannel v0.28.11，不实现 NetworkPolicy 的 eBPF/iptables 编程细节（`calico-doc-index.md` 开头已说明）。
- `kubectl exec ... wget/nc/nslookup` 作为验证命令、`policyTypes` 省略的默认行为、常见 reason（`NoMatchingParent`、`NotAllowedByListeners` 等出现在 q09）出处是 `指南 q10`，未在事实源逐字命中，标未确认但保留可执行性。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 应用/修改 NetworkPolicy | **不重启 Pod**；改变被选中 Pod 的流量放行集合，已建立连接是否被现有 conntrack 保持未在事实源中确认 | 例行 | `doc: concepts/services-networking/network-policies.md @ v1.37`；`evidence-index.md` cni-dataplane 变更段 |
| 新增 default-deny | **不重启 Pod**；但会立即阻挡未放行的流量，包括 DNS egress，需先验证必要流量 | 不例行但重要（可造成业务中断） | `calico: .../network-policy/get-started/kubernetes-default-deny.mdx`（已核对存在）；`指南 q10` |
| 切换 / 升级 CNI 插件 | **通常要重建 Pod 网络**，运行中 Pod 可能失去连通性；是否必须重建 Pod 缺少官方逐字表述（change-catalog 未确认 #3） | 不例行但重要 | `change-catalog #7`；`doc: concepts/cluster-administration/addons.md @ v1.37` |
| 切换 Calico 封装（VXLAN/IPIP/eBPF） | **可能中断 in-progress connections**；节点分批进入 eBPF 会短暂影响 NodePort 流量 | 不例行但重要 | `calico: calico_versioned_docs/version-3.32/networking/configuring/vxlan-ipip.mdx`、`calico: .../operations/ebpf/enabling-ebpf.mdx`（后者未在本次 Test-Path 列表，按 `calico-doc-index.md` §4-6 登记为已核验） |
| 改 IP pool CIDR | 错配会丢网络连通性并产生不必要 SNAT；旧池误删影响现有 Pod | 不例行但重要 | `calico: calico_versioned_docs/version-3.32/networking/ipam/migrate-pools.mdx`（已核对存在）；`calico-doc-index.md` §4-4 |
| 重启 containerd | **不销毁运行中容器**；但在 CNI/NRI 调用中间被打断会留下半初始化沙箱、泄漏资源 | 例行（重启） | `change-catalog #8`；`doc: reference/node/what-happens-on-restart.md @ v1.37` |

### C. 主干 / 分支轻重

| 阶段 | 主干 / 分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 枚举 namespace / Pod 标签 | 主干 | — | `doc: concepts/services-networking/network-policies.md @ v1.37` |
| 检查两个 namespace 的现有策略（含两个方向） | 主干 | — | `doc: concepts/services-networking/network-policies.md @ v1.37` |
| 逐份分析样本字段 | 主干 | — | `指南 q10` |
| 应用选中样本 | 主干 | — | `指南 q10` |
| 正向 + 负向连通性测试 | 主干 | — | `指南 q10`；`calico: .../network-policy/get-started/kubernetes-policy/kubernetes-policy-basic.mdx` |
| `namespaceSelector: {}` / `podSelector: {}` | 分支 | 样本中出现空 selector（过宽信号） | `指南 q10` |
| `ipBlock` | 分支 | 按 IP 段而非 Pod 标签选后端 | `指南 q10` |
| frontend egress default-deny | 分支 | frontend namespace 有 egress 隔离策略 | `doc: concepts/services-networking/network-policies.md @ v1.37` |
| DNS egress 放行 | 分支 | egress deny 拦住 53 端口 | `指南 q10` |
| Calico Log action / Whisker flow logs | 分支 | Calico 数据面且需要看源/目的/最终 allow/deny | `calico: .../network-policy/policy-rules/log-rules.mdx`、`calico: .../network-policy/get-started/kubernetes-default-deny.mdx` |
| 用户实验集群 flannel 无 NetworkPolicy 数据面 | 分支 | 在用户实验集群（flannel v0.28.11）上做 CKA NetworkPolicy 题 | `calico-doc-index.md` 开头说明 |

### D. 跨场景复用关系

- **核心考点归属场景（唯一跳转 tag）**：`cni-dataplane`。
- **复用 `service-traffic`**：⑧「DNS 解析失败但 Pod IP 通」与 Service/CoreDNS 段共享；Service selector / EndpointSlice 排错归 `service-traffic`，本题不重复定义。
- **复用 `start-pod`**：CNI 在 sandbox 阶段被调用归 `start-pod` 步骤 9；本题从「策略对象创建后数据面是否生效」接手。
- **与 `api-write-failure` 的边界**：策略 apply 被 API 拒绝归该场景；本题核心是 API 接受之后数据面的行为。
- **与 q13 的分工**：q13 建立数据面（CNI 安装 / IP pool / 组件健康），q10 在数据面上执行允许列表；两题共同归属 `cni-dataplane`，但入口不同。

### E. 现有五段式的补充与纠正

- 5.2 q10 写「NetworkPolicy 是 CNI 数据面的行为，不是 Service 转发本身的规则匹配」，与本节 A/B 一致；无需纠正。
- 本节新增了 5.2 未展开的「Calico 特有机制 vs CNI 通用契约」边界（Felix / kube-controllers / Log action 仅 Calico；用户实验集群是 flannel），汇总进 scenario-split 时应写入 `cni-dataplane` 场景的「边界」段。
