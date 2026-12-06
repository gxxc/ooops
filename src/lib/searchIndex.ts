import type { KnowledgeBase } from '../types/knowledge'

export interface SearchIndexEntry {
  readonly id: string
  readonly kind: 'domain' | 'node' | 'topic' | 'command' | 'workflow'
  readonly title: string
  readonly subtitle: string
  readonly href: string
  readonly keywords: readonly string[]
}

export function generateSearchIndex(knowledge: KnowledgeBase): SearchIndexEntry[] {
  const domainTitles = new Map(knowledge.domains.map(domain => [domain.id, domain.title]))
  const nodeTitles = new Map(knowledge.nodes.map(node => [node.id, node.title]))
  const entries: SearchIndexEntry[] = []

  for (const domain of knowledge.domains) {
    const nodeTitlesForDomain = knowledge.nodes.filter(node => node.domainId === domain.id).map(node => node.title)
    const topicTitles = new Set(knowledge.nodes.filter(node => node.domainId === domain.id).flatMap(node => knowledge.topics.filter(topic => topic.id === node.topicId).map(topic => topic.title)))
    entries.push({ id: `domain:${domain.id}`, kind: 'domain', title: domain.title, subtitle: '能力域', href: `#domain/${domain.id}`, keywords: [...nodeTitlesForDomain, ...topicTitles] })
  }

  for (const node of knowledge.nodes) {
    const topic = knowledge.topics.find(candidate => candidate.id === node.topicId)
    entries.push({
      id: `node:${node.id}`,
      kind: 'node',
      title: node.title,
      subtitle: topic?.title ?? domainTitles.get(node.domainId) ?? '',
      href: `#node/${node.id}`,
      keywords: [node.description, node.blastRadius, ...knowledge.edges.filter(edge => edge.source === node.id || edge.target === node.id).map(edge => `${nodeTitles.get(edge.source) ?? ''} ${edge.label ?? ''} ${nodeTitles.get(edge.target) ?? ''}`), ...(topic?.symptoms ?? []), ...(topic?.commands?.map(item => item.command) ?? [])],
    })
  }

  for (const topic of knowledge.topics) {
    const domain = knowledge.nodes.find(node => node.topicId === topic.id)
    entries.push({
      id: `topic:${topic.id}`,
      kind: 'topic',
      title: topic.title,
      subtitle: domainTitles.get(domain?.domainId ?? '') ?? '',
      href: `#topic/${topic.id}`,
      keywords: [...(topic.symptoms ?? []), ...(topic.commands?.map(item => item.command) ?? [])],
    })

    for (const [index, command] of (topic.commands ?? []).entries()) {
      entries.push({ id: `command:${topic.id}:${index}`, kind: 'command', title: command.label, subtitle: topic.title, href: `#topic/${topic.id}`, keywords: [command.command, ...(topic.symptoms ?? [])] })
    }
  }

  for (const workflow of knowledge.workflows) {
    entries.push({
      id: `workflow:${workflow.id}`,
      kind: 'workflow',
      title: workflow.title,
      subtitle: '工作流',
      href: `#workflow/${workflow.id}`,
      keywords: [...workflow.steps, ...workflow.nodeIds.map(nodeId => nodeTitles.get(nodeId) ?? '').filter(Boolean)],
    })
  }

  return entries
}
