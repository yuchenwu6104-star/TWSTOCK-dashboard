// 建置時就畫好的小折線圖（純 SVG，不用套件）。資料只取自報告表格，缺的時點就斷線，不補值。
import { clean, parse } from './client/values.js'
import MarkdownIt from 'markdown-it'

const { escapeHtml: esc } = new MarkdownIt().utils
const W = 330
const PAD = { left: 6, right: 60, top: 20, bottom: 22 }
const r1 = (n) => Math.round(n * 10) / 10

// 時點可能帶日期：「12/19 00:00」
export const CLOCK_AT = /^(?:\d{1,2}\/\d{1,2} )?(\d{1,2}):(\d{2})/
const short = (label) => clean(label).replace(/^\d{1,2}\/\d{1,2} /, '').replace(/^open$/i, '首筆').slice(0, 5)

const minutes = (label) => {
  const m = CLOCK_AT.exec(clean(label))
  return m ? +m[1] * 60 + +m[2] : null
}

// 時間軸位置 0–1；美股跨午夜要接續，任何一格不是時間就等距排列
export function timeline(labels) {
  const t = labels.map(minutes)
  if (labels.length < 2 || t.includes(null)) return labels.map((_, i) => i / Math.max(1, labels.length - 1))
  for (let i = 1; i < t.length; i++) while (t[i] < t[i - 1] - 720) t[i] += 1440
  const span = t.at(-1) - t[0]
  return t.some((x, i) => i && x < t[i - 1]) || !span ? labels.map((_, i) => i / (labels.length - 1)) : t.map((x) => (x - t[0]) / span)
}

export const numbers = (texts) => texts.map((t) => {
  const p = parse(t)
  return p.kind === 'num' ? p.value : null
})

function scale(values, { invert, base, height, top, bottom }) {
  const known = values.filter((v) => v !== null)
  let lo = Math.min(...known, ...(base === undefined ? [] : [base]))
  let hi = Math.max(...known, ...(base === undefined ? [] : [base]))
  if (lo === hi) { lo -= 1; hi += 1 }
  return (v) => {
    const k = (v - lo) / (hi - lo)
    return r1(top + (invert ? k : 1 - k) * (height - top - bottom))
  }
}

function path(values, xs, y) {
  let d = ''
  let pen = false
  values.forEach((v, i) => {
    if (v === null) { pen = false; return }
    d += `${pen ? 'L' : 'M'}${xs[i]} ${y(v)}`
    pen = true
  })
  return d
}

// 有基準線的圖：線上紅、線下綠，穿越處切開
function sides(values, xs, y, base) {
  const d = { up: '', down: '' }
  const side = (v) => (v >= base ? 'up' : 'down')
  for (let i = 1; i < values.length; i++) {
    const [a, b] = [values[i - 1], values[i]]
    if (a === null || b === null) continue
    const from = `M${xs[i - 1]} ${y(a)}`
    const to = `L${xs[i]} ${y(b)}`
    if ((a - base) * (b - base) >= 0) d[side(a === base ? b : a)] += from + to
    else {
      const x = r1(xs[i - 1] + ((base - a) / (b - a)) * (xs[i] - xs[i - 1]))
      d[side(a)] += `${from}L${x} ${y(base)}`
      d[side(b)] += `M${x} ${y(base)}${to}`
    }
  }
  return Object.entries(d).filter(([, p]) => p).map(([k, p]) => `<path class="${k}" d="${p}"/>`).join('')
}

// 列內迷你線：只看形狀
export function sparkline(values, labels, { invert = false, base } = {}) {
  const w = 84
  const h = 26
  const xs = timeline(labels).map((k) => r1(3 + k * (w - 6)))
  const y = scale(values, { invert, base, height: h, top: 4, bottom: 4 })
  const last = values.findLastIndex((v) => v !== null)
  const line = base === undefined ? '' : `<path class="b" d="M0 ${y(base)}H${w}"/>`
  return `<svg class="sp" viewBox="0 0 ${w} ${h}" aria-hidden="true">${line}<path d="${path(values, xs, y)}"/><circle cx="${xs[last]}" cy="${y(values[last])}" r="2.6"/></svg>`
}

// 有標示的折線圖：標出頭、尾、最高、最低與時間
//   invert 名次用（數字小的在上面）；base 基準線（例：上漲% 的 50、漲跌的 0）
export function lineChart({ title, labels, texts, invert = false, base, unit = '', height = 124 }) {
  const values = numbers(texts)
  const known = values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0)
  if (known.length < 4) return ''
  const show = (i) => `${esc((clean(texts[i]).replace(/^.*→\s*/, '').match(/[+-]?\d[\d,.]*/)?.[0] || '').replace('-', '−'))}${unit}`
  const right = Math.max(PAD.right, 14 + show(known.at(-1)).length * 8)
  const xs = timeline(labels).map((k) => r1(PAD.left + k * (W - PAD.left - right)))
  const y = scale(values, { invert, base, height, top: PAD.top, bottom: PAD.bottom + 14 })
  const first = known[0]
  const last = known.at(-1)
  const best = known.reduce((a, i) => ((invert ? values[i] < values[a] : values[i] > values[a]) ? i : a), first)
  const worst = known.reduce((a, i) => ((invert ? values[i] > values[a] : values[i] < values[a]) ? i : a), first)
  const tone = (i) => (base === undefined || values[i] === base ? '' : ` class="${values[i] > base ? 'up' : 'down'}"`)
  const dot = (i) => `<circle${tone(i)} cx="${xs[i]}" cy="${y(values[i])}" r="3"/>`
  const mark = (i, above) => {
    if (i === last || (i === first && known.length > 4 && values[first] === values[last])) return ''
    const anchor = xs[i] < 40 ? 'start' : xs[i] > W - right - 30 ? 'end' : 'middle'
    return `${dot(i)}<text x="${anchor === 'start' ? Math.max(2, xs[i] - 4) : xs[i]}" y="${y(values[i]) + (above ? -7 : 15)}" text-anchor="${anchor}">${show(i)}<tspan class="t"> ${esc(short(labels[i]))}</tspan></text>`
  }
  const flat = values[best] === values[worst]
  // 高低點就在開頭附近時，只標高低點，免得字疊在一起
  const near = [best, worst].some((i) => xs[i] - xs[first] < 90)
  const start = !near ? `${dot(first)}<text x="${Math.max(2, xs[first] - 4)}" y="${y(values[first]) + (y(values[first]) > height / 2 ? -7 : 15)}">${show(first)}</text>` : ''
  const line = base === undefined ? '' : `<path class="b" d="M${PAD.left} ${y(base)}H${W - right}"/>`
  return `<figure class="ch"><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(title)}：${esc(clean(labels[first]))} ${show(first)}，${esc(clean(labels[last]))} ${show(last)}">${line}${base === undefined ? `<path d="${path(values, xs, y)}"/>` : sides(values, xs, y, base)}${start}${flat ? '' : mark(best, true) + mark(worst, false)}${dot(last)}<text class="e" x="${xs[last] + 7}" y="${y(values[last]) + 4}">${show(last)}</text><text class="t" x="${PAD.left}" y="${height - 3}">${esc(short(labels[first]))}</text><text class="t" x="${xs[last]}" y="${height - 3}" text-anchor="end">${esc(short(labels[last]))}</text></svg></figure>`
}
