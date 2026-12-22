// 把 HackMD 個人頁上「公開」的筆記產生成閱讀頁：node articles.js <筆記代碼…>
// 只讀公開清單與公開原文，不登入、不用 token；沒列在公開頁的筆記不會進來。
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render } from './markdown.js'
import { articleIndex, articlePage } from './pages.js'

const USER = 'slking995'
const SITE = 'https://hackmd.io'
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../docs')

async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`HackMD 回應 ${r.status}：${url}`)
  return r
}

export async function list() {
  const notes = []
  for (let page = 1, pages = 1; page <= pages; page++) {
    const d = await (await get(`${SITE}/api/@${USER}/notes?limit=50&page=${page}&keyword=&sortBy=publishedAt&order=desc`)).json()
    pages = d.meta.totalPages
    notes.push(...d.notes)
  }
  return notes
}

const taipei = (iso) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10)
const plain = (s) => s.replace(/[*_`\\]/g, '').trim()

// 原文 → { heading, video, body, note }：標題、影片出處、AI 聲明拿出來另外排，其餘內文不動
export function parseNote(source) {
  let body = source.replace(/\r/g, '').replace(/^\s*---\n[\s\S]*?\n---\n/, '').trim()
  let heading = ''
  let video = null
  let note = ''
  body = body.replace(/^# (.+)\n*/, (_, h) => { heading = plain(h); return '' })
  body = body.replace(/^> *原始影片：\[(.+)\]\((https?:\/\/[^\s)]+)\)([^\n]*)\n*/, (_, title, url, rest) => {
    video = { title: title.replace(/\\/g, ''), url, from: rest.split(/[|｜]/).map(plain).filter(Boolean) }
    return ''
  })
  body = body.replace(/\n+(?:---\n+)?\*(本文[^\n*]*AI[^\n*]*)\*\s*$/, (_, n) => { note = n; return '' })
  return { heading, video, body, note }
}

export async function build(ids, out = OUT) {
  const all = await list()
  const picked = all.filter((n) => ids.includes(n.shortId))
  const missing = ids.filter((id) => !picked.some((n) => n.shortId === id))
  if (missing.length) throw new Error(`公開清單裡沒有：${missing.join('、')}`)
  const items = []
  for (const n of picked) {
    const r = await get(`${SITE}/@${USER}/${n.shortId}/download`)
    if (!/markdown/.test(r.headers.get('content-type'))) throw new Error(`拿到的不是原文：${n.shortId}`)
    const { body, ...rest } = parseNote(await r.text())
    items.push({
      id: n.shortId, title: n.title.trim(), date: taipei(n.publishedAt), summary: n.content.trim(), url: n.publishLink,
      minutes: Math.max(1, Math.round(body.length / 500)), ...rest, ...render(body),
    })
  }
  const write = (rel, text) => {
    mkdirSync(dirname(join(out, rel)), { recursive: true })
    writeFileSync(join(out, rel), text)
  }
  items.forEach((a, i) => write(`a/${a.id}/index.html`, articlePage({ ...a, newer: items[i - 1], older: items[i + 1] })))
  write('a/index.html', articleIndex({ items, total: all.length }))
  return { total: all.length, written: items.length }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await build(process.argv.slice(2))
  console.log(`✓ 公開筆記 ${r.total} 篇，這次產生 ${r.written} 篇`)
}
