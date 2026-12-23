// 決定每張表在不同寬度下顯示哪些欄位。要調整呈現，改 RULES 或 SCORES 就好。
import { clean, isCodeHeader, isNameHeader } from './client/values.js'

// 特定表格的主角欄位。由上往下，第一條符合的生效。
//   has   表頭（以 | 串起來）符合就套用
//   lead  手機上優先顯示的欄位，依重要性排列；放不下時從後面捨去
//   id    每列的主體欄位，預設是第一欄
//   sub   手機上以小字放在主體下方的欄位
//   bars  要畫長條的欄位，依絕對值比長短
//   hide  手機上不顯示的欄位（已經畫成圖）
//   tail  放不進手機時，接在小字後面的欄位（取第一個放不下的）
export const RULES = [
  { has: /美股訊號/, lead: [/台股今日實際/] },
  { has: /時間\(ET\)/, id: /時間\(TW\)/ },
  { has: /關鍵事件/, sub: /^時間/, lead: [/^上漲/, /均漲跌/, /漲停|NVDA/, /中位數/] },
  { has: /早盤%/, lead: [/^收盤%|漲跌/, /早盤%/, /尾盤%/, /收盤競價/] },
  { has: /族群量比/, lead: [/漲跌%/, /相對市場/, /成交/] },
  { has: /有量\//, lead: [/漲跌%/, /Δ名次/, /成交/] },
  { has: /YTD%.*近/, lead: [/近5日/, /近20日/, /YTD/] },
  { has: /融資Δ/, lead: [/融資Δ/, /漲跌%/, /融資餘/] },
  { has: /外資約當金額.*投信約當金額/, lead: [/^外資約當/, /^投信約當/], bars: /約當金額/ },
  { has: /(?:外資|投信)約當金額/, lead: [/約當金額/, /漲跌%/], bars: /約當金額/ },
  { has: /融資增減約當/, lead: [/約當市值/, /融資Δ/, /融資餘/], bars: /約當市值/ },
  { has: /佔全市場減少%/, bars: /佔全市場減少%/ },
  { has: /外資.*投信|投信.*外資/, lead: [/^外資(?!持股)/, /^投信/, /漲跌%/] },
  { has: /名次標準差/, lead: [/標準差/, /最佳/, /最差/] },
  { has: /最大轉折/, lead: [/最大轉折/, /名次變化/, /改善/] },
  { has: /最高.*最低.*收盤/, lead: [/漲跌%/, /^收盤/, /成交/] },
  { has: /^(?:股票)?代碼\|名稱\|族群\|當沖%/, lead: [/當沖%/, /漲跌%/, /成交/] },
  { has: /52w ?[高低]\|(?:位置|占)/, lead: [/位置|占/, /%$/, /現價/] },
  { has: /vs大盤/, lead: [/漲跌%/, /vs大盤/, /vs族群/] },
  { has: /日累計/, lead: [/累計/, /連漲/] },
  { has: /追蹤理由/, lead: [/表現/, /收盤%/, /^量比/, /成交/] },
  { has: /影響簡述/, lead: [/數據/, /重要性/] },
  { has: /上季表現/, lead: [/^股票/, /盤前/] },
  { has: /關鍵數值/, lead: [/訊號/, /關鍵數值/] },
  { has: /當日反應/, lead: [/當日反應/] },
  { has: /盤[前後]價/, lead: [/盤[前後].*%/, /盤[前後]價/, /市值/] },
  { has: /^航線/, lead: [/票價|最低價|今日最低/, /日期/, /評估|趨勢/] },
]

// 沒有專屬規則的表：分數高的欄位先放（同分依原順序）
export const SCORES = [
  [100, /漲跌(?:幅|%)|收盤%|收盤漲跌|今日%|均漲跌|等權均|廣度|盤後%/],
  [90, /票價|最低價/],
  [80, /^(?:量比|名次標準差)/],
  [78, /中位數|上漲[比率%]/],
  [70, /成交/],
  [68, /相對市場|變動|累計/],
  [65, /名次|排名|rank/i],
  [60, /收盤|現價|開盤%|漲跌/],
  [50, /市值|檔數|當沖/],
  [10, /^\d{1,2}[:/]\d{2}|^時間/], // 逐時、逐日的欄位，同分時新的先放
]
const OTHER = 40

// 四象限的四張表欄位相同，成交額固定有自己的一欄。手機上主體小字各多帶一項：先看當天備註提到什麼，沒提到就用預設，四張不重複
const QUADRANTS = [['量增漲', /^Δ名次/], ['量增跌', /^開盤%/], ['量縮跌', /^族群$/], ['量縮漲', /^當沖%/]]
const ECHOES = [
  [/名次|Δ/, /^Δ名次/], [/開 ?[+−-]?\d|開盤|開[高低]/, /^開盤%/], [/族群/, /^族群$/], [/當沖/, /^當沖%/], [/振幅/, /^振幅/], [/市值/, /^市值/],
]

export const turnoverColumn = (headers) => headers.findIndex((h) => /^成交/.test(clean(h)))

// sort = 預設由大到小排序的欄位
// heading = 表格所屬標題，note = 該段備註，used = 這篇報告前面幾張已用掉的欄位
export function quadrantRule(heading, note, headers, used) {
  const quadrant = QUADRANTS.find(([name]) => heading.includes(name))
  if (!quadrant || !isCodeHeader(headers[0]) || turnoverColumn(headers) < 0) return undefined
  const free = (re) => !used.has(String(re)) && headers.some((h) => re.test(clean(h)))
  const echoed = ECHOES.filter(([said, col]) => said.test(note) && free(col)).map(([, col]) => col)
  const isDefault = (re) => String(re) === String(quadrant[1])
  const extra = echoed.find(isDefault) || echoed[0] || (free(quadrant[1]) ? quadrant[1] : ECHOES.map(([, col]) => col).find(free))
  if (extra) used.add(String(extra))
  return { lead: [/^量比/, /^收.*%/, /^成交/, extra].filter(Boolean), tail: [extra].filter(Boolean), sort: turnoverColumn(headers) }
}

// 倍數欄畫長條，一張表只畫一欄（優先畫手機上看得到的那欄）
const BAR = /^(?:量比|相對市場|族群量比)/

const MAX_VALUES = 3 // 手機每列除了主體以外最多幾個欄位
// 各級距可用寬度（px）：s 以 360px 寬手機為準，m、l 對應 reader.css 的 @container 門檻
const TIERS = { s: { width: 302, pad: 12 }, m: { width: 600, pad: 20 }, l: { width: 900, pad: 20 } }
const EM = 14
const ARROW_WIDTH = 22
const LONG = 14 // 超過這麼多全形字寬就當成長文字
const MIN_LONG = { s: 7, m: 13, l: 14 }

const em = (s) => [...s].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.58), 0)
const longestPart = (s, at) => Math.max(0, ...s.split(at).map(em))

// 欄寬估計：回傳 { long, wrap, width(tier) }
function measure(header, cells, kind) {
  const widest = Math.max(0, ...cells.map(em))
  const long = kind === 'text' && widest > LONG
  const wrap = !long && widest > 6.5
  const body = wrap ? Math.min(8, Math.max(...cells.map((c) => longestPart(c, /\s|(?=[（(])/)))) : widest
  const head = longestPart(header, /\s|(?=[（(])|(?<=[/→])/) * 0.92
  return { long, wrap, width: (tier) => Math.max(head, long ? MIN_LONG[tier] : body) * EM + TIERS[tier].pad }
}

// headers、columns[c] = 該欄每格文字、kinds[c] = values.js 的欄位型別
// special = 指定規則，優先於 RULES；reserve = 列內圖要佔的寬度
// 回傳 { id, sub, tail, bars, cols: [{ level: 's'|'m'|'l'|'x', long, wrap }], hidden: { s, m, l } }
// level 是「從哪個級距開始顯示」，x 只出現在點開的完整資料裡
export function plan(headers, columns, kinds, special, reserve = 0) {
  const names = headers.map(clean)
  const rule = special || RULES.find((r) => r.has.test(names.join('|'))) || {}
  const find = (re) => (re ? names.findIndex((n) => re.test(n)) : -1)
  const cols = headers.map((h, c) => ({ ...measure(names[c], columns[c], kinds[c]), level: 'x' }))

  let id = Math.max(find(rule.id), 0)
  let sub = find(rule.sub)
  if (/^#?$/.test(names[0]) && names.length > 1) id = 1
  // 「代碼＋名稱」以名稱為主體、代碼縮成小字；美股的 Ticker 本身就是主體
  if (isCodeHeader(names[0]) && !/^(?:ticker|#)$/i.test(names[0]) && isNameHeader(names[1] || '')) {
    id = 1
    sub = 0
  }

  // 對應 reader.css 主體欄的 min-width
  const idWidth = cols[id].width
  cols[id].width = (tier) => Math.max(idWidth(tier), 4.8 * EM)

  const all = names.map((_, c) => c)
  const score = (c) => (SCORES.find(([, re]) => re.test(names[c])) || [OTHER])[0]
  const rest = all.filter((c) => c !== id && c !== sub)
  const byScore = rest.filter((c) => !cols[c].long && !rule.hide?.test(names[c]))
    .sort((a, b) => score(b) - score(a) || (score(a) === 10 ? b - a : a - b))
  const lead = (rule.lead || []).map((re) => rest.find((c) => re.test(names[c]))).filter((c) => c !== undefined)

  // 手機上主體欄可以折成兩行，讓位給數字欄
  const width = (c, tier) => (c === id && tier === 's' ? Math.min(cols[c].width(tier), 4.8 * EM + TIERS.s.pad) : cols[c].width(tier))
  const need = (list, tier) => list.reduce((sum, c) => sum + width(c, tier), 0)
  const fits = (list, tier) => need(list, tier) + (list.length < all.length ? ARROW_WIDTH : 0) <= TIERS[tier].width - reserve

  let shown = [id]
  const allWidth = cols.reduce((sum, c) => sum + c.width('s'), 0)
  if (!rule.hide && allWidth <= TIERS.s.width && (all.length <= 3 || !cols.some((c) => c.long))) {
    shown = all
    sub = -1
  } else {
    for (const c of [...new Set([...lead, ...byScore])]) {
      if (shown.length <= MAX_VALUES && fits([...shown, c], 's')) shown.push(c)
    }
    // 全是長文字的表至少放一欄，否則只剩主體看不出內容
    if (shown.length === 1 && rest.length && !reserve) shown.push(lead[0] ?? rest[0])
  }
  for (const c of shown) cols[c].level = 's'

  const wide = [...new Set([...(sub < 0 ? [] : [sub]), ...lead, ...rest.filter((c) => cols[c].long), ...byScore, ...all])]
  for (const tier of ['m', 'l']) {
    for (const c of wide) {
      if (shown.includes(c) || !fits([...shown, c], tier)) continue
      shown = [...shown, c]
      cols[c].level = tier
    }
  }
  const numeric = columns[0].length > 2 ? rest.filter((c) => kinds[c] === 'num') : []
  const ratios = numeric.filter((c) => BAR.test(names[c]))
  const bars = rule.bars ? numeric.filter((c) => rule.bars.test(names[c])) : [ratios.find((c) => cols[c].level === 's') ?? ratios[0]].filter((c) => c >= 0)
  const tail = (rule.tail || []).map(find).find((c) => c >= 0 && cols[c].level !== 's') ?? -1
  const hiddenAt = (levels) => cols.some((c) => !levels.includes(c.level))
  return { id, sub, tail, bars, cols, hidden: { s: hiddenAt('s'), m: hiddenAt('sm'), l: hiddenAt('sml') } }
}
