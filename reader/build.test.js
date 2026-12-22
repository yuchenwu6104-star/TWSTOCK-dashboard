import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { build } from './build.js'
import { highlights, quotes, scan } from './source.js'

const TW = '投資筆記/每週總結/收盤觀察/'
const US = '投資筆記/每週總結/美股觀察/daily/'
const FL = '02-系統/機票/'
let dir, vault, out
const later = () => Date.now() + 3600_000
const put = (rel, text = '# t') => {
  const p = join(vault, rel)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, text)
  return p
}
const html = (rel) => readFileSync(join(out, rel), 'utf8')

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'reader-'))
  vault = join(dir, 'vault')
  out = join(dir, 'out')
  put(`${TW}2026-12-21 台股收盤觀察.md`, '# 甲\n/Users/someone/x.md\n')
  put(`_封存/${TW}2026-07-03 台股收盤觀察.md`)
  put(`${US}2026-12-21-美股觀察.md`)
  put(`${FL}2026-12-22-機票日報.md`)
})
afterEach(() => rmSync(dir, { recursive: true }))

it('排除變體、納入封存、現行檔優先', () => {
  for (const bad of ['2026-12-20-美股觀察-codex.md', '2026-12-19-美股觀察-codex-dry-run.md', '2026-13-40-美股觀察.md']) put(US + bad)
  put(`_封存/${TW}2026-12-21 台股收盤觀察.md`, '舊')
  const found = scan(vault)
  expect(found.map((r) => `${r.category} ${r.date}`)).toEqual(['tw 2026-12-21', 'tw 2026-07-03', 'us 2026-12-21', 'flight 2026-12-22'])
  expect(found[0].path).not.toContain('_封存')
})
it('產生頁面、前後篇互連、隱去家目錄，重跑不重寫', () => {
  expect(build({ vault, out, now: later() })).toMatchObject({ total: 4, removed: 0 })
  expect(html('r/tw/2026-12-21/index.html')).toContain('href="../2026-07-03/"')
  expect(html('r/tw/2026-12-21/index.html')).toContain('~/x.md')
  expect(html('r/tw/2026-12-21/index.html')).toContain('href="../../us/2026-12-21/"')
  expect(html('index.html')).toContain('href="r/flight/2026-12-22/"')
  expect(build({ vault, out, now: later() }).written).toBe(0)
  put(`${TW}2026-12-22 台股收盤觀察.md`)
  build({ vault, out, now: later() })
  expect(html('r/tw/2026-12-21/index.html')).toContain('href="../2026-12-22/"')
})
it('剛寫入的檔先等', () => {
  expect(build({ vault, out }).skipped).toMatch(/可能還在寫入/)
  expect(existsSync(out)).toBe(false)
})
it('vault 讀不到或大量消失時不刪已發布頁面', () => {
  for (let i = 10; i < 20; i++) put(`${TW}2026-11-${i} 台股收盤觀察.md`)
  build({ vault, out, now: later() })
  for (let i = 10; i < 20; i++) rmSync(join(vault, `${TW}2026-11-${i} 台股收盤觀察.md`))
  expect(() => build({ vault, out, now: later() })).toThrow(/先不刪除/)
  rmSync(join(vault, '02-系統'), { recursive: true })
  expect(() => build({ vault, out, now: later() })).toThrow(/讀不到機票日報/)
  expect(existsSync(join(out, 'r/tw/2026-11-10/index.html'))).toBe(true)
})
it('首頁重點', () => {
  expect(highlights('tw', '> [!tldr]\n> - **甲** +1%\n> - 乙\n\n> - 不算')).toEqual(['甲 +1%', '乙'])
  expect(highlights('flight', '## 🔥 今日撿便宜\n| A→B | [$9,000](u) | 1/1–1/2 |\n| A→C | [$800](u) | 1/3–1/4 |\n## 其他\n| X | $1 | 1/1–1/2 |'))
    .toEqual(['A→C $800（1/3–1/4）', 'A→B $9,000（1/1–1/2）'])
})
it('指數只取收盤表與指數收盤行，欄位照欄名找', () => {
  expect(quotes('tw', '| 指數 | 收盤 | 漲跌 | 漲跌% | 開盤 |\n|---|---|---|---|---|\n| 加權指數 | 49313.44 | -492.93 | -0.99% | 1 |\n| 櫃買指數 | 300.1 | +1 | +0.33 | 2 |'))
    .toEqual([{ name: '加權', value: '49313.44', pct: '−0.99%' }, { name: '櫃買', value: '300.1', pct: '+0.33%' }])
  expect(quotes('us', '> 指數收盤（驗證）：S&P 500 7,349.16（+0.66%）｜Dow 49,799.83（−0.45%，連 2 黑）\n**一句話**：Nasdaq +9.9%、SMH +8%\n**類股 ETF（方向）**：SOXX −0.82%｜SMH −0.99%'))
    .toEqual([{ name: 'S&P', pct: '+0.66%' }, { name: 'Dow', pct: '−0.45%' }, { name: 'SMH', pct: '−0.99%' }, { name: 'SOXX', pct: '−0.82%' }])
  expect(quotes('us', '一句話：S&P +1%')).toEqual([])
})
