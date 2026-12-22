// 找股票：輸入代碼或名稱，列出它出現在本篇哪些段落，點了直接跳過去
const text = (el) => el?.textContent.trim() || ''

function index(article) {
  const list = []
  let part = ''
  for (const el of article.querySelectorAll('h2, h3, .tb tbody tr, .xc li, li.sc')) {
    if (/^H[23]$/.test(el.tagName)) {
      part = text(el)
      if (/^\d{4}|[（(]\d{4}/.test(part)) list.push({ el, part: '', key: part })
    } else if (el.tagName === 'TR') {
      const id = el.querySelector('.id')
      const code = id?.querySelector('small')?.firstChild.textContent || ''
      list.push({ el, part, key: `${id?.firstChild?.textContent.trim() || text(id)} ${code}` })
    } else list.push({ el, part, key: text(el.querySelector('summary') || el.querySelector('b')) })
  }
  return list
}

export function setupFind(article, dialog) {
  const input = dialog.querySelector('input')
  const out = dialog.querySelector('.r-found')
  const toc = dialog.querySelector('.r-toc')
  let rows
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase()
    toc.hidden = !!q
    if (!q) return out.replaceChildren()
    rows ??= index(article)
    const hits = rows.filter((r) => r.key.toLowerCase().includes(q)).slice(0, 40)
    out.replaceChildren(...(hits.length ? hits.map((h) => {
      const b = document.createElement('button')
      b.type = 'button'
      const name = document.createElement('b')
      name.textContent = h.key
      b.append(name, ` ${h.part}`)
      b.addEventListener('click', () => {
        dialog.close()
        for (let d = h.el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true
        h.el.scrollIntoView({ block: 'center' })
        h.el.classList.add('hit')
        setTimeout(() => h.el.classList.remove('hit'), 2500)
      })
      return b
    }) : ['本篇的表格和條列中沒有']))
  })
}
