// 產生三個設計方案的預覽：node reader/design/build.js
// 只讀 docs/ 裡已經產生好的頁面（文章、報告、首頁、list.json），輸出到 docs/design/。不需要裝套件。
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DOCS = join(HERE, '../../docs')
const ARTICLE = 'ryNtGGI-Xe'
const REPORT = '2026-12-22'

const read = (p) => readFileSync(join(DOCS, p), 'utf8')
const write = (p, text) => {
  const path = join(DOCS, 'design', p)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}
const between = (s, a, b) => { const i = s.indexOf(a); return i < 0 ? '' : s.slice(i + a.length, s.indexOf(b, i + a.length)) }
const all = (s, re) => [...s.matchAll(re)]
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const week = (iso) => '日一二三四五六'[new Date(`${iso}T00:00:00Z`).getUTCDay()]
const md = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8)}`
const day = (iso) => `${md(iso)}（${week(iso)}）`

// ── 資料 ─────────────────────────────────────────────
const CATS = [
  { id: 'tw', name: '台股收盤觀察', short: '台股' },
  { id: 'us', name: '美股收盤觀察', short: '美股' },
  { id: 'flight', name: '機票日報', short: '機票' },
]
const homeHtml = read('index.html')
const listHtml = read('a/index.html')

// 標題先在標點處換行，子句太長才在詞與詞之間換；字一個都不改
const clause = (html) => html.split(/(?<=[，。？！：；][」』）]?)(?!(?:<wbr>)?[」』）])/).map((c) => c.replace(/^<wbr>|<wbr>$/g, ''))
  .filter(Boolean).map((c) => `<span class="cl-name">${c}</span>`).join('<wbr>')
const phrased = Object.fromEntries(all(listHtml, /<a class="r-card a-tile" href="([^"/]+)\/">.*?<b>(.*?)<\/b>/gs).map((m) => [m[1], clause(m[2])]))
const articles = JSON.parse(read('a/list.json')).map((a) => ({ ...a, html: phrased[a.id] || esc(a.title) }))

const sign = (s) => (/^\+/.test(s) ? 'up' : /^[−-]/.test(s) && /[1-9]/.test(s) ? 'down' : '')
const tint = (html) => html.replace(/(?<![\d～~–])[+−]\d[\d,.]*%/g, (n) => `<span class="${sign(n)}">${n}</span>`)
const latest = Object.fromEntries(CATS.map((c) => {
  const m = homeHtml.match(new RegExp(`<a class="r-card" href="r/${c.id}/([\\d-]+)/">(.*?)</a>`, 's'))
  return [c.id, { date: m[1], points: all(m[2], /<li><span>(.*?)<\/span><\/li>/gs).map((p) => p[1]) }]
}))

// 指數：台股取自當天報告「大盤脈絡」的表，美股取自摘要原文；抓不到就不顯示，版面照樣成立
const quotes = {
  tw: all(read(`r/tw/${latest.tw.date}/index.html`), /<td class="txt id">(加權指數|櫃買指數)<\/td>(.*?)<\/tr>/gs).slice(0, 2).map((m) => {
    const v = all(m[2], /<td[^>]*>([^<]*)<\/td>/g).map((x) => x[1])
    return { name: m[1].slice(0, 2), value: v[3], pct: v[5] && `${v[5]}%` }
  }).filter((q) => q.value && q.pct),
  us: ['S&amp;P', 'Nasdaq', 'Dow', 'SMH', 'SOXX'].map((name) => {
    const m = latest.us.points.join(' ').match(new RegExp(`${name} (?:只有 )?([+−][\\d.]+%)`))
    return m && { name, pct: m[1] }
  }).filter(Boolean),
}
const flights = latest.flight.points.map((p) => p.match(/^(.+?) (\$[\d,]+)(?:（(.+)）)?$/) || [p, p, '', ''])
const months = all(homeHtml, /<ul class="r-days" data-month="([\d-]+)"[^>]*>(.*?)<\/ul>/gs).map((m) => ({
  id: m[1],
  days: all(m[2], /<li><time datetime="([\d-]+)">.*?<\/time><span>(.*?)<\/span><\/li>/gs)
    .map((d) => ({ date: d[1], cats: all(d[2], /data-cat="(\w+)"/g).map((x) => x[1]) })),
}))

// 方案首頁在 docs/design/x/，選定的那篇文章與報告連到方案自己的版本
const UP = '../../'
const aHref = (id) => (id === ARTICLE ? 'article/' : `${UP}a/${id}/`)
const rHref = (cat, date) => (cat === 'tw' && date === REPORT ? 'report/' : `${UP}r/${cat}/${date}/`)

// ── 共用零件 ─────────────────────────────────────────
const NAMES = { a: '盤面', b: '書頁', c: '日曆' }
const page = ({ v, kind, title, script, body }) => {
  const depth = kind === 'home' ? '../' : '../../'
  const sub = kind === 'home' ? '' : `${kind}/`
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title}｜方案 ${v.toUpperCase()}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="${depth}assets/${v}.css">
<script type="module" src="${script === 'report.js' ? `${depth}assets/` : `${depth}../assets/`}${script}"></script>
</head>
<body class="k-${kind}">
<nav class="dz" aria-label="切換設計方案">方案${'abc'.split('').map((x) =>
  `<a href="${depth}${x}/${sub}"${x === v ? ' aria-current="page"' : ''} title="${NAMES[x]}">${x.toUpperCase()}</a>`).join('')}<a href="${depth}">方案比較</a></nav>
<div class="r-app">
${body}
</div></body>
</html>
`
}
const ago = (date) => `<span data-ago="${date}"></span>`
const tile = (a) => `<a class="tile" href="${aHref(a.id)}"><b class="t">${a.html}</b><span class="sum">${esc(a.summary)}</span><small><span>${esc(a.from || '文章')}</span><i>${a.minutes} 分鐘</i></small></a>`
const points = (id) => `<ul class="pts">${latest[id].points.map((p) => `<li>${id === 'flight' ? p : tint(p)}</li>`).join('')}</ul>`
const quote = (id) => (quotes[id].length ? `<div class="qs q-${id}">${quotes[id].map((q) =>
  `<div><span>${q.name}</span>${q.value ? `<b>${q.value}</b>` : ''}<em class="${sign(q.pct)}">${q.pct}</em></div>`).join('')}</div>` : '')
const fares = `<table class="fares"><tbody>${flights.map((f) => `<tr><th>${f[1].replace('→', '<i>→</i>')}</th><td>${f[2]}</td><td>${f[3] || ''}</td></tr>`).join('')}</tbody></table>`
const LIMITUP = `<a href="${UP}limitup/index.html">漲停族群</a><a href="${UP}limitup/nextday.html">隔日表現</a><a href="${UP}limitup/stats.html">統計分析</a>`
const filters = `<div class="r-filters">
<div class="r-seg" role="group" aria-label="類別">${[{ id: '', short: '全部' }, ...CATS].map((c) => `<button type="button" data-cat="${c.id}" aria-pressed="${!c.id}">${c.short}</button>`).join('')}</div>
<div class="r-month"><button type="button" data-step="1" aria-label="較早的月份">‹</button><select aria-label="月份">${months.map((m) => `<option value="${m.id}">${m.id.slice(0, 4)} 年 ${+m.id.slice(5)} 月</option>`).join('')}</select><button type="button" data-step="-1" aria-label="較晚的月份">›</button></div>
</div>`
const none = '<p class="r-dim r-none" hidden>這個月沒有這類報告。</p>'
const lists = (inner) => months.map((m, i) => `<ul class="r-days" data-month="${m.id}"${i ? ' hidden' : ''}>${inner(m)}</ul>`).join('\n')
const rLink = (cat, date, text) => `<a href="${rHref(cat, date)}" data-cat="${cat}"${text === undefined ? '' : ` aria-label="${CATS.find((c) => c.id === cat).short} ${md(date)}"`}>${text ?? CATS.find((c) => c.id === cat).short}</a>`
const slots = (d) => CATS.map((c) => (d.cats.includes(c.id) ? rLink(c.id, d.date) : '<i></i>')).join('')

// 從最新的一天往回取，湊到夠多篇為止，一天不拆
const dates = [...new Set(articles.map((a) => a.date))]
const days = (min) => {
  const out = []
  let n = 0
  for (const date of dates) {
    if (n >= min) break
    const items = articles.filter((a) => a.date === date)
    out.push({ date, items })
    n += items.length
  }
  return out
}
const SITE = '收盤觀察與日報'

// ── 首頁 ─────────────────────────────────────────────
const homes = {
  // A 盤面：左邊文章方塊與歷史，右邊三份報告的數字，一個畫面看完
  a: () => `<header class="top"><h1>${SITE}</h1><nav><a href="#reports">報告</a><a href="#archive">歷史</a><a href="${UP}a/">全部文章</a></nav></header>
<main class="home">
<section class="arts" aria-label="文章">
${days(8).map((d) => `<section class="day"><h2><time datetime="${d.date}">${day(d.date)}</time>${ago(d.date)}<small>${d.items.length} 篇</small></h2><div class="tiles">${d.items.map(tile).join('\n')}</div></section>`).join('\n')}
</section>
<section class="reps" id="reports" aria-label="最新報告">
${CATS.map((c) => `<a class="rep" href="${rHref(c.id, latest[c.id].date)}"><h2>${c.name}<time datetime="${latest[c.id].date}">${day(latest[c.id].date)}</time>${ago(latest[c.id].date)}</h2>${c.id === 'flight' ? fares : quote(c.id) + points(c.id)}</a>`).join('\n')}
<nav class="r-legacy" aria-label="漲停分類"><b>漲停分類</b><div>${LIMITUP}</div></nav>
</section>
<section class="arch" id="archive"><h2>歷史報告</h2>${filters}
${lists((m) => m.days.map((d) => `<li><time datetime="${d.date}">${day(d.date)}</time><span>${slots(d)}</span></li>`).join(''))}
${none}</section>
</main>`,

  // B 書頁：一篇主文帶頭，其餘依序讀下去；報告寫成段落，不裁字
  b: () => `<header class="top"><h1>${SITE}</h1><nav><a href="#reports">報告</a><a href="#archive">歷史</a><a href="${UP}a/">全部文章</a></nav></header>
<main class="home">
<section class="arts" aria-label="文章">
${days(8).map((d, i) => {
  const shown = d.items.slice(0, i ? 4 : 5)
  const rest = d.items.length - shown.length
  return `<section class="day"><h2><time datetime="${d.date}">${+d.date.slice(5, 7)} 月 ${+d.date.slice(8)} 日　星期${week(d.date)}</time>${ago(d.date)}</h2><div class="tiles${i ? '' : ' lead'}">${shown.map(tile).join('\n')}</div>${rest > 0 ? `<a class="more" href="${UP}a/">這天還有 ${rest} 篇</a>` : ''}</section>`
}).join('\n')}
</section>
<section class="reps" id="reports"><h2 class="big">報告</h2>
${CATS.map((c) => `<a class="rep" href="${rHref(c.id, latest[c.id].date)}"><header><h3>${c.name}</h3><p><time datetime="${latest[c.id].date}">${day(latest[c.id].date)}</time>${ago(latest[c.id].date)}</p></header><div>${c.id === 'flight' ? fares : quote(c.id) + points(c.id)}</div></a>`).join('\n')}
<nav class="r-legacy" aria-label="漲停分類"><b>漲停分類</b><div>${LIMITUP}</div></nav>
</section>
<section class="arch" id="archive"><h2 class="big">歷史報告</h2>${filters}
${lists((m) => CATS.map((c) => {
  const has = m.days.filter((d) => d.cats.includes(c.id))
  return has.length ? `<li><b>${c.short}</b><span>${has.map((d) => rLink(c.id, d.date, String(+d.date.slice(8)))).join('')}</span></li>` : ''
}).join(''))}
${none}</section>
</main>`,

  // C 日曆：一天一張，文章和報告都掛在日期下；歷史就是月曆
  c: () => {
    const shown = days(8)
    const need = [...new Set([...shown.map((d) => d.date), ...CATS.map((c) => latest[c.id].date)])].sort().reverse()
    const rep = (c, date) => `<a class="rep r-${c.id}" id="new-${c.id}" href="${rHref(c.id, date)}"><h3>${c.name}</h3>${c.id === 'flight' ? fares : quote(c.id) + points(c.id)}</a>`
    return `<header class="top"><h1>${SITE}</h1><nav aria-label="最新報告">${CATS.map((c) => `<a href="#new-${c.id}">${c.short} <span>${md(latest[c.id].date)}</span></a>`).join('')}<a href="#archive">月曆</a></nav></header>
<main class="home">
${need.map((date) => {
  const items = articles.filter((a) => a.date === date)
  const cats = months.flatMap((m) => m.days).find((d) => d.date === date)?.cats || []
  const fresh = CATS.filter((c) => latest[c.id].date === date)
  const old = CATS.filter((c) => cats.includes(c.id) && !fresh.includes(c))
  return `<section class="day"><h2 class="leaf"><time datetime="${date}"><b>${+date.slice(8)}</b><span>${+date.slice(5, 7)} 月</span><span>星期${week(date)}</span></time>${ago(date)}</h2><div class="sheet">
${items.length ? `<div class="tiles">${items.map(tile).join('\n')}</div>` : ''}
${fresh.length ? `<div class="reps">${fresh.map((c) => rep(c, date)).join('\n')}</div>` : ''}
${old.length ? `<p class="old">這天的報告${old.map((c) => rLink(c.id, date)).join('')}</p>` : ''}
</div></section>`
}).join('\n')}
<p class="all"><a href="${UP}a/">看更早的文章</a></p>
<section class="arch" id="archive"><h2>歷史報告</h2>${filters}
<div class="wk" aria-hidden="true">${[...'日一二三四五六'].map((w) => `<span>${w}</span>`).join('')}</div>
${lists((m) => {
  const [y, mo] = m.id.split('-').map(Number)
  const pad = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay()
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  return Array.from({ length: pad }, () => '<li class="pad" aria-hidden="true"><span></span></li>').join('') + Array.from({ length: n }, (_, i) => {
    const date = `${m.id}-${String(i + 1).padStart(2, '0')}`
    const d = m.days.find((x) => x.date === date)
    return `<li${d ? '' : ' class="off"'}><time datetime="${date}">${i + 1}</time><span>${d ? slots(d) : ''}</span></li>`
  }).join('')
})}
${none}
<nav class="r-legacy" aria-label="漲停分類"><b>漲停分類</b><div>${LIMITUP}</div></nav></section>
</main>`
  },
}

// ── 文章與報告：內文整段沿用現有頁面，只在外面加結構 ──
const src = {
  article: read(`a/${ARTICLE}/index.html`),
  report: read(`r/tw/${REPORT}/index.html`),
}
const rebase = (html, dir) => html.replace(/href="(\.\.\/[^"]*)"/g, (_, h) => {
  const path = new URL(h, `http://x/${dir}/`).pathname.slice(1)
  return `href="../../../${path}"`
})
const inner = (kind) => {
  const s = src[kind].slice(src[kind].indexOf('<article'), src[kind].indexOf('</article>'))
  const at = s.indexOf('>') + 1
  return { open: s.slice(0, at), html: s.slice(at) }
}
const sections = (html) => {
  const [head, ...rest] = html.split(/(?=<h2 )/)
  return { head, body: rest.map((s) => (/^<h2 [^>]*class="part"/.test(s) ? s : `<section>${s}</section>\n`)).join('') }
}
// 文章每節再把標題和內文分開，方案 C 才能把標題放到左邊
const split = (html) => html.replace(/<section>(<h2 .*?<\/h2>)(.*?)<\/section>/gs, '<section>$1<div class="body">$2</div></section>')
const titles = (html) => html.replace(/(<h[12][^>]*>)(.*?)(<\/h[12]>)/gs, (_, a, b, c) => a + (b.includes('<wbr>') ? clause(b) : b) + c)
const tocOf = (kind) => between(src[kind], '<aside>', '</aside>')
// 目錄只是導覽，拿掉表情符號比較好掃讀；內文標題原樣保留
const bareToc = (toc) => toc.replace(/<span class="g-[a-z]+">[^<]*<\/span>/g, '').replace(/(<a href="#[^"]+">)([^<]*)/g, (_, a, t) => a + t.replace(/^[\p{Extended_Pictographic}\p{Regional_Indicator}\ufe0f\u200d\s]+/u, ''))

function article(v) {
  const { open, html } = inner('article')
  const s = sections(titles(html))
  const toc = tocOf('article')
  const date = articles.find((a) => a.id === ARTICLE).date
  const more = rebase(between(src.article, '<nav class="a-more">', '</nav>'), `a/${ARTICLE}`)
  const step = rebase(between(src.article, '<span class="r-step">', '</span>'), `a/${ARTICLE}`)
  const body = `<nav class="r-bar"><a href="../" class="r-back">‹ 首頁</a><span class="r-step">${step}</span><button type="button" class="r-tocbtn">目錄</button><i class="a-bar"></i></nav>
<dialog class="r-sheet"><div><header><b>目錄</b><button type="button">關閉</button></header>${toc}</div></dialog>
`
  const doc = (head) => `${open}${head}${split(s.body)}</article>`
  const nav = `<nav class="a-more" aria-label="前後篇">${more}</nav>`
  if (v === 'a') return `${body}<div class="r-layout"><aside>${toc}</aside><main>${doc(s.head)}</main>${nav}</div>`
  if (v === 'b') return `${body}<div class="r-layout"><main>${doc(s.head)}${nav}</main><aside>${toc}</aside></div>`
  return `${body}<main class="c-main"><p class="leaf" aria-hidden="true"><b>${+date.slice(8)}</b><span>${+date.slice(5, 7)} 月</span><span>星期${week(date)}</span></p>${doc(`<div class="intro">${s.head}</div>`)}${nav}</main>`
}

function report(v) {
  const { open, html } = inner('report')
  const s = sections(html)
  // 連續三段以上的文字包成一組，寬螢幕才能排成兩欄
  const runs = s.body.replace(/(?:<p>(?:(?!<\/p>).)*<\/p>\s*){3,}/gs, (m) => `<div class="run">${m}</div>`)
  const toc = bareToc(tocOf('report'))
  const step = rebase(between(src.report, '<span class="r-step">', '</span>'), `r/tw/${REPORT}`)
  const others = rebase(between(src.report, '<footer class="r-others">', '</footer>'), `r/tw/${REPORT}`)
  const foot = others ? `<footer class="r-others">${others}</footer>` : ''
  const bar = `<nav class="r-bar"><a href="../" class="r-back">‹ 首頁</a><span class="r-step">${step}</span><button type="button" class="r-tocbtn">目錄・找股票</button></nav>
<dialog class="r-sheet"><div><header><b>目錄</b><button type="button">關閉</button></header><input type="search" placeholder="找股票：代碼或名稱" aria-label="找股票" autocomplete="off"><div class="r-found"></div>${toc}</div></dialog>
`
  const doc = `${open}<div class="intro">${s.head}</div>${runs}</article>`
  if (v === 'a') return `${bar}<div class="r-layout"><aside>${toc}</aside><main>${doc}${foot}</main></div>`
  if (v === 'b') return `${bar}<div class="r-layout"><main>${doc}${foot}</main><aside>${toc}</aside></div>`
  return `${bar}<div class="r-layout"><aside><p class="leaf" aria-hidden="true"><b>${+REPORT.slice(8)}</b><span>${+REPORT.slice(5, 7)} 月</span><span>星期${week(REPORT)}</span></p>${toc}</aside><main>${doc}${foot}</main></div>`
}

// ── 比較入口 ─────────────────────────────────────────
const INFO = {
  a: { line: '一個畫面看完：文章方塊在左，指數和報告重點在右。', cost: '資訊最密，字最小；讀長文的氣氛最弱。' },
  b: { line: '把文章當書讀：一篇主文帶頭，內文用明體、段首縮排。', cost: '首頁最長，一眼看到的篇數最少；沒有明體的手機會退回黑體。' },
  c: { line: '一天一張日曆：文章和報告都掛在當天的日期下，歷史就是月曆。', cost: '美股報告的日期常比台股早一天，會排在第二張。' },
}
const TOKENS = [['--bg', '底色'], ['--panel', '卡片'], ['--ink', '文字'], ['--dim', '次要文字'], ['--line', '線'], ['--mass', '主色塊'], ['--accent', '強調'], ['--up', '漲'], ['--down', '跌']]
function swatches(v) {
  const css = readFileSync(join(HERE, `${v}.css`), 'utf8')
  const [light, dark] = css.split('prefers-color-scheme: dark')
  const row = (name, part) => `<tr><th>${name}</th>${TOKENS.map(([k]) => {
    const hex = part.match(new RegExp(`${k}: (#[0-9a-fA-F]{3,6})`))?.[1] || ''
    return `<td><i style="background:${hex}"></i>${hex}</td>`
  }).join('')}</tr>`
  return `<table><thead><tr><th></th>${TOKENS.map(([, n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>${row('淺色', light)}${row('深色', dark)}</tbody></table>`
}
const shot = (v, n, alt) => (existsSync(join(DOCS, `design/shots/${v}-${n}.jpg`)) ? `<img src="shots/${v}-${n}.jpg" alt="${alt}" loading="lazy">` : '')
const compare = () => `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>三個設計方案</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="assets/index.css">
</head>
<body>
<h1>三個設計方案</h1>
<p>三個方案用同一批文章和報告。每頁最上面都能切換 A、B、C。深色跟著手機或電腦的系統設定走。</p>
${'abc'.split('').map((v) => `<section>
<h2>${v.toUpperCase()}　${NAMES[v]}</h2>
<p>${INFO[v].line}</p>
<p class="cost">取捨：${INFO[v].cost}</p>
<nav><a href="${v}/">首頁</a><a href="${v}/article/">文章</a><a href="${v}/report/">台股報告</a></nav>
<a class="shots" href="${v}/" tabindex="-1">${shot(v, 'desktop', `方案 ${v.toUpperCase()} 電腦版首頁`)}${shot(v, 'mobile', `方案 ${v.toUpperCase()} 手機版首頁`)}</a>
<div class="sw">${swatches(v)}</div>
</section>`).join('\n')}
</body>
</html>
`

// ── 輸出 ─────────────────────────────────────────────
const base = readFileSync(join(HERE, 'base.css'), 'utf8')
for (const v of 'abc') {
  write(`assets/${v}.css`, `${base}\n${readFileSync(join(HERE, `${v}.css`), 'utf8')}`)
  write(`${v}/index.html`, page({ v, kind: 'home', title: SITE, script: 'home.js', body: homes[v]() }))
  write(`${v}/article/index.html`, page({ v, kind: 'article', title: esc(articles.find((a) => a.id === ARTICLE).title), script: 'article.js', body: article(v) }))
  write(`${v}/report/index.html`, page({ v, kind: 'report', title: `台股收盤觀察 ${REPORT}`, script: 'report.js', body: report(v) }))
}
// 報告的互動沿用 reader/client。現有 tables.js 遇到「有自己的圖、沒有逐時軌跡」的列會出錯、明細打不開，
// 正式檔先不動，預覽用的副本修掉這一處；正式檔修好後這段就只是照抄。
for (const f of ['report.js', 'find.js', 'tables.js', 'values.js']) {
  write(`assets/${f}`, readFileSync(join(HERE, '../client', f), 'utf8').replace('path?.content.querySelector(', 'path?.content?.querySelector('))
}
write('assets/index.css', readFileSync(join(HERE, 'index.css'), 'utf8'))
write('index.html', compare())
console.log(`✓ docs/design：${readdirSync(join(DOCS, 'design')).join('、')}`)
