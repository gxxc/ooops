/* PROTOTYPE — 固定架构图（泳道 + 组件卡 + 正交连线）。
   坐标是手工排好的常量：改文案不会挪位置，改连线只改 waypoints。
   所有连线走正交路径，绕开卡片本体；文字用 foreignObject + CSS 截断，永不出框。 */

export const LANES = [
  { id: 'client', title: '用户 / 运维', sub: 'kubectl · Dashboard · API', x: 20, y: 20, w: 170, h: 190 },
  { id: 'cp', title: '控制平面 Control Plane', sub: '高可用 ×3 · 静态 Pod 托管', x: 215, y: 20, w: 455, h: 505 },
  { id: 'node', title: '工作节点 Node ×N', sub: 'kubelet + 运行时 + kube-proxy', x: 695, y: 20, w: 425, h: 505 },
  { id: 'addon', title: '集群附加组件 Add-ons', sub: '以 Deployment / DaemonSet 托管', x: 20, y: 550, w: 1100, h: 150 },
];

/* card: w/h 固定，文字超长由 CSS 截断 */
export const CARDS = [
  { id: 'kubectl', lane: 'client', name: 'kubectl', sub: 'kubectl / API 客户端', x: 35, y: 62, w: 140, h: 58, accent: 'warn', layer: '客户端' },
  { id: 'api', lane: 'cp', name: 'kube-apiserver', sub: '6443 · REST API · 唯一入口', x: 345, y: 148, w: 185, h: 64, accent: 'flow', layer: '控制面', hub: true },
  { id: 'sched', lane: 'cp', name: 'kube-scheduler', sub: '预选 · 优选 · 决定 Pod 落点', x: 230, y: 52, w: 175, h: 58, accent: 'flow', layer: '控制面' },
  { id: 'cm', lane: 'cp', name: 'kube-controller-manager', sub: '一组控制循环的集合', x: 440, y: 52, w: 195, h: 58, accent: 'flow', layer: '控制面' },
  { id: 'etcd', lane: 'cp', name: 'etcd', sub: '集群状态存储 · Raft 唯一一致', x: 230, y: 330, w: 175, h: 58, accent: 'info', layer: '控制面' },
  { id: 'ccm', lane: 'cp', name: 'cloud-controller-manager', sub: '云厂商对接（仅云环境）', x: 440, y: 330, w: 195, h: 58, accent: 'info', layer: '控制面' },
  { id: 'kubelet', lane: 'node', name: 'kubelet', sub: '节点代理 · 每 Pod 必读', x: 710, y: 52, w: 175, h: 58, accent: 'ok', layer: '节点' },
  { id: 'pod', lane: 'node', name: '业务 Pod', sub: '最小调度单元 · 业务载体', x: 925, y: 52, w: 180, h: 58, accent: 'ok', layer: '节点' },
  { id: 'proxy', lane: 'node', name: 'kube-proxy', sub: 'Service 规则实现者', x: 710, y: 330, w: 175, h: 58, accent: 'ok', layer: '节点' },
  { id: 'cri', lane: 'node', name: '容器运行时', sub: 'containerd / CRI-O（经 CRI）', x: 925, y: 330, w: 180, h: 58, accent: 'ok', layer: '节点' },
  { id: 'coredns', lane: 'addon', name: 'CoreDNS', sub: '集群 DNS · kube-dns', x: 35, y: 596, w: 195, h: 58, accent: 'cka', layer: '附加组件' },
  { id: 'cni', lane: 'addon', name: 'CNI 网络插件', sub: 'Calico / Flannel / Cilium', x: 270, y: 596, w: 195, h: 58, accent: 'cka', layer: '附加组件' },
  { id: 'ingress', lane: 'addon', name: 'Ingress Controller', sub: 'ingress-nginx / Traefik', x: 505, y: 596, w: 195, h: 58, accent: 'cka', layer: '附加组件' },
  { id: 'metrics', lane: 'addon', name: 'Metrics Server', sub: '资源指标 · kubectl top / HPA', x: 740, y: 596, w: 195, h: 58, accent: 'cka', layer: '附加组件' },
  { id: 'ingressbox', lane: 'node', name: '外部流量入口', sub: 'Ingress / NodePort', x: 985, y: 440, w: 120, h: 52, accent: 'warn', layer: '入口', ghost: true },
];

export const cardById = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/* 正交连线：pts 为折点（x,y），label 放在 labelAt 坐标附近，文字带底色不压线 */
export const WIRES = [
  { id: 'w-kubectl-api', from: 'kubectl', to: 'api', type: 'flow', label: 'REST 请求', labelAt: [202, 190], pts: [[175, 91], [196, 91], [196, 200], [345, 200]] },
  { id: 'w-sched-api', from: 'sched', to: 'api', type: 'flow', label: 'watch 待调度 Pod', labelAt: [326, 132], pts: [[318, 110], [318, 148]] },
  { id: 'w-cm-api', from: 'cm', to: 'api', type: 'flow', label: 'watch 期望状态', labelAt: [513, 132], pts: [[505, 110], [505, 148]] },
  { id: 'w-api-etcd', from: 'api', to: 'etcd', type: 'flow', label: '唯一读写通道', labelAt: [326, 268], pts: [[318, 212], [318, 330]] },
  { id: 'w-api-ccm', from: 'api', to: 'ccm', type: 'flow', label: '云厂商 API 同步', labelAt: [513, 268], pts: [[505, 212], [505, 330]] },
  { id: 'w-api-kubelet', from: 'api', to: 'kubelet', type: 'flow', label: '下发 Pod / 上报状态', labelAt: [688, 172], pts: [[530, 180], [680, 180], [680, 81], [710, 81]] },
  { id: 'w-kubelet-pod', from: 'kubelet', to: 'pod', type: 'flow', label: 'CRI 接口', labelAt: [898, 66], pts: [[885, 81], [925, 81]] },
  { id: 'w-kubelet-cri', from: 'kubelet', to: 'cri', type: 'flow', label: 'RunPodSandbox / CreateContainer', labelAt: [808, 300], pts: [[798, 110], [798, 330]] },
  { id: 'w-cri-pod', from: 'cri', to: 'pod', type: 'prereq', label: '创建容器进程', labelAt: [1024, 300], pts: [[1015, 330], [1015, 110]] },
  { id: 'w-proxy-pod', from: 'proxy', to: 'pod', type: 'prereq', label: 'Service 规则 → Pod IP', labelAt: [866, 230], pts: [[797, 330], [797, 240], [1000, 240], [1000, 110]] },
  { id: 'w-cni-pod', from: 'cni', to: 'pod', type: 'prereq', label: '为 Pod 分配 IP / 建网', labelAt: [598, 566], pts: [[368, 596], [368, 536], [1100, 536], [1100, 110]] },
  { id: 'w-dns-pod', from: 'coredns', to: 'pod', type: 'prereq', label: '集群域名解析', labelAt: [120, 566], pts: [[132, 596], [132, 546], [1120, 546], [1120, 110]] },
  { id: 'w-ingress-proxy', from: 'ingressbox', to: 'proxy', type: 'flow', label: 'HTTP(S) 入口', labelAt: [1000, 428], pts: [[1045, 440], [1045, 410], [880, 410], [880, 388]] },
  { id: 'w-metrics-api', from: 'metrics', to: 'api', type: 'prereq', label: 'metrics.k8s.io 聚合供应', labelAt: [800, 520], pts: [[838, 596], [838, 512], [672, 512], [672, 200], [530, 200]] },
  { id: 'w-ingress-api', from: 'ingress', to: 'api', type: 'prereq', label: 'watch Ingress / Service', labelAt: [560, 520], pts: [[602, 596], [602, 500], [672, 500], [672, 200], [530, 200]] },
];

/* 工作流：触发后高亮参与组件 + 参与连线，其余降噪 */
export const FLOWS = [
  { id: 'pod-up', name: 'kubelet 拉起 Pod', hint: 'apiserver → kubelet → CRI → 容器进程',
    cards: ['kubectl', 'api', 'etcd', 'sched', 'kubelet', 'cri', 'pod', 'cni'],
    wires: ['w-kubectl-api', 'w-sched-api', 'w-api-etcd', 'w-api-kubelet', 'w-kubelet-cri', 'w-cri-pod', 'w-cni-pod'],
    steps: ['kubectl 提交 Pod 清单', 'apiserver 写入 etcd', 'scheduler 绑定 nodeName', 'kubelet watch 到本节点 Pod', 'containerd 建沙箱与容器', 'CNI 分配 Pod IP', 'kubelet 上报 Running/Ready'] },
  { id: 'scale', name: 'Deployment 滚动更新', hint: 'controller-manager 收敛新旧 ReplicaSet',
    cards: ['kubectl', 'api', 'etcd', 'cm', 'kubelet', 'cri', 'pod'],
    wires: ['w-kubectl-api', 'w-cm-api', 'w-api-etcd', 'w-api-kubelet', 'w-kubelet-cri', 'w-cri-pod'],
    steps: ['改 spec.template 触发新 ReplicaSet', 'controller-manager 按 maxSurge 放量', 'apiserver 落盘新 RS', 'kubelet 拉起新 Pod', '新 Pod Ready 后缩旧 RS', '收敛到新版本'] },
  { id: 'svc', name: 'Service 流量到 Pod', hint: 'kube-proxy 规则 + CNI + CoreDNS',
    cards: ['pod', 'proxy', 'cni', 'coredns', 'ingressbox', 'ingress'],
    wires: ['w-ingress-proxy', 'w-proxy-pod', 'w-cni-pod', 'w-dns-pod'],
    steps: ['外部请求进 Ingress / NodePort', 'Ingress Controller 解析到 Service', 'kube-proxy 写入转发规则', '流量直达 Pod IP（CNI 已建网）', 'CoreDNS 解析集群域名'] },
  { id: 'node-down', name: '节点 NotReady 排障', hint: 'kubelet 失效 → 驱逐 → 重新调度',
    cards: ['kubelet', 'api', 'cm', 'sched', 'pod'],
    wires: ['w-api-kubelet', 'w-cm-api', 'w-sched-api'],
    steps: ['kubelet 停止心跳', 'node-lifecycle 控制器标记 NotReady', '容忍期后驱逐 Pod', 'scheduler 重新调度到健康节点', 'apiserver 更新状态'] },
  { id: 'apiserver-down', name: 'apiserver 不可用', hint: '控制面单点失效的影响域',
    cards: ['api', 'etcd', 'sched', 'cm', 'kubelet', 'kubectl'],
    wires: ['w-kubectl-api', 'w-sched-api', 'w-cm-api', 'w-api-etcd', 'w-api-kubelet'],
    steps: ['所有读写请求 5xx / 超时', 'scheduler 与 controller 队列停滞', 'kubelet 无法上报状态', '已运行 Pod 不受影响', '恢复后 watch 补齐状态'] },
];
