// 美股對讀表 → 卡片：結論在最前面，台股個股一檔一行。只重新排版，原文一字不刪（只拿掉粗體與 ⚠️ 記號）。
import MarkdownIt from 'markdown-it'

const esc = new MarkdownIt().utils.escapeHtml

export const isCrosswalk = (headers) => /美股訊號/.test(headers[0]) && /對讀/.test(headers.at(-1)) && headers.some((h) => /實際/.test(h))

const AGAINST = /(?<!非)反向|未兌現|未跟|未補跌|獨弱|翻[黑紅]/
const WITH = /(?<!未)兌現|同向|(?<!無)一致/

export function tone(verdict) {
  if (/^(?:部分)?反向|^未兌現/.test(verdict)) return 'against'
  if (/分化|分歧|混合|部分/.test(verdict)) return 'mixed'
  const against = AGAINST.test(verdict)
  const along = WITH.test(verdict)
  return against && along ? 'mixed' : against ? 'against' : along ? 'with' : 'other'
}

// 在括號外的分隔符號切開，保留符號
export function split(text, marks) {
  const parts = [{ text: '', mark: '' }]
  let depth = 0
  for (const ch of text) {
    if (/[（(]/.test(ch)) depth++
    if (/[）)]/.test(ch)) depth = Math.max(0, depth - 1)
    if (!depth && marks.includes(ch)) {
      parts.at(-1).mark = ch
      parts.push({ text: '', mark: '' })
    } else parts.at(-1).text += ch
  }
  return parts.filter((p) => p.text.trim()).map((p) => ({ ...p, text: p.text.trim() }))
}

const PRICE = /^(\d{4}|(?:[^（(]|[（(][^）)]*[）)])*?(?:[^\s+\-−\d.（(]|[（(][^）)]*[）)]))\s*((?:[開收]盤?\s*)?(?:[+\-−]\d|\d[\d,.]*%).*)$/
const MORE = /^(?:[開收]|成交|量比|盤中|尾盤|最[高低]|全日|官方|名次|振幅|漲停|跌停)/ // 接續前一檔的描述，不是新的個股

// 「南亞科 +3.63%、華邦電 +1.97%」→ [{ name, value }]；拆不出個股的句子放 { note }
export function stocks(text) {
  const rows = []
  let held = '' // 「奇鋐、健策 +3%」：先遇到沒有數字的名字，併到後面那檔
  let mark = ''
  for (const part of split(text, '、；，')) {
    const m = PRICE.exec(part.text)
    const last = rows.at(-1)
    if (!held && last?.name && MORE.test(part.text)) last.value += mark + part.text
    else if (m && m[1].length <= 16) {
      rows.push({ name: held + m[1], value: m[2] })
      held = ''
    } else if (part.mark === '、' && !/\d%/.test(part.text)) held += part.text + part.mark
    else {
      rows.push({ note: held + part.text })
      held = ''
    }
    mark = part.mark
  }
  if (held) rows.push({ note: held.replace(/、$/, '') })
  return rows
}

export function crosswalk(headers, rows, tint) {
  const at = headers.findLastIndex((h) => /實際/.test(h))
  const cards = rows.map((cells) => {
    const verdict = cells.at(-1).replace(/⚠️?\s*/gu, '').trim()
    const cut = verdict.search(/[，；：（]/)
    const [lead, rest] = cut > 0 ? [verdict.slice(0, cut).trim(), verdict.slice(cut).replace(/^[，；：]/, '')] : [verdict, '']
    const before = headers.map((h, c) => (c > 0 && c < headers.length - 1 && c !== at && cells[c]
      ? `<p class="xp">${/預期|方向|指引|說法|點名|連動/.test(h) && !/實際/.test(h) ? '預期' : esc(h)}：${tint(cells[c])}</p>` : '')).join('')
    const list = stocks(cells[at]).map((s) => (s.name
      ? `<li><b>${esc(s.name)}</b><span>${tint(s.value)}</span></li>` : `<li class="t">${tint(s.note)}</li>`)).join('')
    return `<section class="xc x-${tone(verdict)}"><p class="xv"><b>${esc(lead)}</b>${tint(rest)}</p><p class="xs">${tint(cells[0])}</p>${before}<ul>${list}</ul></section>`
  })
  return `<div class="xw">${cards.join('\n')}</div>\n`
}
