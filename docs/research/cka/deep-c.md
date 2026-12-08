# CKA 深度分析 C 组：q11–q16

本文件只产出 q11–q16 的 **A. 排错入口矩阵 / B. 变更影响半径 / C. 主干与分支 / D. 跨场景复用 / E. 补充与纠正**，不重写 `scenario-split.md` 第 5.2 节已有的五段式。引用沿用 `evidence-index.md` 已核验结论；本组新查证的路径在写前逐条 `Test-Path` / `Select-String` 复核。

共同约束：

- 每行论断必须能落到具体命令、日志、事件或配置路径；查不到写「未确认」，不用记忆补全。
- 变更影响的结论优先引用 `change-catalog.md` 的条目 1–14；后果只写可观察结果：不销毁容器、容器重启但 Pod 不重建、Pod 重建、节点需先 drain。
- 主干写到进程或接口边界，分支写到软件级；不写函数级调用链。

## q11 CRD：导出列表与读取字段文档

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| 客户端 kubeconfig/context | 输出为空、文件 0 行；或查的是错误集群 | `kubectl config current-context`；`kubectl get crd \| head` | `~/.kube/config` 的 `current-context` 与 `clusters[].cluster.server` | API 客户端层。先确认 kubectl 指向考试集群，再排查 CRD；context 错误时后续所有分支都不成立。文件后缀不改变输出格式；`grep` 仅客户端过滤（`scenario-split.md` q11 控制链） |
| CRD 对象存在与 Established | `resources.yaml` 没有 cert-manager CRD；`explain` 找不到类型 | `kubectl get crd \| grep 'cert-manager\.io'`；`kubectl get crd certificates.cert-manager.io -o yaml`；`kubectl wait --for=condition=Established --timeout=... crd/...` | CRD `.status.conditions`（`Established`）；CRD 任务页指出 `Established=true` 后 endpoint 才开始服务 | API 对象层。CRD 存在但未 Established 时 endpoint 未服务；`get` 表格和 `explain` 都依赖该状态（未确认点 10：未命中「未 Established 时 explain 必然失败」的官方逐字句，只确认前置条件）。依据：`doc: tasks/extend-kubernetes/custom-resources/custom-resource-definitions.md @ v1.37` |
| API discovery / 服务端表格列 | 第一问文件用了 `-o name` / `-o yaml` 后格式不对 | `kubectl get crd`（不带 `-o`）；`kubectl api-resources \| grep cert-manager` | kubectl 不写 journal；服务端表格列来自 apiserver 的发现信息 | API 发现层。kubectl 支持接收服务端返回的对象列/行用于打印，即「默认输出格式」来自服务端列定义；`grep` 是客户端文本过滤，不改变服务端格式。依据：`doc: reference/kubectl/_index.md#server-side-columns @ v1.37`（未确认点 9：未找到 CRD 专属的 `get crd` 逐字说明，只确认通用机制） |
| OpenAPI schema 与字段路径 | `subject.yaml` 为空；`explain` 报 kind 不存在、字段不存在 | `kubectl explain certificate.spec.subject`；`kubectl explain certificate.spec.subject --api-version=cert-manager.io/v1`；`kubectl explain certificate.spec.subject --recursive --max-depth=2`；`kubectl get crd certificates.cert-manager.io -o yaml` 看 `spec.versions[].schema` | `kubectl explain` 的 stdout/stderr；CRD 的 OpenAPI schema | schema 层。`explain` 的每个字段说明从服务端以 OpenAPI 格式取回；`--api-version` 选 group/version，`--recursive` 展开子字段。依据：`doc: reference/kubectl/generated/kubectl_explain/_index.md @ v1.37`（未确认点 13 已确认 `--api-version`；未确认点 9 只确认通用 OpenAPI 机制） |
| 输出格式判读 | 把 `subject.yaml` 当成结构化 YAML，或判分要求默认表格时表头被 `grep` 吃掉 | `cat /home/student/subject.yaml`；`cat /home/student/resources.yaml`；`wc -l ...` | 文件系统本身 | 结果验收层。`explain` 默认是 plaintext，不是 YAML；`grep` 会去掉表头 `NAME CREATED AT`。若判分只匹配 CRD 名称通常无碍，要求保留表头时用 `awk 'NR==1 \|\| /cert-manager\.io/'`（题库原文的操作建议） |
| 写文件权限 | redirect 报 `Permission denied` | `id`；`ls -ld /home/student`；`kubectl get crd > /home/student/resources.yaml` | shell stderr | 本机文件系统层，与 Kubernetes 无关。考试环境通常可写；不要无条件 `sudo` 改变文件所有者（题库原文） |

从报错反推的例子：`error: the server doesn't have a resource type "certificate"` 指向 discovery/schema 层（context / CRD Established / `--api-version`），不是 apiserver 宕机；`configuration is still waiting to be established` 指向 CRD 的 `Established` 条件；文件为空但命令无 stderr 时先查 context，`kubectl get crd | wc -l` 能否输出 cert-manager 名称。`-o name` 只出现在第一问的格式错误分支，不是诊断命令。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 安装 cert-manager（创建/升级 CRD） | 不改变已有工作负载容器的运行；影响 API discovery 与新 CR 的字段校验/schema | 例行性变更（Operator 标准安装流程） | `doc: concepts/extend-kubernetes/api-extension/custom-resources.md @ v1.37`；变更影响边界见 `change-catalog.md` 条目 1（控制面/API 对象变更不触碰工作负载） |
| CRD schema 升级（未改 CR） | 运行中 Pod 不重建；已存在 CR 不会被自动重写为新默认值，需 update 请求才持久化默认值 | 例行性变更（但需验证 CR 兼容性） | `doc: tasks/extend-kubernetes/custom-resources/custom-resource-definitions.md#defaulting @ v1.37`（未确认点 11：只确认 default 不自动写回 etcd，不能概括为所有 schema 升级行为） |
| 改 kubeconfig context（客户端，不动集群） | 运行中 Pod 无影响；只改变后续 `kubectl` 操作打到哪个集群 | 例行性变更 | `doc: concepts/overview/kubectl.md @ v1.37`（kubeconfig 决定 API 地址与凭据；未确认点 31 引用） |

未覆盖：CRD 升级导致已存在 CR 被校验拒绝的具体后果，超出本轮事实源，写「未确认」（未确认点 11 已明确边界）。

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 确认 context 与 cert-manager Pod | 主干 | 无 | q11 题库实施思路；`doc: concepts/overview/kubectl.md @ v1.37` |
| `kubectl get crd` 默认表格 + 客户端过滤导出 | 主干 | 无 | `doc: reference/kubectl/_index.md#server-side-columns @ v1.37` |
| 检查 Established 条件 | 分支 | `explain` 找不到类型、CRD 刚创建、endpoint 未就绪 | `doc: tasks/extend-kubernetes/custom-resources/custom-resource-definitions.md @ v1.37` |
| `kubectl explain ... > subject.yaml` | 主干 | 无 | `doc: reference/kubectl/generated/kubectl_explain/_index.md @ v1.37` |
| 加 `--api-version` / `--recursive` | 分支 | 同一 Kind 多 group/version，或需要展开子字段 | `doc: reference/kubectl/generated/kubectl_explain/_index.md @ v1.37` |
| 保留表头（`awk` 替代 `grep`） | 分支 | 判分/审阅要求默认表格含表头 | 题库 q11 原文的操作建议（非官方命令） |
| 写文件权限诊断 | 分支 | redirect 返回 `Permission denied` | 本机 shell 行为 |

### D. 跨场景复用关系

- 唯一跳转 tag：`api-write-failure`。q11 的落点是 kubectl → apiserver 的 discovery / OpenAPI 读取边界，名虽为「写入失败」，但现有 id 中最接近 kubectl-apiserver 交互；不新增场景。
- 复用 `api-write-failure` 的 kubectl → kube-apiserver 起点；`get crd` 表格来自服务端列定义，`explain` 来自服务端 OpenAPI，两者都发生在 apiserver 读取路径，不经过 etcd 写入失败检测那一步。
- CRD Established 条件与 Operator 安装相关，但不归本场景；cert-manager 自身 Pod 的排错归 `deployment-rollout` / `start-pod`，本题只确认已部署。

### E. 补充与纠正

- 5.2 的覆盖度判定 `未覆盖` 正确：`knowledge.ts` 没有 CRD/CR、OpenAPI、`explain` 或输出格式节点。但事实源并非全缺：未确认点 9/10/13 已给出通用表格列、Established 前置与 `--api-version` 的官方依据，写内容时可直接引用，只需避免写成「CRD 专属逐字句」。
- 5.2 说「CRD 未 Established 或版本不明确时，explain 会失败」—— Established 部分是前置条件（未确认点 10 只部分确认），`--api-version` 部分已确认，写内容时应标注这一强弱差别。

---

## q12 ConfigMap：限制 TLS 版本并设为 immutable

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| ConfigMap 对象内容 | ConfigMap 里没有 `ssl_protocols`；key 不对；`immutable` 写在 `data` 里 | `kubectl -n nginx-static get cm nginx-config -o yaml` | apiserver 中的对象本身 | API 对象层。`immutable` 是顶层字段，与 `data` 平级；写进 `data` 只是普通键，不会锁定对象。依据：`doc: concepts/configuration/configmap.md @ v1.37`（immutable 命中 L59） |
| Deployment 引用方式 | 改变 ConfigMap 后 Pod 仍用旧配置 | `kubectl -n nginx-static get deploy nginx-static -o yaml`；看 `spec.template.spec.voluments[].configMap` 与 `envFrom` / `valueFrom` | Deployment 对象 | 注入方式层。volume 挂载的 ConfigMap 最终自动更新；`subPath` 不接收更新；env 注入在容器运行期不变。依据：`doc: concepts/configuration/configmap.md @ v1.37`（subPath 命中 L208） |
| immutable 写入边界 | `kubectl edit` 返回 `field is immutable` | `kubectl -n nginx-static get cm nginx-config -o jsonpath='{.immutable}'` | apiserver 对 update 请求的拒绝响应 | API 写入层。设为 immutable 后 `data`/`binaryData` 修改与 `immutable: false` 回退都被拒绝；需要变更只能删除重建或换名。依据：`doc: concepts/configuration/configmap.md @ v1.37`；`evidence-index.md` deployment-rollout / api-write-failure 节 |
| rollout 推进 | 新 Pod 没起来；旧 Pod 还在；AGE 没变 | `kubectl -n nginx-static rollout status deploy nginx-static`；`kubectl -n nginx-static get rs`；`kubectl -n nginx-static get pods -o wide` | ReplicaSet/Pod 的 AGE 与状态；`kubectl describe pod` Events | 控制器层。`rollout restart` 重启 rollout；更新 PodTemplateSpec 会创建新 ReplicaSet 并逐级替换旧 RS。依据：`doc: reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart.md#synopsis @ v1.37`；`doc: concepts/workloads/controllers/deployment.md#updating-a-deployment @ v1.37`（未确认点 2：`restartedAt` 注解机制未逐字命中） |
| 新 Pod 内实际配置 | NGINX 配置语法错误、`CrashLoopBackOff` | `kubectl -n nginx-static exec deploy/nginx-static -- nginx -t`；`kubectl -n nginx-static exec deploy/nginx-static -- nginx -T \| grep ssl_protocols`；`kubectl -n nginx-static logs deploy/nginx-static` | Pod 日志与容器内文件 | 进程配置层。改 ConfigMap 只更新对象；进程不会自动重读，需新 Pod。依据：`doc: concepts/configuration/configmap.md @ v1.37`；题库 q12 的验证分支 |
| TLS 验收 | `curl --tls-max 1.2` 成功但旧协议仍可连 | `curl -k --tlsv1.2 --tls-max 1.2 https://web.k8snginx.local`；`curl -k --tlsv1.1 --tls-max 1.1 https://web.k8snginx.local`（应失败）；`curl -k --tlsv1.3 ...`；DNS 不通时 `--resolve web.k8snginx.local:443:<ingress-ip>` | NGINX 实际监听与 TLS 握手 | 数据面验收层。`--tls-max 1.2` 成功只证明 TLS1.2 可用，不能证明 TLS1.0/1.1 已禁用；必须做负向测试（题库 q12 原答案纠偏） |

从报错反推：`field is immutable` → 停在第 3 行（API 写入层），不要再去 `rollout restart`，因为重启不会换内容；`Pod CrashLoopBackOff` 且 `nginx -t` 失败 → 停在第 5 行（进程配置层），先检查 `ssl_protocols` 的语法（空格分隔、分号结尾）和指令上下文；`Pod Running` 但 `ssl_protocols` 输出未更新 → 停在第 2/4 行（注入方式或 rollout 未推进），用 `get pods -o wide` 看 AGE、`rollout status` 看是否完成。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 改 ConfigMap 内容（非 immutable） | 既有容器不自动重读；volume 投影最终更新、`subPath` 与 env 不更新；进程配置不变 | 例行性变更 | `doc: concepts/configuration/configmap.md @ v1.37`；`change-catalog.md` deployment-rollout 变更段（沿用其结论，不重复展开） |
| 设 `immutable: true` | 不改变运行中容器的进程配置；只封住 API 写入；Pod 无需重建 | 例行性变更 | `doc: concepts/configuration/configmap.md @ v1.37` |
| `kubectl rollout restart` | 旧 Pod 被新 Pod 替换（Pod 重建），新 Pod 用新配置；受 maxSurge/maxUnavailable 与 PDB 约束 | 例行性变更 | `doc: reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart.md#synopsis @ v1.37`；`doc: concepts/workloads/controllers/deployment.md @ v1.37` |
| 删除并重建 immutable ConfigMap | ConfigMap 对象重建；已在运行的 Pod 仍保持旧挂载（文档场景的运维注意），新建/重建的 Pod 才会拿到新对象 | 例行性变更，但需连续完成删除与重建 | 题库 q12 实施思路；`doc: concepts/configuration/configmap.md @ v1.37`（immutable 边界） |
| 重启 kubelet（若为了「让配置生效」误做） | 已运行容器继续运行，readiness 默认保持；不会让 NGINX 重读配置 | 例行性变更（无效操作，不应作为此场景的解决手段） | `change-catalog.md` 条目 10；`doc: reference/node/what-happens-on-restart.md @ v1.37` |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 检查 ConfigMap 与 Deployment 引用方式 | 主干 | 无 | q12 题库实施思路 |
| 修改 `data` 中的配置文件 | 主干 | 无 | `doc: concepts/configuration/configmap.md @ v1.37` |
| `kubectl rollout restart` 并 `rollout status` | 主干 | 无 | `doc: reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart.md#synopsis @ v1.37` |
| 分两次操作（先改 data 验证，再设 immutable） | 分支 | 稳妥验证配置时；题目没要求一次提交 | 题库 q12 实施思路 |
| ConfigMap 已 immutable → 删除重建 | 分支 | 修改返回 `field is immutable` | `doc: concepts/configuration/configmap.md @ v1.37` |
| 检查/处理 `subPath` 挂载 | 分支 | Deployment 使用 `subPath` | `doc: concepts/configuration/configmap.md @ v1.37` |
| 用 `--resolve` 绕过 DNS | 分支 | 客户端 DNS 不通 | 题库 q12 验证分支 |
| NGINX 配置语法修复 | 分支 | `nginx -t` 失败或 CrashLoop | 题库 q12 验证分支 |

### D. 跨场景复用关系

- 唯一跳转 tag：`deployment-rollout`。核心动作是 `rollout restart` 改 Pod 模板触发新 ReplicaSet，新 Pod 启动才重载配置。
- 回滚/诊断的 ConfigMap 注入（`volume` / `env` / `subPath`）复用 `start-pod.md` 步骤 7 的卷挂载段；不另造「ConfigMap 注入」场景。
- immutable 写入被拒（`field is immutable`）这段归 `api-write-failure`，但不作为本题跳转。
- `rollout restart` 的推进链复用 `deployment-rollout` 的模板哈希 → 新 RS → readiness → EndpointSlice 步骤；这里面 `rollout status`/`get rs` 的命令依据来自未确认点 3。

### E. 补充与纠正

- 5.2 说「`immutable` 是不可逆的 API 写入边界」正确，但需补一条运维后果：设为 immutable 后 kubelet 不再 watch 该 ConfigMap（题库 q12 控制链）；本轮事实源只确认 API 拒绝写入，kubelet watch 行为没有本地逐字出处，写内容时标为题库机制描述。
- 5.2 说「`rollout restart` 改 Pod 模板注解触发新 ReplicaSet」—— 新 ReplicaSet 部分已确认，`restartedAt` 注解机制未确认（未确认点 2），不要写成官方逐字机制。
- 现有五段式未列 **TLS 负向测试**：5.2 的「应该看到什么」写了正负向 TLS 测试，但 A 矩阵中要把 `--tls-max 1.2` 成功不够、必须补 `--tlsv1.1` 失败说透；这是原答案明确错误点。

---

## q13 Calico：安装支持 NetworkPolicy 的 CNI

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| Pod CIDR 来源 | IP pool 与 Pod CIDR 不一致；Pod 有 IP 但跨节点不通 | `kubectl -n kube-system get cm kubeadm-config -o yaml \| grep -i podSubnet`；`kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.spec.podCIDR}{"\n"}{end}'`；`kubectl get ippools.crd.projectcalico.org` | `Installation.spec.calicoNetwork.ipPools[].cidr`；Node `.spec.podCIDR` | 地址规划层。Calico 官方明确：cluster CIDR 之外的 Pod IP 会 `lose network connectivity`，并可能触发不必要的 NAT；kubeadm 场景 Calico 会自动检测 CIDR。依据：`calico: calico_versioned_docs/version-3.32/networking/ipam/migrate-pools.mdx`、`calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx`（未确认点 24 已确认） |
| CRD / operator 安装顺序 | `no matches for kind "Installation"`；operator Pod 不存在 | `kubectl get crd \| grep projectcalico`；`kubectl -n tigera-operator get pods`；`kubectl create -f tigera-operator.yaml` → `custom-resources.yaml` | CRD 的 `Established` 条件；operator Pod 日志 | API 资源层。`tigera-operator.yaml` 含 CRD/operator，`custom-resources.yaml` 含 `Installation`/`APIServer` CR，顺序不可反。依据：`calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx`（未确认点 23 已确认） |
| Installation CR 与数据面组件 | calico-node 起不来、镜像拉不到、IP autodetection 选错网卡 | `kubectl get installation default -o yaml`；`kubectl get pods -n calico-system`；`kubectl get ds -n calico-system`；`kubectl logs -n calico-system <pod> -c calico-node` | calico-node Pod 日志；`describe pod` Events | 数据面组件层。operator 通过 CR 管理 calico-node/Felix 等组件；`Installation.spec.cni.confDir` 必须与容器运行时配置一致。依据：`calico: calico_versioned_docs/version-3.32/reference/installation/_api.mdx`；安装顺序见未确认点 23 |
| 聚合健康判据 | Pod Running 但网络/策略不生效 | `kubectl get tigerastatus`；`kubectl get tigerastatus -o yaml`；`kubectl logs -n tigera-operator deploy/tigera-operator` | `tigerastatus` 的 `AVAILABLE` / `PROGRESSING` / `DEGRADED` 条件 | 数据面就绪层。`After a few minutes, all the Calico components display True in the AVAILABLE column.`；组件条件可为 Available/Progressing/Degraded。依据：`calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx`、`calico: calico_versioned_docs/version-3.32/reference/installation/_api.mdx`（未确认点 23 已确认） |
| CNI conflist 残留 | 新 Pod 仍用旧 CNI；旧 Flannel conflist 没清干净 | `ls -l /etc/cni/net.d/`；`cat /etc/cni/net.d/10-calico.conflist`；`cat /etc/containerd/config.toml \| grep -A5 plugins.cri.cni`；`journalctl -u containerd` | containerd 配置与日志；`/etc/cni/net.d` 目录 | 运行时配置层，**不是 kubelet 层**。kubelet 自 1.24 起不再管理 CNI；读 conflist 的是容器运行时：containerd `conf_dir = '/etc/cni/net.d'`、`max_conf_num = 1`。旧配置残留会造成 `configuration conflict between CNI plugins`。依据：`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`、`doc: reference/setup-tools/kubeadm/kubeadm-reset.md @ v1.37`、`ctd: docs/cri/config.md`、`calico: calico_versioned_docs/version-3.32/reference/installation/_api.mdx`（未确认点 25/26 已销项）。`journalctl -u kubelet \| grep -i cni` 这一精确管道写法 0 命中（未确认点 25）；官方排错清单给的是 `journalctl -u kubelet`，应写为本地组合命令而非官方原文 |
| sandbox 阶段调 CNI | Pod 无 IP / `FailedCreatePodSandBox` | `kubectl describe pod` Events；`journalctl -u containerd`；`crictl inspectp <pod-id>`（命令依据见 `evidence-verify-c.md` #1） | Pod Events + containerd 日志 | 运行时调用层。CNI 由运行时在 sandbox 阶段调用，调用链归 `start-pod.md` 步骤 9；本题只判断「配网失败」现象，不展开进程级调用。依据：`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`（通用），进程时序引 `start-pod.md` 已核验的 `ctd:` 证据 |
| NetworkPolicy 数据面 | 策略对象存在但流量没变化 | 正向 `kubectl exec client -- wget -qO- http://<server-pod-ip>`；负向建 default-deny 再放行验证；`kubectl get networkpolicy -o yaml` 看 `podSelector` | CNI/Felix 数据面（无统一日志入口） | 策略执行层。NetworkPolicy 是 CNI 数据面执行，不是 kube-proxy；对象存在不等于流量行为变化。依据：`doc: concepts/services-networking/network-policies.md @ v1.37`；`evidence-index.md` cni-dataplane 节 |

从报错反推：`no matches for kind "Installation"` → CRD/operator 层（第 2 行），重试或确认 CRD Established；`calico-node` CrashLoop → 数据面组件层（第 3 行），看其日志而不是反复 apply 清单；`tigerastatus` Degraded → 聚合状态层（第 4 行）；Pod 有 IP 但跨节点不通 → 地址规划层（第 1 行），核对 IP pool 与 Pod CIDR；新 Pod 仍走旧插件 → 运行时配置层（第 5 行），查 containerd 的 `conf_dir` 与 `/etc/cni/net.d` 残留，**不要重启 kubelet 当作修复手段**。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 安装/切换 CNI 插件 | 运行中 Pod 可能失去网络连通性；新 Pod 使用新插件的网络配置；更换插件影响全集群网络 | 不例行但重要 | `change-catalog.md` 条目 7（依据：`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`，kubelet 1.24 起不再管理 CNI） |
| 清理旧 CNI conflist | 只影响此后新建/重建的 Pod 的插件选择；**不需要重启 kubelet**，容器运行时下次读取配置即生效 | 例行性变更（节点级配置） | 未确认点 26 已推翻旧结论：`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`、`ctd: docs/cri/config.md`；`change-catalog.md` 未确认 3 标注了「更换插件是否必须重建 Pod」缺逐字出处 |
| 修改 Calico IP pool CIDR | Pod IP 地址分配变化；cluster CIDR 之外的 Pod 会失去网络连通性并可能触发不必要 NAT | 不例行但重要 | `calico: calico_versioned_docs/version-3.32/networking/ipam/migrate-pools.mdx`（未确认点 24 已确认） |
| 改 NetworkPolicy | 匹配 Pod 的流量被允许/阻断，Pod 不重启；需正反流量验证 | 例行性变更 | `doc: concepts/services-networking/network-policies.md @ v1.37`；`evidence-index.md` cni-dataplane 节 |
| 重启 containerd | 运行中容器不销毁（shim 独立进程持有容器）；但重启窗口 `exec` 探针失败、init container 可能重跑；打断 CNI 调用可能留下半初始化沙箱 | 例行性变更（重启） | `change-catalog.md` 条目 8；`doc: reference/node/what-happens-on-restart.md @ v1.37`；`ctd: docs/runtime-v2.md`、`ctd: core/runtime/v2/shim_load.go :: LoadExistingShims` |
| 重启 kubelet（不升级） | 运行中容器继续运行；CNI 已配置的网络不变；`journalctl -u kubelet` 可观察调谐，但不是清理 conflist 的生效手段 | 例行性变更（但本题多为无效操作） | `change-catalog.md` 条目 10；`doc: reference/node/what-happens-on-restart.md @ v1.37` |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 确认 Pod CIDR / 节点状态 | 主干 | 无 | q13 题库实施思路；未确认点 24 已确认 |
| apply `tigera-operator.yaml`（CRD + operator） | 主干 | 无 | `calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx`（未确认点 23） |
| 下载、检查并 patch `custom-resources.yaml` 的 IP pool | 主干 | 无 | 同上；题库 q13 原答案最大遗漏就是没检查 CIDR |
| 等待 `tigerastatus` 健康 | 主干 | 无 | `calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx` |
| 跨节点 Pod 互通测试 | 主干 | 无 | q13 题库验证分支 |
| NetworkPolicy 正反测试 | 主干 | 无 | `doc: concepts/services-networking/network-policies.md @ v1.37` |
| 旧 CNI conflist 检查与清理 | 分支 | 集群此前装过 Flannel/其他 CNI，旧 conflist 残留 | 未确认点 25/26；`ctd: docs/cri/config.md` |
| IP autodetection 多网卡修正 | 分支 | `calico-node` 因选错网卡 CrashLoop | q13 题库诊断分支 |
| `encapsulation` 选择（VXLAN/IPIP/None） | 分支 | 跨子网需封装；同子网可用原生路由 | q13 题库「必须理解」段 |
| `kubectl create` vs `apply` | 分支 | 重复执行或已有部分安装时 | q13 题库「必须理解」段 |

### D. 跨场景复用关系

- 唯一跳转 tag：`cni-dataplane`。核心是安装一个能被 NetworkPolicy 编程的数据面，不只是让 Pod 拿到 IP。
- sandbox 阶段运行时调用 CNI 的进程级链路复用 `start-pod.md` 步骤 9；本题只判断该阶段失败的现象与日志入口，不重复定义 CRI/CNI 调用。
- 旧 conflist 清理（第 5 行）归 `runtime-endpoint-setup`（场景 E 的 q13 分支）；跨场景跳到那里看节点前置条件；但本题 tag 不变。
- 网络策略的允许列表并集语义归 `cni-dataplane` 的 q10 分支；本题只验证「数据面是否执行策略」，不重复讲策略语义。

### E. 补充与纠正

- **重要纠正**：5.2 里 q13 的实施段写 `systemctl restart kubelet` 清理旧 CNI 之后，虽然其「已推翻旧结论」段已说明不对，但两处并置会让读者误用。A 矩阵第 5 行和 B 块明确：生效对象是**容器运行时**，排错入口是 `ctd: docs/cri/config.md` 的 `conf_dir` 与 `/etc/cni/net.d`，**不是 kubelet**。
- 5.2 说「Calico 由 operator 安装，先 `tigera-operator.yaml`（含 CRD）再 `custom-resources.yaml`（`Installation`/`APIServer` CR）」，与未确认点 23 一致，无纠正。
- 5.2 说「Flannel 单独不满足策略」：官方只确认 NetworkPolicy 需要支持它的网络插件（`doc: concepts/cluster-administration/addons.md @ v1.37`、`doc: concepts/security/multi-tenancy.md @ v1.37`，见 `evidence-index.md` cni-dataplane 节），Calico 文档证明自己支持；「Flannel 单独不支持」在事实源中没有逐字表述，写内容时应标为题库机制描述而非官方原文。

---

## q14 resources：把节点资源公平分给 3 个 WordPress Pod

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| 节点 Capacity → Allocatable | 用硬件核数算预算，结果 Pod 仍 Pending | `kubectl describe node "$NODE"` 看 `Capacity:` / `Allocatable:` 两段 | Node status | 节点资源层。kubelet 从 Capacity 扣 `kubeReserved` / `systemReserved` / `evictionHard` 得到 Allocatable，调度器只看 Allocatable。依据：`doc: tasks/administer-cluster/reserve-compute-resources.md @ v1.37`（未确认点 15 在 evidence-index 中已确认） |
| 已分配 requests | `Allocatable` 足够但仍 Pending；没算 daemonset/控制面占用 | `kubectl describe node "$NODE"` 看 `Allocated resources:` 的 `Requests` 列 | Node status | 调度输入层。预算是 `Allocatable - 已分配 requests`，不是空闲实际用量；调度按 requests 总和检查容量。依据：`doc: concepts/configuration/manage-resources-containers.md#how-pods-with-resource-requests-are-scheduled @ v1.37`（未确认点 4/6 已确认） |
| Pod 有效 requests | 只改 app 容器不改 init/sidecar；把所有 init 容器相加 | `kubectl -n relative-fawn get deploy wordpress -o yaml`；`doc: concepts/resource-management/effective-pod-requests-limits.md @ v1.37` | Deployment 的 `containers[]` / `initContainers[]` | 对象语义层。有效 request = max(初始化阶段, 长期运行阶段) + overhead；sidecar（`restartPolicy: Always` 的 init 容器）在初始化后与 app 容器长期并存，计入长期总和。依据：`doc: concepts/resource-management/effective-pod-requests-limits.md @ v1.37`（sidecar 命中 L22） |
| 调度失败 | Pod Pending，事件 `Warning FailedScheduling ... insufficient cpu` | `kubectl -n relative-fawn get pods -o wide`；`kubectl -n relative-fawn describe pod <pod>`；`kubectl -n relative-fawn get events --sort-by=.lastTimestamp` | Pod Events | 调度决策层。事件文本已确认：`doc: concepts/configuration/manage-resources-containers.md#my-pods-are-pending-with-event-message-failedscheduling @ v1.37` 给出 `Warning  FailedScheduling  23s  default-scheduler  0/42 nodes available: insufficient cpu`，源码 `src: pkg/scheduler/schedule_one.go :: scheduleOne` 发出该事件（未确认点 5 已确认）。看到这个事件就停在第 1–3 行继续算预算，不要去查容器运行时 |
| 其他 Pending 原因 | Pending 但没有资源事件 | `kubectl describe node "$NODE"` 看 Taints；`kubectl get pods -o yaml` 看 nodeSelector/affinity、PVC；`kubectl -n relative-fawn get limitrange,resourcequota -o yaml` | Pod Events / Node / quota 对象 | 调度前置层。资源不是唯一原因；taint、affinity、PVC、ResourceQuota 都可能让 Pod Pending。题库 q14 验证分支；无逐字官方「顺序」表述，按现场证据判断 |
| 滚动更新 surge | 改 requests 后新 Pod Pending，旧 Pod 还在 Terminating | `kubectl -n relative-fawn get deploy wordpress -o wide`；`kubectl -n relative-fawn get rs`；`kubectl -n relative-fawn get pods -o wide` | ReplicaSet 与 Pod 的 AGE/状态 | 控制器层。滚动更新期间可用副本数在 `replicas ± maxSurge/maxUnavailable` 之间，终止中的 Pod 不计入 availableReplicas 但资源仍被占用，导致总资源消耗短暂超过 `replicas + maxSurge`。依据：`doc: concepts/workloads/controllers/deployment.md#rolling-update @ v1.37`（未确认点 4 已确认一半：官方分别确认 surge 和 requests 调度，但没有把「surge 占更多 requests 导致 Pending」串成一句） |
| Running ≠ Ready / OOM | Pod Running 但 NotReady；OOMKilled/频繁重启 | `kubectl -n relative-fawn get pods -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.status.phase}{" "}{range .status.containerStatuses[*]}{.ready}{" "}{end}{"\n"}{end}'`；`kubectl -n relative-fawn exec <pod> -- printenv`；`kubectl describe pod <pod>` 看 Last State；`kubectl top pod` | readiness probe 结果、容器退出码、节点压力 | 运行态验收层。readiness 与 phase 不同；OOM/limits 不能用「再调小 requests」掩盖（题库 q14 原答案纠偏）。依据：`doc: concepts/workloads/pods/pod-lifecycle.md#pod-phase @ v1.37`；`change-catalog.md` 条目 10 对 readiness 的说明 |
| HPA 干预 | scale 0 后副本被拉回 | `kubectl -n relative-fawn get hpa` | HPA 状态 | 旁路控制层。HPA 管理 `spec.replicas`，会与手动 scale 竞争（题库 q14 实施思路；HPA 机制见 Q1 与 `evidence-index.md` 未确认点 19/20 已确认结论） |

从报错反推：`FailedScheduling ... insufficient cpu/memory` → 停在第 1–3 行，按 `Allocatable - 已分配 requests - 余量` 重新算，且用「有效 requests」公式；Pending 但无资源事件 → 第 4 行查 taint/affinity/PVC/quota；新 Pod Pending 且旧 Pod 还在 Terminating → 第 6 行 surge 双重占额，这正是「先缩 0」的原因；Running 但 NotReady → 第 7 行，不要继续改 requests。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 编辑 Deployment 模板改 requests | 触发滚动更新：旧 Pod 被新 Pod 替换（Pod 重建）；已运行 Pod 不会因模板字段变化被原地重新调度 | 例行性变更 | `doc: concepts/workloads/controllers/deployment.md @ v1.37`；`doc: concepts/configuration/manage-resources-containers.md#how-pods-with-resource-requests-are-scheduled @ v1.37`（未确认点 6：后一条边界为推论，非逐字官方句） |
| 先 scale 0 → 改模板 → scale 3 | 3 个 Pod 全部重建；surge 期间的双重占额被消除；短期内容器不可用 | 例行性变更 | 题库 q14 实施思路；`doc: concepts/workloads/controllers/deployment.md#rolling-update @ v1.37` |
| 只改 ConfigMap/其它非模板字段（对比） | 不触发滚动更新；容器继续运行 | 例行性变更 | q12 已确认结论，跨场景引用，不重复展开 |
| 重启 kubelet | 运行中容器继续运行；对已调度 Pod 的调度决策不变 | 例行性变更（对本场景无收益） | `change-catalog.md` 条目 10；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 升级 kubelet（对比，避免误判） | 所有容器重启（container spec hash 变），且 minor 升级前必须 drain | 例行性变更但必须先 drain | `change-catalog.md` 条目 2；`doc: tasks/administer-cluster/kubeadm/kubeadm-upgrade.md @ v1.37` |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 查 Deployment / Pod / Node | 主干 | 无 | q14 题库实施思路 |
| 算 `Allocatable - 已分配 requests - 余量` | 主干 | 无 | `doc: tasks/administer-cluster/reserve-compute-resources.md @ v1.37` |
| 算有效 requests（init/sidecar 组合） | 主干 | 无 | `doc: concepts/resource-management/effective-pod-requests-limits.md @ v1.37` |
| scale 0 → edit requests → scale 3 | 主干 | 无 | q14 题库实施思路；`doc: concepts/workloads/controllers/deployment.md @ v1.37` |
| 检查 HPA | 分支 | 存在 HPA 时会与手动副本数竞争 | q14 题库实施思路；Q1 已确认 HPA 管理 scale 子资源 |
| 检查 LimitRange / ResourceQuota | 分支 | API 拒绝 requests 或 namespace 有默认注入 | q14 题库实施思路 |
| Running 但 NotReady / OOMKilled 诊断 | 分支 | Pod 非 Ready 或容器重启 | q14 题库验证分支 |
| 检查 PVC / taint / affinity | 分支 | Pending 但没有资源事件 | q14 题库验证分支 |

### D. 跨场景复用关系

- 唯一跳转 tag：`scheduler-filter-score`。核心是调度器的资源过滤输入（requests、Allocatable、有效 requests）。
- 改 requests 触发的滚动更新段复用 `deployment-rollout` 的模板哈希 → 新 RS → surge 步骤；surge 双重占额的事实源依据见未确认点 4。
- init/sidecar 有效 requests 的算法是 `scheduler-filter-score` 的固有内容，不应拆到 `start-pod`；`start-pod.md` 步骤 11 只讲 init container 的启动顺序，不计算调度预算。
- HPA 覆盖副本数的分支复用 `hpa-autoscale-loop`（Q1），requests 是利用率分母（未确认点 20 已确认）；本题不重复 HPA 公式。

### E. 补充与纠正

- 5.2 说「surge 双重占额」是题目先缩 0 的原因，但事实源只分别确认 surge 期间总资源可超 `replicas + maxSurge`、调度按 requests 总和检查，**没有把两者串成一句**（未确认点 4）。写内容时应写成两个已确认事实的推论，不标为官方逐字表述。
- 5.2 说「改 requests 不影响已运行 Pod 的调度」归在 B 块即可；本组 A 矩阵只用它判读「改完模板后旧 Pod 仍在」的现象，依据为未确认点 6 的部分确认。
- 5.2 说「requests 不是越小越好」正确；A 矩阵把它落到 Running/NotReady 与 OOMKilled 分支，避免只讲道理。

---

## q15 etcd/控制平面修复：外部 etcd 与静态 Pod

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| kubectl 本身 | `kubectl get nodes` 超时 / connection refused | `kubectl config current-context`；`kubectl get --raw='/readyz?verbose'` | `/readyz` 的 verbose 输出面向人工调试，用于判断 API server 是否 ready to accept traffic | API 可用性层。**先停止重复执行 kubectl**，转节点侧诊断。依据：`doc: reference/using-api/health-checks.md @ v1.37`（未确认点 30 已确认） |
| 节点侧组件状态（脱离 apiserver） | apiserver 容器没起/反复重启；静态 Pod 缺文件 | `sudo -i`；`crictl ps -a \| grep -E 'kube-apiserver\|kube-scheduler\|kube-controller-manager\|etcd'`；`crictl pods`；`ls -l /etc/kubernetes/manifests`；`crictl logs <container-id>` | CRI 容器列表与日志；静态 Pod 目录 | 运行时/静态 Pod 层。`crictl` 是 CRI 兼容运行时的 CLI，可在节点上 inspect/debug 容器运行时与应用；日志示例见 `doc: tasks/debug/debug-cluster/crictl.md @ v1.37`（未确认点 29 已确认 `crictl ps -a`）；静态 Pod 由 kubelet 直接管理（`doc: concepts/workloads/pods/static-pods.md @ v1.37`；`src: pkg/kubelet/types/pod_update.go :: IsStaticPod`） |
| kubelet（systemd） | 节点 NotReady；静态 Pod 没被重建 | `journalctl -u kubelet -n 200 --no-pager`；`systemctl status kubelet`；`systemctl cat kubelet` | systemd journal | 节点代理层。kubelet 可作为 systemd unit 运行，unit settings 含命令行参数与环境变量；kubeadm 写配置后执行 `systemctl daemon-reload && systemctl restart kubelet`（未确认点 28 已确认）。静态 Pod 目录由 kubelet 按 `FileCheckFrequency` 周期扫描（`src: pkg/kubelet/config/file.go :: sourceFile.run`）；`daemon-reload` 只重载 systemd unit，不重读 manifests（未确认点 32 为「无官方逐字句」，写成机制区别而非原话） |
| 静态 Pod 自举顺序 | 误以为 apiserver 由 kube-scheduler 调度 | `doc: concepts/workloads/pods/static-pods.md @ v1.37`：「Static Pods are started by the kubelet before the API server is available, which makes them suitable for bootstrapping control plane components」；`kubectl get pods -n kube-system` 看 mirror Pod | mirror Pod 的 annotation；kubelet 日志 | 启动依赖层。静态 Pod 由 kubelet 在 apiserver 可用前启动、不受控制面管理；kubeadm 用它运行 apiserver/scheduler/controller-manager/etcd。依据同上；「绕过 kube-scheduler」的逐字句未命中（未确认点 27），写「由 kubelet 直接管理、不经标准控制面」而不写逐字断言 |
| 外部 etcd endpoint | apiserver 日志 `connection refused` / `deadline exceeded` 连 etcd | `grep -n -- '--etcd-servers' /etc/kubernetes/manifests/kube-apiserver.yaml`；`ss -lntp \| grep 2379`；`systemctl status etcd`（仅本机有时）；在 etcd 主机上查 CRI/服务 | apiserver 静态 Pod 日志；etcd 主机服务状态 | 外部依赖层。apiserver 用 `--etcd-servers` 连 etcd；外部 etcd 拓扑中 etcd 在独立主机，`127.0.0.1:2379` 只有 etcd 确实监听本机回环时才成立。依据：`doc: reference/command-line-tools-reference/kube-apiserver @ v1.37`、`doc: setup/production-environment/tools/kubeadm/ha-topology @ v1.37`（evidence-index control-plane-restore 节） |
| etcd TLS / 证书 SAN | apiserver 日志 `x509: certificate ...` | `grep -n -- '--etcd-cafile\|--etcd-certfile\|--etcd-keyfile' /etc/kubernetes/manifests/kube-apiserver.yaml`；`openssl s_client -connect <etcd-ip>:2379 -CAfile /etc/kubernetes/pki/etcd/ca.crt`；`etcdctl --endpoints=https://<etcd-ip>:2379 --cacert=... --cert=... --key=... endpoint health`；`openssl x509 -in /etc/kubernetes/pki/apiserver.crt -noout -text \| grep -A1 'Subject Alternative Name'` | apiserver 静态 Pod 日志；证书文件 | TLS 信任层。只改 endpoint 不改证书会 x509；证书 SAN 不含新 IP 时报 `certificate is valid for ... not ...`。依据：`doc: reference/command-line-tools-reference/kube-apiserver @ v1.37`；迁移破坏面的官方配置项定义见未确认点 31（部分确认：`LocalAPIEndpoint` advertise、`certSANs`、kubelet `--node-ip`、kubeconfig server 各有官方定义，但没有一句官方文本列出「迁移会破坏这五处」） |
| scheduler / controller-manager | 这些静态 Pod CrashLoop；kubeconfig server 还是旧 IP | `grep -n -- '--kubeconfig' /etc/kubernetes/manifests/kube-scheduler.yaml`；`grep -n -- '--kubeconfig' /etc/kubernetes/manifests/kube-controller-manager.yaml`；`crictl logs <id>` | 静态 Pod 日志 | 依赖恢复层。它们通过 kubeconfig 连 apiserver；kubelet 会重启失败的静态 Pod（`doc: concepts/workloads/pods/static-pods.md @ v1.37`）。「apiserver 恢复后自动恢复」是部分确认（未确认点 33 只确认 kubelet 重启静态 Pod 与 kubeadm 用静态 Pod 运行这些组件，没有逐字因果句） |
| 迁移后的其他地址面 | API 恢复但 Node 仍 NotReady 或业务 Pod 仍异常 | `grep -n -- '--advertise-address\|--bind-address' /etc/kubernetes/manifests/kube-apiserver.yaml`；`grep -n -- '--node-ip' /var/lib/kubelet/kubeadm-flags.env`；`grep -n 'server:' /etc/kubernetes/*.conf`；`kubectl -n kube-system get pods -o wide` | 各配置文件与 Pod 状态 | 迁移连带层。IP/主机名变化可能影响 advertise 地址、证书 SAN、kubelet node-ip、kubeconfig server、etcd endpoint 与 CNI；这些配置项各有官方定义，但没有逐字列出连锁破坏（未确认点 31 部分确认） |

从报错反推：`kubectl` 超时 → 第 1 行转节点侧；`crictl ps -a` 看不到 apiserver 容器 → 第 2/3 行查静态 Pod 目录与 kubelet 日志；apiserver 日志 `connection refused` 连 etcd → 第 5 行核对外部 endpoint；`x509` → 第 6 行核对 CA/客户端证书/SAN；scheduler CrashLoop 但 apiserver 已恢复 → 第 7 行看 kubeconfig server；Node NotReady 但控制面已恢复 → 第 8 行看 node-ip、CNI、容器运行时。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 改 `/etc/kubernetes/manifests/*.yaml`（静态 Pod 清单） | kubelet 扫描到变化后重建对应静态 Pod；控制面组件短暂重启，工作负载容器不直接重建；API 短暂不可用 | 例行性变更（但控制面重启窗口敏感） | `doc: tasks/administer-cluster/kubeadm/kubeadm-reconfigure.md @ v1.37`（Updating a file in manifests will tell kubelet to restart the static Pod）；未确认点 32 说明机制区别 |
| `systemctl daemon-reload` | 只重载 systemd unit，不重读静态 Pod 清单；**不是本场景清单修改的生效手段** | 例行性变更（对本场景无效） | 未确认点 32；`doc: setup/production-environment/tools/kubeadm/kubelet-integration.md @ v1.37` |
| `systemctl restart kubelet` | 运行中容器继续运行；readiness 默认保持；节点临时 NotReady、心跳暂停、GC/驱逐暂停、进行中的镜像拉取取消 | 例行性变更 | `change-catalog.md` 条目 10；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 重启/升级 kubelet 版本 | 所有容器重启（container spec hash 变），minor 升级前必须 drain | 例行性变更但必须先 drain | `change-catalog.md` 条目 2 |
| 在 etcd 主机重启/升级 etcd | apiserver 连接中断，进行中的 API 请求停滞；不直接重启工作负载容器，但 API 不可用期间无法 create/update/delete；不重启控制面节点上的 kubelet | 例行性变更（补丁）；主版本升级或成员重建属不例行 | `change-catalog.md` 条目 5；`doc: tasks/administer-cluster/cluster-upgrade.md @ v1.37` |
| 控制面 minor 升级 | `kubeadm upgrade` 不触碰工作负载；若包含 etcd 升级，进行中请求停滞到新 etcd 静态 Pod 重启完成 | 例行性变更 | `change-catalog.md` 条目 1 |
| 证书轮换 | 静态 Pod 重启，工作负载 Pod 不直接受影响；控制面重启窗口 API 短暂不可用 | 例行性变更 | `change-catalog.md` 条目 6（依据部分未确认：只确认 `kubeadm certs renew` 命令族存在，重启哪些静态 Pod 未逐条核对） |
| 节点 reboot / 内核升级 | 每个容器先停止；必须先 cordon + drain；超过 toleration 后控制器创建替换 Pod | 不例行但重要 | `change-catalog.md` 条目 11 / 14 |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 脱离 kubectl，用 crictl/journalctl 看节点侧 | 主干 | 无 | q15 题库实施思路；未确认点 29 |
| 确认静态 Pod 清单与 kubelet 状态 | 主干 | 无 | `doc: concepts/workloads/pods/static-pods.md @ v1.37`；未确认点 28/32 |
| 确认 etcd 是外部还是本地 | 主干 | 无 | `doc: setup/production-environment/tools/kubeadm/ha-topology @ v1.37` |
| 修 kube-apiserver 的 endpoint + TLS 三件套 | 主干 | 无 | `doc: reference/command-line-tools-reference/kube-apiserver @ v1.37` |
| 检查 scheduler/controller-manager 的 kubeconfig | 主干 | 无 | q15 题库实施思路 |
| 核对迁移后的 advertise / SAN / node-ip / kubeconfig / CNI | 主干（迁移场景必做） | 题目为迁移后的集群 | 未确认点 31 部分确认 |
| `openssl s_client` / `etcdctl endpoint health` | 分支 | 出现 x509 或怀疑 etcd 健康问题时 | 题库 q15 实施思路 |
| 改 scheduler 的 CPU request | 分支 | 现场证据指向异常注入的 request；100m 不是通用值 | q15 题库原答案纠偏；静态 Pod 不经调度器，不能用普通 Pending 预算解释 |
| `systemctl daemon-reload` | 分支 | 仅当修改 kubelet systemd unit/drop-in 时 | 未确认点 28/32 |
| 重启外部 etcd 服务 | 分支 | 修改的是 etcd 自身配置，在 etcd 主机上操作 | change-catalog 条目 5；q15 实施思路 |

### D. 跨场景复用关系

- 唯一跳转 tag：`control-plane-restore`。核心是 apiserver 不可用时脱离 kubectl、从节点侧自底向上恢复控制平面。
- 静态 Pod 经 CRI 拉起这一段复用 `start-pod.md` 的进程级链路，但 `control-plane-restore` 的排错顺序（先看 apiserver 容器与日志，而不是先从 Pod 创建开始）不同，不合并。
- etcd 重启/升级的影响半径直接引用 `change-catalog.md` 条目 1/5；控制面升级的 `kubeadm upgrade does not touch workloads` 结论也复用该清单，不重新论证。
- CNI 恢复（如果 Node NotReady）归 `cni-dataplane`；证书 SAN 归证书轮换场景，但当前没有独立场景，`change-catalog.md` 条目 6 记录其部分未确认边界。

### E. 补充与纠正

- **重要纠正**：5.2 的 q15 说「`daemon-reload` 不重读静态 Pod 清单」，但未确认点 32 明确没有官方逐字句，只有相邻机制。写内容时用「静态 Pod 清单由 kubelet 周期扫描发现，不靠 `systemctl daemon-reload`」并标注为依据 kubelet 扫描机制而非原话。
- 5.2 说「scheduler/controller-manager 在 apiserver 恢复后通常自动恢复」—— 未确认点 33 只部分确认（kubelet 重启失败静态 Pod + kubeadm 用静态 Pod 运行这些组件），没有逐字因果句。写内容时应标为「kubelet 会重启失败的静态 Pod，因此 apiserver 恢复后有机会自动恢复」，不要写成官方保证。
- 5.2 说「外部 etcd 不等于 127.0.0.1」正确；补充边界：只有 etcd 确实监听本机回环且证书 SAN 包含 `127.0.0.1` / `localhost` 时才用该地址（q15 题库原答案纠偏）。

---

## q16 cri-dockerd：CRI socket 与 sysctl

### A. 排错入口矩阵

| 阶段 | 可观察现象 | 判定命令 | 日志/事件位置 | 结论（卡在哪一层） |
| --- | --- | --- | --- | --- |
| CRI 概念边界 | 以为 Docker Engine 就是 CRI | `doc: concepts/containers/cri.md @ v1.37`（kubelet 通过 CRI socket 调运行时）；`src: staging/src/k8s.io/cri-api/pkg/apis/services.go :: RuntimeService` | 接口定义本身 | 接口层。kubelet 只认 CRI gRPC 接口；Docker 自己不是 CRI，需要 cri-dockerd adapter。依据：`doc: concepts/containers/cri.md @ v1.37`（未确认点 34 之外的已确认部分）；`doc: setup/production-environment/container-runtimes.md @ v1.37`（Kubernetes 官方指向 cri-dockerd adapter） |
| 包安装 / 服务启动 | `dpkg -i` 依赖错误；`systemctl status cri-docker` 不 active | `dpkg -i ...deb`；`apt-get install -f -y`；`systemctl daemon-reload`；`systemctl enable --now cri-docker`；`systemctl status cri-docker --no-pager`；`systemctl status cri-docker.socket --no-pager`；`journalctl -u cri-docker -n 100 --no-pager` | systemd journal | 包/系统服务层。题库 q16 实施与诊断分支；`dpkg -i` 不自动解决依赖、`apt-get install -f` 是题库策略。`cri-docker.socket` 的官方出处：`doc: setup/production-environment/container-runtimes.md @ v1.37`（Check the systemd unit named `cri-docker.socket`...），但 service 与 `fd://` 语义异常不出本地事实源（未确认点 38），写「未确认」 |
| CRI socket 选择 | kubeadm 找到多个 CRI endpoint；kubelet 连错 socket | `kubeadm init --cri-socket unix:///var/run/cri-dockerd.sock`；`grep -n -- '--cri-socket' ...`；`grep -n 'server:' /etc/kubernetes/*.conf`（不适用本场景）；`ls -l /var/run/cri-dockerd.sock`；`ss -xl \| grep cri-dockerd` | kubeadm 输出；socket 文件本身 | endpoint 层。kubeadm 的 `--cri-socket` 命令文档与 Docker Engine (using cri-dockerd) 的 socket 路径已确认：`doc: reference/setup-tools/kubeadm/generated/kubeadm_init/_index.md @ v1.37`、`doc: setup/production-environment/tools/kubeadm/install-kubeadm.md @ v1.37`。`ss -xl` / `ls -l` 两个具体命令 0 命中（未确认点 37），写为本地检查手段而非官方原文 |
| CRI 可用性验证 | `crictl info` connection refused / no such file | `sudo crictl --runtime-endpoint unix:///var/run/cri-dockerd.sock info`；`crictl ps`；`crictl ps -a`；`cat /etc/crictl.yaml` | CRI 客户端输出；`journalctl -u kubelet` | CRI 运行时层。`crictl info` 输出 RuntimeReady/NetworkReady，`crictl ps` 列容器，已确认：`ctd: docs/cri/crictl.md`、`doc: tasks/debug/debug-cluster/crictl.md @ v1.37`（未确认点 36 已确认；未确认点 1 部分确认 `crictl inspectp` / `inspect` 为对象详情，日志本体是 `crictl logs <id>`） |
| cgroup driver 一致性 | kubelet 启动失败：`cgroup driver: systemd is different from docker cgroup driver: cgroupfs` | `docker info \| grep -i cgroup`；`cat /etc/docker/daemon.json`；`doc: setup/production-environment/container-runtimes.md#systemd-cgroup-driver @ v1.37` | kubelet 日志；Docker daemon 配置 | 节点运行时配置层。官方确认 kubelet 与容器运行时必须使用相同 cgroup driver，systemd 场景必须两边都配 systemd；Docker 的 `native.cgroupdriver=systemd`  flag 在事实源 0 命中（未确认点 34 部分确认），写「具体 flag 见运行时文档，本事实源未覆盖」 |
| sysctl 当前值 | `cannot stat /proc/sys/net/bridge/bridge-nf-call-iptables`；`nf_conntrack_max` 不存在 | `sysctl net.bridge.bridge-nf-call-iptables`；`sysctl net.ipv6.conf.all.forwarding`；`sysctl net.ipv4.ip_forward`；`sysctl net.netfilter.nf_conntrack_max`；`lsmod \| grep -E 'br_netfilter\|nf_conntrack'` | `/proc/sys/...` 的 key 是否存在 | 内核参数层。`br_netfilter` 模块名在五个事实源 0 命中，`nf_conntrack` 只以 sysctl key 出现（未确认点 35 部分确认）；能确认的只有「某些网络实现要求管理员设置 sysctl/加载内核模块，需查对应网络实现文档」（`doc: setup/production-environment/container-runtimes.md @ v1.37`）。题库 q16 给出具体模块/key 映射，写为题库知识并标注事实源缺口 |
| sysctl 持久化 | 重启后四个值丢失 | `cat /etc/sysctl.conf`；`ls /etc/sysctl.d/*.conf`；`sysctl --system`；`ls /etc/modules-load.d`；`systemctl status systemd-sysctl` | 配置文件与 systemd-sysctl 应用结果 | 持久化层。`sysctl --system` 应用所有配置，`sysctl -p` 默认只读 `/etc/sysctl.conf`（题库 q16 原文）；官方 `doc: tasks/administer-cluster/sysctl-cluster.md @ v1.37` 说明 sysctl 与节点重启的关系，但未逐字支持这些命令区别，写为题库操作知识 |

从报错反推：`crictl info` connection refused → 第 2/3/4 行，先看 service/socket，再看 endpoint；`kubelet cgroup driver ... different` → 第 5 行，核对 Docker 与 kubelet 的 driver；`cannot stat /proc/sys/...` → 第 6 行，内核模块没加载；重启后值丢失 → 第 7 行，配置不在 `/etc/sysctl.d` 或模块未在 `/etc/modules-load.d` 持久化。`dpkg` 依赖错误停在第 2 行；不要在 kubelet 日志里找 sysctl 答案。

### B. 变更影响半径

| 变更作用点 | 对运行中 Pod 的可观察后果 | 分类 | 依据 |
| --- | --- | --- | --- |
| 安装/启用 cri-dockerd、指定 `--cri-socket` | 影响该节点此后所有 Pod 的拉起；已有容器继续运行（如果 CRI 仍连通） | 例行性变更（标准 kubeadm 节点准备） | `evidence-index.md` runtime-endpoint-setup 变更段；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 改 Docker cgroup driver 并重启 Docker | Docker daemon 重启，已运行容器是否继续取决于 Docker 自身行为（本事实源未覆盖）；kubelet 必须同步使用相同 driver，否则无法启动 | 不例行但重要（运行时级配置） | `doc: setup/production-environment/container-runtimes.md#systemd-cgroup-driver @ v1.37`（部分确认：Docker flag 未覆盖） |
| 改 kubelet 的 `--container-runtime-endpoint` 并重启 kubelet | 运行中容器继续运行，readiness 默认保持；节点临时 NotReady；新 Pod 才通过新 CRI socket 拉起 | 例行性变更 | `change-catalog.md` 条目 10；`doc: reference/node/what-happens-on-restart.md @ v1.37` |
| 升级 kubelet（对比） | 所有容器重启，必须 drain | 例行性变更但必须先 drain | `change-catalog.md` 条目 2 |
| 重启/升级 containerd（对比，本题用 cri-dockerd 而非 containerd） | 对使用 containerd 的节点：不销毁运行中容器；shim 独立进程持有容器；重启窗口 exec 探针失败、init container 可能重跑 | 例行性变更（重启）/ 不例行但重要（跨版本升级） | `change-catalog.md` 条目 8 |
| 改 sysctl / 加载内核模块 | 不影响运行中容器；影响节点网络转发行为；sysctl 改动不会动态重配已运行 Pod | 例行性变更（节点网络前置条件） | `doc: tasks/administer-cluster/sysctl-cluster.md @ v1.37`（evidence-index runtime-endpoint-setup 变更段） |
| 节点 reboot | 每个容器先停止；必须先 cordon + drain；内核模块与 sysctl 的持久化在此刻被验证 | 不例行但重要 | `change-catalog.md` 条目 11 |

### C. 主干 / 分支轻重

| 阶段 | 主干/分支 | 分支触发条件 | 依据 |
| --- | --- | --- | --- |
| 确认 CRI 概念与 socket 路径 | 主干 | 无 | `doc: concepts/containers/cri.md @ v1.37`；未确认点 37 |
| 安装 cri-dockerd、启用 service + socket | 主干 | 无 | q16 题库实施思路；`doc: setup/production-environment/container-runtimes.md @ v1.37` |
| 配置 kubeadm/kubelet 使用 cri-dockerd socket | 主干 | 无 | `doc: reference/setup-tools/kubeadm/generated/kubeadm_init/_index.md @ v1.37`；未确认点 37 |
| 设置四个 sysctl 并持久化 | 主干 | 无 | 题库 q16 实施思路；`doc: tasks/administer-cluster/sysctl-cluster.md @ v1.37`（仅 sysctl 与重启关系已确认） |
| `crictl info` / `crictl ps` 验证 | 主干 | 无 | 未确认点 36 已确认 |
| 修 Docker cgroup driver | 分支 | `docker info` 显示非 systemd，或 kubelet 报 driver 不一致 | 未确认点 34 部分确认 |
| `apt-get install -f` | 分支 | `dpkg -i` 报依赖错误 | 题库 q16 实施思路 |
| `ss -xl` / `ls -l` 排查 socket | 分支 | `crictl info` connection refused | 未确认点 37（本地命令，非官方原文） |
| `modprobe` 与 `/etc/modules-load.d` | 分支 | `/proc/sys/...` key 不存在或重启后丢失 | 未确认点 35 部分确认 |

### D. 跨场景复用关系

- 唯一跳转 tag：`runtime-endpoint-setup`。核心是 kubelet 连接哪个 CRI endpoint 及节点前置条件，不是 Pod 拉起过程本身。
- CRI 调用链复用 `start-pod.md` 步骤 8/9（`RunPodSandbox`、CNI 调用）；本题只到「CRI 可用且 cgroup driver 一致」，不重复拉起链。
- 旧 CNI conflist 清理的 q13 分支归本场景（场景 E 的定义），但那段的进程边界在 containerd 侧（conf_dir），不是 cri-dockerd；写内容时分开两条路径。
- CRI 容器探针/exec 失败、重启 containerd 的影响半径复用 `change-catalog.md` 条目 8，不重新论证。

### E. 补充与纠正

- 5.2 说「`cri-docker.service` 与 `cri-docker.socket` 的 socket 激活与 `fd://` 语义」是真实考点，但未确认点 38 明确：`cri-docker.service`、`fd://` 在五个事实源 0 命中，官方只确认指向 `cri-dockerd` adapter 与 `cri-docker.socket` unit。写内容时标为题库知识 + 事实源缺口，不要写成官方逐字说明。
- 5.2 说「Docker `native.cgroupdriver=systemd`」是考点，但未确认点 34 只确认 kubelet 与运行时必须一致；具体 flag 未覆盖，已在本组 A/B 块标注。
- 5.2 说「`br_netfilter` / `nf_conntrack` 模块持久化」是考点，但未确认点 35 只确认「某些网络实现要求加载模块」的原则；具体模块名与 `/etc/modules-load.d` 未覆盖，已标注。
- 5.2 说「`sysctl -p` 与 `sysctl --system` 区别」正确，但无本地逐字出处，属题库操作知识；写内容时不要加官方引用。

---

## 本组核验与存疑汇总

新增查证（`Test-Path` 全部命中，`Select-String` 逐字命中 12 处关键短语）：

- 官方文档：`reference/kubectl/_index.md`、`reference/kubectl/generated/kubectl_explain/_index.md`、`tasks/extend-kubernetes/custom-resources/custom-resource-definitions.md`、`concepts/configuration/configmap.md`、`concepts/workloads/controllers/deployment.md`、`concepts/resource-management/effective-pod-requests-limits.md`、`tasks/administer-cluster/reserve-compute-resources.md`、`concepts/workloads/pods/static-pods.md`、`reference/using-api/health-checks.md`、`setup/production-environment/container-runtimes.md`、`setup/production-environment/tools/kubeadm/install-kubeadm.md`、`tasks/administer-cluster/sysctl-cluster.md` 等 38 条路径。
- 关键逐字短语：`Information about each field is retrieved from the server in OpenAPI format`（kubectl explain L33）、`server will return columns and rows`（reference/kubectl L325）、`Established`（CRD 任务页 L100）、`immutable`（configmap L59）、`subPath`（configmap L208）、`sidecar`（effective-pod-requests L22）、`Allocatable`（reserve-compute-resources L20）、`before the API server is available`（static-pods L65）、`verbose`（health-checks L29）、`cri-dockerd`（container-runtimes L307）、`cri-dockerd.sock`（install-kubeadm L156）、`sysctl`（sysctl-cluster L2）。

写入「未确认」或明确标注事实源缺口的条目（均为已销项核查的结论）：

1. q11：CRD 专属 `get crd` 服务端表格输出（未确认 9，只确认通用机制）；未 Established 时 explain 必然失败（未确认 10，只确认前置条件）。
2. q12：`rollout restart` 的 `restartedAt` 注解机制（未确认 2）；kubelet 不再 watch immutable ConfigMap 是题库机制描述，无本地逐字出处。
3. q13：`journalctl -u kubelet | grep -i cni` 精确管道（未确认 25）；清理 conflist 后重启 kubelet 的旧结论已推翻（未确认 26）；Flannel 单独不支持策略无逐字出处；「必须重建 Pod 才能切新插件」无逐字出处（change-catalog 未确认 3）。
4. q14：surge 占更多 requests 导致 Pending 的逐字因果句（未确认 4）；「改 requests 不影响已运行 Pod 调度」为推论（未确认 6）。
5. q15：`daemon-reload` 不重读 manifests 的官方原句（未确认 32）；静态 Pod 绕过 scheduler 的逐字句（未确认 27）；apiserver 恢复后 scheduler/controller-manager 自动恢复的逐字因果句（未确认 33）；迁移破坏五处地址/证书面是配置项定义的推论（未确认 31）。
6. q16：`cri-docker.service` / `fd://`（未确认 38）；Docker `native.cgroupdriver` flag（未确认 34）；`br_netfilter` / `nf_conntrack` 模块名与 `/etc/modules-load.d`（未确认 35）；`ss -xl` / `ls -l` 具体命令（未确认 37）；`sysctl -p` vs `--system` 区别无本地逐字出处。

未发现 5.2 的结构性错误；E 块列出的都是「5.2 已写对但事实源强弱需降级」或「旧结论虽已推翻但并置易误用」的纠正。
