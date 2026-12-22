// 哪些表要配圖。每個函式認表頭，認不出來或資料不足就回傳 null，表格照原樣顯示。
import MarkdownIt from 'markdown-it'
import { clean } from './client/values.js'
import { CLOCK_AT, lineChart, numbers, sparkline } from './charts.js'

const { escapeHtml: esc } = new MarkdownIt().utils
const CLOCK = /^(?:開盤?|open|收盤|\d{1,2}:\d{2})$/i
const RANK = /^(?:名次|排名|rank)$/i
const pct = (n) => `${Math.round(n * 10) / 10}%`

// ── 列內圖：回傳 { head, cell(r), big(r), rule, reserve } ──
//   cell 是表格裡的小圖，big 是點開後浮動視窗上方的大圖

// 盤中排名路徑：一欄一個時點
function rankPath(names, column) {
  const cols = names.map((n, c) => (CLOCK.test(n) ? c : -1)).filter((c) => c >= 0)
  if (cols.filter((c) => /\d/.test(names[c])).length < 5) return null
  const labels = cols.map((c) => names[c])
  const row = (r) => cols.map((c) => column[c][r])
  return {
    head: '名次走勢 → 收盤', reserve: 126, rule: { hide: CLOCK, lead: [/^收盤.*%/, /^成交/] },
    cell: (r) => (numbers(row(r)).filter((v) => v !== null).length > 3 ? `<span class="sr">${sparkline(numbers(row(r)), labels, { invert: true })}<b>${esc(row(r).findLast((t) => /\d/.test(t)))}</b></span>` : ''),
    big: (r) => lineChart({ title: '成交額名次（越上面越前面）', labels, texts: row(r), invert: true }),
  }
}

// 量能時段：四段占比
function volumeSplit(names, column) {
  const cols = [/^早盤%/, /^中盤%/, /^尾盤%/, /^收盤競價%/].map((re) => names.findIndex((n) => re.test(n)))
  if (cols.includes(-1)) return null
  const label = ['早盤', '中盤', '尾盤', '競價']
  const parts = (r) => numbers(cols.map((c) => column[c][r]))
  const ok = (p) => !p.includes(null) && Math.abs(p.reduce((a, b) => a + b, 0) - 100) <= 5
  if (!column[0].some((_, r) => ok(parts(r)))) return null
  const bar = (r) => (ok(parts(r)) ? `<span class="st">${parts(r).map((v, i) => `<i class="s${i}" style="flex-grow:${v}"></i>`).join('')}</span>` : '')
  const key = label.map((l, i) => `<i class="s${i}"></i>${l}`).join(' ')
  return {
    head: `<span class="key">${key}</span>`, reserve: 150, cell: bar, big: (r) => (bar(r) ? `<div class="big">${bar(r)}<span class="key">${key}</span></div>` : ''),
    rule: { hide: /^(?:早盤|中盤|尾盤|收盤競價)%/, lead: [/^收盤%/], tail: [/^模式/], sub: /代碼/ },
  }
}

// 排名波動度：報告只有最佳與最差名次，沒有逐時序列，所以畫區間、不連成走勢
function rankRange(names, column) {
  const at = (re) => names.findIndex((n) => re.test(n))
  const [lo, hi, both] = [at(/^最佳/), at(/^最差/), at(/^名次區間/)]
  if (at(/標準差/) < 0 || (both < 0 && (lo < 0 || hi < 0))) return null
  const ends = (r) => (both < 0 ? numbers([column[lo][r], column[hi][r]]) : (column[both][r].match(/\d+/g) || []).slice(0, 2).map(Number))
  const rows = column[0].map((_, r) => ends(r))
  const ok = (e) => e.length === 2 && !e.includes(null)
  const max = Math.max(0, ...rows.filter(ok).flat())
  if (!max) return null
  const bar = (r) => {
    if (!ok(rows[r])) return ''
    const [a, b] = [Math.min(...rows[r]), Math.max(...rows[r])]
    return `<span class="rg"><b>${a}</b><b>${b}</b><i style="left:${pct((a / max) * 100)};right:${pct(100 - (b / max) * 100)}"></i></span>`
  }
  return { head: '名次區間 最佳–最差', reserve: 122, cell: bar, big: () => '', rule: { hide: /^(?:最佳|最差|名次區間)/, lead: [/標準差/, /^收盤/] } }
}

// 尾盤異動：兩個名次併成一格
function rankMove(names, column) {
  const cols = [/^12:00 ?名次/, /^13:30 ?名次/].map((re) => names.findIndex((n) => re.test(n)))
  if (cols.includes(-1)) return null
  return {
    head: '名次 12:00→13:30', reserve: 92, big: () => '', cell: (r) => `${esc(column[cols[0]][r])}→${esc(column[cols[1]][r])}`,
    rule: { hide: /^(?:12:00|13:30) ?名次/, lead: [/^(?:Δ|名次變化|名次Δ)/, /^(?:13:30|收盤).*%/], tail: [/^成交/] },
  }
}

export function rowVisual(headers, columns) {
  const names = headers.map(clean)
  if (!columns[0]?.length) return null
  return rankPath(names, columns) || volumeSplit(names, columns) || rankRange(names, columns) || rankMove(names, columns)
}

// ── 整張表的圖：每列是一個時點 ──
// 回傳 { html, fold }：fold 表示圖已說明重點，原表收合
export function tableChart(headers, columns) {
  const names = headers.map(clean)
  const time = [0, 1].find((c) => columns[c]?.filter((t) => CLOCK_AT.test(clean(t))).length >= 4)
  if (time === undefined) return null
  // 官方收盤列與盤中快照口徑不同，不連進同一條線
  const keep = columns[0].map((_, r) => r).filter((r) => CLOCK_AT.test(clean(columns[time][r])) && !/官方/.test(columns.slice(0, 2).map((c) => c[r]).join()))
  const labels = keep.map((r) => columns[time][r])
  const draw = (re, title, options) => {
    const c = names.findIndex((n) => re.test(n))
    return c < 0 ? '' : lineChart({ title, labels, texts: keep.map((r) => columns[c][r]), ...options })
  }
  const wrap = (html, fold) => (html ? { html: `<div class="chs">${html}</div>`, fold } : null)
  if (names.some((n) => RANK.test(n))) {
    return wrap(draw(/^漲跌(?:幅|%)?/, '漲跌%', { base: 0, unit: '%' }) + draw(RANK, '成交額名次（越上面越前面）', { invert: true, height: 104 }), true)
  }
  if (names.some((n) => /^上漲[%比率]/.test(n))) {
    return wrap(draw(/^上漲[%比率]/, '上漲家數占比', { base: 50, unit: '%' })
      + (names.some((n) => /關鍵事件/.test(n)) ? '' : draw(/^均漲跌/, '平均漲跌%', { base: 0, unit: '%', height: 110 })), false)
  }
  return names.some((n) => /^TOP10/i.test(n)) ? wrap(draw(/^TOP10/i, '成交前 10 大占比', { unit: '%', height: 110 }), false) : null
}
