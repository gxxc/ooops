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
      entries.push({ id: `command:${topic.id}:${index}`, kind: 'command', title: command.label, subtitle: topic.title, href: `#topic/${topic.id}/cka`, keywords: [command.command, ...(topic.symptoms ?? [])] })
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

export function searchKnowledge(index: readonly SearchIndexEntry[], query: string): SearchIndexEntry[] {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
  const phrase = normalize(query)
  if (!phrase) return [...index]
  const tokens = phrase.split(' ')

  return index.flatMap(entry => {
    const title = normalize(entry.title)
    const keywords = normalize([entry.title, entry.subtitle, ...entry.keywords].join(' '))
    if (!tokens.every(token => keywords.includes(token))) return []

    const rank = title === phrase ? 0 : title.includes(phrase) ? 1 : tokens.every(token => title.includes(token)) ? 2 : 3
    return [{ entry, rank }]
  }).sort((left, right) => left.rank - right.rank).map(({ entry }) => entry)
}

export async function loadSearchIndex(): Promise<SearchIndexEntry[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}search-index.json`)
  if (!response.ok) throw new Error(`无法加载检索索引：${response.status}`)
  const index: unknown = await response.json()
  if (!Array.isArray(index) || !index.every(entry => entry && typeof entry.id === 'string' && typeof entry.title === 'string' && Array.isArray(entry.keywords))) {
    throw new Error('检索索引格式不合法')
  }
  return index as SearchIndexEntry[]
}
