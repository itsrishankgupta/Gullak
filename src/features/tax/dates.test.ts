import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COUNTRIES } from './countries.ts'
import { rollDates } from './dates.ts'
import { nextKeyDate, payBy } from './tax.ts'

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000)
const rolled = (code: keyof typeof COUNTRIES) => ({ ...COUNTRIES[code], dates: rollDates(COUNTRIES[code].dates) })

test('dates keep coming after the hand-checked table ends', () => {
  const india = rolled('in')
  assert.equal(nextKeyDate(india, at('2028-01-01T04:00:00Z'))?.date, '2028-03-15')
  const us = rolled('us')
  assert.equal(nextKeyDate(us, at('2027-10-01T12:00:00Z'))?.date, '2028-01-15')
  assert.equal(nextKeyDate(us, at('2029-10-01T12:00:00Z'))?.date, '2030-01-15')
})

test('rolled labels and tax years move with the date', () => {
  const us = rolled('us')
  const q4 = us.dates.find((d) => d.date === '2028-01-15')!
  assert.equal(q4.label, 'Q4 estimated tax for 2027')
  assert.equal(q4.year, '2027')
  const uk = rolled('gb')
  const pay = uk.dates.find((d) => d.date === '2029-01-31' && d.pay)!
  assert.equal(pay.year, '2027-28')
  assert.match(pay.label, /2027-28/)
})

test('no duplicate dates where the table already had them', () => {
  const dates = rollDates(COUNTRIES.in.dates)
  const keys = dates.map((d) => `${d.date}|${d.label}`)
  assert.equal(new Set(keys).size, keys.length)
})

test('a sale near the end of a year pays on that years date', () => {
  const uk = rolled('gb')
  assert.equal(payBy(uk, at('2027-04-04T12:00:00Z'))?.date, '2028-01-31')
  assert.equal(payBy(uk, at('2027-04-07T12:00:00Z'))?.date, '2029-01-31')
})
