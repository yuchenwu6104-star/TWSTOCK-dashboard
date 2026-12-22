// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { parse, direction, columnKind } from './client/values.js'
import { render } from './markdown.js'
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
