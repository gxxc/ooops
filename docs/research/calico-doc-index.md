# Calico 文档索引（Linux 运维排错与维护）

本地事实源：`D:\ai-work\repos\.refs\calico-docs\tigera-main`（`tigera/docs`，HEAD `cf4a0c36886da606c0e0abb8db5889fe61f4f3eb`）。以下路径均为该仓库相对路径，版本目录为 `v3.32`；引用格式使用 `calico:` 前缀。

版本基准：`calico_versioned_docs/version-3.32` 对应 Calico **v3.32.4**（`releases.json` 最新条目）。仓库另有 3.31 与 3.33；引用统一取 3.32，跨版本行为差异需另行标注。

**适用范围**：用户当前实验集群用的是 **flannel v0.28.11（VXLAN，`--iface=ens224`）**，不是 Calico（见 `D:\ai-work\home\k8s-lab\操作手册.md`）。本索引服务两类需求：CKA 题库中的网络场景，以及生产环境改用 Calico 时的排错与变更评估。梳理 `cni-dataplane` 时要把「Calico 特有机制」与「CNI 通用契约」分开写，前者不能当作所有 CNI 的共性。

校验：33 个唯一引用已逐条核验在本地事实源中存在（39 个条目，含 6 处跨场景复用）。

## 1. cni-dataplane：CNI 数据面、Pod 网络不通、路由/iptables/IPIP/VXLAN/BGP

1. `calico: calico_versioned_docs/version-3.32/reference/architecture/data-path.mdx` — 回答“Pod 出包到底走宿主路由表、iptables 还是 eBPF，workload 与 Internet 的包路径在哪里分叉”。
2. `calico: calico_versioned_docs/version-3.32/reference/architecture/overview.mdx` — 回答“Felix / BIRD / confd / CNI plugin / IPAM plugin 各自边界是什么，功能该去哪一层查”。
3. `calico: calico_versioned_docs/version-3.32/reference/configure-cni-plugins.mdx` — 回答“CNI conflist 怎么配、policy setup timeout 是什么、CNI 日志与 Pod 启动前策略编程有什么关系”。
4. `calico: calico_versioned_docs/version-3.32/operations/troubleshoot/commands.mdx` — 回答“排错入口清单：路由表、BGP peer、overlay 配置、BIRD 路由表、抓包、已有 NetworkPolicy/selectors/order 怎么查”。
5. `calico: calico_versioned_docs/version-3.32/operations/troubleshoot/troubleshooting.mdx` — 回答“同宿主通、跨宿主不通时是否该查 BGP；BGP 不通的 TCP 179、peer 状态与诊断包怎么取”。
6. `calico: calico_versioned_docs/version-3.32/networking/configuring/vxlan-ipip.mdx` — 回答“VXLAN/IPIP 该选哪个、CrossSubnet 与 Always 的区别、切换封装为什么会中断现有连接、operator/manifest 怎么配”。
7. `calico: calico_versioned_docs/version-3.32/networking/configuring/bgp.mdx` — 回答“full mesh、node-specific peer、ToR、route reflector 怎么配，BGP peer 排错应查哪里”。
8. `calico: calico_versioned_docs/version-3.32/networking/determine-best-networking.mdx` — 回答“overlay / 非 overlay / BGP / 云网络插件各自的适用面和 Pod IP 可路由性影响”。
9. `calico: calico_versioned_docs/version-3.32/networking/ipam/ippools.mdx` — 回答“IPPool 资源如何分配 Pod IP、多地址池什么场景用、IPAM 问题该看哪份配置”。
10. `calico: calico_versioned_docs/version-3.32/networking/ipam/migrate-pools.mdx` — 回答“IP pool CIDR 与 cluster CIDR 不一致会怎样、迁移时哪些操作会影响现有 Pod、怎样避免不必要 SNAT”。
11. `calico: calico_versioned_docs/version-3.32/networking/configuring/mtu.mdx` — 回答“VXLAN/IPIP/WireGuard 开销导致 MTU 问题时，MTU 应在哪个 FelixConfiguration 字段调整”。
12. `calico: calico_versioned_docs/version-3.32/operations/ebpf/troubleshoot-ebpf.mdx` — 回答“eBPF 模式下 service/NodePort 不通、BPF map/日志/常见失败模式怎么查”。
13. `calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/flannel/migration-from-flannel.mdx` — 回答“从 flannel/Canal 迁移后网络不通：flannel iptables 链残留为什么会破坏 NetworkPolicy，以及怎么清理”。

## 2. 网络策略不生效（NetworkPolicy / GlobalNetworkPolicy）

1. `calico: calico_versioned_docs/version-3.32/reference/kube-controllers/configuration.mdx` — 回答“K8s NetworkPolicy 从 API 到 Calico datastore 的同步由谁做，Felix 才负责 data plane 执行”。
2. `calico: calico_versioned_docs/version-3.32/reference/felix/prometheus.mdx` — 回答“Felix 的 datastore-dataplane 同步状态、resync、dataplane apply 失败指标在哪里看”。
3. `calico: calico_versioned_docs/version-3.32/operations/troubleshoot/commands.mdx` — 回答“已有 K8s NetworkPolicy、Calico NetworkPolicy、GlobalNetworkPolicy、selectors 与 order 怎么逐项核对”。
4. `calico: calico_versioned_docs/version-3.32/network-policy/get-started/kubernetes-policy/kubernetes-policy-basic.mdx` — 回答“用 nginx/busybox 做正反连通性测试：默认全通、default-deny 后超时、allow 后恢复的标准验证套路”。
5. `calico: calico_versioned_docs/version-3.32/network-policy/get-started/kubernetes-policy/kubernetes-policy-advanced.mdx` — 回答“复杂 namespaceSelector / allow-all / deny-all 组合为什么与预期不一致”。
6. `calico: calico_versioned_docs/version-3.32/network-policy/get-started/kubernetes-default-deny.mdx` — 回答“全局 default deny 的理解误区、上线前如何验证不会阻断必要流量”。
7. `calico: calico_versioned_docs/version-3.32/network-policy/staged-network-policies.mdx` — 回答“上线前如何 preview 策略影响而不真正改变流量，确认 allow/deny 后再 enforce”。
8. `calico: calico_versioned_docs/version-3.32/network-policy/policy-rules/log-rules.mdx` — 回答“策略看似 apply 成功但流量没变化时，如何用 Log action 看源、目的、最终 allow/deny，以及 iptables 与 eBPF 下日志去哪找”。
9. `calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/quickstart.mdx` — 回答“用 Whisker 实时 flow logs 观察 BusyBox 到 nginx/公网的连接，并验证 default deny 前后的流量变化”。

## 3. calico-node 组件自身故障（CrashLoop、组件日志、Pod 未就绪）

1. `calico: calico_versioned_docs/version-3.32/operations/troubleshoot/component-logs.mdx` — 回答“calico/node 日志包含哪些子组件、磁盘日志路径/轮转规则、`kubectl logs -n calico-system calico-node-xxxx` 怎么看，Felix 与 BIRD 日志级别怎么调”。
2. `calico: calico_versioned_docs/version-3.32/operations/troubleshoot/troubleshooting.mdx` — 回答“Calico 组件通用诊断入口：`calicoctl node diags`、Pod 日志、LogSeverityScreen 调高、BGP 不通症状”。
3. `calico: calico_versioned_docs/version-3.32/operations/troubleshoot/commands.mdx` — 回答“calico-node 是否每节点 Running、tigera-operator 状态、operator Pod、calico Pod 日志、kubelet 日志、calicoctl 版本匹配怎么查”。
4. `calico: calico_versioned_docs/version-3.32/reference/configure-calico-node.mdx` — 回答“calico/node 内 Felix/BIRD/confd 的职责、readiness endpoint（`-bird-ready`、`-bird6-ready`、`-felix-ready`）和 BIRD ready 判定规则”。
5. `calico: calico_versioned_docs/version-3.32/reference/resources/caliconodestatus.mdx` — 回答“CalicoNodeStatus CRD 如何暴露 Agent/BGP/Routes 状态、BIRD Ready/NotReady 与版本信息”。
6. `calico: calico_versioned_docs/version-3.32/reference/calicoctl/node/status.mdx` — 回答“`calicoctl node status` 的真实输出字段：节点 uptime、BGP peering states、IPv4/IPv6 BGP status”。
7. `calico: calico_versioned_docs/version-3.32/reference/typha/configuration.mdx` — 回答“Typha health endpoint、`calico-typha check (readiness|liveness)`、日志文件与 LogSeverityFile/Screen/Sys 怎么配”。
8. `calico: calico_versioned_docs/version-3.32/reference/kube-controllers/configuration.mdx` — 回答“kube-controllers 容器内各 controller 职责、datastore 访问配置、policy controller 异常会影响策略同步”。
9. `calico: calico_versioned_docs/version-3.32/reference/felix/configuration.mdx` — 回答“Felix 配置读取顺序：环境变量、配置文件、host-specific/selector-scoped/global FelixConfiguration，排错时哪里改才生效”。

## 4. 升级 / 变更 calico 的影响半径

1. `calico: calico_versioned_docs/version-3.32/operations/upgrading/kubernetes-upgrade.mdx` — 回答“Helm / operator / manifest / etcd 安装分别怎么升级；OwnerReferences 被 GC 风险、旧 calicoctl 风险、rolling update 观察方式”。
2. `calico: calico_versioned_docs/version-3.32/operations/operator-migration.mdx` — 回答“从 manifest 迁到 operator 的动机与兼容边界：lifecycle 管理、customizations 保留/不支持配置告警”。
3. `calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/config-options.mdx` — 回答“Installation CR 的 `spec.calicoNetwork.ipPools`、IPIP→VXLAN 安装期切换、关闭 BGP 与探针字段变化的变更影响”。
4. `calico: calico_versioned_docs/version-3.32/networking/ipam/migrate-pools.mdx` — 回答“运行中改 IP pool 的变更半径：先加/禁用/删 Pod/删旧池的顺序、旧池误删会影响现有 Pod、cluster CIDR 外地址会不必要 SNAT”。
5. `calico: calico_versioned_docs/version-3.32/networking/configuring/vxlan-ipip.mdx` — 回答“切换 encapsulation 是否会中断 in-progress connections，CrossSubnet 推荐场景”。
6. `calico: calico_versioned_docs/version-3.32/operations/ebpf/enabling-ebpf.mdx` — 回答“从 iptables 切到 eBPF 的 Installation patch、rolling update，以及节点分批进入 eBPF 对 NodePort 流量的影响”。
7. `calico: calico_versioned_docs/version-3.32/operations/image-options/imageset.mdx` — 回答“operator 安装用 ImageSet 固定镜像 digest，升级/降级时如何新建与验证 ImageSet”。
8. `calico: calico_versioned_docs/version-3.32/operations/install-apiserver.mdx` — 回答“聚合 API server 与 native v3 CRDs 的关系，以及升级/安装方式对 kubectl 管理 Calico API 的影响”。
