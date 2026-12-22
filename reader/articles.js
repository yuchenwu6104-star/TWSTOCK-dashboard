// HackMD 個人頁上「公開」的文章：
//   node articles.js        從 reader/articles/ 的原文重新產生網頁（不連網）
//   node articles.js sync   先看公開清單有沒有新文章，有才下載並重新產生
// 只讀公開清單與公開原文，不登入、不用 token；沒列在公開頁的筆記不會進來。
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render } from './markdown.js'
import { articleIndex, articlePage, homeArticles } from './pages.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const STORE = join(HERE, 'articles')
const OUT = join(HERE, '../docs')
const SITE = 'https://hackmd.io'
const USER = 'slking995'
const SINCE = '2026-12-22T08:20:46.792Z' // 只收這之後發布的，更早的舊文不補
const MAX_PAGES = 5

async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`HackMD 回應 ${r.status}：${url}`)
  return r
}
const remote = {
  async list(page) {
    const { notes } = await (await get(`${SITE}/api/@${USER}/notes?limit=50&page=${page}&keyword=&sortBy=publishedAt&order=desc`)).json()
    if (!Array.isArray(notes) || !notes.length) throw new Error('HackMD 公開清單是空的，格式可能改了')
    return notes
  },
  async text(id) {
    const r = await get(`${SITE}/@${USER}/${id}/download`)
    if (!/markdown/.test(r.headers.get('content-type'))) throw new Error(`拿到的不是原文：${id}`)
    return r.text()
  },
}

// 下載還沒收過的新文章。單篇失敗不影響其他篇，也不重試，等下一次排程。
export async function sync({ store = STORE, source = remote, since = SINCE } = {}) {
  mkdirSync(store, { recursive: true })
  const isNew = (n) => n.publishedAt > since && !existsSync(join(store, `${n.shortId}.json`))
  const fresh = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const notes = await source.list(page)
    fresh.push(...notes.filter(isNew))
    if (!notes.every(isNew)) break // 已經接上收過的，不用再往前翻
  }
  const added = []
  const failed = []
  for (const { shortId, title, publishedAt, publishLink, content } of fresh) {
    try {
      if (!/^[\w-]+$/.test(shortId)) throw new Error(`代碼格式不對：${shortId}`)
      const text = await source.text(shortId)
      if (!text.trim()) throw new Error(`原文是空的：${shortId}`)
      writeFileSync(join(store, `${shortId}.json`), `${JSON.stringify({ shortId, title, publishedAt, publishLink, content, source: text }, null, 1)}\n`)
      added.push(title)
    } catch (e) {
      failed.push(e.message)
    }
  }
  return { added, failed }
}

export const stored = (store = STORE) => readdirSync(store).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(store, f), 'utf8')))

const taipei = (iso) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10)
const plain = (s) => s.replace(/\[(.+)\]\(https?:[^)\s]*\)/g, '$1').replace(/[*_`\\]/g, '').trim()

// HackMD 自動摘要有時把影片出處也抓進來，還帶著跳脫字元
const tidy = (s) => s.replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/^\s*原始影片[：:].*?\d{4}-\d\d-\d\d\s*(?:導言\s*)?/, '').trim()

// 原文 → { heading, video, body, note }：標題、影片出處、AI 聲明拿出來另外排，其餘內文不動
export function parseNote(source) {
  let body = source.replace(/\r/g, '').trim()
  // 整篇被包在 ``` 裡
  if (/^```(?:markdown|md)?\n[\s\S]*\n```$/.test(body)) body = body.replace(/^.*\n/, '').replace(/\n```$/, '')
  body = body.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
  // 檔頭格式壞掉時（底線被跳脫、分隔線不完整），直接從大標開始
  const top = body.search(/^# /m)
  const field = /^\s*(?:-{3,}|```\w*|- .*|(?:type|date|source|channel|tags|title|(?:youtube|video|upload)\\?_\w+)\s*[:：].*)?\s*$/
  if (top > 0 && body.slice(0, top).split('\n').every((l) => field.test(l))) body = body.slice(top)
  body = body.replace(/\n```$/, (m) => ((body.match(/^```/gm) || []).length % 2 ? '' : m))
  let heading = ''
  let video = null
  let note = ''
  // 產文工具偶爾留在文末的標籤，不是內容
  body = body.replace(/(?:\s*<\/?(?:invoke|content|parameter|function_calls)>)+$/, '')
  body = body.replace(/^# (.+)\n*/, (_, h) => {
    heading = plain(h)
    const url = /\]\((https?:[^)\s]+)\)/.exec(h)?.[1]
    if (url) video = { title: heading, url, from: [] }
    return ''
  })
  body = body.replace(/^youtube\\?_url: *(https?:\S+)\n*/, (_, url) => { video = { title: heading, url, from: [] }; return '' })
  body = body.replace(/^> *原始影片[：:] *([^\n]+)\n*/, (_, line) => {
    const m = /^\[(.+)\]\((https?:\/\/[^\s)]+)\)(.*)$/.exec(line)
    const parts = (m ? m[3] : line).split(/[|｜]/).map(plain).filter(Boolean)
    video = m ? { title: m[1].replace(/\\/g, '').replace(/^\[(.+)\]\(https?:.*$/, '$1'), url: m[2], from: parts } : { title: parts[0], url: '', from: parts.slice(1) }
    return ''
  })
  body = body.replace(/(?:^|\n+)(?:-{3,}\n+)?[*_]?(本文[^\n*]*(?:AI|整理)[^\n*]*)[*_]?\s*$/, (_, n) => { note = n; return '' })
  return { heading, video, body, note }
}

export function build(notes = stored(), out = OUT) {
  const sorted = [...notes].sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1))
  const items = sorted.map((n) => {
    const { body, ...rest } = parseNote(n.source)
    const title = n.title.trim()
    return {
      id: n.shortId, date: taipei(n.publishedAt), summary: tidy(n.content), url: n.publishLink,
      // 標題忘了改、還是檔名時，用內文的大標
      title: (/^\d{4}-\d\d-\d\d_\S+$/.test(title) && rest.heading) || title.replace(/^#+ /, ''),
      minutes: Math.max(1, Math.round(body.length / 500)), from: rest.video?.from[0] || '', ...rest, ...render(body, { article: true }),
    }
  })
  const write = (rel, text) => {
    mkdirSync(dirname(join(out, rel)), { recursive: true })
    writeFileSync(join(out, rel), text)
  }
  items.forEach((a, i) => write(`a/${a.id}/index.html`, articlePage({ ...a, newer: items[i - 1], older: items[i + 1] })))
  const list = items.map(({ id, title, date, summary, minutes, from }) => ({ id, title, date, summary, minutes, from }))
  write('a/list.json', JSON.stringify(list)) // build.js 產生首頁時讀這份
  write('a/index.html', articleIndex(list))
  // 首頁只換文章那一塊，報告部分不動
  const home = join(out, 'index.html')
  if (existsSync(home)) {
    const html = readFileSync(home, 'utf8')
    if (!SECTION.test(html)) throw new Error('首頁找不到文章區塊')
    writeFileSync(home, html.replace(SECTION, () => homeArticles(list)))
  }
  return items.length
}
const SECTION = /<!--articles-->[\s\S]*?<!--\/articles-->/

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const syncing = process.argv[2] === 'sync'
  const { added, failed } = syncing
    ? await sync().catch((e) => { console.error(`✗ 讀不到公開清單，下次再試：${e.message}`); process.exit(1) })
    : { added: [], failed: [] }
  const total = build() // 每次都重產，上次中斷的也會補上；內容沒變就不會有新的 commit
  console.log(syncing && !added.length ? `沒有新文章（共 ${total} 篇）` : `✓ 文章共 ${total} 篇${added.length ? `，新增 ${added.length} 篇：${added.join('／')}` : ''}`)
  failed.forEach((m) => console.error(`✗ ${m}`))
}
