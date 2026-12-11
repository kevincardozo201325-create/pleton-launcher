import type { NewsItem } from '../../shared/types'
import { MINECRAFT_CONTENT_BASE, MINECRAFT_NEWS_URL } from '../../shared/catalog'
import { fetchJson } from '../util/http'
import { log } from '../util/logger'

interface MojangNewsEntry {
  id: string
  title: string
  category: string
  date: string
  text: string
  playPageImage?: { url?: string }
  newsPageImage?: { url?: string }
  readMoreLink?: string
  newsType?: string[]
}

interface MojangNewsResponse {
  entries: MojangNewsEntry[]
}

let cache: { at: number; items: NewsItem[] } | null = null

export async function getNews(force = false): Promise<NewsItem[]> {
  if (!force && cache && Date.now() - cache.at < 10 * 60 * 1000) return cache.items
  try {
    const response = await fetchJson<MojangNewsResponse>(MINECRAFT_NEWS_URL, { timeoutMs: 20000 })
    const items = (response.entries ?? [])
      .filter((entry) => {
        const tags = entry.newsType ?? []
        return (
          /minecraft/i.test(entry.category) &&
          !/dungeons|legends|movie|movie/i.test(entry.category) &&
          (tags.length === 0 || tags.some((tag) => /java|bedrock|news page/i.test(tag)))
        )
      })
      .slice(0, 14)
      .map<NewsItem>((entry) => {
        const image = entry.newsPageImage?.url ?? entry.playPageImage?.url ?? null
        return {
          id: entry.id,
          title: entry.title,
          category: entry.category,
          date: entry.date,
          text: entry.text,
          imageUrl: image ? (image.startsWith('http') ? image : `${MINECRAFT_CONTENT_BASE}${image}`) : null,
          link: entry.readMoreLink ?? null,
          editionTags: (entry.newsType ?? []).filter((tag) => /java|bedrock/i.test(tag))
        }
      })
    cache = { at: Date.now(), items }
    return items
  } catch (error) {
    log.warn('Could not load Minecraft news', error)
    return cache?.items ?? []
  }
}
