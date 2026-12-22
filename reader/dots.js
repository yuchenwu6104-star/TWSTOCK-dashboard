// 圓點換色：報告原文的美股段落用 🟢 漲 🔴 跌，網站統一成台股慣例（漲紅、跌綠）。只在產生網頁時換，原文檔不動。
// 同一個圓點在報告裡有三種意思，只有「方向」能對調：
//   方向   🟢 +1.2% → 🔴，🔴 −1.2% → 🟢
//   可信度 供應鏈的 🟢high／🟡medium／⚪low：跟漲跌無關，🟢 改成 🔵，免得看成漲跌
//   重要性 「🔴 本波最關鍵」：🔴 改成 ⭐
const DOT = /[🟢🔴]/gu
const DOTS = /[🟢🔴🟡🟠🔵⚪]/u
const bare = (s) => s.replace(/[*_`~]/g, '')
const CONFIDENCE = /tier\d|peer|rank|excess|超額|渲染器|medium|high\b/i
const POSITIVE = /^[^｜|、，。；：／]{0,6}(?:資金流入|正面|正向|偏正|偏多|強多|領漲|領先|最強|避風港|受惠|利多|走強|抗跌|（正)/
const STOCK = /^\s*(?:台股\s*)?(?:\d{4}(?!\d)|[^\s\d｜|、，；：／（(+\-−%]{2,8}(?:-KY)?\s*[（(]?\d{4}(?!\d))/u

// 圓點旁邊的漲跌：先往後找到下一個圓點為止，沒有再往前找
export function signNear(before, after) {
  const cut = after.search(DOTS)
  const next = cut < 0 ? after : after.slice(0, cut)
  const m = /(?<![\d~～–A-Za-z])([+\-−])\d+(?:\.\d+)?/.exec(next)
  if (m) return m[1] === '+' ? 1 : -1
  const p = [...before.split(DOTS).at(-1).matchAll(/(?<![\d~～–A-Za-z])([+\-−])\d+(?:\.\d+)?%/g)].at(-1)
  return p ? (p[1] === '+' ? 1 : -1) : 0
}

const WEIGHT = /^\s*(?:本波|本週|本月|全場|全報告|最關鍵|最重|\d+\/\d+|記憶體鏈：)/
const LISTED = /(?:[A-Z]\s*段|鏈?段|名下(?:為)?|唯一|為|無任何|沒有|不在|（渲染器|全數[^，]{0,12}無)\s*$/
const LIST_WORD = /^\s*(?:high|高信心|標的|名單|主表|清單|部分|段|tier|純 DRAM|利基)/i
const NAMES = /^\s*[\u4e00-\u9fff]{2,4}(?:-KY)?\s*[、／]/

export function meaning(dot, before, after, line) {
  const [b, a] = [bare(before), bare(after)]
  if (dot === '🔴') return WEIGHT.test(a) ? 'weight' : 'direction'
  if (STOCK.test(a) || NAMES.test(a) || LISTED.test(b) || LIST_WORD.test(a) || (/鏈\s*$/.test(b) && /^\s*（[\u4e00-\u9fff]{2,4}、/.test(a) && !POSITIVE.test(a))) return 'confidence'
  if (POSITIVE.test(a) || /^\s*\|/.test(line)) return /[^\s|]／[^\s|／]{2,4}\s*$/.test(b) ? 'confidence' : 'direction'
  if (/^\s*[/／]\s*🟡|^\s*[）)]/.test(a) || CONFIDENCE.test(line)) return 'confidence'
  return 'direction'
}

export function recolor(text, seen) {
  return text.split('\n').map((line) => line.replace(DOT, (dot, at) => {
    const [before, after] = [line.slice(0, at), line.slice(at + dot.length)]
    const kind = meaning(dot, before, after, line)
    seen?.({ dot, kind, sign: signNear(bare(before), bare(after)), before, after, line })
    if (kind === 'direction') return dot === '🟢' ? '🔴' : '🟢'
    return kind === 'confidence' ? '🔵' : '⭐'
  })).join('\n')
}

// 圖示本身的顏色也要符合漲紅跌綠：🔻 是紅的、📉 是藍的，都代表跌；「開低走高 ✅」是漲卻是綠勾。字元不變，只用 CSS 轉色相。
export const tintMarks = (html) => html.split(/(<[^>]*>)/).map((part) => (part[0] === '<' ? part : part
  .replace(/🔻/gu, '<span class="g-tri">🔻</span>')
  .replace(/📉/gu, '<span class="g-dn">📉</span>')
  .replace(/(開低走高\s*)✅|✅(?=\s*開低走高)/gu, '$1<span class="g-up">✅</span>'))).join('')
