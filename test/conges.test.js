import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holidays, dayInfo, balanceAt, setLeave, monthView } from '../src/conges.js';

const closeTo = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < eps, `expected ${actual} to be close to ${expected}`);

test('holidays(2027) lists the 11 French public holidays', () => {
  const h = holidays(2027);
  assert.equal(h.size, 11);
  for (const iso of ['2027-01-01', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-08',
    '2027-05-17', '2027-07-14', '2027-08-15', '2027-11-01', '2027-11-11', '2027-12-25']) {
    assert.ok(h.has(iso), `missing ${iso}`);
  }
  assert.equal(h.get('2027-01-01'), "Jour de l'an");
  assert.equal(h.get('2027-03-29'), 'Lundi de Pâques');
  assert.equal(h.get('2027-05-06'), 'Ascension');
  assert.equal(h.get('2027-05-17'), 'Lundi de Pentecôte');
});

test('holidays(2026) has Easter Monday on 6 April', () => {
  assert.equal(holidays(2026).get('2026-04-06'), 'Lundi de Pâques');
});

test('dayInfo tells weekends, holidays and working days apart', () => {
  const sun = dayInfo('2026-12-13');
  assert.equal(sun.weekday, 7);
  assert.equal(sun.weekend, true);
  assert.equal(sun.working, false);

  const xmas = dayInfo('2026-12-25');
  assert.equal(xmas.holiday, 'Noël');
  assert.equal(xmas.working, false);

  const mon = dayInfo('2026-12-21');
  assert.equal(mon.weekday, 1);
  assert.equal(mon.working, true);
  assert.equal(mon.holiday, null);
});


test('balanceAt credits 25/12 day on the last day of each month from the start balance', () => {
  closeTo(balanceAt('2026-12-01', {}), 1.5);
  closeTo(balanceAt('2026-12-13', {}), 1.5);
  closeTo(balanceAt('2026-12-30', {}), 1.5);
  closeTo(balanceAt('2026-12-31', {}), 3.5833333333333335);
  closeTo(balanceAt('2027-01-31', {}), 5.666666666666667);
  assert.equal(balanceAt('2027-11-30', {}), 26.5);
});

test('balanceAt is null before the start date', () => {
  assert.equal(balanceAt('2026-11-30', {}), null);
});

test('balanceAt deducts leave at the end of the leave day, half days count 0.5', () => {
  const full = { '2026-12-24': 'full' };
  closeTo(balanceAt('2026-12-23', full), 1.5);
  closeTo(balanceAt('2026-12-24', full), 0.5);
  closeTo(balanceAt('2026-12-22', { '2026-12-22': 'am' }), 1.0);
  closeTo(balanceAt('2026-12-22', { '2026-12-22': 'pm' }), 1.0);
});

const XMAS_BOOKING_DAYS = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
  '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'];

test('setLeave books only working days in the range, skipping weekends and holidays', () => {
  const leaves = setLeave({}, '2026-12-21', '2027-01-01', 'full');
  assert.deepEqual(Object.keys(leaves).sort(), XMAS_BOOKING_DAYS);
  assert.ok(Object.values(leaves).every((k) => k === 'full'));
});

test('a booking larger than the balance makes it negative', () => {
  const leaves = setLeave({}, '2026-12-21', '2027-01-01', 'full');
  closeTo(balanceAt('2026-12-31', leaves), -4.416666666666667);
  closeTo(balanceAt('2027-01-31', leaves), -2.3333333333333335);
});

test('setLeave accepts the range in either order', () => {
  assert.deepEqual(
    setLeave({}, '2027-01-01', '2026-12-21', 'am'),
    setLeave({}, '2026-12-21', '2027-01-01', 'am'),
  );
});

test('setLeave leaves a weekend/holiday-only range unchanged', () => {
  assert.deepEqual(setLeave({}, '2026-12-25', '2026-12-27', 'full'), {});
});

test('setLeave ignores days before the start date', () => {
  const leaves = setLeave({}, '2026-11-25', '2026-12-02', 'full');
  assert.deepEqual(leaves, { '2026-12-01': 'full', '2026-12-02': 'full' });
});

test('setLeave with null removes leave and never mutates its input', () => {
  const before = { '2026-12-21': 'full', '2026-12-22': 'pm', '2026-12-28': 'am' };
  const snapshot = structuredClone(before);
  const after = setLeave(before, '2026-12-21', '2026-12-22', null);
  assert.deepEqual(after, { '2026-12-28': 'am' });
  assert.deepEqual(before, snapshot);
});

test('setLeave replaces an existing half day', () => {
  assert.deepEqual(setLeave({ '2026-12-22': 'am' }, '2026-12-22', '2026-12-22', 'pm'), { '2026-12-22': 'pm' });
});

function findDay(view, iso) {
  return view.weeks.flat().find((d) => d && d.iso === iso);
}

test('monthView lays out December 2026 as Monday-first weeks', () => {
  const view = monthView(2026, 12, {});
  assert.equal(view.year, 2026);
  assert.equal(view.month, 12);
  assert.equal(view.weeks[0][0], null);
  assert.equal(view.weeks[0][1].iso, '2026-12-01');
  assert.equal(view.weeks[0][1].weekday, 2);
  assert.ok(view.weeks.every((w) => w.length === 7));
  assert.equal(view.weeks.flat().filter(Boolean).length, 31);
  assert.equal(findDay(view, '2026-12-25').holiday, 'Noël');
  assert.equal(findDay(view, '2026-12-25').working, false);
  assert.equal(findDay(view, '2026-12-13').weekend, true);
});

test('monthView summarises accrual, leave taken and end balance', () => {
  const view = monthView(2026, 12, {});
  closeTo(view.accrued, 2.0833333333333335);
  assert.equal(view.taken, 0);
  closeTo(view.endBalance, 3.5833333333333335);
  closeTo(findDay(view, '2026-12-13').balance, 1.5);
});

test('monthView reflects booked leave per day and per month', () => {
  const leaves = setLeave({}, '2026-12-21', '2027-01-01', 'full');
  const dec = monthView(2026, 12, leaves);
  assert.equal(dec.taken, 8);
  closeTo(dec.endBalance, -4.416666666666667);
  assert.equal(findDay(dec, '2026-12-24').leave, 'full');
  closeTo(findDay(dec, '2026-12-24').balance, -2.5);
  assert.equal(findDay(dec, '2026-12-25').leave, null);

  const jan = monthView(2027, 1, leaves);
  assert.equal(jan.taken, 0);
  closeTo(jan.endBalance, -2.3333333333333335);
});

test('monthView counts half days as 0.5 taken', () => {
  const view = monthView(2027, 1, { '2027-01-04': 'am', '2027-01-05': 'full' });
  assert.equal(view.taken, 1.5);
});

test('monthView marks days before the start date with no balance', () => {
  const view = monthView(2026, 12, {}, { startDate: '2026-12-10' });
  const early = findDay(view, '2026-12-09');
  assert.equal(early.beforeStart, true);
  assert.equal(early.balance, null);
  assert.equal(findDay(view, '2026-12-10').beforeStart, false);
});
