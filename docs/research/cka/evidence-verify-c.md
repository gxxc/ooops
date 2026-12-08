# 未确认点核查（C 组）

范围：`evidence-index.md` 未确认节编号 1、12、23、24、25、26、34、35、36、37、38。只依据本地事实源；每条引用均用 `Test-Path` 与 `Select-String` 复核过。查不到的项目标为「无法确认」或「部分确认」，不以记忆补写。

### 1. `crictl ps` / `crictl inspectp` / `crictl inspect` 作为「日志定位」取值的官方/源码依据
- 结论：`部分确认`
- 引用：`ctd: docs/cri/crictl.md :: CRICTL User Guide`；`doc: tasks/debug/debug-cluster/crictl.md#get-a-containers-logs @ v1.37`
- 逐字原文：
  > This document is for developers who wish to debug, inspect, and manage their pods, containers, and container images.
  >
  > $ crictl inspectp e1c8
  >   ... displays information about the pod and the pod sandbox pause container.
  >
  > ### Get a container's logs
  >
  > Get all container logs:
  >
  > crictl logs 87d3992f84f74

  容器运行时手册同时给出 `crictl inspect 0a2c7`，说明它 `show detailed information about the container`；官方 Kubernetes 页面将 `crictl` 定义为 `a command-line interface for CRI-compatible container runtimes`。但 `inspectp` / `inspect` 命中的是对象详情而非日志本体，日志命令是 `crictl logs <container_id>`；「日志定位取值」只能确认到「先定位 Pod/容器，再取日志」的前半段。
- 备注：另查过 Kubernetes v1.37 全部 `.md`、`src:` 与 `runc:`；核心证据在 containerd v2.4.3 随附手册。

### 12. Helm 的 `template` / `install` / release 语义
- 结论：`部分确认`
- 引用：`doc: reference/tools/_index.md#helm @ v1.37`
- 逐字原文：
  > [Helm](https://helm.sh/) is a tool for managing packages of pre-configured Kubernetes resources. These packages are known as _Helm charts_.
  >
  > * Manage releases of Helm packages

- 备注：Helm 自身的命令文档不在事实源内（未联网）。已查 Kubernetes v1.37 全部 `.md`：`helm template`、`helm install` 均 0 命中；只找到上述 Helm/Helm charts/release 概览。可确认「Helm 管理预配置资源包与 release」这一层，不能确认 `template` 客户端渲染和 `install` 创建 release 的语义。

### 23. Calico / tigera-operator 的安装顺序、`Installation` CR、`tigerastatus` 健康判据
- 结论：`已确认`
- 引用：`calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx`；`calico: calico_versioned_docs/version-3.32/reference/installation/_api.mdx`
- 逐字原文：
  > $[prodname] is installed by an operator which manages the installation, upgrade, and general lifecycle of a $[prodname] cluster. The operator is installed directly on the cluster as a Deployment, and is configured through one or more custom Kubernetes API resources.
  >
  > 1. Install the Tigera Operator and custom resource definitions.
  >
  > 1. Download the custom resources necessary to configure $[prodname].

  同页给出顺序：`kubectl create -f .../tigera-operator.yaml` → 下载/定制 `custom-resources.yaml` → `kubectl create -f custom-resources.yaml` → `watch kubectl get tigerastatus`。健康判据原文：`After a few minutes, all the Calico components display True in the AVAILABLE column.`；API 参考补充 `Conditions represents the latest observed set of conditions for this component. A component may be one or more of Available, Progressing, or Degraded.`
- 备注：两文件均为 v3.32 版本目录；路径与上述原文已逐条复核。

### 24. Calico IP pool CIDR 与 kubeadm Pod CIDR 对齐的后果
- 结论：`已确认`
- 引用：`calico: calico_versioned_docs/version-3.32/networking/ipam/migrate-pools.mdx`；`calico: calico_versioned_docs/version-3.32/getting-started/kubernetes/self-managed-onprem/onpremises.mdx`
- 逐字原文：
  > $[prodname] supports using multiple disjoint IP pool CIDRs within the cluster. However, Kubernetes expects that all pods have addresses within the same cluster CIDR. This means that although it is technically feasible to create an IP pool outside of the cluster CIDR, we do not recommend it.
  >
  > Pods allocated addresses outside of the Kubernetes cluster CIDR will lose network connectivity.
  >
  > If you are using a different pod CIDR with kubeadm, no changes are required - Calico will automatically detect the CIDR based on the running configuration.

  另一段给出 NAT 后果：`If pods IPs are allocated from outside of the Kubernetes cluster CIDR, some traffic flows may have NAT applied unnecessarily causing unexpected behavior.`
- 备注：对齐后果可直接引用；非 kubeadm 平台需显式设置 `CALICO_IPV4POOL_CIDR`，但不在本条范围内。

### 25. `journalctl -u kubelet | grep -i cni` 与 `/etc/cni/net.d` 残留 conflist 的事实源出处
- 结论：`部分确认`
- 引用：`calico: calico_versioned_docs/version-3.32/operations/troubleshoot/commands.mdx`；`doc: reference/setup-tools/kubeadm/kubeadm-reset.md @ v1.37`
- 逐字原文：
  > If there is a problem, check the journal
  >
  > journalctl -u kubelet | head

  Calico 排错清单另给出 `cat /etc/cni/net.d/10-calico.conflist` 与 `journalctl -u kubelet`。Kubernetes `kubeadm reset` 原文：`CNI plugins use the directory /etc/cni/net.d to store their configuration.`；残留后果为 `It can result in a configuration conflict between CNI plugins.`
- 备注：`journalctl -u kubelet | grep -i cni` 这一精确管道写法在全部五个事实源中 0 命中；可确认的是 kubelet journal 作为排错入口、`/etc/cni/net.d` 作为 conflist 目录以及旧配置残留会冲突。`grep -i cni` 属于本地组合命令，没有逐字官方出处。

### 26. 旧 CNI conflist 清理后需重启 kubelet 的官方表述
- 结论：`无法确认`
- 引用：`doc: reference/setup-tools/kubeadm/kubeadm-reset.md @ v1.37`；`doc: concepts/extend-kubernetes/compute-storage-net/network-plugins.md @ v1.37`
- 逐字原文：
  > CNI plugins use the directory `/etc/cni/net.d` to store their configuration.
  >
  > It can result in a configuration conflict between CNI plugins.

  Kubernetes 网络插件页原文：`Prior to Kubernetes 1.24, the CNI plugins could also be managed by the kubelet using the cni-bin-dir and network-plugin command-line parameters. These command-line parameters were removed in Kubernetes 1.24, with management of the CNI no longer in scope for kubelet.`
- 备注：查过全部 `.md` + `.mdx`：命中「重启 kubelet」的 Calico 段落只有 VPP hugepages、Windows Calico 安装、eBPF ConfigMap 等待，均非「清理旧 conflist 后重启 kubelet」。最近的官方结论反而说明自 1.24 起 CNI 管理不在 kubelet 范围内；CNI 配置的加载/刷新由容器运行时负责（同一页：`the Container Runtime must be configured to load the CNI plugins`）。因此该具体操作指令没有可用逐字出处。

### 34. Docker `native.cgroupdriver=systemd` 与 kubelet 匹配的官方出处
- 结论：`部分确认`
- 引用：`doc: setup/production-environment/container-runtimes.md#systemd-cgroup-driver @ v1.37`
- 逐字原文：
  > It's critical that the kubelet and the container runtime use the same cgroup driver and are configured the same.
  >
  > If you configure `systemd` as the cgroup driver for the kubelet, you must also configure `systemd` as the cgroup driver for the container runtime. Refer to the documentation for your container runtime for instructions.

- 备注：Kubernetes 官方只确认「kubelet 与容器运行时必须使用相同 cgroup driver」以及 systemd 场景的匹配要求；它把具体运行时配置指向 runtime 文档。Docker 的 `native.cgroupdriver=systemd` 这一 flag 在五个事实源中 0 命中，不能写成 Kubernetes 官方原文。

### 35. `br_netfilter` / `nf_conntrack` 模块加载与 `/etc/modules-load.d` 持久化的官方出处
- 结论：`部分确认`
- 引用：`doc: setup/production-environment/container-runtimes.md @ v1.37`
- 逐字原文：
  > Most Kubernetes cluster networking implementations will change this setting (if needed), but some might expect the administrator to do it for them.
  >
  > (Some might also expect other sysctl parameters to be set, kernel modules to be loaded, etc; consult the documentation for your specific network implementation.)

- 备注：`br_netfilter` 在五个事实源中 0 命中；`nf_conntrack` 只在 sysctl 名（如 `net.netfilter.nf_conntrack_max`）中出现，不是模块加载；`/etc/modules-load.d` 0 命中。可确认的只有「某些网络实现要求管理员设置 sysctl/加载内核模块，需查对应网络实现文档」这一原则；具体模块名与持久化目录没有本地逐字出处。

### 36. `crictl info` / `crictl ps` 验证 CRI 可用性的事实源出处
- 结论：`已确认`
- 引用：`ctd: docs/cri/crictl.md :: Display Status & Configuration Information about Containerd & The CRI Plugin`；`doc: tasks/debug/debug-cluster/crictl.md @ v1.37`
- 逐字原文：
  > ***Note:*** If you get an error similar to the following when running a `crictl` command (and your containerd instance is already running):
  >
  > crictl info
  > FATA[0000] getting status of runtime failed: rpc error: code = Unimplemented desc = unknown service runtime.v1alpha2.RuntimeService

  containerd 手册以 `crictl info` 输出 `RuntimeReady` / `NetworkReady` 条件；Kubernetes 官方页以 `List all containers: crictl ps -a` 与 `List running containers: crictl ps` 给出 CRI 容器列表入口。
- 备注：两条命令分别验证「CRI 插件状态/配置」与「CRI 容器可见性」；组合成「验证 CRI 可用性」是基于输出的运维判断，原文没有这句中文式概括。

### 37. `ss -xl | grep cri-dockerd`、`ls -l /var/run/cri-dockerd.sock` 的事实源出处
- 结论：`部分确认`
- 引用：`doc: setup/production-environment/container-runtimes.md @ v1.37`；`doc: setup/production-environment/tools/kubeadm/install-kubeadm.md @ v1.37`
- 逐字原文：
  > For `cri-dockerd`, the CRI socket is `/run/cri-dockerd.sock` by default.
  >
  > Check the systemd unit named `cri-docker.socket` to find out the path to the CRI socket.

  kubeadm 安装页的表格原文：`| Docker Engine (using cri-dockerd)  | unix:///var/run/cri-dockerd.sock |`
- 备注：`ss -xl` 与 `ls -l /var/run/cri-dockerd.sock` 两个具体命令在全部事实源中 0 命中；可确认的是 CRI socket 路径/systemd unit 名称，命令本身属于本地检查手段而非原文。

### 38. `cri-docker.service` 与 `cri-docker.socket` 的 socket 激活与 `fd://` 语义
- 结论：`部分确认`
- 引用：`doc: setup/production-environment/container-runtimes.md @ v1.37`
- 逐字原文：
  > These instructions assume that you are using the [`cri-dockerd`](https://mirantis.github.io/cri-dockerd/) adapter to integrate Docker Engine with Kubernetes.
  >
  > Check the systemd unit named `cri-docker.socket` to find out the path to the CRI socket.

- 备注：`cri-docker.service`、`fd://` 在全部事实源中 0 命中；查过 `doc:` 全部 `.md`、`src:`、`ctd:`、`runc:`。能确认的只有 Kubernetes 官方指向 `cri-dockerd` adapter 及其 `cri-docker.socket` unit；socket activation 机制与 `fd://` 参数语义需要 cri-dockerd 项目文档/源码，而该事实源未提供。
