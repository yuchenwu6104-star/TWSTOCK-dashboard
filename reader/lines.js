// 美股報告裡密集的條列與單行數字，改成好掃讀的版型。原文完整保留在展開內容裡。
import MarkdownIt from 'markdown-it'

const { escapeHtml: esc } = new MarkdownIt().utils
const tone = (v) => (parseFloat(v.replace(/[−－]/, '-')) ? (/^\+/.test(v) ? 'up' : 'down') : '')
const plain = (s) => s.replace(/[*_`]/g, '')

// 「🟢 **3680 家登**（tier1｜…）｜客戶… | 今日 +2.0%」→ 摘要列的欄位
export function supplier(content) {
  const text = plain(content)
  const m = /^\s*(?:🔵|🟢|🟡|🔴|⚪|🔁)\s*(\d{4})\s*([^\s（(｜|，、+−-][^（(｜|，、+−]*?)\s*[（(]([^）)]*)[）)]\s*(.*)$/su.exec(text)
  if (!m) return null
  const [, code, name, tags, rest] = m
  const price = /(今日|\d{1,2}\/\d{1,2})\s*(?:台股)?\s*收?\s*([+\-−]?\d+(?:\.\d+)?%)/.exec(rest)
  const about = rest.replace(/^[｜|—\s]+/, '').split(/\s*[｜|]\s*/)[0]
  if (!price && !/tier|peer|rank/.test(tags)) return null
  return { code, name, about: price && about.includes(price[0]) ? '' : about, when: price?.[1] || '', move: price?.[2] || '' }
}

export const supplierSummary = (s) => `<summary><b>${esc(s.name)}</b><small>${s.code}</small><span class="ab">${esc(s.about)}</span>${
  s.move ? `<small>${s.when}</small><span class="${tone(s.move)}">${s.move.replace(/^-/, '−')}</span>` : ''}</summary>`

// 「**類股 ETF（方向）**：XLC +1.09%｜XLE +0.83%…」→ 每檔一格
export function etfGrid(content) {
  const m = /^(\**[^：:]*類股 ETF[^：:]*[：:]\**)([\s\S]*)$/.exec(content)
  if (!m) return null
  const parts = plain(m[2]).split('｜')
  const cells = []
  let tail = ''
  for (const [i, p] of parts.entries()) {
    const c = /^\s*([A-Z]{2,5})\s*([+\-−]?\d+(?:\.\d+)?%)([\s\S]*)$/.exec(p)
    if (!c || (c[3].trim() && i < parts.length - 1)) return null
    cells.push([c[1], c[2]])
    tail = c[3].trim()
  }
  if (cells.length < 6) return null
  const size = (v) => Math.abs(parseFloat(v.replace('−', '-')))
  const max = Math.max(...cells.map((c) => size(c[1]))) || 1
  return {
    title: plain(m[1]),
    html: `<span class="etf">${cells.map(([n, v]) => `<span><b>${n}</b><span class="${tone(v)}">${v}</span><i class="${tone(v)}" style="width:${Math.round((size(v) / max) * 100)}%"></i></span>`).join('')}</span>${/^[。.]?$/.test(tail) ? '' : `<span class="r-dim">${esc(tail)}</span>`}`,
  }
}

// 籌碼細項：每檔第一條的外資、投信張數
export function chips(content) {
  const m = /^法人（([^），]*)[^）]*）[：:]\s*外資 ([+\-−]?[\d,]+).*?投信 ([+\-−]?[\d,]+)/.exec(plain(content))
  return m && `<span class="cs"><small>${esc(m[1].replace(/^\d{4}-/, ''))}</small> 外資 <span class="${tone(m[2])}">${m[2].replace('-', '−')}</span>　投信 <span class="${tone(m[3])}">${m[3].replace('-', '−')}</span></span>`
}
