// 文章頁的目錄；文章列表的篩選
const toc = document.querySelector('.r-sheet')
document.querySelector('.r-tocbtn')?.addEventListener('click', () => toc.showModal())
toc?.addEventListener('click', (e) => {
  if (e.target === toc || e.target.closest('a, header button')) toc.close()
})
document.querySelector('.a-find')?.addEventListener('input', (e) => {
  const words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean)
  let any = false
  for (const li of document.querySelectorAll('.a-list li')) {
    li.hidden = !words.every((w) => li.textContent.toLowerCase().includes(w))
    any ||= !li.hidden
  }
  document.querySelector('.r-none').hidden = any
})
