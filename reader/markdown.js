import MarkdownIt from 'markdown-it'
import { columnKind, direction, isCodeHeader, isNameHeader, parse } from './client/values.js'
import { plan } from './columns.js'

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

// 「計數…見 facts.json」這類口徑說明預設收合，摘要列保留紅黑家數
md.core.ruler.after('callout', 'fold', ({ tokens }) => {
  for (let i = 0; i + 2 < tokens.length; i++) {
    if (tokens[i].type !== 'paragraph_open' || tokens[i].level !== 0) continue
    const text = tokens[i + 1].content
    if (!/^[_*（(]*計數/.test(text) && !/facts\.json/.test(text)) continue
    const count = /收紅 ?\d+／收黑 ?\d+(?:／平盤 ?\d+)?/.exec(text)
    const plain = text.replace(/[*_`]/g, '')
    const brief = count ? count[0] : plain.slice(0, 28) + (plain.length > 28 ? '…' : '')
    tokens[i].meta = tokens[i + 2].meta = { brief, label: /^計數/.test(plain) ? '計數說明' : '說明' }
  }
})

// ── 表格：欄位取捨、型別、紅綠都在這裡算好，瀏覽器只負責排序與點開 ──
const raw = (content, type = 'html_inline') => Object.assign(new md.core.State.prototype.Token(type, '', 0), { content })
const cellText = (inline) => inline.children.map((t) => (/break$/.test(t.type) ? ' ' : t.content)).join('').trim()
const TONE = { 1: 'up', [-1]: 'down' }
const SIGNED_PCT = /(?<![\w.~～–-])[+\-−]\d[\d,]*(?:\.\d+)?%/g

// 文字欄裡夾帶的漲跌幅（例：「假跌停 −9.34%」）只替數字那段上色
const tint = (children) => children.map((t) => (t.type !== 'text' ? t : raw(
  esc(t.content).replace(SIGNED_PCT, (m) => (parseFloat(m.slice(1)) ? `<span class="${m[0] === '+' ? 'up' : 'down'}">${m}</span>` : m)),
)))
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
    if (/^t[hd]_open$/.test(tokens[i].type)) rows.at(-1).cells.push({ open: tokens[i], inline: tokens[i + 1] })
  }
  return { head: rows[0], body: rows.slice(1), end: i }
}

function layoutTable(tokens, start, { category, date }) {
  const { head, body, end } = readTable(tokens, start)
  const headers = head.cells.map((c) => cellText(c.inline))
  const texts = headers.map((_, c) => body.map((r) => cellText(r.cells[c].inline)))
  const parsed = headers.map((h, c) => texts[c].map((t) => parse(t, date, h)))
  const kinds = headers.map((h, c) => columnKind(h, parsed[c]))
  const { id, sub, cols, hidden } = plan(headers, texts, kinds)

  const cls = cols.map((col, c) => [
    kinds[c] === 'num' ? 'num' : col.long ? 'long' : 'txt', col.wrap && 'wrap', col.level !== 's' && col.level, c === id && 'id',
  ].filter(Boolean).join(' '))
  head.cells.forEach(({ open, inline }, c) => {
    open.attrs = [['class', cls[c]], ['aria-sort', 'none']]
    inline.children = [raw('<button type="button">'), ...softHead(inline.children), raw('</button>')]
  })
  body.forEach((row, r) => row.cells.forEach(({ open, inline }, c) => {
    const cell = parsed[c][r]
    const tone = category === 'flight' ? '' : TONE[direction(cell, headers[c])]
    open.attrs = [['class', tone ? `${cls[c]} ${tone}` : cls[c]]]
    if (category !== 'flight' && !tone && cell.kind === 'text' && !/量對帳/.test(texts[c][r])) inline.children = tint(inline.children)
  }))

  // 只有一兩列又放不下的統計表（例：漲跌分布）在手機上直接轉成直式，不必點開
  const stock = isCodeHeader(headers[0]) || isNameHeader(headers[0])
  const flip = hidden.s && body.length > 0 && body.length <= 2 && !stock && !cols.some((c) => c.long)
  const extra = []
  if (flip) {
    const line = (c) => `<tr><th>${esc(headers[c])}</th>${body.map((r) =>
      `<td class="${r.cells[c].open.attrGet('class').replace(/\b(?:wrap|[mlx]|id)\b/g, '').trim()}">${md.renderer.render(r.cells[c].inline.children, md.options, {})}</td>`).join('')}</tr>`
    extra.push(raw(`<table class="flip"><tbody>${headers.map((_, c) => line(c)).join('')}</tbody></table>`, 'html_block'))
  }

  body.forEach((row, r) => row.cells.forEach(({ inline }, c) => {
    if (cols[c].long && hidden.s) inline.children = [raw('<div class="cl">'), ...inline.children, raw('</div>')]
    if (c === id && sub >= 0 && texts[sub][r]) inline.children.push(raw(`<small>${esc(texts[sub][r])}</small>`))
  }))
  if (hidden.s) {
    head.close.meta = '<th class="go"></th>'
    body.forEach((row, r) => { row.close.meta = `<td class="go"><button type="button" aria-label="${esc(texts[id][r])} 完整資料"></button></td>` })
  }
  const flags = ['s', 'm', 'l'].filter((t) => hidden[t]).map((t) => `h${t}`)
  tokens[start].meta = ['tw', ...(flip ? ['flips'] : []), ...flags].join(' ')
  tokens.splice(end, 1, tokens[end], ...extra, raw('</div>', 'html_block'))
}

md.core.ruler.after('inline', 'tables', ({ tokens, env }) => {
  for (let i = 0; i < tokens.length; i++) if (tokens[i].type === 'table_open') layoutTable(tokens, i, env)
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
R.paragraph_open = (t, i, opts, env, self) => (t[i].meta
  ? `<details class="fold"><summary><b>${t[i].meta.label}</b> ${esc(t[i].meta.brief)}</summary><p>`
  : self.renderToken(t, i, opts))
R.paragraph_close = (t, i, opts, env, self) => (t[i].meta ? '</p></details>' : self.renderToken(t, i, opts))
R.table_open = (t, i) => `<div class="${t[i].meta}"><table class="tb">`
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
export function render(source, { category = '', date = '' } = {}) {
  const text = source
    .replace(/^---\n[\s\S]*?\n---\n/, '') // frontmatter
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!?\[\[([^\]|\n]+)(?:\\?\|([^\]\n]+))?\]\]/g, (_, page, alias) => alias || page)
  const tokens = md.parse(text, { category, date })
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
  return { html: md.renderer.render(tokens, md.options, {}), toc }
}
