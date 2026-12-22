import './ago.js'

// 文章頁的目錄；文章列表的篩選
const toc = document.querySelector('.r-sheet')
document.querySelector('.r-tocbtn')?.addEventListener('click', () => toc.showModal())
toc?.addEventListener('click', (e) => {
  if (e.target === toc || e.target.closest('a, header button')) toc.close()
})
document.querySelector('.a-find')?.addEventListener('input', (e) => {
  const words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean)
  let any = false
  for (const card of document.querySelectorAll('.a-tile')) {
    card.hidden = !words.every((w) => card.textContent.toLowerCase().includes(w))
    any ||= !card.hidden
  }
  for (const day of document.querySelectorAll('.a-day')) day.hidden = !day.querySelector('.a-tile:not([hidden])')
  document.querySelector('.r-none').hidden = any
})

// 閱讀進度，以及目錄標出目前讀到哪一段
const doc = document.querySelector('.a-doc')
if (doc) {
  const bar = document.querySelector('.a-bar')
  const heads = [...doc.querySelectorAll('h2, h3')].filter((h) => h.id)
  const links = [...document.querySelectorAll('.r-toc a')]
  let queued = false
  const update = () => {
    queued = false
    const end = doc.offsetTop + doc.offsetHeight - innerHeight
    bar.style.transform = `scaleX(${end > 0 ? Math.min(1, Math.max(0, scrollY / end)) : 1})`
    const now = heads.findLast((h) => h.getBoundingClientRect().top < innerHeight * 0.3)
    for (const a of links) {
      const on = Boolean(now) && a.hash === `#${now.id}`
      if (on === a.hasAttribute('aria-current')) continue
      a.toggleAttribute('aria-current', on)
      if (on) a.closest('aside')?.scrollTo({ top: a.offsetTop - innerHeight / 3 })
    }
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update) } }
  addEventListener('scroll', queue, { passive: true })
  addEventListener('resize', queue)
  update()
}
