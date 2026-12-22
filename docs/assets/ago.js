// 日期旁的「今天／昨天／幾天前」，以讀者開啟的時間為準
const today = new Date().setHours(0, 0, 0, 0)
for (const el of document.querySelectorAll('[data-ago]')) {
  const days = Math.round((today - new Date(`${el.dataset.ago}T00:00:00`)) / 86400000)
  el.textContent = days <= 0 ? '今天' : days === 1 ? '昨天' : `${days} 天前`
}
