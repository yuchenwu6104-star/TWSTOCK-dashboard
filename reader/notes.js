// 表格前後的口徑說明預設收合，並移到表格後面，讓表格先被看到。
// 只收「怎麼算、怎麼篩」的段落；備註 callout 與分析文字不動。要增減就改 NOTE。
import MarkdownIt from 'markdown-it'

const { escapeHtml: esc } = new MarkdownIt().utils
const NOTE = new RegExp(`^(?:${[
  '計數', '註[：:]', '量比欄', '量比有值', '篩選', '門檻', '母體', '依據[：:]', '依量比', '資料來源', '資料日分', '來源[：:]', '判定依據', '口徑', '收盤口徑', '窗口[：:]',
  '共 [\\d,]+ 檔符合', '另有 [\\d,]+ 檔(?:符合|無市值)', '成交 ?[>≥]', '成交\\(億\\)、', '市值 ?[>≥]', 'YTD ?[>％%]', '官方日線成交', '官方買賣金額',
  '處置股 \\d+ 檔未列入', '漲跌停三態', '外資持股% 為', '佔全市場減少%', '各族群的「最大轉折', '去噪', '流入／流出依', '選入理由',
  '讀 \\d{4}-', '對照 \\d{4}-', '前一交易日（', '全表為', '收盤輪', '七桶', '＊官方收盤', '成交量＝', '開盤%／區間＝', '成交額對帳', '族群分析覆蓋', '必查 gate',
].join('|')})`)

const plain = (text) => text.replace(/[*_`]/g, '').trim()
const isNote = (text) => {
  const p = plain(text)
  return NOTE.test(p) || /facts\.json/.test(p) || /^（(?!另)[\s\S]*）$/.test(p) || (/^_[^_][\s\S]*_$/.test(text.trim()) && p.length > 30)
}

const html = (Token, content) => Object.assign(new Token('html_block', '', 0), { content })

// 頂層 token 切成區塊
function blocksOf(tokens) {
  const blocks = []
  for (let i = 0; i < tokens.length; i++) {
    const start = i
    if (tokens[i].nesting === 1) while (tokens[i].nesting !== -1 || tokens[i].level !== tokens[start].level) i++
    blocks.push({ type: tokens[start].type, tokens: tokens.slice(start, i + 1), text: tokens[start].type === 'paragraph_open' ? tokens[start + 1].content : '' })
  }
  return blocks
}

function fold(notes) {
  const Token = notes[0].tokens[0].constructor
  const counted = notes.map((n) => /收紅 ?\d+／收黑 ?\d+(?:／平盤 ?\d+)?/.exec(n.text)).find(Boolean)
  const label = notes.every((n) => /^計數/.test(plain(n.text))) ? '計數說明' : '說明'
  return { type: 'fold', tokens: [
    html(Token, `<details class="fold"><summary><b>${label}</b>${counted ? ` ${esc(counted[0])}` : ''}</summary>`),
    ...notes.flatMap((n) => n.tokens), html(Token, '</details>\n'),
  ] }
}

// 「**小標**（一長串口徑）」→ 小標留著，括號收起來
function splitTitle(block) {
  const m = /^(\*\*[^*]+\*\*)\s*(（[\s\S]{20,}）)$/.exec(block.text.trim())
  if (!m) return [block]
  const [open, inline, close] = block.tokens
  const copy = Object.assign(new inline.constructor('inline', '', 0), inline, { content: m[2], children: [] })
  inline.content = m[1]
  return [{ ...block, text: m[1] }, { type: 'paragraph_open', text: m[2], tokens: [open, copy, close] }]
}

function foldSection(blocks) {
  const out = []
  let held = [] // 等下一張表的說明
  let after = null // 緊接在表格後面的說明
  const flush = () => { if (after?.length) out.push(fold(after)); after = null }
  blocks.forEach((b, i) => {
    if (b.type === 'paragraph_open' && isNote(b.text)) {
      if (after) after.push(b)
      else if (blocks.slice(i).some((x) => x.type === 'table_open')) held.push(b)
      else held.length ? held.push(b) : out.push(fold([b]))
      return
    }
    flush()
    out.push(b)
    if (b.type === 'table_open') { after = held; held = [] }
  })
  flush()
  return out
}

// 美股開頭的長引用：第一行（指數收盤）留著，資料來源與口徑收起來
function foldLead(blocks) {
  const { tokens } = blocks[1]
  const inline = tokens[2]
  const length = tokens.reduce((n, t) => n + (t.type === 'inline' ? t.content.length : 0), 0)
  const cut = inline?.content.indexOf('\n') ?? -1
  if (length < 200 || tokens[1].type !== 'paragraph_open' || cut < 0) return blocks
  const Token = inline.constructor
  const first = [tokens[1], Object.assign(new Token('inline', '', 0), inline, { content: inline.content.slice(0, cut), children: [] }), tokens[3]]
  inline.content = inline.content.slice(cut + 1)
  const rest = { type: 'fold', tokens: [html(Token, '<details class="fold"><summary><b>資料來源與口徑</b></summary>'), ...tokens, html(Token, '</details>\n')] }
  return [blocks[0], { type: 'lead', tokens: first }, rest, ...blocks.slice(2)]
}

// 報告開頭（第一個標題到分隔線或摘要之間）的快照筆數、資料日期，收進「資料新鮮度」
function foldIntro(blocks) {
  if (blocks[0]?.type === 'heading_open' && blocks[1]?.type === 'blockquote_open' && !blocks[1].tokens[0].meta) return foldLead(blocks)
  const end = blocks.findIndex((b, i) => i > 0 && (/^(?:hr|heading_open)$/.test(b.type) || b.tokens[0].meta?.type === 'tldr'))
  if (blocks[0]?.type !== 'heading_open' || end < 2) return blocks
  const intro = blocks.slice(1, end)
  const loose = intro.filter((b) => /^(?:paragraph|bullet_list)_open$/.test(b.type))
  if (!/快照|資料|口徑/.test(loose[0]?.text || '')) return blocks
  const fresh = intro.find((b) => /^資料新鮮度/.test(b.tokens[0].meta?.title || ''))
  const moved = loose.flatMap((b) => b.tokens)
  if (fresh) fresh.tokens.splice(1, 0, ...moved)
  const Token = blocks[0].tokens[0].constructor
  const own = fresh || { type: 'fold', tokens: [html(Token, '<details class="fold"><summary><b>資料狀態</b></summary>'), ...moved, html(Token, '</details>\n')] }
  return [blocks[0], ...intro.filter((b) => !loose.includes(b) && b !== fresh), own, ...blocks.slice(end)]
}

// 條列裡夾帶的長串口徑括號改成可點開的「註」
function foldParens(tokens) {
  tokens.forEach((t, i) => {
    if (t.type !== 'inline' || !tokens[i - 1]?.hidden) return // hidden = 緊密條列，外層沒有 <p>
    t.meta = { paren: /（[^（）]{20,}）$/.exec(t.content)?.[0] }
    if (!/口徑|不代表|基準/.test(t.meta.paren || '')) t.meta = null
    else t.content = t.content.slice(0, -t.meta.paren.length)
  })
}

export function foldNotes(tokens) {
  foldParens(tokens)
  const blocks = foldIntro(blocksOf(tokens)).flatMap((b) => (b.type === 'paragraph_open' ? splitTitle(b) : [b]))
  const sections = [[]]
  for (const b of blocks) {
    if (/^(?:heading_open|hr)$/.test(b.type)) sections.push([])
    sections.at(-1).push(b)
  }
  return sections.flatMap(foldSection).flatMap((b) => b.tokens)
}
