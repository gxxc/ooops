import type { EdgeType, NodeLayer } from '../types/knowledge'

export interface ArchitectureLane {
  readonly id: NodeLayer
  readonly title: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface ArchitectureCard {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface ArchitectureWire {
  readonly id: string
  readonly type: EdgeType
  readonly points: readonly [number, number][]
  readonly label?: string
  readonly labelAt?: readonly [number, number]
}

export const ARCHITECTURE_VIEWBOX = { width: 1140, height: 730 }

export const ARCHITECTURE_LANES: readonly ArchitectureLane[] = [
  { id: 'user-ops', title: '用户 / 运维', x: 20, y: 20, width: 170, height: 190 },
  { id: 'control-plane', title: '控制平面', x: 215, y: 20, width: 455, height: 505 },
  { id: 'worker', title: '工作节点', x: 695, y: 20, width: 425, height: 505 },
  { id: 'add-on', title: '集群附加组件', x: 20, y: 550, width: 1100, height: 150 },
]

export const ARCHITECTURE_CARDS: readonly ArchitectureCard[] = [
  { id: 'kubectl', x: 35, y: 62, width: 140, height: 58 },
  { id: 'kube-scheduler', x: 230, y: 52, width: 175, height: 58 },
  { id: 'kube-controller-manager', x: 440, y: 52, width: 195, height: 58 },
  { id: 'kube-apiserver', x: 345, y: 148, width: 185, height: 64 },
  { id: 'etcd', x: 230, y: 330, width: 175, height: 58 },
  { id: 'cloud-controller-manager', x: 440, y: 330, width: 195, height: 58 },
  { id: 'kubelet', x: 710, y: 52, width: 175, height: 58 },
  { id: 'pod', x: 925, y: 52, width: 180, height: 58 },
  { id: 'kube-proxy', x: 710, y: 330, width: 175, height: 58 },
  { id: 'container-runtime', x: 925, y: 330, width: 180, height: 58 },
  { id: 'external-traffic', x: 985, y: 440, width: 120, height: 52 },
  { id: 'coredns', x: 35, y: 596, width: 195, height: 58 },
  { id: 'cni', x: 270, y: 596, width: 195, height: 58 },
  { id: 'ingress-controller', x: 505, y: 596, width: 195, height: 58 },
  { id: 'metrics-server', x: 740, y: 596, width: 195, height: 58 },
]

export const ARCHITECTURE_WIRES: readonly ArchitectureWire[] = [
  { id: 'kubectl-to-apiserver', type: 'runtime-flow', label: 'REST 请求', labelAt: [205, 187], points: [[175, 91], [200, 91], [200, 190], [345, 190]] },
  { id: 'scheduler-to-apiserver', type: 'runtime-flow', label: '绑定 Pod', labelAt: [326, 132], points: [[318, 110], [318, 148]] },
  { id: 'controller-to-apiserver', type: 'runtime-flow', label: '调谐资源', labelAt: [515, 132], points: [[505, 110], [505, 148]] },
  { id: 'apiserver-to-etcd', type: 'runtime-flow', label: '读写状态', labelAt: [326, 268], points: [[318, 212], [318, 330]] },
  { id: 'etcd-to-apiserver', type: 'failure-propagation', label: '状态写入受阻', labelAt: [420, 266], points: [[405, 359], [430, 359], [430, 212]] },
  { id: 'apiserver-to-cloud-controller', type: 'prerequisite', label: '对象状态', labelAt: [515, 268], points: [[505, 212], [505, 330]] },
  { id: 'apiserver-to-kubelet', type: 'runtime-flow', label: '下发 Pod', labelAt: [685, 170], points: [[530, 180], [680, 180], [680, 81], [710, 81]] },
  { id: 'kubelet-to-pod', type: 'failure-propagation', label: '调谐状态', labelAt: [900, 66], points: [[885, 81], [925, 81]] },
  { id: 'kubelet-to-runtime', type: 'runtime-flow', label: 'CRI', labelAt: [808, 300], points: [[798, 110], [798, 330]] },
  { id: 'runtime-to-pod', type: 'runtime-flow', label: '容器进程', labelAt: [1025, 300], points: [[1015, 330], [1015, 110]] },
  { id: 'kube-proxy-to-pod', type: 'runtime-flow', label: 'Service 规则', labelAt: [864, 230], points: [[797, 330], [797, 240], [1000, 240], [1000, 110]] },
  { id: 'cni-to-pod', type: 'prerequisite', label: 'Pod 建网', labelAt: [595, 566], points: [[368, 596], [368, 536], [1100, 536], [1100, 110]] },
  { id: 'dns-to-pod', type: 'prerequisite', label: '集群 DNS', labelAt: [120, 566], points: [[132, 596], [132, 546], [1120, 546], [1120, 110]] },
  { id: 'external-to-ingress', type: 'runtime-flow', label: 'HTTP(S)', labelAt: [1000, 428], points: [[1045, 440], [1045, 410], [880, 410], [880, 388]] },
  { id: 'ingress-to-proxy', type: 'runtime-flow', label: '转发', labelAt: [702, 520], points: [[602, 596], [602, 500], [797, 500], [797, 388]] },
  { id: 'metrics-to-apiserver', type: 'prerequisite', label: '资源指标', labelAt: [805, 520], points: [[838, 596], [838, 512], [672, 512], [672, 200], [530, 200]] },
]

export function wirePath(points: readonly [number, number][]) {
  return points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ')
}
