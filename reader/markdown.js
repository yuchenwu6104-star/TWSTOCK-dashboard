import MarkdownIt from 'markdown-it'

// html:false → 報告裡的 <ticker>、<NA> 會照字面顯示，也不會執行任何內嵌 HTML
const md = new MarkdownIt({ html: false, breaks: true, linkify: false }).disable('image')

const LABEL = {
  tldr: '摘要', summary: '摘要', abstract: '摘要', note: '備註', info: '資訊',
  warning: '注意', caution: '注意', danger: '警示', question: '疑問', tip: '提示',
}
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
R.table_open = () => '<div class="tw"><div class="ts"><table>'
R.table_close = () => '</table></div></div>'
R.link_open = (t, i, opts, env, self) => {
  if (/^https?:/i.test(t[i].attrGet('href') || '')) {
    t[i].attrSet('target', '_blank')
    t[i].attrSet('rel', 'noopener noreferrer')
  }
  return self.renderToken(t, i, opts)
}

export function render(source) {
  const text = source
    .replace(/^---\n[\s\S]*?\n---\n/, '') // frontmatter
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!?\[\[([^\]|\n]+)(?:\\?\|([^\]\n]+))?\]\]/g, (_, page, alias) => alias || page)
  const tokens = md.parse(text, {})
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
