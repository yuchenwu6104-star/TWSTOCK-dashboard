import { setupTables } from './tables.js'

setupTables(document.querySelector('.r-doc'))

const toc = document.querySelector('.r-sheet')
document.querySelector('.r-tocbtn').addEventListener('click', () => toc.showModal())
toc.addEventListener('click', (e) => {
  if (e.target === toc || e.target.closest('a, button')) toc.close()
})
