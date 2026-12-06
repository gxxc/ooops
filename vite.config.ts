import { readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import mdx from '@mdx-js/rollup'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'
import { generateSearchIndex } from './src/lib/searchIndex'
import { validateKnowledge } from './src/lib/validateKnowledge'
import type { KnowledgeBase } from './src/types/knowledge'

function knowledgeGate(): Plugin {
  const contentRoot = resolve(import.meta.dirname, 'src/content')
  let searchIndex: ReturnType<typeof generateSearchIndex> = []

  return {
    name: 'ooops-knowledge-gate',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use(`${server.config.base}search-index.json`, (_request, response) => {
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.setHeader('Cache-Control', 'no-store')
        response.end(JSON.stringify(searchIndex))
      })
    },
    async buildStart() {
      const { knowledge } = await import('./src/content/knowledge')
      const contentFiles = new Set<string>()
      const collectContentFiles = async (directory: string, prefix = ''): Promise<void> => {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
          if (entry.isDirectory()) await collectContentFiles(resolve(directory, entry.name), relativePath)
          else if (entry.name.endsWith('.mdx')) contentFiles.add(relativePath)
        }
      }

      await collectContentFiles(contentRoot)
      const issues = validateKnowledge(knowledge as KnowledgeBase, contentFiles)
      if (issues.length > 0) this.error(issues.map(issue => `${issue.path}: ${issue.message}`).join('\n'))
      searchIndex = generateSearchIndex(knowledge as KnowledgeBase)
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'search-index.json', source: JSON.stringify(searchIndex, null, 2) })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [mdx({}), tailwindcss(), knowledgeGate(), react()],
  test: { environment: 'happy-dom' },
})
