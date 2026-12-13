// DOM glue: renders monthView(), handles selection, navigation and persistence.
import { DEFAULT_CONFIG, balanceAt, monthView, setLeave } from './conges.js';
import { load, save, toJson, fromJson } from './store.js';

const START = DEFAULT_CONFIG.startDate;
const START_YEAR = Number(START.slice(0, 4));
const START_MONTH = Number(START.slice(5, 7));

const numberFmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const longDateFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDateFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFmt = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const LEAVE_LABELS = { full: 'congé journée', am: 'congé le matin', pm: "congé l'après-midi" };

const $ = (id) => document.getElementById(id);
const el = {
  todayBalance: $('today-balance'),
  todayDate: $('today-date'),
  monthTitle: $('month-title'),
  prev: $('prev-month'),
  next: $('next-month'),
  goToday: $('go-today'),
  gridBody: $('grid-body'),
  hover: $('hover-balance'),
  accrued: $('sum-accrued'),
  taken: $('sum-taken'),
  end: $('sum-end'),
  bar: $('action-bar'),
  count: $('selection-count'),
  exportBtn: $('export-btn'),
  importInput: $('import-input'),
  importError: $('import-error'),
};

function localTodayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function isoToDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function clampMonth(year, month) {
  if (year < START_YEAR || (year === START_YEAR && month < START_MONTH)) return [START_YEAR, START_MONTH];
  return [year, month];
}

function formatDays(value, { sign = false } = {}) {
  const text = numberFmt.format(value);
  return `${sign && value > 0 ? '+' : ''}${text} j`;
}

function setAmount(node, value, opts) {
  node.textContent = value === null ? '—' : formatDays(value, opts);
  node.classList.toggle('is-negative', value !== null && value < 0);
}

let today = localTodayIso();
let [todayYear, todayMonth] = clampMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)));

const SAVE_FAILED = 'Enregistrement impossible dans ce navigateur, pensez à exporter vos congés.';

// localStorage can be blocked (privacy settings, sandboxed iframes): fall back to memory.
function getStorage() {
  try {
    const storage = window.localStorage;
    storage.getItem('conges-planner:probe');
    return { storage, persistent: true };
  } catch {
    const map = new Map();
    return {
      storage: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) },
      persistent: false,
    };
  }
}

const { storage, persistent } = getStorage();

function showMessage(text) {
  el.importError.textContent = text;
  el.importError.hidden = false;
}

function persist() {
  if (!save(storage, state.leaves) || !persistent) showMessage(SAVE_FAILED);
}

const state = {
  leaves: load(storage),
  viewYear: todayYear,
  viewMonth: todayMonth,
  selection: null, // { anchor, focus }
};

let dragging = false;
let cursorIso = null; // the one day in the grid reachable with Tab (roving tabindex)

// ---------- Rendering ----------

function selectionRange() {
  if (!state.selection) return null;
  const { anchor, focus } = state.selection;
  return anchor <= focus ? [anchor, focus] : [focus, anchor];
}

function dayLabel(day) {
  const parts = [longDateFmt.format(isoToDate(day.iso))];
  if (day.holiday) parts.push(`férié : ${day.holiday}`);
  else if (day.weekend) parts.push('week-end');
  if (day.leave) parts.push(LEAVE_LABELS[day.leave]);
  if (day.beforeStart) parts.push('avant le début du suivi');
  return parts.join(', ');
}

function renderHeader() {
  const bal = balanceAt(today < START ? START : today, state.leaves);
  el.todayBalance.innerHTML = '';
  el.todayBalance.append(numberFmt.format(bal));
  const unit = document.createElement('span');
  unit.className = 'unit';
  unit.textContent = 'j';
  el.todayBalance.append(unit);
  el.todayBalance.parentElement.classList.toggle('is-negative', bal < 0);
  el.todayDate.textContent = `au soir du ${longDateFmt.format(isoToDate(today))}`;
}

function renderGrid() {
  const view = monthView(state.viewYear, state.viewMonth, state.leaves);
  const isos = view.weeks.flat().filter((d) => d && !d.beforeStart).map((d) => d.iso);
  if (!isos.includes(cursorIso)) cursorIso = isos.includes(today) ? today : isos[0];
  const range = selectionRange();
  const frag = document.createDocumentFragment();

  for (const week of view.weeks) {
    const tr = document.createElement('tr');
    for (const day of week) {
      const td = document.createElement('td');
      if (day) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'day';
        btn.dataset.iso = day.iso;
        btn.setAttribute('aria-label', dayLabel(day));
        btn.tabIndex = day.iso === cursorIso ? 0 : -1;
        const bookable = day.working && !day.beforeStart;
        if (bookable) btn.setAttribute('aria-pressed', 'false');
        else {
          btn.classList.add('day--off');
          btn.setAttribute('aria-disabled', 'true');
        }
        if (day.beforeStart) btn.classList.add('day--before');
        if (day.weekend) btn.classList.add('day--weekend');
        if (day.holiday) btn.classList.add('day--holiday');
        if (day.leave) btn.classList.add(`day--${day.leave}`);
        if (day.iso === today) {
          btn.classList.add('day--today');
          btn.setAttribute('aria-current', 'date');
        }
        if (range && day.iso >= range[0] && day.iso <= range[1] && bookable) {
          btn.classList.add('day--selected');
          btn.setAttribute('aria-pressed', 'true');
        }
        const num = document.createElement('span');
        num.className = 'day__num';
        num.textContent = day.day;
        btn.append(num);
        if (day.holiday) {
          const note = document.createElement('span');
          note.className = 'day__note';
          note.textContent = day.holiday;
          btn.append(note);
        }
        td.append(btn);
      }
      tr.append(td);
    }
    frag.append(tr);
  }
  el.gridBody.replaceChildren(frag);

  el.monthTitle.textContent = monthFmt.format(new Date(Date.UTC(view.year, view.month - 1, 1)));
  el.prev.disabled = view.year === START_YEAR && view.month === START_MONTH;
  setAmount(el.accrued, view.accrued, { sign: true });
  setAmount(el.taken, view.taken);
  setAmount(el.end, view.endBalance);
}

function renderSelection() {
  const range = selectionRange();
  if (!range) {
    el.bar.hidden = true;
    return;
  }
  const count = Object.keys(setLeave({}, range[0], range[1], 'full')).length;
  el.count.textContent = count === 0
    ? 'Aucun jour ouvré sélectionné'
    : `${count} jour${count > 1 ? 's' : ''} ouvré${count > 1 ? 's' : ''} sélectionné${count > 1 ? 's' : ''}`;
  el.bar.hidden = false;
}

function render({ keepFocus = true } = {}) {
  const focusedIso = keepFocus ? document.activeElement?.dataset?.iso : null;
  renderHeader();
  renderGrid();
  renderSelection();
  if (focusedIso) el.gridBody.querySelector(`[data-iso="${focusedIso}"]`)?.focus();
}

function showBalanceFor(iso) {
  const bal = balanceAt(iso, state.leaves);
  const date = shortDateFmt.format(isoToDate(iso));
  el.hover.replaceChildren();
  if (bal === null) {
    el.hover.textContent = `${date} : avant le début du suivi`;
    return;
  }
  const strong = document.createElement('strong');
  strong.textContent = formatDays(bal);
  strong.classList.toggle('is-negative', bal < 0);
  el.hover.append(`Solde au ${date} au soir : `, strong);
}

// ---------- Selection ----------

// Re-render the grid without losing keyboard focus on the current day.
function refreshGrid(focusIso = document.activeElement?.dataset?.iso) {
  renderGrid();
  renderSelection();
  if (focusIso) el.gridBody.querySelector(`[data-iso="${focusIso}"]`)?.focus();
}

function setSelection(anchor, focus) {
  state.selection = { anchor, focus };
  refreshGrid();
}

function clearSelection() {
  if (!state.selection) return;
  const inBar = el.bar.contains(document.activeElement);
  const { focus } = state.selection;
  state.selection = null;
  refreshGrid(inBar ? focus : undefined);
}

function applyKind(kind) {
  const range = selectionRange();
  if (!range) return;
  state.leaves = setLeave(state.leaves, range[0], range[1], kind === 'remove' ? null : kind);
  const focusIso = state.selection.focus;
  state.selection = null;
  render({ keepFocus: false });
  el.gridBody.querySelector(`[data-iso="${focusIso}"]`)?.focus();
  persist();
}

function dayButtonFrom(target) {
  const btn = target?.closest?.('.day');
  return btn && !btn.classList.contains('day--before') ? btn : null;
}

// Touch: a tap selects a day; a second tap on another day ends the range.
// Nothing happens on touchdown, so swiping over the grid scrolls the page.
let touchStart = null;

function onTap(iso) {
  const sel = state.selection;
  if (sel && sel.anchor === sel.focus && sel.anchor !== iso) setSelection(sel.anchor, iso);
  else if (sel && sel.anchor === iso && sel.focus === iso) clearSelection();
  else setSelection(iso, iso);
}

el.gridBody.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const btn = dayButtonFrom(e.target);
  if (!btn) return;
  if (e.pointerType !== 'mouse') {
    touchStart = { id: e.pointerId, iso: btn.dataset.iso, x: e.clientX, y: e.clientY };
    return;
  }
  e.preventDefault();
  btn.focus();
  // Release implicit touch capture so pointermove reports the day under the finger.
  if (btn.hasPointerCapture?.(e.pointerId)) btn.releasePointerCapture(e.pointerId);
  const iso = btn.dataset.iso;
  if (e.shiftKey && state.selection) setSelection(state.selection.anchor, iso);
  else setSelection(iso, iso);
  dragging = true;
});

el.gridBody.addEventListener('pointermove', (e) => {
  const btn = dayButtonFrom(document.elementFromPoint(e.clientX, e.clientY));
  if (!btn) return;
  if (e.pointerType === 'mouse' || dragging) showBalanceFor(btn.dataset.iso);
  if (dragging && state.selection && state.selection.focus !== btn.dataset.iso) {
    setSelection(state.selection.anchor, btn.dataset.iso);
  }
});

window.addEventListener('pointerup', (e) => {
  dragging = false;
  const t = touchStart;
  touchStart = null;
  if (!t || t.id !== e.pointerId) return;
  if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) return; // a swipe, not a tap
  const btn = el.gridBody.querySelector(`[data-iso="${t.iso}"]`);
  btn?.focus();
  showBalanceFor(t.iso);
  onTap(t.iso);
});
window.addEventListener('pointercancel', () => { dragging = false; touchStart = null; });

// Keyboard activation (Enter/Space) arrives as a click with detail === 0.
el.gridBody.addEventListener('click', (e) => {
  if (e.detail !== 0) return;
  const btn = dayButtonFrom(e.target);
  if (!btn) return;
  const iso = btn.dataset.iso;
  if (e.shiftKey && state.selection) setSelection(state.selection.anchor, iso);
  else setSelection(iso, iso);
});

el.gridBody.addEventListener('focusin', (e) => {
  const btn = e.target.closest('.day');
  if (!btn) return;
  showBalanceFor(btn.dataset.iso);
  if (btn.dataset.iso !== cursorIso) {
    el.gridBody.querySelector(`[data-iso="${cursorIso}"]`)?.setAttribute('tabindex', '-1');
    btn.tabIndex = 0;
    cursorIso = btn.dataset.iso;
  }
});

function shiftIso(iso, days) {
  const d = isoToDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const ARROW_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

el.gridBody.addEventListener('keydown', (e) => {
  const step = ARROW_STEPS[e.key];
  const btn = e.target.closest('.day');
  if (!step || !btn) return;
  e.preventDefault();
  const target = shiftIso(btn.dataset.iso, step);
  if (target < START) return;
  const y = Number(target.slice(0, 4));
  const m = Number(target.slice(5, 7));
  if (y !== state.viewYear || m !== state.viewMonth) {
    state.viewYear = y;
    state.viewMonth = m;
  }
  if (e.shiftKey && state.selection) state.selection = { ...state.selection, focus: target };
  else if (e.shiftKey) state.selection = { anchor: btn.dataset.iso, focus: target };
  refreshGrid(target);
});

el.bar.addEventListener('click', (e) => {
  const kind = e.target.closest('[data-kind]')?.dataset.kind;
  if (!kind) return;
  if (kind === 'cancel') clearSelection();
  else applyKind(kind);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') clearSelection();
});

// ---------- Navigation ----------

function goToMonth(year, month) {
  const [y, m] = clampMonth(year, month);
  state.viewYear = y;
  state.viewMonth = m;
  renderGrid();
  if (el.prev.disabled && document.activeElement === el.prev) el.next.focus();
}

el.prev.addEventListener('click', () => {
  const m = state.viewMonth === 1 ? 12 : state.viewMonth - 1;
  const y = state.viewMonth === 1 ? state.viewYear - 1 : state.viewYear;
  goToMonth(y, m);
});

el.next.addEventListener('click', () => {
  const m = state.viewMonth === 12 ? 1 : state.viewMonth + 1;
  const y = state.viewMonth === 12 ? state.viewYear + 1 : state.viewYear;
  goToMonth(y, m);
});

el.goToday.addEventListener('click', () => goToMonth(todayYear, todayMonth));

// ---------- Backup ----------

el.exportBtn.addEventListener('click', () => {
  const blob = new Blob([toJson(state.leaves)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `conges-${today}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});

el.importInput.addEventListener('change', async () => {
  const file = el.importInput.files?.[0];
  el.importInput.value = '';
  if (!file) return;
  el.importError.hidden = true;
  try {
    const leaves = fromJson(await file.text());
    const count = Object.keys(leaves).length;
    if (!window.confirm(`Remplacer tous vos congés actuels par les ${count} jours de ce fichier ?`)) return;
    state.leaves = leaves;
    state.selection = null;
    render();
    persist();
  } catch (err) {
    el.importError.textContent = `Import impossible. ${err.message}`;
    el.importError.hidden = false;
  }
});

// Keep "today" right when the tab stays open past midnight.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = localTodayIso();
  if (now === today) return;
  today = now;
  [todayYear, todayMonth] = clampMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)));
  render();
});

render();
if (!persistent) showMessage(SAVE_FAILED);
