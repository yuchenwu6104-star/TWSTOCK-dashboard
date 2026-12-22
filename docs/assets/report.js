import { enhance } from './enhance.js'

const article = document.querySelector('.r-doc')
enhance(article, article.dataset)
// 表格加上固定表頭後高度會變，重新對準網址指定的段落
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()

const sheet = document.querySelector('.r-sheet')
document.querySelector('.r-tocbtn').addEventListener('click', () => sheet.showModal())
sheet.addEventListener('click', (e) => {
  if (e.target === sheet || e.target.closest('a, button')) sheet.close()
})
