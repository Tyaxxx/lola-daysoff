// Persistence adapter: localStorage (injected) plus JSON export/import.

export const STORAGE_KEY = 'conges-planner:v1';

const VERSION = 1;
const KINDS = new Set(['full', 'am', 'pm']);
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIso(iso) {
  if (!ISO_RE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// strict: throw on any invalid entry (import). Lenient: skip invalid entries (load),
// so one bad entry never wipes the rest on the next save.
function parseDocument(text, { strict = true } = {}) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Le fichier n'est pas un JSON valide.");
  }
  if (!data || typeof data !== 'object' || data.version !== VERSION) {
    throw new Error('Version de fichier non reconnue (attendu : 1).');
  }
  const { leaves } = data;
  if (!leaves || typeof leaves !== 'object' || Array.isArray(leaves)) {
    throw new Error('Le fichier ne contient pas de congés.');
  }
  const result = {};
  for (const [iso, kind] of Object.entries(leaves)) {
    let problem = null;
    if (!isValidIso(iso)) problem = `Date invalide : « ${iso} ».`;
    else if (!KINDS.has(kind)) problem = `Type de congé inconnu pour le ${iso} : « ${kind} ».`;
    if (!problem) result[iso] = kind;
    else if (strict) throw new Error(problem);
  }
  return result;
}

export function load(storage) {
  try {
    const text = storage.getItem(STORAGE_KEY);
    return text ? parseDocument(text, { strict: false }) : {};
  } catch {
    return {};
  }
}

// Returns false (never throws) when the storage refuses the write (quota, privacy mode).
export function save(storage, leaves) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, leaves }));
    return true;
  } catch {
    return false;
  }
}

export function toJson(leaves) {
  const sorted = Object.fromEntries(Object.entries(leaves).sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify({ version: VERSION, leaves: sorted }, null, 2);
}

export function fromJson(text) {
  return parseDocument(text);
}
