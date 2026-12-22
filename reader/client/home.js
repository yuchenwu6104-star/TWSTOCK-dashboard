const lists = [...document.querySelectorAll('.r-days')]
const months = lists.map((l) => l.dataset.month)
const select = document.querySelector('.r-month select')
const steps = [...document.querySelectorAll('.r-month button')]
const cats = [...document.querySelectorAll('.r-seg button')]
const query = new URLSearchParams(location.search)
let month = months.includes(query.get('m')) ? query.get('m') : months[0]
let cat = cats.some((b) => b.dataset.cat === query.get('cat')) ? query.get('cat') : ''

function show() {
  const at = months.indexOf(month)
  select.value = month
  steps.forEach((b) => { b.disabled = !months[at + +b.dataset.step] })
  cats.forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === cat))
  let any = false
  lists.forEach((list, i) => {
    list.hidden = i !== at
    for (const li of list.children) {
      li.hidden = Boolean(cat) && !li.querySelector(`[data-cat="${cat}"]`)
      if (i === at && !li.hidden) any = true
      for (const slot of li.querySelector('span').children) slot.hidden = Boolean(cat) && slot.dataset.cat !== cat
    }
  })
  document.querySelector('.r-none').hidden = any
}
function go(next) {
  ({ month = month, cat = cat } = next)
  const q = new URLSearchParams()
  if (cat) q.set('cat', cat)
  if (month !== months[0]) q.set('m', month)
  history.replaceState(null, '', q.size ? `?${q}` : location.pathname)
  show()
}
select.addEventListener('change', () => go({ month: select.value }))
steps.forEach((b) => b.addEventListener('click', () => go({ month: months[months.indexOf(month) + +b.dataset.step] })))
cats.forEach((b) => b.addEventListener('click', () => go({ cat: b.dataset.cat })))
show()

const today = new Date().setHours(0, 0, 0, 0)
for (const el of document.querySelectorAll('[data-ago]')) {
  const days = Math.round((today - new Date(`${el.dataset.ago}T00:00:00`)) / 86400000)
  el.textContent = days <= 0 ? '今天' : days === 1 ? '昨天' : `${days} 天前`
}
