import { SITE_VERSION, type KnowledgeBase } from '../types/knowledge'

export const knowledge: KnowledgeBase = {
  domains: [{
    id: 'workload-scheduling',
    title: '工作负载与调度控制循环',
    description: '沿着 Pod 从声明到运行的控制链路学习。',
  }],
  nodes: [{
    id: 'kube-apiserver',
    domainId: 'workload-scheduling',
    topicId: 'pod-lifecycle',
    title: 'API Server',
    description: '对外提供集群 API，接受 Pod 声明。',
    layer: 'control-plane',
    blastRadius: 'API 不可用时无法提交新的 Pod 声明。',
    ckaFrequency: 'high',
  }, {
    id: 'kubelet',
    domainId: 'workload-scheduling',
    topicId: 'pod-lifecycle',
    topicView: 'operations',
    title: 'kubelet',
    description: '在节点上调谐分配给该节点的 Pod。',
    layer: 'worker',
    blastRadius: '单节点的 Pod 调谐及状态上报受影响。',
    ckaFrequency: 'high',
  }],
  edges: [{
    id: 'apiserver-to-kubelet',
    source: 'kube-apiserver',
    target: 'kubelet',
    type: 'runtime-flow',
    label: 'kubelet 监听已分配的 Pod',
  }],
  topics: [{
    id: 'pod-lifecycle',
    title: '从 Pod 声明到容器启动',
    summary: '辨认 API 接受声明、调度绑定节点和 kubelet 启动容器这三个阶段。',
    version: SITE_VERSION,
    views: {
      mechanism: 'pod-lifecycle/mechanism.mdx',
      operations: 'pod-lifecycle/operations.mdx',
      cka: 'pod-lifecycle/cka.mdx',
    },
    truthSources: [{
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/pods/pod-lifecycle.md',
      anchor: 'pod-phase',
    }],
    commands: [{ label: '检查 Pod 事件', command: 'kubectl describe pod demo' }],
    symptoms: ['Pod Pending', 'FailedScheduling'],
    ckaChecklist: [{ id: 'read-pod-events', label: '从 Pod 事件判断是否已进入容器启动阶段' }],
    selfChecks: [{
      id: 'pending-without-node',
      prompt: 'Pod 已创建但仍是 Pending，且没有分配节点。先查看哪类信息？',
      options: [
        { id: 'events', text: 'Pod 事件中的调度结果' },
        { id: 'logs', text: '容器的应用日志' },
      ],
      answerId: 'events',
      explanation: '没有节点分配时，调度事件会提供可用节点和限制条件的线索。',
    }, {
      id: 'bound-without-container',
      prompt: 'Pod 已分配到节点，事件里出现镜像拉取失败。下一步查哪里？',
      options: [
        { id: 'scheduler', text: '调度器的节点筛选规则' },
        { id: 'image', text: 'Pod 镜像引用与镜像仓库的访问条件' },
      ],
      answerId: 'image',
      explanation: 'Pod 已完成调度绑定，镜像拉取属于节点上的容器启动阶段。',
    }],
  }],
  workflows: [{
    id: 'start-pod',
    title: 'kubelet 拉起 Pod',
    nodeIds: ['kube-apiserver', 'kubelet'],
    edgeIds: ['apiserver-to-kubelet'],
    steps: ['API Server 提供已完成调度绑定的 Pod 声明。', 'kubelet 读取 Pod 声明并请求容器运行时启动容器。'],
  }],
}
