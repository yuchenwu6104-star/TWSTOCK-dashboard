// 頁面樣板。首頁與報告是「磚牆」（wall.css），文章與文章列表是「日曆」（day.css）。
// 連結一律用相對路徑，放在網域根目錄或子路徑下都能用。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import MarkdownIt from 'markdown-it'
import { tintMarks } from './dots.js'
import { phrase } from './markdown.js'
import { CATEGORIES } from './source.js'

const esc = new MarkdownIt().utils.escapeHtml
const SITE = '收盤觀察與日報'
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]))
const week = (iso) => '日一二三四五六'[new Date(`${iso}T00:00:00Z`).getUTCDay()]
const md = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8)}`
const dayLabel = (iso) => `${md(iso)}（${week(iso)}）`
const ago = (date) => `<span data-ago="${date}"></span>`

const page = ({ root, kind, title, description, script, body }) => `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="stylesheet" href="${root}assets/base.css">
<link rel="stylesheet" href="${root}assets/${kind === 'article' ? 'day' : 'wall'}.css">
<script type="module" src="${root}assets/${script}"></script>
</head>
<body class="k-${kind}"><div class="r-app">
${body}
</div></body>
</html>
`

// ── 零件 ─────────────────────────────────────────────
// 標題先在標點處換行，子句太長才在詞與詞之間換；字一個都不改
const clause = (html) => html.split(/(?<=[，。？！：；][」』）]?)(?!(?:<wbr>)?[」』）])/).map((c) => c.replace(/^<wbr>|<wbr>$/g, ''))
  .filter(Boolean).map((c) => `<span class="cl-name">${c}</span>`).join('<wbr>')
const heading = (text) => clause(phrase(text))
const headings = (html) => html.replace(/(<h[12][^>]*>)(.*?)(<\/h[12]>)/gs, (all, a, b, c) => (/<(?!wbr>)/.test(b) ? all : a + clause(b) + c))

const stamp = (date) => `<time datetime="${date}"><b>${+date.slice(8)}</b><span><i>${+date.slice(5, 7)}</i> 月</span><span>星期${week(date)}</span></time>`
// 發布時間寫出日期，不只寫幾點，單獨看一塊磚也不會誤會
const posted = (a) => `<time datetime="${a.date}T${a.time}+08:00">${md(a.date)} ${a.time}</time>`
const tile = (a, root, cls = '') => `<a class="tile ${cls}" href="${root}${a.id}/"><b class="t">${heading(a.title)}</b><span class="sum">${esc(a.summary)}</span><small><span>${esc(a.from || '文章')}</span><i>${posted(a)}</i></small></a>`

const sign = (s) => (!/[1-9]/.test(s) ? '' : /^\+/.test(s) ? 'up' : /^−/.test(s) ? 'down' : '')
const tint = (html) => html.replace(/(?<![\d～~–])[+−]\d[\d,.]*%/g, (n) => `<span class="${sign(n)}">${n}</span>`)
// 指數磚：漲跌 1% 以上深色，以內淺色
const heat = (pct) => (sign(pct) && Math.abs(parseFloat(pct.replace(/[+−]/, ''))) >= 1 ? `${sign(pct)} hi` : sign(pct))
const cells = (index) => (index.length ? `<span class="cells n${index.length}">${index.map((q) =>
  `<span class="cell ${heat(q.pct)}"><span>${esc(q.name)}</span><em>${esc(q.pct)}</em>${q.value ? `<small>${esc(q.value)}</small>` : ''}</span>`).join('')}</span>` : '')
const fare = (p) => /^(.+?) (\$[\d,]+)(?:（(.+)）)?$/.exec(p) || [p, p, '', '']

// 內文按 h2 分段，大分段（Tier 1）自成一行
const sections = (html, wrap = (s) => s) => {
  const [head, ...rest] = html.split(/(?=<h2 )/)
  return `<div class="intro">${head}</div>${rest.map((s) => (/^<h2 [^>]*class="part"/.test(s) ? s : `<section>${wrap(s)}</section>\n`)).join('')}`
}
// 目錄只是導覽，拿掉表情符號比較好掃讀；內文標題原樣保留
const bare = (text) => text.replace(/^[\p{Extended_Pictographic}\p{Regional_Indicator}\ufe0f\u200d\s]+/u, '') || text
const tocList = (toc) => `<ol class="r-toc">${toc.filter((h) => h.level > 1).map((h) =>
  `<li class="${h.part ? 'part' : `h${h.level}`}"><a href="#${h.id}">${esc(bare(h.text))}</a></li>`).join('')}</ol>`

// ── 報告 ─────────────────────────────────────────────
export function reportPage({ category, date, html, toc, older, newer, others, points, index }) {
  const title = `${CAT[category].name} ${date}`
  const step = (r, label, mark) => (r ? `<a href="../${r.date}/" aria-label="${label} ${r.date}">${mark}</a>` : '<i></i>')
  const list = tocList(toc)
  const find = category === 'flight' ? '找航線' : '找股票'
  const show = category === 'flight' ? points.slice(0, 2).map(fare).filter((f) => f[2]).map((f) => ({ name: f[1], pct: f[2] })) : index
  return page({
    root: '../../../', kind: 'report', title, description: points[0] || title, script: 'report.js',
    body: `<nav class="r-bar"><a href="../../../" class="r-back">‹ 首頁</a><span class="r-step">${step(older, '前一份', '‹')}<b>${CAT[category].short} ${dayLabel(date)}</b>${step(newer, '後一份', '›')}</span><button type="button" class="r-tocbtn">目錄・${find}</button></nav>
<dialog class="r-sheet"><div><header><b>目錄</b><button type="button">關閉</button></header><input type="search" placeholder="${find}：${category === 'flight' ? '城市或機場代碼' : '代碼或名稱'}" aria-label="${find}" autocomplete="off"><div class="r-found"></div>${list}</div></dialog>
<div class="r-layout"><div class="tag" aria-hidden="true"><p class="leaf">${stamp(date)}</p>${show.length ? `<div class="idx">${cells(show)}</div>` : ''}</div><aside>${list}</aside><main>
<article class="r-doc" data-category="${category}" data-date="${date}">
${sections(html)}</article>
${others.length ? `<footer class="r-others">同一天：${others.map((r) => `<a href="../../${r.category}/${r.date}/">${CAT[r.category].short}</a>`).join('')}</footer>` : ''}
</main></div>`,
  })
}

// ── 文章 ─────────────────────────────────────────────
export function articlePage({ title, heading: sub, date, time, minutes, video, note, url, html, toc, summary, older, newer }) {
  const step = (a, label, mark) => (a ? `<a href="../${a.id}/" aria-label="${label}：${esc(a.title)}">${mark}</a>` : '<i></i>')
  const more = (a, label) => (a ? `<a href="../${a.id}/"><small>${label}</small>${esc(a.title)}</a>` : '')
  const head = `<header>
<h1>${phrase(title)}</h1>
${sub && sub !== title ? `<p class="a-sub">${esc(sub)}</p>` : ''}
<p class="a-meta"><time datetime="${date}T${time}+08:00">${date} ${time}</time> 發布 · 閱讀約 ${minutes} 分鐘</p>
${video ? `<${video.url ? `a href="${esc(video.url)}" target="_blank" rel="noopener noreferrer"` : 'div'} class="a-video"><small>▶ 原始影片${video.from.length ? `　${esc(video.from.join(' · '))}` : ''}</small>${esc(video.title)}</${video.url ? 'a' : 'div'}>` : ''}
</header>
`
  const end = `
<p class="a-end">${note ? `${esc(note)}<br>` : ''}<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">在 HackMD 看原文</a>　<a href="../">全部文章</a></p>
`
  // 每節的標題和內文分開，電腦版標題才能站在左邊
  const split = (s) => s.replace(/^(<h2 .*?<\/h2>)([\s\S]*)$/, '$1<div class="body">$2</div>')
  return page({
    root: '../../', kind: 'article', title, description: summary || title, script: 'article.js',
    body: `<nav class="r-bar"><a href="../../" class="r-back">‹ 首頁</a><span class="r-step">${step(older, '前一篇', '‹')}<b>${dayLabel(date)}</b>${step(newer, '後一篇', '›')}</span>${toc.length ? '<button type="button" class="r-tocbtn">目錄</button>' : '<i class="r-tocbtn"></i>'}<i class="a-bar"></i></nav>
<dialog class="r-sheet"><div><header><b>目錄</b><button type="button">關閉</button></header>${tocList(toc)}</div></dialog>
<main class="c-main"><p class="leaf" aria-hidden="true"><b>${+date.slice(8)}</b><span>${+date.slice(5, 7)} 月</span><span>星期${week(date)}</span></p><article class="r-doc a-doc">
${sections(headings(head + html + end), split)}</article>
<nav class="a-more" aria-label="前後篇">${more(newer, '後一篇')}${more(older, '前一篇')}</nav></main>`,
  })
}

// 文章列表：一天一張，跨年時把年份寫出來
export function articleIndex(items) {
  const dates = [...new Set(items.map((a) => a.date))]
  const year = (d) => d.slice(0, 4)
  return page({
    root: '../', kind: 'article', title: '文章', description: '訪談摘錄與文章', script: 'article.js',
    body: `<nav class="r-bar"><a href="../" class="r-back">‹ 首頁</a><b>全部文章</b><i class="r-tocbtn"></i></nav>
<main class="home a-index">
<input class="a-find" type="search" placeholder="找標題、頻道、摘要" aria-label="找文章" autocomplete="off">
${dates.map((date) => `<section class="day a-day"><h2 class="leaf"><time datetime="${date}"><b>${+date.slice(8)}</b><span>${year(date) === year(dates[0]) ? '' : `${year(date)} 年 `}${+date.slice(5, 7)} 月</span><span>星期${week(date)}</span></time>${ago(date)}</h2><div class="sheet"><div class="tiles">${items.filter((a) => a.date === date).map((a) => tile(a, '', 'a-tile')).join('\n')}</div></div></section>`).join('\n')}
<p class="r-dim r-none" hidden>沒有符合的文章。</p>
</main>`,
  })
}

// ── 首頁 ─────────────────────────────────────────────
// 把 n 篇平均分成每列最多 4 篇，不留只剩一篇的尾巴
const rowsOf = (n) => {
  const k = Math.ceil(n / 4)
  return Array.from({ length: k }, (_, i) => Math.floor((n + k - 1 - i) / k))
}
const SPANS = { 1: [4], 2: [2, 2], 3: [2, 1, 1], 4: [1, 1, 1, 1] }
// 手機兩欄：成對排，落單的那篇佔整列
const pair = (i, n) => (n % 2 && i === n - 1 ? 'mw' : i % 2 ? 'mr' : 'ml')
const ENOUGH = 8 // 首頁從最新一天往回取，湊到這麼多篇為止，一天不拆

export function homePage({ latest, days, articles = [] }) {
  const shown = []
  for (const date of [...new Set(articles.map((a) => a.date))]) {
    if (shown.flatMap((d) => d.items).length >= ENOUGH) break
    shown.push({ date, items: articles.filter((a) => a.date === date) })
  }
  const [now, ...before] = shown
  // 日期磚是全站最新的一天；當天還沒有文章時，看文章磚自己的發布時間
  const today = [now?.date, ...CATEGORIES.map((c) => latest[c.id].date)].filter(Boolean).sort().at(-1)

  const link = (id, date) => `<a href="r/${id}/${date}/" data-cat="${id}">${CAT[id].short}</a>`
  const when = (id) => `<span class="when"><time datetime="${latest[id].date}">${md(latest[id].date)}</time>${ago(latest[id].date)}</span>`
  const wall = (items, extra) => {
    let at = 0
    return rowsOf(items.length).flatMap((k, row) => (row % 2 ? [...SPANS[k]].reverse() : SPANS[k]).map((w) => {
      const i = at++
      return tile(items[i], 'a/', `w${w} ${pair(i + extra, items.length + extra)}`)
    })).join('\n')
  }
  const older = ({ date, items }) => {
    const reports = CATEGORIES.filter((c) => days[date]?.includes(c.id) && latest[c.id].date !== date)
    const first = items.slice(0, 3)
    const spans = { 1: [3], 2: [2, 1], 3: [1, 1, 1] }[first.length]
    return `<section class="wall day"><h2 class="leaf">${stamp(date)}${ago(date)}${reports.length ? `<span class="old">${reports.map((c) => link(c.id, date)).join('')}</span>` : ''}</h2>
${first.map((a, i) => tile(a, 'a/', `w${spans[i]} ${pair(i + 1, items.length + 1)}`)).join('\n')}
${wall(items.slice(3), 4)}</section>`
  }
  const idx = (id) => `<a class="idx i-${id}" href="r/${id}/${latest[id].date}/"><span class="cap"><b>${CAT[id].short}</b>${when(id)}</span>${cells(latest[id].index) || '<span class="cells"><span class="cell"><span>看報告</span></span></span>'}</a>`
  const report = (id) => `<a class="rep" id="new-${id}" href="r/${id}/${latest[id].date}/"><h2>${CAT[id].name}${when(id)}</h2><ul class="pts">${latest[id].points.map((p) => `<li>${tint(tintMarks(esc(p)))}</li>`).join('')}</ul></a>`
  const fares = latest.flight.points.map(fare).map((f) => `<tr><th>${esc(f[1]).replace('→', '<i>→</i>')}</th><td>${f[2]}</td><td>${esc(f[3] || '')}</td></tr>`).join('')

  const months = [...new Set(Object.keys(days).map((d) => d.slice(0, 7)))].sort().reverse()
  const month = (ym, i) => {
    const [y, m] = ym.split('-').map(Number)
    const pad = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
    return `<ul class="r-days" data-month="${ym}"${i ? ' hidden' : ''}>${'<li class="pad" aria-hidden="true"><span></span></li>'.repeat(pad)}${Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, n) => {
      const date = `${ym}-${String(n + 1).padStart(2, '0')}`
      const has = days[date]
      return `<li${has ? '' : ' class="off"'}><time datetime="${date}">${n + 1}</time><span>${has ? CATEGORIES.map((c) => (has.includes(c.id) ? link(c.id, date) : '<i></i>')).join('') : ''}</span></li>`
    }).join('')}</ul>`
  }
  return page({
    root: '', kind: 'home', title: SITE, description: '台股收盤觀察、美股收盤觀察、機票日報、訪談文章', script: 'home.js',
    body: `<header class="top"><h1>${SITE}</h1><nav aria-label="頁內"><a href="#new-tw">報告</a><a href="#archive">月曆</a><a href="a/" aria-label="全部文章">文章</a></nav></header>
<main class="home">
<section class="wall now">
<h2 class="leaf">${stamp(today)}${ago(today)}</h2>
${idx('tw')}
${now ? tile(now.items[0], 'a/', 'lead') : ''}
${now ? wall(now.items.slice(1), 0) : ''}
${report('tw')}
${idx('us')}
${report('us')}
<a class="rep fly" id="new-flight" href="r/flight/${latest.flight.date}/"><h2>機票日報${when('flight')}</h2><table class="fares"><tbody>${fares}</tbody></table></a>
</section>
${before.map(older).join('\n')}
<p class="all"><a href="a/">全部文章</a></p>
<section class="arch" id="archive"><h2>歷史報告</h2><div class="r-filters">
<div class="r-seg" role="group" aria-label="類別">${[{ id: '', short: '全部' }, ...CATEGORIES].map((c) => `<button type="button" data-cat="${c.id}" aria-pressed="${!c.id}">${c.short}</button>`).join('')}</div>
<div class="r-month"><button type="button" data-step="1" aria-label="較早的月份">‹</button><select aria-label="月份">${months.map((m) => `<option value="${m}">${m.slice(0, 4)} 年 ${+m.slice(5)} 月</option>`).join('')}</select><button type="button" data-step="-1" aria-label="較晚的月份">›</button></div>
</div>
<div class="wk" aria-hidden="true">${[...'日一二三四五六'].map((w) => `<span>${w}</span>`).join('')}</div>
${months.map(month).join('\n')}
<p class="r-dim r-none" hidden>這個月沒有這類報告。</p>
<nav class="r-legacy" aria-label="漲停分類"><b>漲停分類</b><div><a href="limitup/index.html">漲停族群</a><a href="limitup/nextday.html">隔日表現</a><a href="limitup/stats.html">統計分析</a></div></nav></section>
</main>`,
  })
}

// 用兩份清單重排首頁。報告清單還沒產生時先不動。
export function writeHome(out, write) {
  const load = (p) => (existsSync(join(out, p)) ? JSON.parse(readFileSync(join(out, p), 'utf8')) : null)
  const reports = load('r/list.json')
  if (reports) write('index.html', homePage({ ...reports, articles: load('a/list.json') || [] }))
}

export const notFoundPage = () => `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>找不到頁面</title><link rel="stylesheet" href="/assets/base.css"><link rel="stylesheet" href="/assets/wall.css"></head>
<body><div class="r-app"><p class="r-msg">找不到這個頁面。<br><a href="/">回首頁</a></p></div></body></html>
`
