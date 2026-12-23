import { describe, expect, it } from 'vitest'
import { badPaths, changed, evaluate, usHolidays } from './checkpoint.js'

const days = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28']
const run = (time, vault, site = vault, twDays = days) => evaluate({
  now: Date.parse(`${time}+08:00`),
  reports: Object.entries(vault).map(([category, date]) => ({ category, date })),
  site: site && Object.fromEntries(Object.entries(site).map(([k, date]) => [k, { date }])),
  twDays,
}).map((i) => `${i.expected_date} ${i.status}`)
const all = (tw, us, flight) => ({ tw, us, flight })

describe('檢查點', () => {
  it.each([
    ['12/23 18:10 台股缺檔', '2026-12-23T18:12', all('2026-12-22', '2026-12-22', '2026-12-23'), undefined, ['2026-12-23 report_missing', '2026-12-22 ok', '2026-12-23 ok']],
    ['期限未到不算缺', '2026-12-23T17:30', all('2026-12-22', '2026-12-22', '2026-12-22'), undefined, ['2026-12-22 ok', '2026-12-22 ok', '2026-12-22 ok']],
    ['報告到了網站沒更新', '2026-12-23T18:12', all('2026-12-23', '2026-12-22', '2026-12-23'), all('2026-12-22', '2026-12-22', '2026-12-23'), ['2026-12-23 site_not_updated', '2026-12-22 ok', '2026-12-23 ok']],
    ['正式站讀不到', '2026-12-23T18:12', all('2026-12-23', '2026-12-22', '2026-12-23'), null, ['2026-12-23 site_not_updated', '2026-12-22 site_not_updated', '2026-12-23 site_not_updated']],
    ['美股 09:10 前不催、之後才算缺', '2026-12-24T09:12', all('2026-12-23', '2026-12-22', '2026-12-23'), undefined, ['2026-12-23 ok', '2026-12-23 report_missing', '2026-12-23 ok']],
    ['12/25 台股休市（行憲紀念日）', '2026-12-25T18:12', all('2026-12-24', '2026-12-24', '2026-12-25'), undefined, ['2026-12-24 holiday', '2026-12-24 ok', '2026-12-25 ok']],
    ['12/26 美股聖誕節休市', '2026-12-26T09:12', all('2026-12-24', '2026-12-24', '2026-12-25'), undefined, ['2026-12-24 holiday', '2026-12-24 holiday', '2026-12-25 ok']],
    ['休市期間仍會抓到之前的缺檔', '2026-12-27T09:12', all('2026-12-23', '2026-12-24', '2026-12-25'), undefined, ['2026-12-24 report_missing', '2026-12-24 holiday', '2026-12-25 holiday']],
  ])('%s', (_, time, vault, site, want) => expect(run(time, vault, site)).toEqual(want))
  it('證交所查不到時以平日判斷', () => {
    expect(run('2026-12-23T18:12', all('2026-12-22', '2026-12-22', '2026-12-23'), undefined, null)[0]).toBe('2026-12-23 report_missing')
  })
  it('NYSE 休市日', () => {
    expect(usHolidays(2026)).toEqual(['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25'])
    expect(usHolidays(2027)).toEqual(['2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'])
  })
  it('Windows 不能用的檔名', () => {
    const bad = ['a/con.txt', 'NUL', 'x/aux/b.md', 'com1.tar.gz', 'a:b.md', 'what?.md', 'dir./x', 'end ', 'q"q.md']
    expect(badPaths([...bad, 'a/shinetsu_con.txt', 'config.md', 'com10.txt', '.gitignore', 'console/x', '台股：觀察？.md'])).toEqual(bad)
  })
  it('只有檢查時間不同不算變動', () => {
    expect(changed({ checked_at: '1', overall: 'ok' }, { checked_at: '2', overall: 'ok' })).toBe(false)
    expect(changed({ checked_at: '1', overall: 'ok' }, { checked_at: '2', overall: 'problem' })).toBe(true)
    expect(changed(null, { overall: 'ok' })).toBe(true)
  })
})
