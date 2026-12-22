import { parse, columnKind, direction, compare, isCodeHeader, isNameHeader } from './values.js'

const SIGNED_PCT = /(?<![\w.~～–-])[+\-−]\d[\d,]*(?:\.\d+)?%/g
const TONE = { 1: 'up', [-1]: 'down' }

// 文字欄裡夾帶的漲跌幅（例：「假跌停 −9.34%」）只替數字那段上色
function tintInline(td) {
  if (/量對帳/.test(td.textContent)) return
  const walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) nodes.push(walker.currentNode)
  for (const node of nodes) {
    const text = node.data
    const frag = document.createDocumentFragment()
    let at = 0
    for (const m of text.matchAll(SIGNED_PCT)) {
      if (!parseFloat(m[0].slice(1))) continue
      const span = document.createElement('span')
      span.className = m[0][0] === '+' ? 'up' : 'down'
      span.textContent = m[0]
      frag.append(text.slice(at, m.index), span)
      at = m.index + m[0].length
    }
    if (at) {
      frag.append(text.slice(at))
      node.replaceWith(frag)
    }
  }
}

function enhanceTable(wrap, { category, date }) {
  const scroller = wrap.querySelector('.ts')
  const table = scroller.querySelector('table')
  const body = table.tBodies[0]
  const ths = [...table.tHead.rows[0].cells]
  if (!body) return () => {}
  const headers = ths.map((th) => th.textContent.trim())
  const rows = [...body.rows].map((tr) => ({
    tr,
    cells: [...tr.cells].map((td, c) => parse(td.textContent, date, headers[c])),
  }))

  const pair = isCodeHeader(headers[0]) && isNameHeader(headers[1] || '')
  if (pair) table.classList.add('pair')

  const kinds = headers.map((h, c) => {
    const kind = columnKind(h, rows.map((r) => r.cells[c]))
    const longest = Math.max(...rows.map((r) => r.tr.cells[c].textContent.length), 0)
    const cls = kind === 'num' ? 'num' : kind === 'text' && longest > 14 ? 'long' : 'txt'
    ths[c].removeAttribute('style')
    ths[c].classList.add(cls)
    for (const { tr, cells } of rows) {
      const td = tr.cells[c]
      td.removeAttribute('style')
      td.classList.add(cls)
      if (category === 'flight') continue
      const tone = TONE[direction(cells[c], h)]
      if (tone) td.classList.add(tone)
      else if (cells[c].kind === 'text') tintInline(td)
    }
    return kind
  })

  // 頁面捲動時的固定表頭：橫向捲動容器裡的 thead 無法黏在視窗頂端，
  // 所以複製一份表頭放在容器外，寬度與橫向位置跟著本體走。
  const ghost = document.createElement('div')
  ghost.className = 'gh'
  const ghostTable = document.createElement('table')
  ghostTable.className = table.className
  ghostTable.append(table.tHead.cloneNode(true))
  ghost.append(ghostTable)
  wrap.prepend(ghost)
  table.tHead.setAttribute('aria-hidden', 'true')
  const ghostThs = [...ghostTable.tHead.rows[0].cells]

  let sort = { col: -1, dir: 0 }
  const applySort = (col) => {
    const first = kinds[col] === 'num' ? -1 : 1
    if (sort.col !== col) sort = { col, dir: first }
    else if (sort.dir === first) sort = { col, dir: -first }
    else sort = { col: -1, dir: 0 }
    const order = sort.dir
      ? [...rows].sort((a, b) => compare(a.cells[sort.col], b.cells[sort.col], sort.dir))
      : rows
    body.append(...order.map((r) => r.tr))
    ghostThs.forEach((th, c) => {
      th.setAttribute('aria-sort', c !== sort.col ? 'none' : sort.dir > 0 ? 'ascending' : 'descending')
    })
  }
  ghostThs.forEach((th, c) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.title = '點擊排序，第三次還原'
    button.append(...th.childNodes)
    button.addEventListener('click', () => applySort(c))
    th.append(button)
    th.setAttribute('aria-sort', 'none')
  })

  const syncScroll = () => {
    ghost.scrollLeft = scroller.scrollLeft
    wrap.classList.toggle('scrolled', scroller.scrollLeft > 1)
    wrap.classList.toggle('more', scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1)
  }
  // 鍵盤 Tab 到被遮住的表頭按鈕時，瀏覽器會捲動 ghost，本體要跟上
  const syncBack = () => {
    if (Math.abs(ghost.scrollLeft - scroller.scrollLeft) > 1) scroller.scrollLeft = ghost.scrollLeft
  }
  const syncWidth = () => {
    const widths = ths.map((th) => th.getBoundingClientRect().width)
    ghostTable.style.width = `${table.getBoundingClientRect().width}px`
    ghostThs.forEach((th, c) => { th.style.width = th.style.minWidth = th.style.maxWidth = `${widths[c]}px` })
    const height = table.tHead.getBoundingClientRect().height
    ghostTable.style.height = `${height}px`
    // 由本體往上疊（而非表頭用負 margin），表頭才會停在表格底部、不蓋到後文
    scroller.style.marginTop = `${-height}px`
    wrap.style.setProperty('--c0', `${widths[0]}px`)
    syncScroll()
  }
  scroller.addEventListener('scroll', syncScroll, { passive: true })
  ghost.addEventListener('scroll', syncBack, { passive: true })
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncWidth)
  observer?.observe(table)
  observer?.observe(scroller)
  return () => observer?.disconnect()
}

export function enhance(root, context) {
  const cleanups = [...root.querySelectorAll('.tw')].map((w) => enhanceTable(w, context))
  return () => cleanups.forEach((f) => f())
}
