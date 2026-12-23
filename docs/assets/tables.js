// 表格互動：點表頭排序、點列看完整資料。整頁共用一個監聽器與一個浮動視窗，內容點開時才產生。
import { columnKind, compare, parse } from './values.js'

const cells = (tr) => [...tr.cells].filter((c) => !/\b(?:go|vz)\b/.test(c.className))
const label = (th) => th.textContent.trim()
const states = new WeakMap()

function sortState(table, date) {
  if (states.has(table)) return states.get(table)
  const ths = cells(table.tHead.rows[0])
  const headers = ths.map(label)
  const rows = [...table.tBodies[0].rows].map((tr) => ({
    tr, values: cells(tr).map((td, c) => parse(td.textContent, date, headers[c])),
  }))
  const kinds = headers.map((h, c) => columnKind(h, rows.map((r) => r.values[c])))
  // 有些表產生時就排好了（四象限依成交額），還原時回到那個順序
  const col = ths.findIndex((th) => th.getAttribute('aria-sort') === 'descending')
  const initial = { col, dir: col < 0 ? 0 : -1 }
  const state = { rows, kinds, initial, ...initial }
  states.set(table, state)
  return state
}

// 數字欄先由大到小，文字欄先由小到大；第三次點擊還原
function sortBy(table, th, date) {
  const state = sortState(table, date)
  const ths = cells(table.tHead.rows[0])
  const col = ths.indexOf(th)
  const first = state.kinds[col] === 'num' ? -1 : 1
  if (state.col !== col) Object.assign(state, { col, dir: first })
  else if (state.dir === first) state.dir = -first
  else Object.assign(state, state.initial)
  const order = state.dir
    ? [...state.rows].sort((a, b) => compare(a.values[state.col], b.values[state.col], state.dir))
    : state.rows
  table.tBodies[0].append(...order.map((r) => r.tr))
  ths.forEach((h, c) => h.setAttribute('aria-sort', c !== state.col ? 'none' : state.dir > 0 ? 'ascending' : 'descending'))
}

const el = (tag, className, ...children) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children)
  return node
}
const button = (text, name, onClick) => {
  const b = el('button', '', text)
  b.type = 'button'
  b.setAttribute('aria-label', name)
  b.addEventListener('click', onClick)
  return b
}

// 這一列自己的圖，加上同一檔股票在本篇其他段落的走勢圖
function charts(tr, code) {
  const own = tr.querySelector('template')
  const article = tr.closest('article')
  const path = !own && code && [...article.querySelectorAll('template')].find((t) => t.closest('tr').querySelector('.id small')?.firstChild.textContent === code)
  const trace = code && [...article.querySelectorAll('.chs[data-code]')].find((c) => c.dataset.code === code)
  // 逐時軌跡已含名次，就不重複放 30 分鐘的名次圖
  const nodes = []
  if (own) nodes.push(own.content.cloneNode(true))
  if (trace) nodes.push(...[...trace.children].slice(0, own ? 1 : 2).map((n) => n.cloneNode(true)))
  else if (path?.content?.querySelector('.ch')) nodes.push(path.content.cloneNode(true))
  return nodes
}

function createSheet() {
  let current
  const title = el('h2')
  const list = el('dl')
  const chart = el('div', 'r-chart')
  const step = (way) => {
    const next = way < 0 ? current.previousElementSibling : current.nextElementSibling
    if (next) show(next)
  }
  const prev = button('‹', '上一列', () => step(-1))
  const next = button('›', '下一列', () => step(1))
  const dialog = el('dialog', 'r-row', el('header', '', title, prev, next, button('✕', '關閉', () => dialog.close())), chart, list)

  dialog.tabIndex = -1

  function show(tr) {
    current?.classList.remove('on')
    current = tr
    tr.classList.add('on')
    const ths = cells(tr.closest('table').tHead.rows[0])
    const name = tr.querySelector('.id').cloneNode(true)
    const sub = name.querySelector('small')
    sub?.querySelector('i')?.remove() // 小字裡附帶的成交額，清單裡本來就有
    const subText = sub?.textContent
    sub?.prepend(' ')
    title.replaceChildren(...name.childNodes)
    chart.replaceChildren(...charts(tr, subText))
    const all = cells(tr)
    list.replaceChildren(...all.filter((td) => !td.classList.contains('id') && td.textContent !== subText).map((td) => {
      const value = el('dd', [...td.classList].filter((c) => c === 'up' || c === 'down').join(' '), ...td.cloneNode(true).childNodes)
      const name = label(ths[all.indexOf(td)])
      return el('div', name.length + value.textContent.length > 17 ? 'wide' : '', el('dt', '', name), value)
    }))
    prev.disabled = !tr.previousElementSibling
    next.disabled = !tr.nextElementSibling
    dialog.scrollTop = 0
  }

  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close() })
  dialog.addEventListener('close', () => current.classList.remove('on'))

  // 內容已在最上方時往下滑可關閉
  let startY = null
  let moved = 0
  dialog.addEventListener('touchstart', (e) => {
    startY = dialog.scrollTop <= 0 ? e.touches[0].clientY : null
    moved = 0
  }, { passive: true })
  dialog.addEventListener('touchmove', (e) => {
    if (startY === null) return
    moved = Math.max(0, e.touches[0].clientY - startY)
    dialog.style.transform = moved ? `translateY(${moved}px)` : ''
  }, { passive: true })
  const release = () => {
    dialog.style.transform = ''
    if (moved > 80) dialog.close()
    startY = null
    moved = 0
  }
  dialog.addEventListener('touchend', release)
  dialog.addEventListener('touchcancel', release)

  document.querySelector('.r-app').append(dialog)
  return (tr) => {
    show(tr)
    dialog.showModal()
    dialog.focus() // 否則手機一打開，第一顆按鈕就會出現焦點框
  }
}

export function setupTables(article) {
  let open
  article.addEventListener('click', (e) => {
    const th = e.target.closest('.tb th[aria-sort]')
    if (th) return th.closest('table').tBodies[0] && sortBy(th.closest('table'), th, article.dataset.date)
    const tr = e.target.closest('.tb tbody tr')
    // 這個寬度下沒有隱藏欄位時，箭頭不會顯示，點列也就不必有反應
    if (!tr || e.target.closest('a') || !tr.querySelector('.go')?.getClientRects().length) return
    if (String(getSelection())) return
    open ??= createSheet()
    open(tr)
  })
}
