// 網站更新檢查點：比對「應有日期、vault 最新、正式站最新」，寫成 checkpoint/status.json 給外部讀。
//   node checkpoint.js [輸出檔]
// 除了檢查時間以外內容沒變就不寫檔。repo 是公開的：不寫本機路徑，問題檔名只留檔名本身，完整位置印在 log。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VAULT, scan } from './source.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const SITE = 'https://twstock-dashboard-didiaoaaa.pages.dev'
const DEPLOY_WAIT_MS = 150_000 // 推送後等 Cloudflare 部署的上限
const DAY = 86_400_000
const HOUR = 3_600_000

// 一律用「台北時間當成 UTC」的 Date 計算，避免受主機時區影響
const taipei = (now) => new Date(now + 8 * HOUR)
const iso = (d) => d.toISOString().slice(0, 10)
const at = (date) => new Date(`${date}T00:00:00Z`)
const shift = (date, days) => iso(new Date(+at(date) + days * DAY))
const weekday = (date) => at(date).getUTCDay()
const workday = (date) => weekday(date) % 6 !== 0

// ── 美股休市日（NYSE 規則） ──
const nth = (y, m, day, n) => { // 第 n 個星期幾；n 為 -1 代表最後一個
  const first = iso(new Date(Date.UTC(y, m - 1, 1)))
  if (n > 0) return shift(first, ((day - weekday(first) + 7) % 7) + (n - 1) * 7)
  const last = iso(new Date(Date.UTC(y, m, 0)))
  return shift(last, -((weekday(last) - day + 7) % 7))
}
const goodFriday = (y) => {
  const a = y % 19; const b = Math.floor(y / 100); const c = y % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114
  return shift(iso(new Date(Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1))), -2)
}
// 遇週六提前到週五、遇週日延到週一；元旦遇週六不補
const observed = (date) => shift(date, { 6: -1, 0: 1 }[weekday(date)] || 0)
export function usHolidays(y) {
  const newYear = `${y}-01-01`
  return [
    ...(weekday(newYear) === 6 ? [] : [observed(newYear)]),
    nth(y, 1, 1, 3), nth(y, 2, 1, 3), goodFriday(y), nth(y, 5, 1, -1),
    observed(`${y}-06-19`), observed(`${y}-07-04`), nth(y, 9, 1, 1), nth(y, 11, 4, 4), observed(`${y}-12-25`),
  ]
}
const usOpen = (date) => workday(date) && !usHolidays(+date.slice(0, 4)).includes(date)

// due = 該日報告最晚幾小時後該到（從當日 00:00 台北時間起算）
// 美股報告的日期是美東交易日，隔天早上才產出
const ITEMS = [
  { id: 'tw', name: '台股收盤觀察', due: 18 },
  { id: 'us', name: '美股觀察', due: 33 },
  { id: 'flight', name: '機票日報', due: 18 },
]

// twDays = 證交所有成交資料的日期；null 代表查不到，退回只看平日
// reports = scan() 的結果，site = 正式站 r/list.json 的 latest；null 代表讀不到
export function evaluate({ now, reports, site, twDays }) {
  const clock = +taipei(now)
  return ITEMS.map(({ id, name, due }) => {
    const dates = reports.filter((r) => r.category === id).map((r) => r.date)
    const open = {
      tw: (d) => (twDays ? twDays.includes(d) || dates.includes(d) : workday(d)),
      us: usOpen,
      flight: workday,
    }[id]
    // 最近一個已過期限的日子，再往前找到第一個該有報告的日子
    let last = iso(new Date(clock))
    while (+at(last) + due * HOUR > clock) last = shift(last, -1)
    let expected = last
    for (let i = 0; i < 20 && !open(expected); i++) expected = shift(expected, -1)
    const vault = dates[0] || null
    const live = site?.[id]?.date || null
    const notes = []
    let status = expected === last ? 'ok' : 'holiday'
    if (status === 'holiday') {
      notes.push(id === 'flight' ? `${last} 是週末，不要求報告`
        : id === 'tw' && workday(last) ? `${last} 證交所沒有成交資料，視為休市` : `${last} 休市`)
    }
    if (!vault || vault < expected) {
      status = 'report_missing'
      notes.push(`${expected} 的報告沒有到 Mini 的 vault`)
    } else if (!live || live < vault) {
      status = 'site_not_updated'
      notes.push(live ? `報告已到，正式站還停在 ${live}` : '讀不到正式站的資料')
    }
    if (id === 'tw' && !twDays) notes.push('查不到證交所交易日，暫以平日判斷')
    return { name, expected_date: expected, vault_latest_date: vault, site_latest_date: live, status, note: notes.join('；') }
  })
}

// Windows 不能用的檔名：保留名、非法字元、結尾是空白或句點。任何一層資料夾有問題也算。
const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
export const badName = (name) => RESERVED.test(name) || /[<>:"\\|?*\x00-\x1f]|[ .]$/.test(name)
export const badPaths = (paths) => paths.filter((p) => p.split('/').some(badName))

// 只看會同步出去的檔案（已追蹤，或未追蹤但沒被忽略）
const vaultFiles = () => execFileSync('git', ['-C', VAULT, 'ls-files', '-coz', '--exclude-standard'], { maxBuffer: 1 << 28 })
  .toString().split('\0').filter(Boolean)

const json = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: 'no-store' })
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  return r.json()
}

// 本月與上月有成交資料的日期
async function tradingDays(today) {
  const months = [today, shift(`${today.slice(0, 8)}01`, -1)]
  const lists = await Promise.all(months.map((d) => json(`https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${d.slice(0, 7).replace('-', '')}01&response=json`)))
  const days = lists.flatMap((l) => (l.data || []).map(([d]) => {
    const [y, m, day] = d.split('/')
    return `${+y + 1911}-${m}-${day}`
  }))
  if (!days.length) throw new Error('證交所沒有回傳任何交易日')
  return days
}

// 剛推送完要等部署：正式站追上本機產生的日期就提早結束
async function siteLatest() {
  const local = JSON.parse(readFileSync(join(HERE, '../docs/r/list.json'), 'utf8')).latest
  const behind = (s) => ITEMS.some(({ id }) => (s?.[id]?.date || '') < local[id].date)
  let site = null
  for (const end = Date.now() + DEPLOY_WAIT_MS; ;) {
    site = await json(`${SITE}/r/list.json?t=${Date.now()}`).then((d) => d.latest).catch(() => site)
    if (!behind(site) || Date.now() > end) return site
    await new Promise((r) => setTimeout(r, 5_000))
  }
}

export const changed = (before, after) => {
  const body = ({ checked_at, ...rest }) => JSON.stringify(rest)
  return !before || body(before) !== body(after)
}

async function main(out) {
  const [site, twDays] = await Promise.all([
    siteLatest(),
    tradingDays(iso(taipei(Date.now()))).catch((e) => { console.log(`交易日查詢失敗：${e.message}`); return null }),
  ])
  const now = Date.now()
  const items = evaluate({ now, reports: scan(), site, twDays })
  const bad = badPaths(vaultFiles())
  if (bad.length) console.log(`Windows 不能用的檔名：\n${bad.join('\n')}`)
  const status = {
    checked_at: `${taipei(now).toISOString().slice(0, 19)}+08:00`,
    overall: bad.length || items.some((i) => !['ok', 'holiday'].includes(i.status)) ? 'problem' : 'ok',
    items,
    bad_filenames: [...new Set(bad.map((p) => p.split('/').find(badName)))].sort(),
  }
  let before = null
  try { before = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null } catch { /* 檔案壞掉就重寫 */ }
  const write = changed(before, status)
  if (write) {
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, `${JSON.stringify(status, null, 2)}\n`)
  }
  console.log(`檢查點 ${status.overall}${write ? '' : '（內容沒變）'}：${items.map((i) => `${i.name} 應有 ${i.expected_date}／vault ${i.vault_latest_date}／正式站 ${i.site_latest_date} ${i.status}`).join('；')}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(resolve(process.argv[2] || join(HERE, '../checkpoint/status.json')))
