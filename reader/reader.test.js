// @vitest-environment jsdom
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse, direction, columnKind } from './client/values.js'
import { phrase, render } from './markdown.js'
import { lineChart, timeline } from './charts.js'
import { build as buildArticles, parseNote, stored, sync } from './articles.js'
import { recolor, tintMarks } from './dots.js'
import { chips, etfGrid, supplier } from './lines.js'
import { setupFind } from './client/find.js'
import { stocks, tone } from './crosswalk.js'
import { setupTables } from './client/tables.js'

// jsdom 沒有版面與 dialog，補上測試需要的最小行為
Element.prototype.getClientRects = () => [{}]
HTMLDialogElement.prototype.showModal = function () { this.open = true }

const mount = (src, category = 'tw') => {
  const context = { category, date: '2026-12-22' }
  document.body.innerHTML = '<div class="r-app"><article></article></div>'
  const root = document.querySelector('article')
  Object.assign(root.dataset, context)
  root.innerHTML = render(src, context).html
  setupTables(root)
  return root
}
const names = (root) => [...root.querySelectorAll('.tb tbody .id')].map((td) => td.firstChild.textContent)

describe('values', () => {
  it.each([
    ['+2.82', 2.82], ['−13', -13], ['-3.1%', -3.1], ['5,074', 5074], ['13.22×', 13.22], ['98→111', 111],
    ['12→19 (-7)', 19], ['2.22/0.44', 2.22], ['$5,024', 5024], ['+94.2B', 94.2e9], ['820M', 820e6],
    ['−0.5→+1.2', 1.2], ['38,879.71', 38879.71], ['−127,973', -127973], ['4.5 ⚡量比異常', 4.5],
  ])('%s → %d', (s, v) => {
    expect(parse(s)).toMatchObject({ kind: 'num' })
    expect(parse(s).value).toBeCloseTo(v)
  })
  it.each([['—', 'empty'], ['', 'empty'], ['09:30', 'time'], ['2026-12-21', 'date'], ['1/4–1/9', 'date'],
    ['9 家上調', 'text'], ['假跌停 −9.34%', 'text'], ['連漲 9 日', 'text']])('%s is %s', (s, k) => {
    expect(parse(s).kind).toBe(k)
  })
  it('航班日期跨年：12 月排在隔年 1 月之前', () => {
    expect(parse('12/29–1/5', '2026-12-22').value).toBeLessThan(parse('1/4–1/9', '2026-12-22').value)
  })
  it('m/d 依欄位判斷是日期還是比例', () => {
    expect(parse('12/21（一）').kind).toBe('date')
    expect(parse('12/21', '2026-12-22', '日期').value).toBeLessThan(parse('1/5', '2026-12-22', '日期').value)
    expect(parse('12/21', '2026-12-22', '有量/總數').kind).toBe('num')
  })
  it('漲跌方向', () => {
    expect(direction(parse('+1.2'), '收盤%')).toBe(1)
    expect(direction(parse('1.2'), '收盤%')).toBe(1)
    expect(direction(parse('−1.2'), '收盤%')).toBe(-1)
    expect(direction(parse('0.00'), '收盤%')).toBe(0)
    expect(direction(parse('+69'), 'Δ名次')).toBe(0)
    expect(direction(parse('44.5'), '當沖%')).toBe(0)
    expect(direction(parse('3.82'), '漲跌比')).toBe(0)
    expect(direction(parse('38,879'), '開盤')).toBe(0)
  })
  it('代碼不是數值欄', () => expect(columnKind('代碼', [parse('2330')])).toBe('code'))
})

describe('markdown', () => {
  it('callout 三種寫法', () => {
    const html = render('> [!tldr]\n> - 甲\n\n> [!note] 標題\n> 內文\n\n> [!warning] 只有標題\n\n> 一般引用').html
    expect(html).toContain('callout c-tldr')
    expect(html).toContain('<li>甲</li>')
    expect(html).toMatch(/c-note.*標題.*<p>內文<\/p>/s)
    expect(html).toMatch(/c-warning.*只有標題/)
    expect(html).toContain('<blockquote>')
    expect(html).not.toContain('[!')
  })
  it('計數說明收合且原文完整', () => {
    const html = render('計數（收盤%）：前 10 檔：收紅 7／收黑 3／平盤 0，見 facts.json `a`').html
    expect(html).toMatch(/<details class="fold"><summary><b>計數說明<\/b> 收紅 7／收黑 3／平盤 0<\/summary><p>計數（收盤%）/)
  })
  it('不執行 HTML、去註解、保留 <br>', () => {
    const html = render('<!-- x -->a<br>b <img src=x onerror=alert(1)> <ticker> [y](javascript:alert(1))').html
    expect(html).not.toContain('<img')
    expect(html).not.toContain('x -->')
    expect(html).not.toContain('href="javascript')
    expect(html).toContain('a<br>')
    expect(html).toContain('&lt;ticker&gt;')
  })
  it('中文標點旁的粗體', () => {
    const html = render('今天。**只呈現結果。**今日 **A（1%）**同步，名單是**「甲」**等 2*3*4，**ADI（11/24）**IV 新高').html
    expect(html.match(/<strong>/g)).toHaveLength(4)
    expect(html).not.toContain('**')
  })
  it('Tier 分隔標題', () => {
    const { html, toc } = render('## ──── Tier 1 速讀 ────')
    expect(toc[0]).toMatchObject({ part: true, text: 'Tier 1 速讀' })
    expect(html).toContain('>Tier 1 速讀<')
  })
})

describe('table', () => {
  const src = '| 代碼 | 名稱 | 收盤% | 說明 |\n|:-:|:-:|:-:|:--|\n| 1 | 甲 | +2.0 | 假跌停 −9.34%，後續說明文字很長很長很長 |\n| 2 | 乙 | — | x |\n| 3 | 丙 | −10.5 | y |\n| 4 | 丁 | +10.0 | z |'
  it('上色、靠右、長文字與代碼不佔手機欄位', () => {
    const row = mount(src).querySelector('.tb tbody tr')
    expect(row.cells[0].classList.contains('m')).toBe(true)
    expect(row.cells[1].querySelector('small').textContent).toBe('1')
    expect(row.cells[2].className).toBe('num up')
    expect(row.cells[3].className).toBe('long m')
    expect(row.cells[3].querySelector('.down').textContent).toBe('−9.34%')
  })
  it('排序循環，空值永遠最後', () => {
    const root = mount(src)
    const button = root.querySelectorAll('.tb th button')[2]
    button.click()
    expect(names(root)).toEqual(['丁', '甲', '丙', '乙'])
    button.click()
    expect(names(root)).toEqual(['丙', '甲', '丁', '乙'])
    button.click()
    expect(names(root)).toEqual(['甲', '乙', '丙', '丁'])
  })
  it('點列看完整資料，可切換上下列', () => {
    const root = mount(src)
    root.querySelector('.tb tbody tr').cells[2].click()
    const sheet = document.querySelector('.r-row')
    expect(sheet.open).toBe(true)
    expect(sheet.querySelector('h2').textContent).toBe('甲 1')
    expect([...sheet.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['收盤%', '說明'])
    expect(sheet.querySelector('.wide dd').textContent).toContain('後續說明')
    sheet.querySelector('[aria-label="下一列"]').click()
    expect(sheet.querySelector('h2').textContent).toBe('乙 2')
  })
  it('只有表頭的表格不出錯', () => {
    const root = mount('| 航線 | 票價 |\n|--|--|\n')
    expect(() => root.querySelector('.tb th button').click()).not.toThrow()
  })
  it('儲存格內容不會變成 HTML', () => {
    const html = render('| <b>x</b> | 說明 |\n|--|--|\n| <img src=x> | a & <i>b</i> +1.0% |').html
    expect(html).not.toMatch(/<(?:b|img|i)[ >]/)
  })
})

describe('欄位取捨', () => {
  const phone = (header, row, rows = 5) => {
    const n = header.split('|').length
    const line = (s) => `|${s}|\n`
    const root = mount(line(header) + line(Array(n).fill('--').join('|')) + line(row).repeat(rows))
    return [...root.querySelector('.tb').tHead.rows[0].cells].filter((c) => !/\b(?:m|l|x|go)\b/.test(c.className)).map((c) => c.textContent)
  }
  it.each([
    ['代碼|名稱|族群|量比（自身）|相對市場|20日均(億)|名次 開→收|Δ名次|開盤%|收盤%|成交(億)|市值(億)', '8050|廣積|工業電腦|13.22×|13.67×|1.1|98→111|−13|+1.69|+7.24|14.9|143', ['名稱', '量比（自身）', '收盤%', '成交(億)']],
    ['族群|檔數|今日成交(億)|20日均(億)|族群量比|相對市場|平均Δ名次|平均漲跌%|上漲率%', '工業電腦|14|163|45|3.62×|3.51×|−46.4|−0.25|36', ['族群', '今日成交(億)', '相對市場', '平均漲跌%']],
    ['航線|航空公司|來回票價|出發日期|Google 評估|備註', 'TPE→沖繩|泰國越捷航空|$5,024|1/4–1/9|偏低 📉|低於門檻 $2,976 可能要分開買', ['航線', '來回票價', '出發日期']],
    ['象限|檔數|成交合計(億)|平均漲跌%', '量增漲|48|2,224|+4.56', ['象限', '檔數', '成交合計(億)', '平均漲跌%']],
  ])('%s', (header, row, want) => expect(phone(header, row)).toEqual(expect.arrayContaining(want)))
  it('窄表不收欄、列不可點', () => {
    expect(render('| 象限 | 檔數 |\n|--|--|\n| 甲 | 1 |').html).not.toContain('class="go"')
  })
  it('一兩列的寬統計表轉直式', () => {
    const cols = '分布|>+5%|+2~5%|0~+2%|平盤|−2~0%|−5~−2%|<−5%'
    expect(render(`|${cols}|\n|${'--|'.repeat(8)}\n|檔數|454|731|1,975|918|1,592|656|550|`).html).toContain('class="flip"')
  })
})

describe('四象限', () => {
  const head = '| 代碼 | 名稱 | 族群 | 量比（自身） | 相對市場 | Δ名次 | 開盤% | 收盤% | 成交(億) | 市值(億) | 當沖% |\n' + '|--'.repeat(11) + '|\n'
  const row = (n, x) => `| ${n} | 股${n} | 電子零組件-其他 | ${x}× | ${x}× | +86 | +1.69 | +7.24 | 38.5 | 1,210 | 41.9 |\n`
  const table = (name, note) => `### ${name}\n\n${head}${row(1, 12)}${row(2, 6)}${row(3, 3)}\n> [!note] ${name}\n> ${note}\n\n`
  const shown = (t) => [...t.tHead.rows[0].cells].filter((c) => !/\b(?:m|l|x|go)\b/.test(c.className)).map((c) => c.textContent)
  it('成交額固定一欄，呼應備註的欄位接在小字且彼此不重複', () => {
    const root = mount(table('📈 量增漲', '名次 136→50') + table('🔻 量增跌', '開 +0.76% 收 −1.51%') + table('📉 量縮跌', '族群欄為 PCB') + table('🔇 量縮漲', '鎖停'))
    const [a, b, c, d] = root.querySelectorAll('.tb')
    for (const t of [a, b, c, d]) expect(shown(t)).toEqual(['名稱', '量比（自身）', '收盤%', '成交(億)'])
    expect(a.querySelector('small').textContent).toBe('1 · Δ名次 +86')
    expect(b.querySelector('small').textContent).toBe('1 · 開盤% +1.69')
    expect(c.querySelector('small').textContent).toBe('1 · 電子零組件-其他')
    expect(d.querySelector('small').textContent).toBe('1 · 當沖% 41.9')
  })
  it('預設依成交額由大到小，點別欄再還原會回到這個順序', () => {
    const line = (n, turnover, close) => `| ${n} | 股${n} | 甲 | 1→2 | ${close} | ${turnover} |\n`
    const body = line(1, '38.5', '+3') + line(2, '1,210', '+1') + line(3, '—', '+4') + line(4, '96', '+2')
    const root = mount(`### 📈 量增漲\n\n| 代碼 | 名稱 | 族群 | 名次 開→收 | 收盤% | 成交(億) |\n${'|--'.repeat(6)}|\n${body}`)
    const t = root.querySelector('.tb')
    const names = () => [...t.tBodies[0].rows].map((r) => r.cells[1].firstChild.textContent).join('')
    const th = (name) => [...t.tHead.rows[0].cells].find((c) => c.textContent === name)
    expect(names()).toBe('股2股4股1股3')
    expect(th('成交(億)').getAttribute('aria-sort')).toBe('descending')
    for (const want of ['股3股1股4股2', '股2股4股1股3', '股2股4股1股3']) {
      th('收盤%').firstChild.click()
      expect(names()).toBe(want)
    }
    expect(th('成交(億)').getAttribute('aria-sort')).toBe('descending')
    th('成交(億)').firstChild.click()
    expect(names()).toBe('股1股4股2股3')
  })
  it('象限標題底下的其他表不重排', () => {
    const root = mount('### 量增跌\n\n| 時間 | 名次 | 累計成交(億) |\n|--|--|--|\n| 09:30 | 3 | 10 |\n| 10:00 | 2 | 20 |')
    expect(root.querySelector('.tb tbody td').textContent).toBe('09:30')
    expect(root.querySelector('[aria-sort=descending]')).toBeNull()
  })
  it('量比長條依倍數縮放，量縮時滿格為 1 倍', () => {
    const widths = (src) => [...mount(src).querySelectorAll('.bar')].map((x) => x.style.getPropertyValue('--w'))
    expect(widths(table('量增漲', ''))).toEqual(['100%', '50%', '25%'])
    expect(widths(`### 量縮跌\n\n${head}${row(1, 0.4)}${row(2, 0.5)}${row(3, 0.6)}`)).toEqual(['40%', '50%', '60%'])
  })
})

describe('美股對讀卡片', () => {
  it('結論在最前，個股一檔一行', () => {
    const root = mount('| 美股訊號 | 美股報告預期 | 台股今日實際 | 對讀 |\n|--|--|--|--|\n| MU −6.22% | 不確定 | 南亞科 +3.63%、華邦電 −1.97% | **反向** ⚠️（未補跌） |')
    const card = root.querySelector('.xc')
    expect(root.querySelector('table')).toBeNull()
    expect(card.classList.contains('x-against')).toBe(true)
    expect(card.firstChild.textContent).toBe('反向（未補跌）')
    expect([...card.querySelectorAll('li')].map((l) => l.textContent)).toEqual(['南亞科+3.63%', '華邦電−1.97%'])
    expect(card.querySelector('li .down').textContent).toBe('−1.97%')
  })
  it.each([
    ['2330 −0.88%、成交 819.8 億全市場第一', [['2330', '−0.88%、成交 819.8 億全市場第一']]],
    ['世芯-KY +7.30%；創意開 −4.99%、收 +1.18%', [['世芯-KY', '+7.30%'], ['創意', '開 −4.99%、收 +1.18%']]],
    ['🔒南電(L1) +3.59%、嘉澤 +8.09%', [['🔒南電(L1)', '+3.59%'], ['嘉澤', '+8.09%']]],
    ['南亞科 −9.89%，兩檔都在跌停價', [['南亞科', '−9.89%'], ['兩檔都在跌停價']]],
  ])('%s', (text, want) => expect(stocks(text).map((s) => (s.name ? [s.name, s.value] : [s.note]))).toEqual(want))
  it.each([['反向', 'against'], ['未兌現', 'against'], ['兌現，幅度小', 'with'], ['分化', 'mixed'], ['開盤兌現、收盤反向', 'mixed'], ['無一致方向', 'other']])(
    '%s → %s', (v, want) => expect(tone(v)).toBe(want))
})

describe('說明收合', () => {
  it('表格前後的口徑移到表後併成一個，分析文字不動', () => {
    const root = mount('## 甲\n\n篩選：市值 ≥ 30 億。\n\n今天的重點。\n\n| a | b |\n|--|--|\n| 1 | 2 |\n\n計數：收紅 1／收黑 0\n\n（樣本說明）\n\n> [!note] 備註\n> 內文')
    expect([...root.children].map((e) => e.className || e.tagName)).toEqual(['H2', 'P', 'tw', 'fold', 'callout c-note'])
    expect(root.querySelectorAll('.fold p')).toHaveLength(3)
    expect(root.querySelector('.fold').open).toBe(false)
  })
  it('開頭的資料日期收進資料新鮮度，警示保留', () => {
    const root = mount('# 標題\n\n快照 224 批\n\n- 一批不足\n\n> [!warning] 名單未入庫\n\n> [!note] 資料新鮮度\n> 內文\n\n---\n\n> [!tldr]\n> 摘要')
    expect(root.querySelector('details').textContent).toMatch(/快照 224 批[\s\S]*一批不足[\s\S]*內文/)
    expect(root.children[1].className).toContain('c-warning')
  })
  it('條列裡的長口徑括號變成註', () => {
    const root = mount('- 量能 −4.1%（全市場加總口徑，與上表指數成交金額口徑不同，只用於比較）')
    expect(root.querySelector('li .pn').textContent).toContain('只用於比較')
  })
})

describe('折線圖', () => {
  it('依實際時間定位，跨午夜與帶日期都接得上', () => {
    expect(timeline(['09:00', '09:15', '10:00'])).toEqual([0, 0.25, 1])
    expect(timeline(['22:00', '12/19 00:00', '02:00'])).toEqual([0, 0.5, 1])
  })
  it('缺值斷線、不補點；少於四點不畫', () => {
    const svg = lineChart({ title: 'x', labels: ['09:00', '09:30', '10:00', '10:30', '11:00'], texts: ['1', '2', '—', '4', '3'] })
    expect(svg.match(/<path d="([^"]*)"/)[1].match(/M/g)).toHaveLength(2)
    expect(lineChart({ title: 'x', labels: ['09:00', '09:30', '10:00'], texts: ['1', '2', '3'] })).toBe('')
  })
  const table = (head, rows) => `|${head}|\n|${'--|'.repeat(head.split('|').length)}\n${rows.map((r) => `|${r}|\n`).join('')}`
  const path = table('代碼|名稱|open|09:30|10:00|10:30|11:00|13:30|收盤%|成交(億)', ['6669|緯穎|28|34|33|32|26|10|+4.69|136', '2330|台積電|1|1|1|1|1|1|+3.29|604'])
  it('排名路徑：列內小圖，點開有大圖；別張表點同一檔也看得到', () => {
    const root = mount(`${path}\n${table('代碼|名稱|外資約當金額(億)|外資(張)|投信(張)|自營(張)|合計(張)|族群', ['6669|緯穎|−67.24|−4,052|+4,896|+1|+2|伺服器'])}`)
    const [a, b] = root.querySelectorAll('.tb')
    expect(a.querySelector('.vz svg')).not.toBeNull()
    expect(a.querySelector('.vz b').textContent).toBe('10')
    b.tBodies[0].rows[0].cells[1].click()
    const sheet = document.querySelector('.r-row')
    expect(sheet.querySelector('.r-chart .ch').textContent).toContain('34 09:30')
    expect([...sheet.querySelectorAll('dt')].map((d) => d.textContent)[0]).toBe('外資約當金額(億)')
  })
  it('個股軌跡畫圖並收合原表，資料仍在', () => {
    const root = mount('### 研華（2395）\n\n' + table('時間|名次|漲跌%|收盤價', ['開盤|—|+7.22|832', '09:01|5|+8.38|841', '09:10|12|+6.70|828', '09:15|13|+7.73|836', '10:30|12|+9.92|853']))
    expect(root.querySelectorAll('.chs[data-code="2395"] .ch')).toHaveLength(2)
    expect(root.querySelectorAll('details.fold tbody tr')).toHaveLength(5)
  })
  it('官方收盤列口徑不同，不連進快照線', () => {
    const root = mount(table('時段|時間(TW)|上漲比', ['a|22:30|19%', 'b|23:00|40%', 'c|00:00|60%', 'd|05:00|59%', '官方收盤|05:00|80%']))
    expect(root.querySelector('.ch .e').textContent).toBe('59%')
  })
  it('波動度只有最佳與最差，畫區間不畫線', () => {
    const root = mount(table('代碼|名稱|族群|名次標準差|最佳名次|最差名次|收盤%', ['3045|台灣大|電信|43.1|100|200|−0.78']))
    expect(root.querySelector('.rg i').getAttribute('style')).toBe('left:50%;right:0%')
    expect(root.querySelector('svg')).toBeNull()
  })
})

describe('密集條列', () => {
  it('供應鏈條列：摘要列與原文都在，取自己的漲跌', () => {
    expect(supplier('🟢 **3680 家登**（tier1｜rank 2/27）｜EUV 獨家 | 今日 +2.0%')).toEqual({ code: '3680', name: '家登', about: 'EUV 獨家', when: '今日', move: '+2.0%' })
    expect(supplier('本報告對應 **2026-12-21** session')).toBeNull()
    const li = mount('- 🟢 **3680 家登**（tier1｜rank 2/27）｜EUV 獨家 | 今日 −2.0%').querySelector('li.sc')
    expect(li.querySelector('summary .down').textContent).toBe('−2.0%')
    expect(li.textContent).toContain('rank 2/27')
  })
  it('類股 ETF 單行與不符格式的退路', () => {
    const line = '**類股 ETF**：' + ['XLC +1.0%', 'XLE +0.5%', 'XLI 0.00%', 'XLK −0.1%', 'IGV −0.2%', 'XLF −2.0%'].join('｜')
    expect(etfGrid(line).html.match(/<i /g)).toHaveLength(6)
    expect(etfGrid(line.replace('XLI 0.00%', 'XLI 持平'))).toBeNull()
  })
  it('籌碼摘要標資料日', () => expect(chips('**法人（2026-07-08，張）**：外資 -9,366（近5日 1）｜投信 +2,314')).toMatch(/07-08.*−9,366.*\+2,314/))
  it('找股票', () => {
    const root = mount('## 甲段\n\n| 代碼 | 名稱 | 收盤% |\n|--|--|--|\n| 2330 | 台積電 | +1 |')
    const dialog = document.createElement('dialog')
    dialog.innerHTML = '<input><div class="r-found"></div><ol class="r-toc"></ol>'
    setupFind(root, dialog)
    const ask = (v) => { dialog.querySelector('input').value = v; dialog.querySelector('input').dispatchEvent(new Event('input')); return dialog.querySelector('.r-found').textContent }
    expect(ask('台積')).toContain('甲段')
    expect(ask('9999')).toContain('沒有')
  })
})

describe('漲紅跌綠', () => {
  it('方向圓點對調', () => {
    expect(recolor('| 🟢 Semiconductors | 34 | +2.03% |')).toContain('🔴 Semi')
    expect(recolor('| 🔴 Capital Markets | XLF +0.90% | −1.81% |')).toContain('🟢 Capital')
    expect(recolor('半導體設備 🔴 負面（KLAC −3.21%）；記憶體 🟢 正面')).toBe('半導體設備 🟢 負面（KLAC −3.21%）；記憶體 🔴 正面')
  })
  it('可信度圓點與漲跌無關，改中性藍', () => {
    expect(recolor('- 🟢 **3680 家登**（tier1｜rank 2/27）｜EUV | 今日 −4.3%')).toContain('🔵 **3680')
    expect(recolor('🟢high／🟡medium／⚪low')).toBe('🔵high／🟡medium／⚪low')
    expect(recolor('| 9/14 | 🔴 **全場最關鍵** |')).toContain('⭐')
  })
  it('換色後供應鏈仍是一檔一行', () => expect(supplier(recolor('🟢 **3680 家登**（tier1）｜EUV | 今日 +2.0%')).code).toBe('3680'))
  it('折線在基準線上紅下綠，穿越處切開；名次不上色', () => {
    const o = { title: 'x', labels: ['09:00', '09:30', '10:00', '10:30'], texts: ['+2', '−2', '−1', '+1'] }
    const svg = lineChart({ ...o, base: 0 })
    expect(svg.match(/<path class="(?:up|down)"/g)).toHaveLength(2)
    expect(svg).toContain('<circle class="up"')
    expect(lineChart(o)).not.toMatch(/class="(?:up|down)"/)
  })
  it('🔻、📉 轉綠，屬性不動', () => expect(tintMarks('<b title="🔻">🔻</b>')).toBe('<b title="🔻"><span class="g-tri">🔻</span></b>'))
  it('長條跟著正負', () => expect(etfGrid('**類股 ETF**：' + ['A', 'B', 'C', 'D', 'E'].map((x) => `XL${x} +1.0%`).join('｜') + '｜XLF −2.0%').html).toContain('<i class="down"'))
  it('一格多個漲跌各自上色，帶註記的也算', () => {
    const root = mount('| 代碼 | 名稱 | 開%→收% | 今日漲跌% |\n|--|--|--|--|\n| 2330 | 台積電 | −5.22→+6.40 | +1.35* |')
    const [, , a, b] = root.querySelectorAll('tbody td')
    expect([a.querySelector('.down').textContent, a.querySelector('.up').textContent, b.querySelector('.up').textContent]).toEqual(['−5.22', '+6.40', '+1.35'])
  })
})

it('HackMD 筆記：標題、影片出處、AI 聲明分開排，內文不動', () => {
  const n = parseNote('---\ntype: x\n---\n\n# 標題\n\n> 原始影片：[A [b] | C](https://youtu.be/x) | 頻道 | 2026-12-21\n\n第一段\n\n## 小標\n\n第二段\n\n---\n\n*本文根據 YouTube 影片內容由 AI 整理生成，僅供參考。*\n')
  expect(n).toEqual({ heading: '標題', video: { title: 'A [b] | C', url: 'https://youtu.be/x', from: ['頻道', '2026-12-21'] }, body: '第一段\n\n## 小標\n\n第二段', note: '本文根據 YouTube 影片內容由 AI 整理生成，僅供參考。' })
  expect(parseNote('---\n\ntype: x\nyoutube\\_url: y\n------\n\n# 甲\n\n> 原始影片:片名 | 頻道\n\n文\n\n本文根據節目由 AI 整理。')).toEqual({ heading: '甲', video: { title: '片名', url: '', from: ['頻道'] }, body: '文', note: '本文根據節目由 AI 整理。' })
  expect(parseNote('# [甲](https://youtu.be/x)\n\n文\n</content>\n</invoke>')).toEqual({ heading: '甲', video: { title: '甲', url: 'https://youtu.be/x', from: [] }, body: '文', note: '' })
  expect(parseNote('# 甲\n\n> 原始影片：[[片](https://a.b/x)](https://a.b/x) | 台').video).toEqual({ title: '片', url: 'https://a.b/x', from: ['台'] })
  expect(parseNote('---\ntype: x\n---\n## 前情提要\n\n說明\n\n# 甲\n\n文').body).toBe('## 前情提要\n\n說明\n\n# 甲\n\n文')
  expect(parseNote('沒有標題\n\n內文').body).toBe('沒有標題\n\n內文')
})

it('文章公版：獨立引言有標記、逐字稿型不標；內文大標降級；圖片只收 https', () => {
  const few = render('「一句」\n\n甲\n\n乙\n\n丙\n\n# 又一個大標\n\n![圖](https://a.b/c.png)![壞](javascript:x)', { article: true })
  expect(few.html).toContain('<p class="q">')
  expect(few.html.replaceAll('<wbr>', '')).toContain('<h2 id="s1">又一個大標</h2>')
  expect(few.html.match(/<img/g)).toHaveLength(1)
  expect(render('「一」\n\n「二」\n\n甲', { article: true }).html).not.toContain('class="q"')
  expect(render('---\n\n留著\n\n---\n\n文', { article: true }).html).toContain('留著')
  expect(render('![圖](https://a.b/c.png)').html).not.toContain('<img')
})

it('標題斷詞：標點不落單、特殊字元有跳脫、文字不變', () => {
  const t = 'Apple 用「勇氣」拿掉耳機孔，<b>十年後'
  expect(phrase(t)).toContain('「勇氣」')
  expect(phrase(t)).not.toMatch(/<wbr>[，」]|<b>/)
  expect(phrase(t).replaceAll('<wbr>', '')).toBe('Apple 用「勇氣」拿掉耳機孔，&lt;b&gt;十年後')
})

it('文章同步：只收新發布的、單篇失敗不影響其他篇、按天分段、首頁一起重排', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'articles-'))
  const store = join(dir, 'store')
  const note = (shortId, publishedAt) => ({ shortId, title: `標題${shortId}`, publishedAt, publishLink: `https://hackmd.io/@x/${shortId}`, content: '摘要' })
  const notes = [note('d', '2027-01-01T01:00:00Z'), note('c', '2026-12-31T15:00:00Z'), note('b', '2026-12-31T10:00:00Z'), note('old', '2026-12-01T00:00:00Z')]
  let broken = true
  const asked = []
  const source = { list: async () => notes, text: async (id) => { asked.push(id); if (id === 'c' && broken) throw new Error('壞了'); return `# 標題${id}\n\n內文${id}` } }
  const opt = { store, source, since: '2026-12-10' }
  expect(await sync(opt)).toEqual({ added: ['標題d', '標題b'], failed: ['壞了'] })
  broken = false
  expect((await sync(opt)).added).toEqual(['標題c'])
  asked.length = 0
  expect(await sync(opt)).toEqual({ added: [], failed: [] })
  expect(asked).toEqual([])

  // 報告清單還沒有時不產生首頁；有了就把文章和報告排在一起
  expect(buildArticles(stored(store), dir)).toBe(3)
  expect(existsSync(join(dir, 'index.html'))).toBe(false)
  const index = readFileSync(join(dir, 'a/index.html'), 'utf8')
  expect(index.match(/<section class="day.*?<\/time>/gs).map((x) => x.replace(/<[^>]*>/g, ''))).toEqual(['11 月星期五', '312026 年 12 月星期四'])
  mkdirSync(join(dir, 'r'))
  const latest = Object.fromEntries(['tw', 'us', 'flight'].map((c) => [c, { date: '2027-01-02', points: ['重點 +1.2%'], index: [] }]))
  writeFileSync(join(dir, 'r/list.json'), JSON.stringify({ latest, days: { '2027-01-02': ['tw', 'us', 'flight'], '2026-12-31': ['tw'] } }))
  buildArticles(stored(store), dir)
  const home = readFileSync(join(dir, 'index.html'), 'utf8')
  // 日期磚是最新的一天，每塊文章磚標 HackMD 的發布時間（台北時間）
  expect(home).toMatch(/<h2 class="leaf"><time datetime="2027-01-02">/)
  for (const html of [home, index]) {
    expect(html).toContain('<time datetime="2027-01-01T09:00+08:00">1/1 09:00</time>')
    expect(html).toContain('12/31 23:00</time>')
    expect(html).not.toMatch(/\d+ 分鐘/)
  }
  expect(readFileSync(join(dir, 'a/c/index.html'), 'utf8')).toMatch(/2026-12-31 23:00<\/time> 發布 · 閱讀約 1 分鐘/)
  expect(home.match(/class="tile [^"]*" href="a\/[bcd]\/"/g)).toHaveLength(3)
  expect(home).toContain('<span class="up">+1.2%</span>')
  expect(home).toContain('href="r/tw/2026-12-31/"')
  rmSync(dir, { recursive: true })
})
