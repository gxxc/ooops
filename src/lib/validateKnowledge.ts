import { TOPIC_VIEWS, TRUTH_SOURCE_VERSIONS, type KnowledgeBase, type TruthSourceRef } from '../types/knowledge'

export interface KnowledgeIssue {
  readonly code: string
  readonly path: string
  readonly message: string
}

export function validateKnowledge(knowledge: KnowledgeBase, viewFiles?: ReadonlySet<string>): KnowledgeIssue[] {
  const issues: KnowledgeIssue[] = []
  const report = (code: string, path: string, message: string) => issues.push({ code, path, message })
  const nodeIds = new Set(knowledge.nodes.map(node => node.id))
  const topicIds = new Set(knowledge.topics.map(topic => topic.id))
  const connected = new Set<string>()

  const validateTruthSource = (source: TruthSourceRef, path: string) => {
    if (!TRUTH_SOURCE_VERSIONS.includes(source.version) || !/^content\/en\/docs\/[a-zA-Z0-9_./-]+\.md$/.test(source.path) || source.path.split('/').includes('..')) {
      report('invalid-truth-source', path, '英文事实源路径或版本格式不合法')
    }
  }

  for (const node of knowledge.nodes) {
    if (!topicIds.has(node.topicId)) report('unknown-topic', `nodes.${node.id}.topicId`, `专题 ${node.topicId} 不存在`)
  }

  for (const domain of knowledge.domains) {
    if (!knowledge.nodes.some(node => node.domainId === domain.id)) report('empty-domain', `domains.${domain.id}`, '能力域至少需要一个图谱节点')
  }

  for (const node of knowledge.nodes) {
    if (!knowledge.domains.some(domain => domain.id === node.domainId)) report('unknown-domain', `nodes.${node.id}.domainId`, `能力域 ${node.domainId} 不存在`)
  }

  for (const topic of knowledge.topics) {
    for (const view of Object.keys(TOPIC_VIEWS) as Array<keyof typeof TOPIC_VIEWS>) {
      const viewPath = topic.views[view]
      if (!viewPath || !viewPath.endsWith('.mdx')) {
        report('missing-topic-view', `topics.${topic.id}.views.${view}`, '专题未声明固定三视图')
        continue
      }
      if (viewPath && !/^[a-zA-Z0-9][a-zA-Z0-9_./-]*\.mdx$/.test(viewPath)) {
        report('invalid-topic-view', `topics.${topic.id}.views.${view}`, '三视图正文必须使用相对 MDX 路径')
      }
      if (viewPath?.split('/').includes('..')) report('invalid-topic-view', `topics.${topic.id}.views.${view}`, '三视图正文不能引用专题目录之外的路径')
      if (viewPath && viewFiles && !viewFiles.has(viewPath)) report('missing-view-file', `topics.${topic.id}.views.${view}`, `三视图正文 ${viewPath} 不存在`)
    }
    if (topic.selfChecks.filter(Boolean).length < 2 || topic.selfChecks.filter(Boolean).length > 3) report('missing-self-check', `topics.${topic.id}.selfChecks`, '专题必须包含 2 至 3 道情景自测')
    for (const source of topic.truthSources) validateTruthSource(source, `topics.${topic.id}.truthSources`)
    for (const delta of topic.versionDeltas ?? []) {
      for (const source of delta.truthSources) validateTruthSource(source, `topics.${topic.id}.versionDeltas.${delta.from}-${delta.to}`)
    }
  }

  for (const node of knowledge.nodes) {
    for (const delta of node.versionDeltas ?? []) {
      for (const source of delta.truthSources) validateTruthSource(source, `nodes.${node.id}.versionDeltas.${delta.from}-${delta.to}`)
    }
    for (const symptom of node.symptoms ?? []) {
      if (typeof symptom !== 'string' || symptom.trim().length === 0) report('invalid-symptom', `nodes.${node.id}.symptoms`, '节点症状必须是非空字符串数组')
    }
  }

  for (const edge of knowledge.edges) {
    for (const endpoint of ['source', 'target'] as const) {
      if (!nodeIds.has(edge[endpoint])) {
        report('unknown-node', `edges.${edge.id}.${endpoint}`, `图谱节点 ${edge[endpoint]} 不存在`)
      }
    }
    if (edge.source !== edge.target && nodeIds.has(edge.source) && nodeIds.has(edge.target)) {
      connected.add(edge.source)
      connected.add(edge.target)
    }
  }

  for (const node of knowledge.nodes) {
    if (!connected.has(node.id)) report('isolated-node', `nodes.${node.id}`, '图谱节点没有有效的相邻节点')
  }

  for (const workflow of knowledge.workflows) {
    for (const nodeId of workflow.nodeIds) {
      if (!nodeIds.has(nodeId)) report('unknown-node', `workflows.${workflow.id}.nodeIds`, `图谱节点 ${nodeId} 不存在`)
    }
    for (const edgeId of workflow.edgeIds) {
      if (!knowledge.edges.some(edge => edge.id === edgeId)) report('unknown-edge', `workflows.${workflow.id}.edgeIds`, `有向边 ${edgeId} 不存在`)
    }
  }

  return issues
}
