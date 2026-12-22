// 頁面樣板。連結一律用相對路徑，放在網域根目錄或子路徑下都能用。
import { phrase } from './markdown.js'
import MarkdownIt from 'markdown-it'
import { tintMarks } from './dots.js'
import { CATEGORIES } from './source.js'

const esc = new MarkdownIt().utils.escapeHtml
const SHORT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.short]))
const NAME = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name]))
const dayLabel = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8)}（${'日一二三四五六'[new Date(`${iso}T00:00:00Z`).getUTCDay()]}）`
const monthLabel = (ym) => `${ym.slice(0, 4)} 年 ${+ym.slice(5)} 月`

const page = ({ root, title, description, script, body }) => `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="stylesheet" href="${root}assets/reader.css">
<script type="module" src="${root}assets/${script}"></script>
</head>
<body><div class="r-app">
${body}
</div></body>
</html>
`

const tocList = (toc, category) => `<ol class="r-toc">${toc.filter((h) => h.level > 1).map((h) =>
  `<li class="${h.part ? 'part' : `h${h.level}`}"><a href="#${h.id}">${category === 'flight' ? esc(h.text) : tintMarks(esc(h.text))}</a></li>`).join('')}</ol>`

export function reportPage({ category, date, html, toc, older, newer, others, points }) {
  const title = `${NAME[category]} ${date}`
  const step = (r, label, mark) => (r ? `<a href="../${r.date}/" aria-label="${label} ${r.date}">${mark}</a>` : '<i></i>')
  const list = tocList(toc, category)
  return page({
    root: '../../../', title, description: points[0] || title, script: 'report.js',
    body: `<nav class="r-bar">
<a href="../../../" class="r-back">‹ 首頁</a>
<span class="r-step">${step(older, '前一份', '‹')}<b>${SHORT[category]} ${dayLabel(date)}</b>${step(newer, '後一份', '›')}</span>
<button type="button" class="r-tocbtn">🔍 目錄</button>
</nav>
<dialog class="r-sheet"><div><header><b>目錄</b><button type="button">關閉</button></header><input type="search" placeholder="找股票：代碼或名稱" aria-label="找股票" autocomplete="off"><div class="r-found"></div>${list}</div></dialog>
<div class="r-layout"><aside>${list}</aside><main>
<article class="r-doc" data-category="${category}" data-date="${date}">
${html}</article>
${others.length ? `<footer class="r-others">同一天：${others.map((r) => `<a href="../../${r.category}/${r.date}/">${SHORT[r.category]}</a>`).join('')}</footer>` : ''}
</main></div>`,
  })
}

const tile = (a, root) => `<a class="r-card a-tile" href="${root}${a.id}/"><small>${esc(a.from || '文章')}</small><b>${phrase(a.title)}</b><span>${esc(a.summary)}</span><i>${a.minutes} 分鐘</i></a>`

// 文章按天分段；跨年時把年份寫出來
const byDay = (items, root, all = items) => [...new Set(items.map((a) => a.date))].map((date) => {
  const count = all.filter((a) => a.date === date).length
  return `<section class="a-day"><h3><time datetime="${date}">${date.slice(0, 4) === all[0].date.slice(0, 4) ? '' : `${date.slice(0, 4)} 年 `}${dayLabel(date)}</time><span data-ago="${date}"></span><small>${count} 篇</small></h3>
<div class="a-tiles">${items.filter((a) => a.date === date).map((a) => tile(a, root)).join('\n')}</div></section>`
}).join('\n')

export const homeArticles = (articles) => `<!--articles-->${articles.length ? `<section class="r-top" aria-label="最新文章"><header><h2>文章</h2><a href="a/">全部文章 ›</a></header>
${byDay(articles.slice(0, 3), 'a/', articles)}</section>` : ''}<!--/articles-->`

export function articlePage({ title, heading, date, minutes, video, note, url, html, toc, summary, older, newer }) {
  const step = (a, label, mark) => (a ? `<a href="../${a.id}/" aria-label="${label}：${esc(a.title)}">${mark}</a>` : '<i></i>')
  const list = tocList(toc)
  const more = (a, label) => (a ? `<a href="../${a.id}/"><small>${label}</small>${esc(a.title)}</a>` : '')
  return page({
    root: '../../', title, description: summary || title, script: 'article.js',
    body: `<nav class="r-bar">
<a href="../" class="r-back">‹ 文章</a>
<span class="r-step">${step(older, '前一篇', '‹')}<b>${dayLabel(date)}</b>${step(newer, '後一篇', '›')}</span>
${toc.length ? '<button type="button" class="r-tocbtn">目錄</button>' : '<i class="r-tocbtn"></i>'}
<i class="a-bar"></i></nav>
<dialog class="r-sheet"><div><header><b>目錄</b><button type="button">關閉</button></header>${list}</div></dialog>
<div class="r-layout a-layout"><aside>${list}</aside><main>
<article class="r-doc a-doc">
<header>
<h1>${phrase(title)}</h1>
${heading && heading !== title ? `<p class="a-sub">${esc(heading)}</p>` : ''}
<p class="a-meta">${date} · 約 ${minutes} 分鐘</p>
${video ? `<${video.url ? `a href="${esc(video.url)}" target="_blank" rel="noopener noreferrer"` : 'div'} class="a-video"><small>▶ 原始影片${video.from.length ? `　${esc(video.from.join(' · '))}` : ''}</small>${esc(video.title)}</${video.url ? 'a' : 'div'}>` : ''}
</header>
${html}
<p class="a-end">${note ? `${esc(note)}<br>` : ''}<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">在 HackMD 看原文</a></p>
</article>
<nav class="a-more">${more(newer, '後一篇')}${more(older, '前一篇')}</nav>
</main></div>`,
  })
}

export function articleIndex(items) {
  return page({
    root: '../', title: '文章', description: '訪談摘錄與文章', script: 'article.js',
    body: `<nav class="r-bar"><a href="../" class="r-back">‹ 首頁</a><b>文章</b><i class="r-tocbtn"></i></nav>
<main class="a-index">
<input class="a-find" type="search" placeholder="找標題、頻道、摘要" aria-label="找文章" autocomplete="off">
${byDay(items, '')}
<p class="r-dim r-none" hidden>沒有符合的文章。</p>
</main>`,
  })
}

export function homePage({ items, latest, articles = [] }) {
  const months = [...new Set(items.map((r) => r.date.slice(0, 7)))].sort().reverse()
  const cards = CATEGORIES.map((c) => {
    const l = latest[c.id]
    return `<a class="r-card" href="r/${c.id}/${l.date}/"><h2>${c.name}</h2>
<p class="r-date">${dayLabel(l.date)}<span data-ago="${l.date}"></span></p>
<ul>${l.points.map((p) => `<li><span>${c.id === 'flight' ? esc(p) : tintMarks(esc(p))}</span></li>`).join('')}</ul></a>`
  }).join('\n')
  const month = (ym, i) => {
    const days = [...new Set(items.filter((r) => r.date.startsWith(ym)).map((r) => r.date))].sort().reverse()
    return `<ul class="r-days" data-month="${ym}"${i ? ' hidden' : ''}>${days.map((date) =>
      `<li><time datetime="${date}">${dayLabel(date)}</time><span>${CATEGORIES.map((c) =>
        (items.some((r) => r.category === c.id && r.date === date)
          ? `<a href="r/${c.id}/${date}/" data-cat="${c.id}">${c.short}</a>` : '<i></i>')).join('')}</span></li>`).join('')}</ul>`
  }
  return page({
    root: '', title: '收盤觀察與日報', description: '台股收盤觀察、美股收盤觀察、機票日報', script: 'home.js',
    body: `<main class="r-home">
<h1>最新文章與報告</h1>
${homeArticles(articles)}
<h2 class="r-h">報告</h2>
<section class="r-latest" aria-label="最新報告">
${cards}
</section>
<nav class="r-legacy" aria-label="漲停分類"><b>漲停分類</b>
<a href="limitup/index.html">漲停族群</a><a href="limitup/nextday.html">隔日表現</a><a href="limitup/stats.html">統計分析</a></nav>
<section class="r-archive">
<h2>歷史報告</h2>
<div class="r-filters">
<div class="r-seg" role="group" aria-label="類別">${[{ id: '', short: '全部' }, ...CATEGORIES].map((c) =>
  `<button type="button" data-cat="${c.id}" aria-pressed="${!c.id}">${c.short}</button>`).join('')}</div>
<div class="r-month"><button type="button" data-step="1" aria-label="較早的月份">‹</button>
<select aria-label="月份">${months.map((m) => `<option value="${m}">${monthLabel(m)}</option>`).join('')}</select>
<button type="button" data-step="-1" aria-label="較晚的月份">›</button></div>
</div>
${months.map(month).join('\n')}
<p class="r-dim r-none" hidden>這個月沒有這類報告。</p>
</section>
</main>`,
  })
}

export const notFoundPage = () => `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>找不到頁面</title><link rel="stylesheet" href="/assets/reader.css"></head>
<body><div class="r-app"><p class="r-msg">找不到這個頁面。<br><a href="/">回首頁</a></p></div></body></html>
`
