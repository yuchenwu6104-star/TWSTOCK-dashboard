// 把 vault 報告產生成靜態頁：node build.js [輸出目錄，預設 ../docs]
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recolor } from './dots.js'
import { render } from './markdown.js'
import { notFoundPage, reportPage, writeHome } from './pages.js'
import { CATEGORIES, VAULT, highlights, quotes, read, scan } from './source.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const SETTLE_MS = 60_000
const MAX_REMOVALS = 5

export function build({ vault = VAULT, out, now = Date.now() }) {
  const items = scan(vault)
  const missing = CATEGORIES.filter((c) => !items.some((r) => r.category === c.id))
  // 權限被擋或 vault 還沒同步時會讀到空資料夾，這時絕不能把線上的報告清掉
  if (missing.length) throw new Error(`讀不到${missing.map((c) => c.name).join('、')}，請檢查 vault 路徑與資料夾權限：${vault}`)

  const writing = items.find((r) => now - r.mtime < SETTLE_MS)
  if (writing) return { skipped: `${writing.category} ${writing.date} 剛更新，可能還在寫入，下次再產生` }

  const keep = new Set(items.map((r) => `${r.category}/${r.date}`))
  const root = join(out, 'r')
  const stale = CATEGORIES.flatMap(({ id }) => (existsSync(join(root, id)) ? readdirSync(join(root, id)) : [])
    .map((d) => `${id}/${d}`)).filter((k) => !keep.has(k))
  if (stale.length > MAX_REMOVALS) throw new Error(`有 ${stale.length} 篇已發布的報告在 vault 找不到，先不刪除，請人工確認`)

  let written = 0
  const write = (rel, text) => {
    const path = join(out, rel)
    if (existsSync(path) && readFileSync(path, 'utf8') === text) return
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
    written++
  }

  const latest = {}
  for (const { id } of CATEGORIES) {
    const same = items.filter((r) => r.category === id)
    same.forEach((r, i) => {
      const text = id === 'flight' ? read(r.path) : recolor(read(r.path))
      const points = highlights(id, text)
      const index = quotes(id, text)
      if (!i) latest[id] = { date: r.date, points, index }
      write(`r/${id}/${r.date}/index.html`, reportPage({
        ...r, ...render(text, r), points, index, newer: same[i - 1], older: same[i + 1],
        others: items.filter((o) => o.date === r.date && o.category !== id),
      }))
    })
  }
  // 首頁要同時有報告和文章：各自留一份清單，誰更新了都能重排整頁
  const days = {}
  for (const r of items) (days[r.date] ??= []).push(r.category)
  write('r/list.json', JSON.stringify({ latest, days }))
  writeHome(out, write)
  write('404.html', notFoundPage())
  stale.forEach((k) => rmSync(join(root, k), { recursive: true }))
  rmSync(join(out, 'assets'), { recursive: true, force: true })
  cpSync(join(HERE, 'client'), join(out, 'assets'), { recursive: true })
  return { total: items.length, written, removed: stale.length }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = build({ out: resolve(process.argv[2] || join(HERE, '../docs')) })
  console.log(r.skipped ? `… ${r.skipped}` : `✓ 報告 ${r.total} 篇，更新 ${r.written} 頁，移除 ${r.removed} 篇`)
  if (r.skipped) process.exitCode = 75 // 排程看到會稍後重試
}
