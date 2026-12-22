import { setupFind } from './find.js'
import { setupTables } from './tables.js'

const article = document.querySelector('.r-doc')
const toc = document.querySelector('.r-sheet')
setupTables(article)
setupFind(article, toc)
document.querySelector('.r-tocbtn').addEventListener('click', () => toc.showModal())
toc.addEventListener('click', (e) => {
  if (e.target === toc || e.target.closest('a, header button')) toc.close()
})
