import MarkdownIt from 'markdown-it'
import { columnKind, compare, direction, isChange, isCodeHeader, isNameHeader, parse } from './client/values.js'
import { plan, quadrantRule } from './columns.js'
import { isCrosswalk, crosswalk } from './crosswalk.js'
import { tintMarks } from './dots.js'
import { chips, etfGrid, supplier, supplierSummary } from './lines.js'
import { rowVisual, tableChart } from './visuals.js'
import { foldNotes } from './notes.js'

// html:false → 報告裡的 <ticker>、<NA> 會照字面顯示，也不會執行任何內嵌 HTML
const md = new MarkdownIt({ html: false, breaks: true, linkify: false }).disable('image')

const LABEL = {
  tldr: '摘要', summary: '摘要', abstract: '摘要', note: '備註', info: '資訊',
  warning: '注意', caution: '注意', danger: '警示', question: '疑問', tip: '提示',
}
// 每天都一樣長的口徑說明預設收合，讓摘要出現在第一個畫面
const FOLDED = /^資料新鮮度/
const esc = md.utils.escapeHtml

md.inline.ruler.before('autolink', 'br', (state, silent) => {
  const m = /^<br\s*\/?>/i.exec(state.src.slice(state.pos, state.pos + 8))
  if (!m) return false
  if (!silent) state.push('hardbreak', 'br', 0)
  state.pos += m[0].length
  return true
})

// CommonMark 規則下「**重點。**接著寫」不算粗體（標點與中文字之間沒有空白）。
// 中文報告大量這樣寫，所以緊鄰中日文字時放寬 * 的開合判定。
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uff10-\uff5a]/
const scanDelims = md.inline.State.prototype.scanDelims
md.inline.State = class extends md.inline.State {
  scanDelims(start, canSplitWord) {
    const r = scanDelims.call(this, start, canSplitWord)
    if (this.src[start] !== '*') return r
    const prev = this.src[start - 1] || ' '
    const next = this.src[start + r.length] || ' '
    const near = (c) => CJK.test(c) || /[\u3000-\u303f\uff00-\uffef]/.test(c)
    if ((near(prev) || CJK.test(next)) && !/\s/.test(prev)) r.can_close = true
    if ((near(next) || CJK.test(prev)) && !/\s/.test(next)) r.can_open = true
    return r
  }
}

function matchingClose(tokens, open) {
  let i = open + 1
  while (tokens[i].type !== 'blockquote_close' || tokens[i].level !== tokens[open].level) i++
  return i
}

md.core.ruler.after('block', 'callout', ({ tokens }) => {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'blockquote_open' || tokens[i + 1]?.type !== 'paragraph_open') continue
    const inline = tokens[i + 2]
    const m = /^\[!([\w-]+)\]([+-]?)[ \t]*([^\n]*)(?:\n([\s\S]*))?$/.exec(inline.content)
    if (!m) continue
    const meta = { type: m[1].toLowerCase(), fold: m[2], title: m[3].trim() }
    if (FOLDED.test(meta.title)) meta.fold ||= '-'
    tokens[i].meta = meta
    tokens[matchingClose(tokens, i)].meta = meta
    if (m[4]?.trim()) inline.content = m[4]
    else tokens.splice(i + 1, 3)
  }
})

md.core.ruler.after('callout', 'notes', (state) => { state.tokens = foldNotes(state.tokens) })

// ── 表格：欄位取捨、型別、紅綠都在這裡算好，瀏覽器只負責排序與點開 ──
const raw = (content, type = 'html_inline') => Object.assign(new md.core.State.prototype.Token(type, '', 0), { content })
const cellText = (inline) => inline.children.map((t) => (/break$/.test(t.type) ? ' ' : t.content)).join('').trim()
const TONE = { 1: 'up', [-1]: 'down' }
const SIGNED_PCT = /(?<![\w.~～–-])[+\-−]\d[\d,]*(?:\.\d+)?%/g

// 文字欄裡夾帶的漲跌幅（例：「假跌停 −9.34%」）只替數字那段上色
const tint = (children) => children.map((t) => (t.type !== 'text' ? t : raw(
  esc(t.content).replace(SIGNED_PCT, (m) => (parseFloat(m.slice(1)) ? `<span class="${m[0] === '+' ? 'up' : 'down'}">${m}</span>` : m)),
)))
// 漲跌欄的格子不一定是單純一個數字（「−5.22→+6.40」「+1.35*」），逐個數字上色
const SIGNED = /(?<![\w.~～–-])[+\-−]\d[\d,]*(?:\.\d+)?%?/g
const tintEach = (children) => children.map((t) => (t.type !== 'text' ? t : raw(
  esc(t.content).replace(SIGNED, (m) => (parseFloat(m.slice(1).replace(/,/g, '')) ? `<span class="${m[0] === '+' ? 'up' : 'down'}">${m}</span>` : m)),
)))
const mixed = (text) => /(?<![\w.~～–-])\+\d/.test(text) && /(?<![\w.~～–-])[\-−]\d/.test(text)
// 表頭只在括號前、斜線與箭頭後換行，不會把「漲跌%」拆開
const softHead = (children) => children.map((t) => (t.type !== 'text' ? t : raw(
  esc(t.content).replace(/(?=[（(])|(?<=[/→])/g, '<wbr>'),
)))

function readTable(tokens, start) {
  const rows = []
  let i = start + 1
  for (; tokens[i].type !== 'table_close'; i++) {
    if (tokens[i].type === 'tr_open') rows.push({ cells: [] })
    if (tokens[i].type === 'tr_close') rows.at(-1).close = tokens[i]
    if (/^t[hd]_open$/.test(tokens[i].type)) rows.at(-1).cells.push({ open: tokens[i], inline: tokens[i + 1], close: tokens[i + 2] })
  }
  return { head: rows[0], body: rows.slice(1), end: i }
}

// 表格所屬標題與該段第一個備註的文字
function sectionOf(tokens, at) {
  let i = at
  while (i > 0 && tokens[i].type !== 'heading_open') i--
  let note = ''
  for (let j = at; j < tokens.length && tokens[j].type !== 'heading_open' && !note; j++) {
    if (tokens[j].type !== 'blockquote_open') continue
    for (const close = matchingClose(tokens, j); j < close; j++) if (tokens[j].type === 'inline') note += `${tokens[j].content}\n`
  }
  return { heading: tokens[i + 1]?.content || '', note }
}

// 依某一欄由大到小重排資料列；同值維持原順序
function sortRows(tokens, start, col, value) {
  const { body } = readTable(tokens, start)
  if (body.length < 2) return
  const blocks = body.map((row) => {
    const from = tokens.indexOf(row.cells[0].open) - 1
    return { from, tokens: tokens.slice(from, tokens.indexOf(row.close) + 1), value: value(cellText(row.cells[col].inline)) }
  })
  const sorted = [...blocks].sort((a, b) => compare(a.value, b.value, -1)).flatMap((b) => b.tokens)
  tokens.splice(blocks[0].from, sorted.length, ...sorted)
}

function layoutTable(tokens, start, { category, date, used }) {
  const headers = readTable(tokens, start).head.cells.map((c) => cellText(c.inline))
  const { heading, note } = sectionOf(tokens, start)
  const quadrant = quadrantRule(heading, note, headers, used)
  if (quadrant) sortRows(tokens, start, quadrant.sort, (t) => parse(t, date, headers[quadrant.sort]))
  const { head, body, end } = readTable(tokens, start)
  const texts = headers.map((_, c) => body.map((r) => cellText(r.cells[c].inline)))
  if (isCrosswalk(headers) && body.length) {
    const rows = body.map((r) => r.cells.map((c) => cellText(c.inline)))
    tokens.splice(start, end - start + 1, raw(crosswalk(headers, rows, (t) => tint([{ type: 'text', content: t }])[0].content), 'html_block'))
    return
  }
  const parsed = headers.map((h, c) => texts[c].map((t) => parse(t, date, h)))
  const kinds = headers.map((h, c) => columnKind(h, parsed[c]))
  const visual = rowVisual(headers, texts)
  const { id, sub, tail, bars, cols, hidden } = plan(headers, texts, kinds, visual?.rule || quadrant, visual?.reserve)
  // 倍數滿格至少代表 1 倍，量縮的表才看得出離常態多遠；金額類的幾欄共用同一把尺
  const size = (c, r) => (parsed[c][r].kind === 'num' ? Math.abs(parsed[c][r].value) : 0)
  const full = Math.max(bars.some((c) => /量比|相對市場/.test(headers[c])) ? 1 : 0, ...bars.flatMap((c) => body.map((_, r) => size(c, r))))

  const cls = cols.map((col, c) => [
    kinds[c] === 'num' ? 'num' : col.long ? 'long' : 'txt', col.wrap && 'wrap', col.level !== 's' && col.level, c === id && 'id',
  ].filter(Boolean).join(' '))
  head.cells.forEach(({ open, inline }, c) => {
    open.attrs = [['class', cls[c]], ['aria-sort', c === quadrant?.sort ? 'descending' : 'none']]
    inline.children = [raw('<button type="button">'), ...softHead(inline.children), raw('</button>')]
  })
  body.forEach((row, r) => row.cells.forEach(({ open, inline }, c) => {
    const cell = parsed[c][r]
    const change = category !== 'flight' && isChange(headers[c])
    const each = change && (mixed(texts[c][r]) || (cell.kind === 'text' || !direction(cell, headers[c])))
    const tone = category === 'flight' || each ? '' : TONE[direction(cell, headers[c])]
    open.attrs = [['class', tone ? `${cls[c]} ${tone}` : cls[c]]]
    if (each) inline.children = tintEach(inline.children)
    else if (category !== 'flight' && !tone && cell.kind === 'text' && !/量對帳/.test(texts[c][r])) inline.children = tint(inline.children)
  }))

  // 只有一兩列又放不下的統計表（例：漲跌分布）在手機上直接轉成直式，不必點開
  const stock = isCodeHeader(headers[0]) || isNameHeader(headers[0])
  const flip = !visual && hidden.s && body.length > 0 && body.length <= 2 && !stock && !cols.some((c) => c.long)
  const extra = []
  if (flip) {
    // 漲跌分布：直式再加長條就是直方圖
    const spread = /^分布/.test(headers[0]) ? body.map((_, r) => Math.max(...headers.map((_, c) => (c ? size(c, r) : 0)))) : []
    const cell = (c, r) => {
      const html = md.renderer.render(body[r].cells[c].inline.children, md.options, {})
      return c && spread[r] && parsed[c][r].kind === 'num' ? `<span class="bar${/\+/.test(headers[c]) ? ' up' : /[−-]\d/.test(headers[c]) ? ' down' : ''}" style="--w:${Math.round((size(c, r) / spread[r]) * 100)}%">${html}</span>` : html
    }
    const line = (c) => `<tr><th>${esc(headers[c])}</th>${body.map((r, i) =>
      `<td class="${r.cells[c].open.attrGet('class').replace(/\b(?:wrap|[mlx]|id)\b/g, '').trim()}">${cell(c, i)}</td>`).join('')}</tr>`
    extra.push(raw(`<table class="flip"><tbody>${headers.map((_, c) => line(c)).join('')}</tbody></table>`, 'html_block'))
  }

  body.forEach((row, r) => row.cells.forEach(({ inline }, c) => {
    if (cols[c].long && hidden.s) inline.children = [raw('<div class="cl">'), ...inline.children, raw('</div>')]
    if (full && bars.includes(c) && parsed[c][r].kind === 'num') {
      inline.children = [raw(`<span class="bar" style="--w:${Math.round((size(c, r) / full) * 100)}%">`), ...inline.children, raw('</span>')]
    }
    if (c === id && sub >= 0 && texts[sub][r]) {
      const unit = tail < 0 ? '' : /[(（](.+)[)）]/.exec(headers[tail])?.[1] || ''
      const name = tail < 0 || /^族群/.test(headers[tail]) ? '' : `${headers[tail].replace(/[(（].*/, '')} `
      const more = tail < 0 || parsed[tail][r].kind === 'empty' ? '' : `<i> · ${esc(name + texts[tail][r])}${esc(unit)}</i>`
      inline.children.push(raw(`<small>${esc(texts[sub][r])}${more}</small>`))
    }
  }))
  if (hidden.s) {
    head.close.meta = '<th class="go"></th>'
    body.forEach((row, r) => { row.close.meta = `<td class="go"><button type="button" aria-label="${esc(texts[id][r])} 完整資料"></button></td>` })
  }
  if (visual) {
    head.cells[id].close.meta = `<th class="vz">${visual.head}</th>`
    body.forEach((row, r) => {
      const big = visual.big(r)
      row.cells[id].close.meta = `<td class="vz">${visual.cell(r)}${big ? `<template>${big}</template>` : ''}</td>`
    })
  }
  const flags = ['s', 'm', 'l'].filter((t) => hidden[t]).map((t) => `h${t}`)
  tokens[start].meta = ['tw', ...(flip ? ['flips'] : []), ...flags].join(' ')
  tokens.splice(end, 1, tokens[end], ...extra, raw('</div>', 'html_block'))

  const chart = body.length > 3 && tableChart(headers, texts)
  if (!chart) return
  if (chart.fold) tokens.splice(end + extra.length + 2, 0, raw('</details>', 'html_block'))
  const code = /(?:^|\D)(\d{4,6}[A-Z]?)(?:\D|$)/.exec(heading)?.[1]
  const figure = code ? chart.html.replace('<div', `<div data-code="${code}"`) : chart.html
  tokens.splice(start, 0, raw(figure + (chart.fold ? `<details class="fold"><summary><b>逐時數字</b> ${body.length} 列</summary>` : ''), 'html_block'))
}

// 標題只在詞與詞之間換行，不把「晶圓代工」切成兩半；標點跟著前一個詞、開引號跟著後一個詞
const words = new Intl.Segmenter('zh-Hant', { granularity: 'word' })
export function phrase(text) {
  const out = []
  for (const { segment } of words.segment(text)) {
    const last = out.at(-1)
    if (last !== undefined && (/^[^\p{L}\p{N}「『《（【“(]/u.test(segment) || /[「『《（【“(]$/.test(last))) out[out.length - 1] += segment
    else out.push(segment)
  }
  return out.map(esc).join('<wbr>')
}

// 文章公版：內文多出來的大標降一級；整段都是引言時標記，但逐字稿型（引言太多）不標，免得整頁都是線
md.core.ruler.push('article', ({ tokens, env }) => {
  if (!env.article) return
  for (const t of tokens) if (/^heading_/.test(t.type) && t.tag === 'h1') t.tag = 'h2'
  tokens.forEach((t, i) => {
    if (t.type !== 'heading_open') return
    for (const c of tokens[i + 1].children) if (c.type === 'text') { c.type = 'html_inline'; c.content = phrase(c.content) }
  })
  const paras = tokens.filter((t) => t.type === 'paragraph_open' && !t.level)
  const quotes = paras.filter((p) => /^\**[「『][^」』]*[」』][。]?\**$/.test(tokens[tokens.indexOf(p) + 1].content))
  if (quotes.length <= paras.length / 4) quotes.forEach((p) => p.attrJoin('class', 'q'))
})

md.core.ruler.after('inline', 'parens', ({ tokens }) => {
  for (const t of tokens) {
    if (t.type === 'inline' && t.meta?.paren) t.children.push(raw(`<details class="pn"><summary>註</summary>${esc(t.meta.paren)}</details>`))
  }
})
md.core.ruler.after('parens', 'lines', ({ tokens }) => {
  tokens.forEach((t, i) => {
    if (t.type !== 'inline') return
    const grid = /類股 ETF/.test(t.content) && etfGrid(t.content)
    if (grid) t.children = [raw(`<strong>${esc(grid.title)}</strong>${grid.html}`)]
    // hidden = 緊密條列，外層沒有 <p>，才能放 <details>
    const s = tokens[i - 1]?.hidden && tokens[i - 2]?.type === 'list_item_open' && supplier(t.content)
    if (!s) return
    tokens[i - 2].attrSet('class', 'sc')
    t.children = [raw(`<details>${supplierSummary(s)}`), ...tint(t.children), raw('</details>')]
  })
  // 籌碼細項：一檔一行，點開看原文
  for (let i = tokens.length - 4; i >= 0; i--) {
    if (tokens[i].type !== 'heading_open' || tokens[i].level || tokens[i + 3].type !== 'bullet_list_open') continue
    const brief = chips(tokens.slice(i + 4).find((t) => t.type === 'inline')?.content || '')
    if (!brief) continue
    let end = i + 3
    while (tokens[end].type !== 'bullet_list_close' || tokens[end].level !== 0) end++
    tokens.splice(end + 1, 0, raw('</details>', 'html_block'))
    tokens.splice(i + 3, 0, raw(`${brief}</summary>`, 'html_block'))
    tokens.splice(i, 0, raw('<details class="cr"><summary>', 'html_block'))
  }
})
md.core.ruler.after('lines', 'tables', ({ tokens, env }) => {
  for (let i = 0; i < tokens.length; i++) if (tokens[i].type === 'table_open' && !tokens[i].meta) layoutTable(tokens, i, env)
})

const R = md.renderer.rules
R.blockquote_open = (t, i) => {
  const c = t[i].meta
  if (!c) return '<blockquote>'
  const cls = `callout c-${LABEL[c.type] ? c.type : 'note'}`
  const head = `<span class="callout-label">${LABEL[c.type] || esc(c.type)}</span>` +
    (c.title ? ` <span>${md.renderInline(c.title)}</span>` : '')
  return c.fold
    ? `<details class="${cls}"${c.fold === '+' ? ' open' : ''}><summary class="callout-title">${head}</summary>`
    : `<div class="${cls}"><div class="callout-title">${head}</div>`
}
R.blockquote_close = (t, i) => (t[i].meta ? (t[i].meta.fold ? '</details>' : '</div>') : '</blockquote>')
R.table_open = (t, i) => `<div class="${t[i].meta}"><table class="tb">`
R.td_close = (t, i) => `</td>${t[i].meta || ''}`
R.th_close = (t, i) => `</th>${t[i].meta || ''}`
R.image = (t, i) => {
  const src = t[i].attrGet('src') || ''
  return /^https:/.test(src) ? `<img src="${esc(src)}" alt="${esc(t[i].content)}" loading="lazy">` : esc(t[i].content)
}
R.table_close = () => '</table>'
R.tr_close = (t, i) => `${t[i].meta || ''}</tr>\n`
R.link_open = (t, i, opts, env, self) => {
  if (/^https?:/i.test(t[i].attrGet('href') || '')) {
    t[i].attrSet('target', '_blank')
    t[i].attrSet('rel', 'noopener noreferrer')
  }
  return self.renderToken(t, i, opts)
}

// category、date 用來判斷紅綠與跨年日期
export function render(source, { category = '', date = '', article = false } = {}) {
  // 文章的檔頭在 parseNote 已經拿掉，開頭的 --- 是內文的分隔線
  const text = (article ? source : source.replace(/^---\n[\s\S]*?\n---\n/, ''))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!?\[\[([^\]|\n]+)(?:\\?\|([^\]\n]+))?\]\]/g, (_, page, alias) => alias || page)
  md[article ? 'enable' : 'disable']('image')
  const tokens = md.parse(text, { category, date, article, used: new Set() })
  const toc = []
  tokens.forEach((t, i) => {
    if (t.type !== 'heading_open') return
    const raw = tokens[i + 1].content
    const part = /─{2,}/.test(raw)
    const id = `s${toc.length + 1}`
    t.attrSet('id', id)
    if (part) {
      t.attrSet('class', 'part')
      tokens[i + 1].children.forEach((c) => { c.content = c.content.replace(/─+/g, '').trim() })
    }
    toc.push({ id, part, level: +t.tag[1], text: raw.replace(/─+|[*`]/g, '').trim() })
  })
  const html = md.renderer.render(tokens, md.options, {})
  return { html: category === 'flight' ? html : tintMarks(html), toc }
}
