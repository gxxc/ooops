/* PROTOTYPE — fake but realistic data for the benchmark 能力域「工作负载与调度控制循环」.
   Nothing here is fetched; the question is layout, not data plumbing. */

export const MODES = [
  { key: 'learn', name: '学习模式', hint: '前置依赖 + 学习路径', edge: 'prereq' },
  { key: 'fault', name: '故障排查模式', hint: '组件失效爆炸半径', edge: 'fail' },
  { key: 'cka', name: 'CKA 冲刺模式', hint: '高频节点 + 考场动作', edge: 'flow' },
];

export const DOMAINS = [
  { key: 'control', name: '控制面底座', count: 12, state: 'ready' },
  { key: 'workload', name: '工作负载与调度控制循环', count: 9, state: 'active' },
  { key: 'network', name: '网络与服务发现', count: 14, state: 'planned' },
  { key: 'storage', name: '存储与状态', count: 8, state: 'planned' },
  { key: 'upgrade', name: '集群升级与排障', count: 11, state: 'planned' },
];

export const NODES = [
  { id: 'api', name: 'kube-apiserver', layer: '控制面', x: 60, y: 130, kind: 'component', cka: 1, delta: null, topic: 'pod-create',
    blast: '全集群读写不可用；已运行 Pod 不受影响，但任何变更/扩缩/重建全部卡死。' },
  { id: 'etcd', name: 'etcd', layer: '控制面', x: 60, y: 260, kind: 'component', cka: 2, delta: null, topic: 'pod-create',
    blast: '集群唯一状态源。写入中断即 apiserver 无法保存；quorum 丢失需从快照恢复。' },
  { id: 'cm', name: 'kube-controller-manager', layer: '控制面', x: 260, y: 260, kind: 'component', cka: 1, delta: null, topic: 'rolling-update',
    blast: 'ReplicaSet/Deployment/Node 控制器停摆，副本数不再被纠正，节点故障不驱逐。' },
  { id: 'sched', name: 'kube-scheduler', layer: '控制面', x: 260, y: 130, kind: 'component', cka: 3, delta: null, topic: 'scheduler-filter',
    blast: '新 Pod 永久 Pending，已有 Pod 不受影响（bin-packing 决策已落盘）。' },
  { id: 'taint', name: 'Taint / Toleration / Affinity', layer: '调度', x: 260, y: 20, kind: 'concept', cka: 3, delta: null, topic: 'scheduler-filter',
    blast: '误加 NoExecute taint 触发全节点驱逐风暴；affinity 写错导致永久 Pending。' },
  { id: 'pod', name: 'Pod 生命周期', layer: '工作负载', x: 460, y: 190, kind: 'object', cka: 3, delta: 'v1.29+ SidecarContainers', topic: 'pod-create',
    blast: '状态机卡在 Pending/ContainerCreating；kubelet 重启可能触发 Pod 重建与 IP 漂移。' },
  { id: 'deploy', name: 'Deployment', layer: '工作负载', x: 460, y: 340, kind: 'object', cka: 3, delta: 'v1.16 apps/v1 稳定', topic: 'rolling-update',
    blast: '滚动更新卡在 maxUnavailable 边界；策略配错会出现双倍副本或长时间不可用。' },
  { id: 'rollout', name: '滚动更新状态推进', layer: '工作负载', x: 460, y: 470, kind: 'concept', cka: 3, delta: null, topic: 'rolling-update',
    blast: '新旧 ReplicaSet 并存期流量错配；回滚依赖 revision 历史被清理。' },
  { id: 'rs', name: 'ReplicaSet', layer: '工作负载', x: 260, y: 400, kind: 'object', cka: 2, delta: null, topic: 'rolling-update',
    blast: '副本数漂移；孤儿 RS 堆积占满 etcd 与 namespace 配额。' },
  { id: 'kubelet', name: 'kubelet', layer: '节点', x: 660, y: 130, kind: 'component', cka: 2, delta: null, topic: 'pod-create',
    blast: '该节点 NotReady，Pod 停止上报状态；驱逐由 node-lifecycle 控制器决定。' },
  { id: 'cri', name: 'containerd', layer: '节点', x: 660, y: 260, kind: 'component', cka: 2, delta: 'v1.31 dockershim 移除后唯一路径', topic: 'pod-create',
    blast: '容器无法创建/停止；节点上所有 Pod 进入 ContainerCreating 或 Terminating。' },
  { id: 'probe', name: '探针与重启策略', layer: '节点', x: 660, y: 390, kind: 'concept', cka: 2, delta: null, topic: 'pod-create',
    blast: '探针误配导致级联重启与流量摘除；readiness 失败不等于进程挂了。' },
];

export const EDGES = [
  { s: 'api', t: 'etcd', type: 'flow', label: '写入/读取状态' },
  { s: 'api', t: 'sched', type: 'flow', label: 'watch 未绑定 Pod' },
  { s: 'api', t: 'cm', type: 'flow', label: 'watch 期望副本' },
  { s: 'cm', t: 'rs', type: 'flow', label: '创建/缩容 RS' },
  { s: 'rs', t: 'pod', type: 'flow', label: '创建 Pod' },
  { s: 'sched', t: 'pod', type: 'flow', label: '绑定 nodeName' },
  { s: 'taint', t: 'sched', type: 'prereq', label: '过滤/打分输入' },
  { s: 'pod', t: 'kubelet', type: 'flow', label: 'watch 分配到本节点' },
  { s: 'kubelet', t: 'cri', type: 'flow', label: 'RunPodSandbox / CreateContainer' },
  { s: 'kubelet', t: 'probe', type: 'prereq', label: '存活/就绪判定' },
  { s: 'probe', t: 'pod', type: 'prereq', label: '状态机迁移' },
  { s: 'deploy', t: 'rs', type: 'flow', label: 'ownership' },
  { s: 'deploy', t: 'rollout', type: 'prereq', label: '策略驱动' },
  { s: 'rollout', t: 'pod', type: 'flow', label: '替换旧 Pod' },
  { s: 'api', t: 'pod', type: 'fail', label: '不可用 → 无状态变更' },
  { s: 'etcd', t: 'api', type: 'fail', label: 'quorum 丢失 → 写拒绝' },
  { s: 'cri', t: 'pod', type: 'fail', label: 'ContainerCreating 卡死' },
  { s: 'kubelet', t: 'pod', type: 'fail', label: 'NotReady → 驱逐' },
  { s: 'sched', t: 'pod', type: 'fail', label: 'Pending 无人调度' },
  { s: 'cm', t: 'rs', type: 'fail', label: '副本数不再纠正' },
  { s: 'taint', t: 'pod', type: 'fail', label: 'NoExecute 驱逐风暴' },
];

export const MASTERYS = { todo: '未学', learning: '学习中', done: '已掌握' };

export const TOPICS = {
  'pod-create': {
    title: 'kubectl 创建 Pod 到 Running 的端到端控制循环',
    domain: '工作负载与调度控制循环',
    node: 'pod',
    readMin: 14,
    refs: [
      'content/en/docs/concepts/workloads/pods/_index.md#pod-lifecycle',
      'content/en/docs/reference/command-line-tools-reference/kubelet.md',
    ],
    delta: { from: 'v1.29', text: 'SidecarContainers 进入 beta（默认开启），initContainer 新增 restartPolicy 字段，探针与终止顺序语义变化。' },
    mech: {
      lede: '一条 kubectl apply 不是“创建容器”，而是向 apiserver 提交一份期望状态；此后 5 个组件按 watch 链路接力把它变成节点上真实运行的进程。',
      steps: [
        { t: '客户端提交', who: 'kubectl', d: 'kubectl apply -f pod.yaml 走 HTTPS 把清单 POST 到 apiserver；认证 → 鉴权 → 准入变更/校验。' },
        { t: '状态落盘', who: 'apiserver → etcd', d: 'apiserver 把对象序列化写入 etcd（raft 多数派提交）并返回；此时 spec.nodeName 为空。' },
        { t: '调度绑定', who: 'scheduler', d: 'scheduler watch 到未绑定 Pod，执行 Filter → Score → Reserve → Bind，把 nodeName 写回 apiserver。' },
        { t: '节点认领', who: 'kubelet', d: 'kubelet watch 到“分配给本节点”的 Pod，同步 Pod 状态并调用容器运行时。' },
        { t: '运行时落地', who: 'containerd', d: 'RunPodSandbox 拉起 pause（网络命名空间）→ CreateContainer → StartContainer；CNI 分配 Pod IP。' },
        { t: '状态回写', who: 'kubelet → apiserver', d: 'kubelet 上报 Running / Ready；readiness 通过后才写 conditions，endpoints 控制器才会把它挂进 Service。' },
      ],
      flow: 'kubectl → apiserver → etcd → scheduler → apiserver → kubelet → containerd → kubelet → apiserver',
      sim: 'sched',
    },
    ops: {
      lede: '排障不要从“Pod 挂了”开始猜，而是找链路断点：哪个组件最后一次成功写回了状态？',
      table: [
        ['apiserver 不可用', '所有变更 5xx；kubectl 卡住', 'kubectl get pod 超时；apiserver 静态 Pod 状态', '已运行 Pod 不受影响，扩容/重建全失败'],
        ['etcd 失去 quorum', 'apiserver 写拒绝 500', 'etcdctl endpoint status；磁盘延迟', '无法保存任何对象，需从快照恢复'],
        ['scheduler 挂', '新 Pod 一直 Pending', 'kubectl describe pod → FailedScheduling', '已有 Pod 不受影响'],
        ['kubelet 挂', '节点 NotReady', 'systemctl status kubelet；node conditions', 'node-lifecycle 控制器容忍期后驱逐'],
        ['containerd 挂', 'ContainerCreating / Terminating', 'crictl ps 报错；/run/containerd 套接字', '该节点全部 Pod 停滞'],
      ],
      boundary: '排障边界：apiserver 与 etcd 是集群级故障（影响所有 namespace）；kubelet 与 containerd 是节点级；scheduler 与 controller-manager 是无状态控制器，重启即恢复，丢失的只是内存队列。',
      sym: ['FailedScheduling', 'ContainerCreating', 'CrashLoopBackOff', 'NotReady', 'Terminating 卡住'],
    },
    cka: {
      lede: '考场只考“能不能在 2 小时内把东西弄对并自证”，不考背原理。以下是可直接复制的动作序列。',
      blocks: [
        { t: '最小 Pod 清单', lang: 'yaml', c: 'apiVersion: v1\nkind: Pod\nmetadata:\n  name: web\n  labels: { app: web }\nspec:\n  containers:\n  - name: web\n    image: nginx:1.27\n    resources:\n      requests: { cpu: 100m, memory: 128Mi }\n    readinessProbe:\n      httpGet: { path: /, port: 80 }\n      periodSeconds: 5' },
        { t: '生成模板再改（省时间）', lang: 'bash', c: 'kubectl run web --image=nginx:1.27 --dry-run=client -o yaml > pod.yaml' },
        { t: '取证三连', lang: 'bash', c: 'kubectl get pod web -o wide\nkubectl describe pod web\nkubectl get events --sort-by=.lastTimestamp | tail -20' },
        { t: '改调度约束', lang: 'bash', c: 'kubectl taint nodes node01 dedicated=infra:NoSchedule\nkubectl label nodes node02 disktype=ssd' },
      ],
      checklist: [
        { id: 'c1', t: '用 --dry-run=client -o yaml 生成骨架再补 resources' },
        { id: 'c2', t: 'describe 看 Events 而不是猜（FailedScheduling 会写明原因）' },
        { id: 'c3', t: '改完 taint 立即 get pod -o wide 确认 nodeName 变化' },
        { id: 'c4', t: '删除 Pod 用 --wait=false 避免卡住剩余时间' },
      ],
    },
    quiz: [
      { q: 'Pod 一直 Pending，describe 显示 0/3 nodes are available: 3 Insufficient memory。最直接的下一步？', a: ['重启 scheduler', '给节点扩容或降低 Pod 的 requests.memory', '删除 etcd 数据', '重启 kubelet'], ok: 1,
        why: 'Pending + Insufficient memory 说明 scheduler 的 Filter 阶段把全部节点淘汰了，与运行时无关；先对齐 requests 与节点可分配量。' },
      { q: 'kubelet 挂掉后，节点上的 Pod 会立刻被删除吗？', a: ['立刻删除', '不会；节点变 NotReady，node-lifecycle 控制器在容忍期后才驱逐', 'scheduler 会立即改派到别的节点'], ok: 1,
        why: '驱逐有延迟以避免网络抖动造成雪崩；Pod 在 etcd 中仍存在，只是状态不再更新。' },
      { q: 'readiness 探针失败时，Pod 会被重启吗？', a: ['会', '不会；只是从 Service endpoints 摘除', '取决于 restartPolicy'], ok: 1,
        why: '只有 liveness 失败才触发 kubelet 重启容器；readiness 只影响流量归属。' },
    ],
  },
  'scheduler-filter': {
    title: 'kube-scheduler 过滤 / 打分与 Taint、Affinity 调度机制',
    domain: '工作负载与调度控制循环',
    node: 'sched',
    readMin: 12,
    refs: ['content/en/docs/concepts/scheduling-eviction/kube-scheduler.md#scheduling-algorithm'],
    delta: { from: 'v1.31', text: '默认调度插件权重与 NodeAffinity 匹配语义不变；PodTopologySpread 的 whenUnsatisfiable 默认仍为 DoNotSchedule。' },
    mech: {
      lede: '调度只有两个阶段：Filter（能不能放）与 Score（放哪最好）。Taint/Toleration、NodeAffinity、资源请求都只是 Filter 的谓词。',
      steps: [
        { t: '取待调度队列', who: 'scheduler', d: '从 scheduling queue 取出优先级最高的未绑定 Pod（默认 priority + 时间戳）。' },
        { t: 'Filter 过滤', who: 'Filter 插件', d: 'NodeResourcesFit、NodeUnschedulable、TaintToleration、NodeAffinity、PodTopologySpread 逐个淘汰节点。' },
        { t: 'Score 打分', who: 'Score 插件', d: '对剩余节点按 0-100 加权打分：LeastAllocated、ImageLocality、InterPodAffinity 等。' },
        { t: 'Reserve 预留', who: 'scheduler', d: '选定最高分节点并预留资源；后续绑定失败会回滚。' },
        { t: 'Bind 绑定', who: 'scheduler → apiserver', d: '写回 spec.nodeName（默认 DefaultBinder）。' },
      ],
      flow: 'queue → Filter → Score → Reserve → Bind',
      sim: 'sched',
    },
    ops: {
      lede: '调度问题的线索全在 Events 里；不看 describe 就换节点是纯浪费。',
      table: [
        ['资源不足', 'Insufficient cpu/memory', 'kubectl describe node | grep -A5 Allocatable', '降 requests 或加节点'],
        ['Taint 无 toleration', 'had untolerated taint', 'kubectl get nodes -o custom-columns=NAME:.metadata.name,TAINTS:.spec.taints', '加 toleration 或删 taint'],
        ['nodeSelector 不匹配', 'node(s) didn\'t match node affinity', 'kubectl get nodes --show-labels', '补 label 或改 selector'],
        ['节点不可调度', 'node(s) were unschedulable', 'kubectl get nodes（STATUS 含 SchedulingDisabled）', 'kubectl uncordon'],
      ],
      boundary: '排障边界：scheduler 自身挂掉表现为“所有新 Pod Pending 且无 FailedScheduling 事件”；单个 Pod 调度失败一定带事件。',
      sym: ['FailedScheduling', 'Insufficient memory', 'had untolerated taint', 'node(s) were unschedulable'],
    },
    cka: {
      lede: '考点集中在：给节点打 taint/label、写 toleration/nodeSelector、验证 Pod 落到指定节点。',
      blocks: [
        { t: '节点打标与污点', lang: 'bash', c: 'kubectl label node node01 disktype=ssd\nkubectl taint node node01 dedicated=infra:NoSchedule' },
        { t: 'Pod 容忍与亲和', lang: 'yaml', c: 'spec:\n  tolerations:\n  - key: dedicated\n    operator: Equal\n    value: infra\n    effect: NoSchedule\n  nodeSelector:\n    disktype: ssd' },
        { t: '验证落点', lang: 'bash', c: 'kubectl get pod -o custom-columns=NAME:.metadata.name,NODE:.spec.nodeName' },
      ],
      checklist: [
        { id: 'c1', t: 'taint 语法 key=value:Effect，Effect 大小写敏感' },
        { id: 'c2', t: 'toleration 用 Equal + value 才匹配带值 taint' },
        { id: 'c3', t: 'nodeSelector 是 AND 关系；affinity 支持 In/NotIn' },
        { id: 'c4', t: '改完 taint 立刻 describe 确认事件消失' },
      ],
    },
    quiz: [
      { q: 'Pod 加了 nodeSelector disktype=ssd，但集群没有节点带这个 label，结果是？', a: ['调度到任意节点', '保持 Pending，事件显示 node affinity 不匹配', '自动创建节点'], ok: 1,
        why: 'NodeAffinity 属于 Filter 阶段谓词，不满足即被淘汰。' },
      { q: 'NoExecute 与 NoSchedule 的关键差别？', a: ['没有差别', 'NoExecute 会驱逐节点上已运行且不容忍的 Pod', 'NoSchedule 会删除 Pod'], ok: 1,
        why: 'NoExecute 同时影响新调度与存量 Pod，是生产事故常见来源。' },
    ],
  },
  'rolling-update': {
    title: 'Deployment 与 ReplicaSet 滚动更新控制循环',
    domain: '工作负载与调度控制循环',
    node: 'deploy',
    readMin: 13,
    refs: ['content/en/docs/concepts/workloads/controllers/deployment.md#rolling-update-deployment'],
    delta: { from: 'v1.16', text: 'extensions/v1beta1 Deployment 已移除，只能用 apps/v1；strategy.rollingUpdate 的 maxSurge/maxUnavailable 默认 25%。' },
    mech: {
      lede: '滚动更新不是“删旧建新”，而是 controller-manager 反复把期望副本与实际副本往中间拉，直到新旧 ReplicaSet 数量收敛。',
      steps: [
        { t: '改模板触发新 RS', who: 'controller-manager', d: 'spec.template 变化 → 创建新 ReplicaSet，revision 记为 N。' },
        { t: '按策略放量', who: 'deployment controller', d: 'maxSurge 决定可临时超出多少，maxUnavailable 决定最多允许多少不可用。' },
        { t: '新 Pod 就绪后回收', who: 'controller-manager', d: '新 Pod Ready → 缩旧 RS → 逐批推进，直到旧 RS 副本为 0。' },
        { t: '终止与回滚', who: 'kubelet / controller', d: '旧 Pod 进入 Terminating（gracePeriod）；kubectl rollout undo 回到上一个 revision。' },
      ],
      flow: 'template 变更 → 新 RS 扩容 → 新 Pod Ready → 旧 RS 缩容 → 收敛',
      sim: 'rollout',
    },
    ops: {
      lede: '卡住时先看“停在哪一批”，再看新 Pod 为什么没 Ready——两者原因完全不同。',
      table: [
        ['卡在 1/3 更新', '新 Pod 未 Ready', 'kubectl describe pod（新 Pod）', '镜像拉取失败 / 探针失败 / 资源不足'],
        ['双倍副本', 'maxSurge 过大', 'kubectl get rs -l app=web', '调小 maxSurge'],
        ['回滚失败', 'revision 历史被裁剪', 'kubectl rollout history deploy/web', '保留 revisionHistoryLimit'],
        ['旧 Pod 卡 Terminating', 'kubelet/containerd 异常', 'kubectl get pod --field-selector=status.phase=Terminating', '节点级故障，需强删'],
      ],
      boundary: '排障边界：Deployment 卡住一定是 controller 视角（副本数）与 kubelet 视角（单 Pod Ready）不一致，先判定是哪一层。',
      sym: ['Progressing=False', 'ReplicaFailure', 'Terminating 卡住', 'ImagePullBackOff'],
    },
    cka: {
      lede: '高频动作：改镜像、滚动升级、暂停/恢复、状态检查、回滚。',
      blocks: [
        { t: '更新与观察', lang: 'bash', c: 'kubectl set image deploy/web web=nginx:1.28\nkubectl rollout status deploy/web --watch=false' },
        { t: '策略最小差分', lang: 'yaml', c: 'spec:\n  strategy:\n    rollingUpdate:\n      maxSurge: 1\n      maxUnavailable: 0\n  revisionHistoryLimit: 5' },
        { t: '回滚', lang: 'bash', c: 'kubectl rollout undo deploy/web --to-revision=2' },
      ],
      checklist: [
        { id: 'c1', t: 'set image 比 edit yaml 快，且不破坏其它字段' },
        { id: 'c2', t: 'rollout status 默认阻塞，考场用 --watch=false' },
        { id: 'c3', t: 'undo 默认回到上一版；指定版本必须 --to-revision' },
        { id: 'c4', t: 'pause/resume 可在改多个字段时避免触发多次滚动' },
      ],
    },
    quiz: [
      { q: 'maxSurge=1、maxUnavailable=0、replicas=4 时，更新中最多同时存在几个 Pod？', a: ['4', '5', '8'], ok: 1,
        why: 'maxSurge 允许超出 1，maxUnavailable=0 保证不会少于 4。' },
      { q: 'kubectl rollout undo 回滚的是 Pod 还是 ReplicaSet？', a: ['直接重建 Pod', '把 Deployment 的 template 改回旧 revision，由控制器再收敛', '改 Service'], ok: 1,
        why: '回滚本质是一次新的 template 变更，仍然走完整控制循环。' },
    ],
  },
};

export const SIM = {
  nodes: [
    { name: 'node01', cpu: 4, mem: 8, labels: { disktype: 'ssd' }, taints: [] },
    { name: 'node02', cpu: 2, mem: 4, labels: { disktype: 'hdd' }, taints: [] },
    { name: 'node03', cpu: 4, mem: 8, labels: { disktype: 'ssd' }, taints: ['dedicated=infra:NoSchedule'] },
  ],
  pod: { cpu: 500, mem: 512, selector: 'any', toleration: false },
};
