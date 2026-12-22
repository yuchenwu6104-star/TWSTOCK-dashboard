// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { parse, direction, columnKind } from './client/values.js'
import { render } from './markdown.js'
import { enhance } from './client/enhance.js'

const mount = (src, category = 'tw') => {
  const root = document.createElement('div')
  root.innerHTML = render(src).html
  enhance(root, { category, date: '2026-12-22' })
  return root
}
const col = (root, c) => [...root.querySelectorAll('.ts tbody tr')].map((r) => r.cells[c].textContent)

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
  const src = '| 代碼 | 名稱 | 收盤% | 說明 |\n|:-:|:-:|:-:|:--|\n| 1 | 甲 | +2.0 | 假跌停 −9.34% |\n| 2 | 乙 | — | x |\n| 3 | 丙 | −10.5 | y |\n| 4 | 丁 | +10.0 | z |'
  it('上色、靠右、凍結兩欄', () => {
    const root = mount(src)
    const cells = root.querySelector('.ts tbody tr').cells
    expect(cells[2].className).toBe('num up')
    expect(cells[3].querySelector('.down').textContent).toBe('−9.34%')
    expect(root.querySelector('.ts table').className).toBe('pair')
  })
  it('排序循環，空值永遠最後', () => {
    const root = mount(src)
    const button = root.querySelectorAll('.gh button')[2]
    button.click()
    expect(col(root, 1)).toEqual(['丁', '甲', '丙', '乙'])
    button.click()
    expect(col(root, 1)).toEqual(['丙', '甲', '丁', '乙'])
    button.click()
    expect(col(root, 1)).toEqual(['甲', '乙', '丙', '丁'])
  })
})
