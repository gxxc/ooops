import { SITE_VERSION, type KnowledgeBase } from '../types/knowledge'
import { startPodWorkflow } from './workflows/start-pod'
import { startPodSequenceView, startPodBoundaryView, startPodStateView } from './workflows/start-pod-sequence'

export const knowledge: KnowledgeBase = {
  domains: [{
    id: 'workload-scheduling',
    title: '工作负载与调度控制循环',
    description: '沿着 Pod 从声明到运行的控制链路学习。',
  }, {
    id: 'control-plane',
    title: '控制面底座',
    description: '追踪 Kubernetes API、集群状态和资源指标。',
  }, {
    id: 'networking',
    title: '网络与服务发现',
    description: '追踪域名解析、Service 转发与外部流量入口。',
  }],
  nodes: [{
    id: 'kubectl',
    domainId: 'control-plane',
    topicId: 'control-plane-overview',
    title: 'kubectl',
    description: '通过 kubeconfig 连接 API Server。',
    layer: 'user-ops',
    blastRadius: '当前操作者无法提交或检查资源。',
    symptoms: ['连接 API Server 失败', '认证失败', '权限不足'],
    ckaFrequency: 'high',
  }, {
    id: 'kube-apiserver',
    domainId: 'control-plane',
    topicId: 'control-plane-overview',
    title: 'kube-apiserver',
    description: '处理集群 API 请求，读写 etcd。',
    layer: 'control-plane',
    blastRadius: 'API 不可用时新变更和依赖 API 的控制循环受阻。',
    symptoms: ['API 请求超时', '认证或授权失败', 'watch 连接断开'],
    ckaFrequency: 'high',
  }, {
    id: 'kube-scheduler',
    domainId: 'workload-scheduling',
    topicId: 'pod-lifecycle',
    title: 'kube-scheduler',
    description: '为待调度的 Pod 选择节点。',
    layer: 'control-plane',
    blastRadius: '没有节点绑定的新 Pod 无法完成调度。',
    symptoms: ['FailedScheduling', 'untolerated taint', 'node affinity 不匹配'],
    ckaFrequency: 'high',
  }, {
    id: 'kube-controller-manager',
    domainId: 'workload-scheduling',
        topicId: 'control-plane-overview',
    title: 'kube-controller-manager',
    description: '运行副本与节点等控制循环。',
    layer: 'control-plane',
    blastRadius: '受影响的控制循环停止调谐，期望状态与实际状态出现偏差。',
    symptoms: ['副本不收敛', '节点控制器停止调谐', 'Deployment 更新卡住'],
    ckaFrequency: 'medium',
  }, {
    id: 'etcd',
    domainId: 'control-plane',
    topicId: 'control-plane-overview',
    title: 'etcd',
    description: '保存集群 API 对象状态。',
    layer: 'control-plane',
    blastRadius: '失去法定多数后，集群状态无法提交更新。',
    symptoms: ['集群状态无法提交更新', '失去法定多数', '磁盘写满'],
    ckaFrequency: 'high',
  }, {
    id: 'cloud-controller-manager',
    domainId: 'control-plane',
    topicId: 'control-plane-overview',
    title: 'cloud-controller-manager',
    description: '对接云厂商的节点、路由和负载均衡。',
    layer: 'control-plane',
    blastRadius: '依赖云厂商的节点初始化和负载均衡调谐可能停滞。',
    symptoms: ['节点初始化停滞', 'LoadBalancer 无法调谐'],
    ckaFrequency: 'low',
  }, {
    id: 'kubelet',
    domainId: 'workload-scheduling',
    topicId: 'pod-lifecycle',
    topicView: 'operations',
    title: 'kubelet',
    description: '在节点上调谐分配给该节点的 Pod。',
    layer: 'worker',
    blastRadius: '单节点的 Pod 调谐及状态上报受影响。',
    symptoms: ['ContainerCreating', 'ImagePullBackOff', 'CrashLoopBackOff'],
    ckaFrequency: 'high',
  }, {
    id: 'pod',
    domainId: 'workload-scheduling',
    topicId: 'pod-lifecycle',
    title: '业务 Pod',
    description: '承载一组共享网络和存储的容器。',
    layer: 'worker',
    blastRadius: '单个副本不可用，服务容量取决于其余副本。',
    symptoms: ['Pending', 'CrashLoopBackOff', 'OOMKilled'],
    ckaFrequency: 'high',
  }, {
    id: 'kube-proxy',
    domainId: 'networking',
    topicId: 'service-networking',
    title: 'kube-proxy',
    description: '为 Service 在节点上编程转发规则。',
    layer: 'worker',
    blastRadius: '节点上的 Service 转发规则可能过时。',
    symptoms: ['Service 转发规则过时', '节点上访问 ClusterIP 失败'],
    ckaFrequency: 'high',
  }, {
    id: 'container-runtime',
    domainId: 'workload-scheduling',
    topicId: 'pod-lifecycle',
    title: '容器运行时',
    description: '通过 CRI 创建 Pod 沙箱和容器。',
    layer: 'worker',
    blastRadius: '单节点上的镜像拉取、创建和停止容器可能失败。',
    symptoms: ['镜像拉取失败', '容器创建失败', '沙箱创建失败'],
    ckaFrequency: 'medium',
  }, {
    id: 'external-traffic',
    domainId: 'networking',
    topicId: 'service-networking',
    title: '外部流量入口',
    description: '通过 Ingress 或 NodePort 引入流量。',
    layer: 'worker',
    blastRadius: '关联入口的外部客户端访问失败。',
    symptoms: ['外部客户端访问失败', '入口超时'],
    ckaFrequency: 'high',
  }, {
    id: 'coredns',
    domainId: 'networking',
    topicId: 'service-networking',
    title: 'CoreDNS',
    description: '解析 Service 和 Pod 的集群域名。',
    layer: 'add-on',
    blastRadius: '使用集群 DNS 的工作负载无法完成新的域名解析。',
    symptoms: ['集群域名解析失败', '解析超时'],
    ckaFrequency: 'high',
  }, {
    id: 'cni',
    domainId: 'networking',
    topicId: 'service-networking',
    title: 'CNI 网络插件',
    description: '为 Pod 配置网络接口和地址。',
    layer: 'add-on',
    blastRadius: '受影响节点的新 Pod 无法建网，现有连通性视故障而定。',
    symptoms: ['Pod 网络未就绪', '跨节点 Pod 不通'],
    ckaFrequency: 'high',
  }, {
    id: 'ingress-controller',
    domainId: 'networking',
    topicId: 'service-networking',
    title: 'Ingress Controller',
    description: '根据 Ingress 配置 HTTP(S) 路由。',
    layer: 'add-on',
    blastRadius: '控制器管理的入口无法更新，数据面故障时流量中断。',
    symptoms: ['Ingress 规则不匹配', '入口返回 502/503'],
    ckaFrequency: 'high',
  }, {
    id: 'metrics-server',
    domainId: 'control-plane',
    topicId: 'control-plane-overview',
    title: 'Metrics Server',
    description: '提供 CPU 和内存资源使用指标。',
    layer: 'add-on',
    blastRadius: 'kubectl top 与依赖资源指标的 HPA 受影响。',
    symptoms: ['kubectl top 不可用', 'HPA 无法获取指标'],
    ckaFrequency: 'medium',
  }, {
    id: 'deployment',
    domainId: 'workload-scheduling',
    topicId: 'deployment-rollout',
    topicView: 'mechanism',
    title: 'Deployment',
    description: '声明 Pod 模板与副本数，驱动 ReplicaSet 滚动更新。',
    layer: 'control-plane',
    blastRadius: '应用的更新、回滚与扩缩容失去期望状态来源，现有 Pod 继续运行。',
    ckaFrequency: 'high',
  }, {
    id: 'replicaset',
    domainId: 'workload-scheduling',
    topicId: 'deployment-rollout',
    topicView: 'mechanism',
    title: 'ReplicaSet',
    description: '按 selector 维持指定数量的 Pod 副本。',
    layer: 'control-plane',
    blastRadius: '副本数不再收敛，Pod 被删除后不会自动补齐。',
    ckaFrequency: 'high',
  }, {
    id: 'rolling-update',
    domainId: 'workload-scheduling',
    topicId: 'deployment-rollout',
    topicView: 'mechanism',
    title: '滚动更新状态推进',
    description: '按 maxSurge 与 maxUnavailable 扩缩新旧 ReplicaSet。',
    layer: 'control-plane',
    blastRadius: '更新卡在部分副本上，容量与版本同时处于混合状态。',
    ckaFrequency: 'high',
  }, {
    id: 'taint-toleration',
    domainId: 'workload-scheduling',
    topicId: 'scheduler-filter-score',
    topicView: 'mechanism',
    title: 'Taint / Toleration',
    description: '标记节点排斥策略，并声明 Pod 是否可容忍。',
    layer: 'control-plane',
    blastRadius: 'NoExecute 误配会驱逐节点上的不容忍 Pod，NoSchedule 会让新 Pod Pending。',
    ckaFrequency: 'high',
  }, {
    id: 'node-affinity',
    domainId: 'workload-scheduling',
    topicId: 'scheduler-filter-score',
    topicView: 'mechanism',
    title: 'Node Affinity',
    description: '用标签与表达式约束 Pod 可落到的节点。',
    layer: 'control-plane',
    blastRadius: '硬约束不匹配时 Pod 永久 Pending，软约束只影响打分。',
    ckaFrequency: 'high',
  }, {
    id: 'scheduler-score',
    domainId: 'workload-scheduling',
    topicId: 'scheduler-filter-score',
    topicView: 'mechanism',
    title: 'Filter / Score 调度链',
    description: '过滤不可行节点并为剩余节点打分排序。',
    layer: 'control-plane',
    blastRadius: '插件配置或打分权重失衡会导致 Pod 集中或分散到非预期节点。',
    ckaFrequency: 'medium',
  }],
  edges: [{
    id: 'kubectl-to-apiserver', source: 'kubectl', target: 'kube-apiserver', type: 'runtime-flow', label: 'REST 请求',
  }, {
    id: 'scheduler-to-apiserver', source: 'kube-scheduler', target: 'kube-apiserver', type: 'runtime-flow', label: '绑定 Pod',
  }, {
    id: 'controller-to-apiserver', source: 'kube-controller-manager', target: 'kube-apiserver', type: 'runtime-flow', label: '调谐资源',
  }, {
    id: 'apiserver-to-etcd', source: 'kube-apiserver', target: 'etcd', type: 'runtime-flow', label: '读写状态',
  }, {
    id: 'etcd-to-apiserver', source: 'etcd', target: 'kube-apiserver', type: 'failure-propagation', label: '状态写入受阻',
  }, {
    id: 'apiserver-to-cloud-controller', source: 'kube-apiserver', target: 'cloud-controller-manager', type: 'prerequisite', label: '提供对象状态',
  }, {
    id: 'apiserver-to-kubelet',
    source: 'kube-apiserver',
    target: 'kubelet',
    type: 'runtime-flow',
    label: '提供已绑定 Pod',
  }, {
    id: 'kubelet-to-pod', source: 'kubelet', target: 'pod', type: 'failure-propagation', label: '调谐中断',
  }, {
    id: 'kubelet-to-runtime', source: 'kubelet', target: 'container-runtime', type: 'runtime-flow', label: '调用 CRI',
  }, {
    id: 'runtime-to-pod', source: 'container-runtime', target: 'pod', type: 'runtime-flow', label: '启动容器',
  }, {
    id: 'proxy-to-pod', source: 'kube-proxy', target: 'pod', type: 'runtime-flow', label: '依规则转发',
  }, {
    id: 'external-to-ingress', source: 'external-traffic', target: 'ingress-controller', type: 'runtime-flow', label: 'HTTP(S) 入口',
  }, {
    id: 'ingress-to-proxy', source: 'ingress-controller', target: 'kube-proxy', type: 'runtime-flow', label: '经 Service 转发',
  }, {
    id: 'cni-to-pod', source: 'cni', target: 'pod', type: 'prerequisite', label: '为 Pod 建网',
  }, {
    id: 'dns-to-pod', source: 'coredns', target: 'pod', type: 'prerequisite', label: '提供集群 DNS',
  }, {
    id: 'metrics-to-apiserver', source: 'metrics-server', target: 'kube-apiserver', type: 'prerequisite', label: '聚合资源指标',
  }, {
    id: 'apiserver-to-scheduler', source: 'kube-apiserver', target: 'kube-scheduler', type: 'runtime-flow', label: 'watch 未绑定 Pod',
  }, {
    id: 'apiserver-to-controller', source: 'kube-apiserver', target: 'kube-controller-manager', type: 'prerequisite', label: '提供期望状态',
  }, {
    id: 'etcd-to-controller', source: 'etcd', target: 'kube-controller-manager', type: 'prerequisite', label: '提供对象状态',
  }, {
    id: 'controller-to-deployment', source: 'kube-controller-manager', target: 'deployment', type: 'runtime-flow', label: '调谐 Deployment',
  }, {
    id: 'deployment-to-replicaset', source: 'deployment', target: 'replicaset', type: 'runtime-flow', label: '创建或接管 RS',
  }, {
    id: 'replicaset-to-pod', source: 'replicaset', target: 'pod', type: 'runtime-flow', label: '创建 Pod',
  }, {
    id: 'deployment-to-rollout', source: 'deployment', target: 'rolling-update', type: 'prerequisite', label: '更新策略',
  }, {
    id: 'rollout-to-replicaset', source: 'rolling-update', target: 'replicaset', type: 'runtime-flow', label: '扩缩新旧 RS',
  }, {
    id: 'controller-to-pod-failure', source: 'kube-controller-manager', target: 'pod', type: 'failure-propagation', label: '副本控制停滞',
  }, {
    id: 'deployment-to-pod-failure', source: 'deployment', target: 'pod', type: 'failure-propagation', label: '旧副本未退完',
  }, {
    id: 'replicaset-to-pod-failure', source: 'replicaset', target: 'pod', type: 'failure-propagation', label: '副本不收敛',
  }, {
    id: 'rollout-to-pod-failure', source: 'rolling-update', target: 'pod', type: 'failure-propagation', label: '更新卡住',
  }, {
    id: 'taint-to-scheduler', source: 'taint-toleration', target: 'kube-scheduler', type: 'prerequisite', label: '过滤输入',
  }, {
    id: 'affinity-to-scheduler', source: 'node-affinity', target: 'kube-scheduler', type: 'prerequisite', label: '候选节点',
  }, {
    id: 'scheduler-to-score', source: 'kube-scheduler', target: 'scheduler-score', type: 'runtime-flow', label: '调用 Filter/Score',
  }, {
    id: 'score-to-scheduler', source: 'scheduler-score', target: 'kube-scheduler', type: 'prerequisite', label: '打分结果',
  }, {
    id: 'score-to-pod', source: 'scheduler-score', target: 'pod', type: 'runtime-flow', label: '绑定节点',
  }, {
    id: 'scheduler-to-pod-failure', source: 'kube-scheduler', target: 'pod', type: 'failure-propagation', label: 'Pending 无绑定',
  }, {
    id: 'taint-to-pod-failure', source: 'taint-toleration', target: 'pod', type: 'failure-propagation', label: 'NoExecute 驱逐',
  }, {
    id: 'affinity-to-pod-failure', source: 'node-affinity', target: 'pod', type: 'failure-propagation', label: '约束不匹配',
  }, {
    id: 'runtime-to-pod-failure', source: 'container-runtime', target: 'pod', type: 'failure-propagation', label: '容器创建失败',
  }, {
    id: 'kubelet-to-cni', source: 'kubelet', target: 'cni', type: 'prerequisite', label: '依赖 CNI 建网',
  }, {
    id: 'runtime-to-cni', source: 'container-runtime', target: 'cni', type: 'prerequisite', label: '调用 CNI',
  }, {
    id: 'apiserver-to-pod-failure', source: 'kube-apiserver', target: 'pod', type: 'failure-propagation', label: '状态无法回写',
  }],
  topics: [{
    id: 'pod-lifecycle',
    title: '从 Pod 声明到容器启动',
    summary: '沿着 kubectl 提交、API 写入 etcd、调度绑定、kubelet 调谐和运行时启动，辨认 Pod 到达 Running 的每一段。',
    version: SITE_VERSION,
    views: {
      mechanism: 'pod-lifecycle/mechanism.mdx',
      operations: 'pod-lifecycle/operations.mdx',
      cka: 'pod-lifecycle/cka.mdx',
    },
    simulator: 'scheduler',
    truthSources: [{
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/pods/pod-lifecycle.md',
      anchor: 'pod-phase',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/pods/pod-lifecycle.md',
      anchor: 'pod-ready-to-start-containers',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/pods/pod-termination.md',
      anchor: 'pod-termination-flow',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/overview/components.md',
    }],
    versionDeltas: [{
      from: 'v1.36',
      to: 'v1.37',
      kind: 'behavior-change',
      summary: 'PodReadyToStartContainers 在 v1.37 转为 stable：沙箱、网络、卷挂载和动态资源分配完成后即置为 True，镜像拉取与容器创建发生在其后。',
      truthSources: [{
        version: 'v1.36',
        path: 'content/en/docs/concepts/workloads/pods/pod-lifecycle.md',
        anchor: 'pod-ready-to-start-containers',
      }, {
        version: 'v1.37',
        path: 'content/en/docs/concepts/workloads/pods/pod-lifecycle.md',
        anchor: 'pod-ready-to-start-containers',
      }],
    }, {
      from: 'v1.35',
      to: 'v1.36',
      kind: 'behavior-change',
      summary: 'Pod 级原地垂直扩缩容在 v1.35 为 alpha，v1.36 转为 beta 并默认开启；运行中的 Pod 可调整 Pod 级 CPU 与内存请求，而不必重建。',
      truthSources: [{
        version: 'v1.35',
        path: 'content/en/docs/reference/command-line-tools-reference/feature-gates/InPlacePodLevelResourcesVerticalScaling.md',
      }, {
        version: 'v1.36',
        path: 'content/en/docs/reference/command-line-tools-reference/feature-gates/InPlacePodLevelResourcesVerticalScaling.md',
      }],
    }],
    commands: [
      { label: '检查 Pod 事件', command: 'kubectl describe pod demo' },
      { label: '确认节点归属与 Pod IP', command: 'kubectl get pod demo -o wide' },
      { label: '按时间排序查看事件', command: 'kubectl get events --sort-by=.lastTimestamp' },
    ],
    symptoms: ['Pod Pending', 'FailedScheduling', 'ContainerCreating', 'ImagePullBackOff', 'CrashLoopBackOff'],
    ckaChecklist: [
      { id: 'read-pod-events', label: '从 Pod 事件判断是否已进入容器启动阶段' },
      { id: 'check-node-binding', label: '用 -o wide 确认 NODE 是否为空，区分调度前与调度后故障' },
      { id: 'check-container-state', label: '在 describe 输出中区分 Waiting、Running 与 Terminated 容器状态' },
    ],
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
    }, {
      id: 'bare-pod-recreated',
      prompt: '直接创建的裸 Pod 被删除后，Controller Manager 会按原模板自动重建它吗？',
      options: [
        { id: 'no', text: '不会，裸 Pod 没有控制器持有副本期望' },
        { id: 'yes', text: '会，所有 Pod 都由 Controller Manager 重建' },
      ],
      answerId: 'no',
      explanation: '副本维持来自 ReplicaSet 等控制器；裸 Pod 没有对应的期望状态，删除后不会被自动补回。',
    }],
  }, {
    id: 'deployment-rollout',
    title: 'Deployment 与 ReplicaSet 滚动更新',
    summary: '追踪 Deployment 控制器如何创建新 ReplicaSet，并按 maxSurge 与 maxUnavailable 扩缩新旧副本。',
    version: SITE_VERSION,
    views: {
      mechanism: 'deployment-rollout/mechanism.mdx',
      operations: 'deployment-rollout/operations.mdx',
      cka: 'deployment-rollout/cka.mdx',
    },
    simulator: 'rollout',
    truthSources: [{
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/controllers/deployment.md',
      anchor: 'updating-a-deployment',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/controllers/deployment.md',
      anchor: 'rolling-update-deployment',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/controllers/deployment.md',
      anchor: 'failed-deployment',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/controllers/deployment.md',
      anchor: 'clean-up-policy',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/controllers/replicaset.md',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/workloads/controllers/_index.md',
    }],
    versionDeltas: [{
      from: 'v1.35',
      to: 'v1.36',
      kind: 'behavior-change',
      summary: 'v1.36 文档明确：删除 Deployment 默认会级联删除其运行中的 Pod；若要让 Pod 继续运行并重建 Deployment，需要 --cascade=orphan。',
      truthSources: [{
        version: 'v1.35',
        path: 'content/en/docs/concepts/workloads/controllers/deployment.md',
        anchor: 'label-selector-updates',
      }, {
        version: 'v1.36',
        path: 'content/en/docs/concepts/workloads/controllers/deployment.md',
        anchor: 'label-selector-updates',
      }],
    }],
    commands: [
      { label: '观察滚动更新进度', command: 'kubectl rollout status deployment/web' },
      { label: '对比新旧 ReplicaSet', command: 'kubectl get rs -l app=web' },
      { label: '更新容器镜像', command: 'kubectl set image deployment/web web=nginx:1.27' },
      { label: '回滚到上一修订', command: 'kubectl rollout undo deployment/web' },
    ],
    symptoms: ['ProgressDeadlineExceeded', 'Deployment 更新卡住', 'ImagePullBackOff', '新旧 ReplicaSet 并存'],
    ckaChecklist: [
      { id: 'watch-rollout', label: '改完镜像后立即执行 rollout status，确认控制器是否在推进' },
      { id: 'compare-replicasets', label: '用 get rs 查看新旧 ReplicaSet 的 DESIRED 与 READY' },
      { id: 'explain-bounds', label: '用 replicas、maxSurge、maxUnavailable 推算更新期间的副本上下界' },
    ],
    selfChecks: [{
      id: 'rollout-bounds',
      prompt: 'Deployment 有 4 个副本，maxUnavailable=25%，maxSurge=25%。滚动更新期间最多允许同时存在多少个 Pod？',
      options: [
        { id: 'five', text: '5 个' },
        { id: 'four', text: '4 个' },
        { id: 'six', text: '6 个' },
      ],
      answerId: 'five',
      explanation: '4 的 25% 为 1；maxSurge 按百分比向上取整得到 1，因此最多 4+1=5 个 Pod。',
    }, {
      id: 'stuck-new-replicaset',
      prompt: '新 ReplicaSet 的 Pod 一直 ImagePullBackOff，Deployment 停在部分更新。应先查什么？',
      options: [
        { id: 'new-pod-events', text: '新 ReplicaSet 下 Pod 的镜像与事件' },
        { id: 'old-rs', text: '直接删除旧 ReplicaSet' },
      ],
      answerId: 'new-pod-events',
      explanation: '更新被新 Pod 的就绪阻塞；先确认镜像引用、仓库凭据与拉取事件，再决定修复或回滚。',
    }, {
      id: 'revision-history-zero',
      prompt: '把 revisionHistoryLimit 设为 0 会带来什么直接后果？',
      options: [
        { id: 'no-rollback', text: '旧 ReplicaSet 历史被清理，无法回滚到旧修订' },
        { id: 'no-update', text: 'Deployment 无法再创建新 ReplicaSet' },
      ],
      answerId: 'no-rollback',
      explanation: 'revisionHistoryLimit 控制保留的旧 ReplicaSet 数量；设为 0 会失去回滚所需的修订历史。',
    }],
  }, {
    id: 'scheduler-filter-score',
    title: 'kube-scheduler 过滤打分与 Taint/Affinity',
    summary: '把 Pod 调度拆成过滤、打分与绑定三段，并用 Taint/Toleration 与 Node Affinity 解释 Pending 的常见原因。',
    version: SITE_VERSION,
    views: {
      mechanism: 'scheduler-filter-score/mechanism.mdx',
      operations: 'scheduler-filter-score/operations.mdx',
      cka: 'scheduler-filter-score/cka.mdx',
    },
    simulator: 'scheduler',
    truthSources: [{
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/scheduling-eviction/kube-scheduler.md',
      anchor: 'kube-scheduler-implementation',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/scheduling-eviction/assign-pod-node.md',
      anchor: 'node-affinity',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/scheduling-eviction/taint-and-toleration.md',
      anchor: 'concepts',
    }, {
      version: SITE_VERSION,
      path: 'content/en/docs/concepts/scheduling-eviction/scheduler-perf-tuning.md',
      anchor: 'percentage-of-nodes-to-score',
    }],
    versionDeltas: [{
      from: 'v1.36',
      to: 'v1.37',
      kind: 'behavior-change',
      summary: 'NodeDeclaredFeatures 在 v1.37 扩展了调度链路：PreFilter 推断 Pod 所需节点特性，Filter 校验节点声明，并增加 kubelet 准入复核。',
      truthSources: [{
        version: 'v1.36',
        path: 'content/en/docs/concepts/scheduling-eviction/node-declared-features.md',
      }, {
        version: 'v1.37',
        path: 'content/en/docs/concepts/scheduling-eviction/node-declared-features.md',
      }],
    }, {
      from: 'v1.35',
      to: 'v1.36',
      kind: 'behavior-change',
      summary: 'v1.36 引入由 WorkloadAwarePreemption 特性门控的 PodGroup 感知抢占；v1.37 将该门控并入 GenericWorkload。',
      truthSources: [{
        version: 'v1.36',
        path: 'content/en/docs/concepts/scheduling-eviction/workload-aware-preemption.md',
      }, {
        version: 'v1.37',
        path: 'content/en/docs/concepts/scheduling-eviction/workload-aware-preemption.md',
      }],
    }],
    commands: [
      { label: '读取调度失败原因', command: 'kubectl describe pod demo' },
      { label: '查看节点标签', command: 'kubectl get nodes --show-labels' },
      { label: '给节点添加 NoSchedule 污点', command: 'kubectl taint nodes node01 dedicated=infra:NoSchedule' },
      { label: '给节点补充标签', command: 'kubectl label node node02 disktype=ssd' },
    ],
    symptoms: ['FailedScheduling', '0/3 nodes are available', 'untolerated taint', "didn't match Pod's node affinity/selector"],
    ckaChecklist: [
      { id: 'read-failed-scheduling', label: '从 FailedScheduling 事件逐条读取节点被过滤的原因' },
      { id: 'separate-taint-affinity', label: '区分 Taint/Toleration 与 Node Affinity 各自负责的排斥与吸引' },
      { id: 'verify-binding', label: '修改标签或污点后用 -o wide 确认 Pod 是否完成绑定' },
    ],
    selfChecks: [{
      id: 'untolerated-taint',
      prompt: 'Pod Pending，事件显示 node(s) had untolerated taint {dedicated: infra}。最直接的修复是什么？',
      options: [
        { id: 'toleration', text: '给 Pod 增加匹配的 Toleration，或移除该节点污点' },
        { id: 'readiness', text: '调整 Pod 的 readinessProbe' },
      ],
      answerId: 'toleration',
      explanation: 'NoSchedule 污点会在过滤阶段排除没有匹配 Toleration 的 Pod；探针只影响运行后的就绪与流量。',
    }, {
      id: 'node-selector-mismatch',
      prompt: 'Pod 使用 nodeSelector disktype=ssd，但目标节点没有该标签。应先做什么？',
      options: [
        { id: 'label-node', text: '核对并给目标节点补上匹配标签' },
        { id: 'restart-kubelet', text: '重启该节点的 kubelet' },
      ],
      answerId: 'label-node',
      explanation: 'nodeSelector 是硬约束，标签不匹配时节点会在过滤阶段被排除。',
    }, {
      id: 'filter-vs-score',
      prompt: 'Filter 与 Score 两个阶段，哪个决定节点是否可行？',
      options: [
        { id: 'filter', text: 'Filter 决定可行性，Score 只在可行节点中排序' },
        { id: 'score', text: 'Score 决定可行性，Filter 只做排序' },
      ],
      answerId: 'filter',
      explanation: 'Filter 排除不能运行 Pod 的节点；Score 对通过过滤的节点打分并选择最高分节点。',
    }],
  }, {
    id: 'control-plane-overview',
    title: 'API 请求与集群状态',
    summary: '沿着 kubectl 请求区分 API Server、etcd 和云厂商集成的职责。',
    version: SITE_VERSION,
    views: {
      mechanism: 'control-plane-overview/mechanism.mdx',
      operations: 'control-plane-overview/operations.mdx',
      cka: 'control-plane-overview/cka.mdx',
    },
    truthSources: [{ version: SITE_VERSION, path: 'content/en/docs/concepts/architecture/_index.md' }],
    selfChecks: [{
      id: 'api-state',
      prompt: '哪个组件持久化 Kubernetes 集群状态？',
      options: [{ id: 'etcd', text: 'etcd' }, { id: 'kubectl', text: 'kubectl' }],
      answerId: 'etcd',
      explanation: 'API Server 把 API 对象写入 etcd。',
    }, {
      id: 'api-context',
      prompt: '应先在哪里核对 kubectl 正在访问哪个集群？',
      options: [{ id: 'config', text: 'kubeconfig 上下文' }, { id: 'runtime', text: 'CRI 运行时配置' }],
      answerId: 'config',
      explanation: 'kubeconfig 上下文关联集群、用户和可选的默认命名空间。',
    }],
  }, {
    id: 'service-networking',
    title: 'Service 转发与集群 DNS',
    summary: '从域名解析、Service 转发和 Pod 网络三个边界定位连通性故障。',
    version: SITE_VERSION,
    views: {
      mechanism: 'service-networking/mechanism.mdx',
      operations: 'service-networking/operations.mdx',
      cka: 'service-networking/cka.mdx',
    },
    truthSources: [{ version: SITE_VERSION, path: 'content/en/docs/concepts/services-networking/service.md' }],
    selfChecks: [{
      id: 'service-dns',
      prompt: '普通 Service 的 DNS 名称通常解析成什么？',
      options: [{ id: 'ip', text: 'Service 的 ClusterIP' }, { id: 'pod', text: '任意后端 Pod 的 IP' }],
      answerId: 'ip',
      explanation: '常规 Service 通过稳定的 ClusterIP 访问，扁平地返回后端地址是无头 Service 的行为。',
    }, {
      id: 'service-endpoints',
      prompt: '域名能解析，但 Service 没有可用后端，应先核对什么？',
      options: [{ id: 'endpoints', text: 'Service selector 和 EndpointSlice' }, { id: 'etcd', text: 'etcd 快照' }],
      answerId: 'endpoints',
      explanation: '核对 selector 匹配的 Pod 是否就绪，并确认 EndpointSlice 是否列出了预期后端。',
    }],
  }],
  workflows: [{
    id: 'start-pod',
    title: 'kubelet 拉起 Pod',
    nodeIds: ['kubectl', 'kube-apiserver', 'etcd', 'kube-scheduler', 'kubelet', 'container-runtime', 'cni', 'pod'],
    edgeIds: ['kubectl-to-apiserver', 'apiserver-to-etcd', 'apiserver-to-scheduler', 'scheduler-to-apiserver', 'apiserver-to-kubelet', 'kubelet-to-runtime', 'runtime-to-pod', 'runtime-to-cni', 'cni-to-pod'],
    steps: [
      'kubectl 把 Pod 清单提交给 API Server；通过认证、授权与准入后，对象以 spec.nodeName 为空的状态写入 etcd。',
      'kube-scheduler watch 到未绑定 Pod，执行 Filter/Score 后通过 API Server 写入绑定结果。',
      'kubelet watch 到分配给本节点的 Pod，先完成卷挂载，并调用 CRI 创建 Pod 沙箱。',
      '容器运行时通过 CNI 配置 Pod 网络；沙箱与网络就绪后 kubelet 置 PodReadyToStartContainers 为 True。',
      '运行时就绪后拉取镜像并启动容器；至少一个主容器运行即进入 Running，探针通过后 Ready 才会被置为 True。',
    ],
    detailedSteps: startPodWorkflow.detailedSteps,
    sequenceView: startPodSequenceView,
    boundaryView: startPodBoundaryView,
    stateView: startPodStateView,
    processView: startPodWorkflow.processView,
    stateTransitions: startPodWorkflow.stateTransitions,
    derivedConclusions: startPodWorkflow.derivedConclusions,
    openQuestions: startPodWorkflow.openQuestions,
  }, {
    id: 'deployment-rollout',
    title: 'Deployment 滚动更新',
    nodeIds: ['kubectl', 'kube-apiserver', 'etcd', 'kube-controller-manager', 'deployment', 'rolling-update', 'replicaset', 'pod', 'kubelet'],
    edgeIds: ['kubectl-to-apiserver', 'apiserver-to-etcd', 'apiserver-to-controller', 'controller-to-deployment', 'deployment-to-rollout', 'deployment-to-replicaset', 'rollout-to-replicaset', 'replicaset-to-pod', 'apiserver-to-kubelet'],
    steps: [
      '修改 Deployment 的 Pod 模板后，新模板写入 etcd；仅改模板才会触发滚动更新。',
      'Deployment 控制器为新模板创建 ReplicaSet，并以 pod-template-hash 区分新旧副本。',
      '滚动更新按 maxSurge 扩大新 ReplicaSet，按 maxUnavailable 收缩旧 ReplicaSet，可用副本始终不低于 replicas - maxUnavailable。',
      '新 ReplicaSet 创建的 Pod 经调度与 kubelet 调谐后运行；只有 Ready 的 Pod 才计入可用副本。',
      '新 ReplicaSet 达到期望副本后，旧 ReplicaSet 缩到 0；超过 revisionHistoryLimit 的旧 ReplicaSet 被回收。',
    ],
  }, {
    id: 'scheduler-filter-score',
    title: 'kube-scheduler 过滤打分',
    nodeIds: ['kube-apiserver', 'kube-scheduler', 'scheduler-score', 'taint-toleration', 'node-affinity', 'pod'],
    edgeIds: ['apiserver-to-scheduler', 'taint-to-scheduler', 'affinity-to-scheduler', 'scheduler-to-score', 'score-to-scheduler', 'score-to-pod', 'scheduler-to-apiserver'],
    steps: [
      'kube-scheduler 从 API Server 的 watch 流中取出未绑定节点（spec.nodeName 为空）的 Pod。',
      'Filter 阶段逐节点检查资源、Taint/Toleration、Node Affinity 等硬约束，排除不可行节点。',
      'Score 阶段只对通过过滤的节点按插件权重打分，分数最高者胜出；同分时随机选择。',
      '选定节点后进入 Bind 阶段，通过 API Server 把绑定结果写回 Pod。',
      '若没有任何可行节点，PostFilter 可尝试抢占；否则 Pod 保持 Pending 并等待集群状态变化后重试。',
    ],
  }, {
    id: 'service-traffic',
    title: 'Service 流量到 Pod',
    nodeIds: ['external-traffic', 'ingress-controller', 'kube-proxy', 'pod', 'cni'],
    edgeIds: ['external-to-ingress', 'ingress-to-proxy', 'proxy-to-pod', 'cni-to-pod'],
    steps: [
      '外部 HTTP(S) 请求抵达 Ingress Controller。',
      '控制器按主机名与路径匹配 Ingress 规则；此处选用通过 Service ClusterIP 转发的配置。',
      '节点上由 kube-proxy 配置的规则将流量转发给就绪的 Pod。',
      '借助 CNI 配置的 Pod 网络，流量到达后端。',
    ],
  }, {
    id: 'api-write-failure',
    title: 'API 写入故障排查',
    nodeIds: ['kubectl', 'kube-apiserver', 'etcd'],
    edgeIds: ['kubectl-to-apiserver', 'apiserver-to-etcd', 'etcd-to-apiserver'],
    steps: [
      '从 kubectl 确认失败的是 API 写入请求。',
      '查看 API Server 的就绪检查和连接 etcd 的日志。',
      '检查 etcd 成员的连通性、存储和法定多数。',
    ],
  }],
}
