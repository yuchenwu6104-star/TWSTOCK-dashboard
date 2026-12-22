// 儲存格文字 → 型別、排序值、漲跌方向。純函式，不碰 DOM。
const UNIT = { K: 1e3, M: 1e6, B: 1e9, T: 1e12, 萬: 1e4, 億: 1e8, 兆: 1e12 }
const DATE_HEADER = /日期|公布|交易日/
const EMPTY = /^(?:[—–-]+|n\/?a|nan|<na>|無|無資料|未提供|❓)?$/i
const NUM = String.raw`[+-]?\$?\d+(?:\.\d+)?`
const NUMERIC = new RegExp(
  String.raw`^[~≈約<>≤≥]*(${NUM})\s*(K|M|B|T|萬|億|兆)?\s*(?:%|pp|bps|×|x|倍|檔|家|張|日|元|口|批|次|筆)?(?=$|\s*[(（/／、,，~–¦-]|\s+[+\d-])(.*)$`,
)
const ARROW = new RegExp(String.raw`^(${NUM})%?\s*→\s*(${NUM})%?\s*(?:[(（].*)?$`)

export function clean(text) {
  return text
    .replace(/[\ufe0f\u200d]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '¦') // 留下邊界：「4.5 ⚡量比異常」是數字，「9 家上調」不是
    .replace(/[−－]/g, '-')
    .replace(/＋/g, '+')
    .replace(/^[\s¦]+|[\s¦]+$/g, '')
}

const toNum = (s) => Number(s.replace('$', ''))

// 回傳 { kind: 'empty' | 'num' | 'time' | 'date' | 'text', value, signed }
export function parse(text, reportDate = '', header = '') {
  const raw = clean(text)
  if (EMPTY.test(raw)) return { kind: 'empty', value: null }

  let m = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d)/)
  if (m) return { kind: 'time', value: +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) }

  m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return { kind: 'date', value: +(m[1] + m[2] + m[3]) }

  // 機票日期 1/4–1/9 沒有年份：月份早於報告月份者視為隔年
  m = raw.match(/^(\d{1,2})\/(\d{1,2})\s*[–~-]\s*\d{1,2}\/\d{1,2}$/)
  if (m) {
    const nextYear = +m[1] < +reportDate.slice(5, 7) ? 1200 : 0
    return { kind: 'date', value: nextYear + +m[1] * 100 + +m[2] }
  }
  // 單獨的 12/21 只有在日期欄或帶星期時才是日期，否則多半是「有量/全部」這種比例
  m = raw.match(/^(\d{1,2})\/(\d{1,2})(?!\d)(（[一二三四五六日]）)?/)
  if (m && (m[3] || DATE_HEADER.test(header))) {
    const gap = +m[1] - (+reportDate.slice(5, 7) || +m[1])
    return { kind: 'date', value: (gap < -6 ? 1200 : gap > 6 ? -1200 : 0) + +m[1] * 100 + +m[2] }
  }
  m = raw.match(/^(\d{2})-(\d{2})$/)
  if (m) return { kind: 'date', value: +m[1] * 100 + +m[2] }

  const s = raw.replace(/(\d),(?=\d{3})/g, '$1')
  // 「開→收」取收，也就是最新的那個值
  m = s.match(ARROW)
  if (m) return { kind: 'num', value: toNum(m[2]), signed: /^[+-]/.test(m[2]) }
  m = s.match(NUMERIC)
  if (m && !/^-\d+-/.test(m[3])) {
    return { kind: 'num', value: toNum(m[1]) * (UNIT[m[2]] || 1), signed: /^[+-]/.test(m[1]) }
  }
  return { kind: 'text', value: raw.replace(/¦/g, '') }
}

const CODE_HEADER = /^(?:股票)?(?:代碼|代號)|^ticker$|^#$/i
const NAME_HEADER = /^(?:名稱|ticker|股票|公司)/i
const RANK_HEADER = /名次|排名|rank/i
const CHANGE_HEADER = /漲跌(?:幅|%|$)|(?:[開收]盤?|YTD|日|中位數|快照|\d\d:\d\d)%/i

export const isChange = (h) => CHANGE_HEADER.test(h) && !RANK_HEADER.test(h)
export const isCodeHeader = (h) => CODE_HEADER.test(clean(h))
export const isNameHeader = (h) => NAME_HEADER.test(clean(h))

export function columnKind(header, cells) {
  if (isCodeHeader(header)) return 'code'
  const filled = cells.filter((c) => c.kind !== 'empty')
  if (!filled.length) return 'text'
  for (const kind of ['num', 'time', 'date']) {
    if (filled.filter((c) => c.kind === kind).length / filled.length >= 0.6) return kind
  }
  return 'text'
}

// 台股慣例：1 = 紅（漲／買超），-1 = 綠（跌／賣超），0 = 不上色
export function direction(cell, header) {
  if (cell.kind !== 'num' || !cell.value || RANK_HEADER.test(header)) return 0
  if (!cell.signed && !CHANGE_HEADER.test(header)) return 0
  return Math.sign(cell.value)
}

export function compare(a, b, dir) {
  // 空值與型別不符的格子永遠排最後，不隨升降冪翻轉
  if (a.kind === 'empty' || b.kind === 'empty') return (a.kind === 'empty') - (b.kind === 'empty')
  const an = typeof a.value === 'number'
  const bn = typeof b.value === 'number'
  if (an !== bn) return an ? -1 : 1
  return dir * (an ? a.value - b.value : a.value.localeCompare(b.value, 'zh-Hant', { numeric: true }))
}
