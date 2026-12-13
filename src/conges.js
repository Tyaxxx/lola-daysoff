// Pure leave-planning core: calendar, French public holidays, working days,
// leave edits and balances. No DOM. Dates are ISO strings 'YYYY-MM-DD' and all
// date math is done in UTC so time zones and DST can never shift a day.

export const DEFAULT_CONFIG = { startDate: '2026-12-01', startBalance: 1.5, monthlyAccrual: 25 / 12 };

const MS_PER_DAY = 86400000;

function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function toIso(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function isoOf(year, month, day) {
  return toIso(Date.UTC(year, month - 1, day));
}

function addDays(iso, n) {
  return toIso(parseIso(iso) + n * MS_PER_DAY);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Anonymous Gregorian algorithm (Meeus/Jones/Butcher).
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return isoOf(year, month, day);
}

const holidayCache = new Map();

export function holidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const easter = easterSunday(year);
  const entries = [
    [isoOf(year, 1, 1), "Jour de l'an"],
    [addDays(easter, 1), 'Lundi de Pâques'],
    [isoOf(year, 5, 1), 'Fête du Travail'],
    [isoOf(year, 5, 8), 'Victoire 1945'],
    [addDays(easter, 39), 'Ascension'],
    [addDays(easter, 50), 'Lundi de Pentecôte'],
    [isoOf(year, 7, 14), 'Fête nationale'],
    [isoOf(year, 8, 15), 'Assomption'],
    [isoOf(year, 11, 1), 'Toussaint'],
    [isoOf(year, 11, 11), 'Armistice 1918'],
    [isoOf(year, 12, 25), 'Noël'],
  ];
  const map = new Map(entries);
  holidayCache.set(year, map);
  return map;
}

export function dayInfo(iso) {
  const ms = parseIso(iso);
  const jsDay = new Date(ms).getUTCDay();
  const weekday = jsDay === 0 ? 7 : jsDay;
  const weekend = weekday >= 6;
  const holiday = holidays(Number(iso.slice(0, 4))).get(iso) ?? null;
  return { weekday, weekend, holiday, working: !weekend && holiday === null };
}

// Amounts are integers in 1/24 day internally: a month accrues 50, a full day is 24.
const UNITS_PER_DAY = 24;
const LEAVE_UNITS = { full: 24, am: 12, pm: 12 };

function configOf(config) {
  return { ...DEFAULT_CONFIG, ...config };
}

function toUnits(days) {
  return Math.round(days * UNITS_PER_DAY);
}

// Change in balance during the given day: month-end accrual minus leave taken.
function dayDelta(iso, leaves, accrualUnits) {
  let delta = 0;
  const [y, m, d] = iso.split('-').map(Number);
  if (d === daysInMonth(y, m)) delta += accrualUnits;
  const kind = leaves[iso];
  if (kind && dayInfo(iso).working) delta -= LEAVE_UNITS[kind] ?? 0;
  return delta;
}

function balanceUnitsAt(iso, leaves, cfg) {
  if (iso < cfg.startDate) return null;
  const accrual = toUnits(cfg.monthlyAccrual);
  let units = toUnits(cfg.startBalance);
  for (let cur = cfg.startDate; cur <= iso; cur = addDays(cur, 1)) {
    units += dayDelta(cur, leaves, accrual);
  }
  return units;
}

export function balanceAt(iso, leaves, config) {
  const units = balanceUnitsAt(iso, leaves, configOf(config));
  return units === null ? null : units / UNITS_PER_DAY;
}

export function setLeave(leaves, fromIso, toIso, kind, config) {
  const cfg = configOf(config);
  let [from, to] = fromIso <= toIso ? [fromIso, toIso] : [toIso, fromIso];
  if (from < cfg.startDate) from = cfg.startDate;
  const next = { ...leaves };
  for (let cur = from; cur <= to; cur = addDays(cur, 1)) {
    if (!dayInfo(cur).working) continue;
    if (kind) next[cur] = kind;
    else delete next[cur];
  }
  return next;
}

export function monthView(year, month, leaves, config) {
  const cfg = configOf(config);
  const accrual = toUnits(cfg.monthlyAccrual);
  const first = isoOf(year, month, 1);
  const count = daysInMonth(year, month);
  const last = isoOf(year, month, count);

  // Balance at the end of the day before the 1st (or start balance if the month holds the start date).
  let units = first > cfg.startDate ? balanceUnitsAt(addDays(first, -1), leaves, cfg) : toUnits(cfg.startBalance);
  let takenUnits = 0;
  const days = [];

  for (let d = 1; d <= count; d++) {
    const iso = isoOf(year, month, d);
    const info = dayInfo(iso);
    const beforeStart = iso < cfg.startDate;
    const kind = info.working && !beforeStart ? (leaves[iso] ?? null) : null;
    let balance = null;
    if (!beforeStart) {
      units += dayDelta(iso, leaves, accrual);
      if (kind) takenUnits += LEAVE_UNITS[kind] ?? 0;
      balance = units / UNITS_PER_DAY;
    }
    days.push({ iso, day: d, ...info, leave: kind, balance, beforeStart });
  }

  const weeks = [];
  let week = Array(days[0].weekday - 1).fill(null);
  for (const day of days) {
    week.push(day);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) weeks.push([...week, ...Array(7 - week.length).fill(null)]);

  return {
    year,
    month,
    weeks,
    accrued: last >= cfg.startDate ? accrual / UNITS_PER_DAY : 0,
    taken: takenUnits / UNITS_PER_DAY,
    endBalance: last >= cfg.startDate ? units / UNITS_PER_DAY : null,
  };
}
