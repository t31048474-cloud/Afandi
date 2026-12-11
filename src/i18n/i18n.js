// Interface strings and content text selection for uz / ru / en / de.
// Dictionaries are flat: { "nav.yol": "Yoʻl", "subject.gradeForms": [...] }.

// Where a language has no string, the next one in its chain is shown instead.
const FALLBACK = { uz: ['ru'], ru: [], en: ['ru'], de: ['en', 'ru'] };
const GROUP = { uz: ' ', ru: ' ', en: ',', de: '.' };
const DECIMAL = { uz: ',', ru: ',', en: '.', de: ',' };

function pluralIndexRu(n) {
  const abs = Math.abs(Math.trunc(n));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return 0;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 1;
  return 2;
}

function pick(lang, get) {
  for (const l of [lang, ...(FALLBACK[lang] ?? ['ru'])]) {
    const value = get(l);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

export function createI18n(dicts, lang = 'ru') {
  const listeners = new Set();
  const api = {
    get lang() {
      return lang;
    },
    // Decimal separator for numbers shown in this language.
    get decimal() {
      return DECIMAL[lang] ?? ',';
    },
    setLang(next) {
      if (next === lang) return;
      lang = next;
      for (const fn of listeners) fn(lang);
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    t(key, params) {
      const raw = pick(lang, (l) => dicts[l]?.[key]) ?? key;
      if (typeof raw !== 'string' || !params) return raw;
      return raw.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
    },
    tx(obj) {
      if (!obj) return '';
      if (typeof obj === 'string') return obj;
      return pick(lang, (l) => obj[l]) ?? '';
    },
    txMissing(obj) {
      if (lang === 'ru' || typeof obj === 'string') return false;
      const value = obj?.[lang];
      return value === undefined || value === null || value === '';
    },
    plural(n, forms) {
      const resolved =
        typeof forms === 'string' ? Object.fromEntries(Object.keys(dicts).map((l) => [l, dicts[l]?.[forms]])) : forms;
      const list = pick(lang, (l) => resolved[l]) ?? [];
      if (lang === 'ru') return list[pluralIndexRu(n)] ?? list[list.length - 1] ?? '';
      if (lang === 'en' || lang === 'de') return (Math.abs(n) === 1 ? list[0] : (list[1] ?? list[0])) ?? '';
      return list[0] ?? '';
    },
    fmt(n) {
      const sign = n < 0 ? '-' : '';
      const digits = String(Math.abs(Math.trunc(n)));
      return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP[lang] ?? ' ');
    },
    // Amounts are stored as tanga and shown as pounds: the sign goes before the number,
    // and a debt reads −£800 with a real minus.
    money(n) {
      return (n < 0 ? '−£' : '£') + api.fmt(Math.abs(n));
    },
  };
  return api;
}
