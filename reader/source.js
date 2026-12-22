// 從 Obsidian Vault 讀報告。只列目錄與讀檔，沒有任何寫入 vault 的程式碼。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const VAULT = process.env.REPORT_VAULT || join(homedir(), 'Documents/Obsidian Vault')
const ARCHIVE = '_封存'

// 檔名要整串符合，codex / dry-run / 原始版 等變體因此自動排除
export const CATEGORIES = [
  { id: 'tw', name: '台股收盤觀察', short: '台股', folder: '投資筆記/每週總結/收盤觀察', pattern: /^(\d{4}-\d{2}-\d{2}) 台股收盤觀察\.md$/ },
  { id: 'us', name: '美股收盤觀察', short: '美股', folder: '投資筆記/每週總結/美股觀察/daily', pattern: /^(\d{4}-\d{2}-\d{2})-美股觀察\.md$/ },
  { id: 'flight', name: '機票日報', short: '機票', folder: '02-系統/機票', pattern: /^(\d{4}-\d{2}-\d{2})-機票日報\.md$/ },
]

const validDate = (s) => {
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(+d) && d.toISOString().startsWith(s)
}

function walk(dir, deep) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isFile()) return [[e.name, join(dir, e.name)]]
    return deep && e.isDirectory() && !e.name.startsWith('.') ? walk(join(dir, e.name), true) : []
  })
}

// 回傳新到舊的 [{ category, date, path, mtime }]；同日期時現行檔優先於封存檔
export function scan(vault = VAULT) {
  return CATEGORIES.flatMap(({ id, folder, pattern }) => {
    const found = new Map()
    for (const [name, path] of [...walk(join(vault, ARCHIVE, folder), true), ...walk(join(vault, folder), false)]) {
      const date = pattern.exec(name)?.[1]
      if (date && validDate(date)) found.set(date, { category: id, date, path, mtime: statSync(path).mtimeMs })
    }
    return [...found.values()].sort((a, b) => (a.date < b.date ? 1 : -1))
  })
}

// 這個站是公開的，本機家目錄不外流
export const read = (path) => readFileSync(path, 'utf8').replace(/\/Users\/[^/\s]+/g, '~')

const plain = (s) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`|~~/g, '').trim()

// 首頁卡片用的重點，直接取自報告原文，不改寫
export function highlights(category, text, limit = 4) {
  const lines = text.split('\n')
  if (category === 'tw') {
    const start = lines.findIndex((l) => /^>\s*\[!tldr\]/i.test(l))
    if (start < 0) return []
    const length = lines.slice(start).findIndex((l) => !l.startsWith('>'))
    return lines.slice(start, length < 0 ? undefined : start + length)
      .map((l) => /^>\s*[-*]\s+(.*)/.exec(l)?.[1]).filter(Boolean).map(plain).slice(0, limit)
  }
  if (category === 'us') {
    const body = lines.filter((l) => l.trim() && !'#>|<-`'.includes(l[0]))
    const pick = body.find((l) => l.includes('一句話')) || body[0]
    return pick ? [plain(pick)] : []
  }
  // 機票：硬門檻區各表的列，依票價由低到高
  const deals = []
  let inside = false
  for (const line of lines) {
    if (line.startsWith('## ')) inside = line.includes('撿便宜')
    else if (inside && line.startsWith('|')) {
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(plain)
      const price = cells.find((c) => /^\$[\d,]+/.test(c))
      if (!price) continue
      const days = cells.find((c) => /\d+\/\d+–\d+\/\d+/.test(c))
      deals.push([+/^\$([\d,]+)/.exec(price)[1].replace(/,/g, ''), `${cells[0]} ${price}${days && days !== price ? `（${days}）` : ''}`])
    }
  }
  return deals.sort((a, b) => a[0] - b[0]).slice(0, limit).map((d) => d[1])
}

const PCT = /^[+\-−]?\d+(?:\.\d+)?%?$/

// 磚上的指數漲跌。只取報告裡的收盤表與「指數收盤」行，不從敘述文字猜；找不到就回空的，畫面不顯示那一塊。
export function quotes(category, text) {
  const lines = text.split('\n')
  if (category === 'tw') {
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(plain)
    let head = []
    const found = {}
    lines.forEach((line, i) => {
      if (!line.startsWith('|')) return
      if (/^\|[\s:|-]+$/.test(lines[i + 1] || '')) { head = cells(line); return }
      const row = cells(line)
      const name = /^(加權|櫃買)/.exec(row[0])?.[1]
      const value = row[head.indexOf('收盤')]
      const pct = row[head.findIndex((h) => /^(漲跌\s*%|幅度)$/.test(h))]
      if (name && !found[name] && value && PCT.test(pct || '')) found[name] = { name, value, pct: `${pct.replace('%', '').replace('-', '−')}%` }
    })
    return ['加權', '櫃買'].map((n) => found[n]).filter(Boolean)
  }
  if (category !== 'us') return []
  const pick = (line, names, re) => names.map(([find, name]) => {
    const m = line && re(find).exec(line)
    return m && { name, pct: `${m[1].replace('-', '−')}%` }
  }).filter(Boolean)
  const closing = lines.find((l) => /^>?\s*\**指數收盤/.test(l))
  const sectors = lines.find((l) => /^\**類股 ?ETF/.test(l))
  return [
    ...pick(plain(closing || ''), [['S&P 500', 'S&P'], ['Nasdaq Composite', 'Nasdaq'], ['Dow', 'Dow']], (n) => new RegExp(`${n} [\\d,.]+（([+\\-−]?\\d+(?:\\.\\d+)?)%`)),
    ...pick(plain(sectors || ''), [['SMH', 'SMH'], ['SOXX', 'SOXX']], (n) => new RegExp(`${n} ([+\\-−]?\\d+(?:\\.\\d+)?)%`)),
  ]
}
