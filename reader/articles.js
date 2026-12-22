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

async function text(id) {
  const r = await get(`${SITE}/@${USER}/${id}/download`)
  if (!/markdown/.test(r.headers.get('content-type'))) throw new Error(`拿到的不是原文：${id}`)
  return r.text()
}

const taipei = (iso) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10)
const plain = (s) => s.replace(/\[(.+)\]\(https?:[^)\s]*\)/g, '$1').replace(/[*_`\\]/g, '').trim()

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

// source 只給測試用：改從本機讀清單與原文
export async function build(ids, out = OUT, source = { list, text }) {
  const all = await source.list()
  ids ||= all.map((n) => n.shortId)
  const picked = all.filter((n) => ids.includes(n.shortId))
  const missing = ids.filter((id) => !picked.some((n) => n.shortId === id))
  if (missing.length) throw new Error(`公開清單裡沒有：${missing.join('、')}`)
  const items = []
  for (const n of picked) {
    const { body, ...rest } = parseNote(await source.text(n.shortId))
    items.push({
      id: n.shortId, title: (/^\d{4}-\d\d-\d\d_\S+$/.test(n.title.trim()) && rest.heading) || n.title.replace(/^#+ /, '').trim(), date: taipei(n.publishedAt), summary: n.content.trim(), url: n.publishLink,
      minutes: Math.max(1, Math.round(body.length / 500)), from: rest.video?.from[0] || '', ...rest, ...render(body, { article: true }),
    })
  }
  const write = (rel, text) => {
    mkdirSync(dirname(join(out, rel)), { recursive: true })
    writeFileSync(join(out, rel), text)
  }
  items.forEach((a, i) => write(`a/${a.id}/index.html`, articlePage({ ...a, newer: items[i - 1], older: items[i + 1] })))
  // 首頁的文章方塊從這裡讀
  write('a/list.json', JSON.stringify(items.map(({ id, title, date, summary, minutes, from }) => ({ id, title, date, summary, minutes, from }))))
  write('a/index.html', articleIndex({ items, total: all.length }))
  return { total: all.length, written: items.length }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await build(process.argv.slice(2))
  console.log(`✓ 公開筆記 ${r.total} 篇，這次產生 ${r.written} 篇`)
}
