// Initial application state (spec 10.2). `settings.lang` lives here rather than in
// `profile` so the language toggle works before onboarding creates a profile.

// School grades the content covers; the pupil picks one at onboarding.
export const GRADES = [5, 6, 7, 8, 9, 10, 11];

export function initialState() {
  return {
    version: 1,
    profile: null,
    wallet: { tanga: 0, bilim: 0 },
    events: [],
    progress: {},
    inventory: {
      skins: ['oddiy'],
      accessories: [],
      equipped: { skin: 'oddiy', back: null, head: null },
      freezes: 0,
    },
    streak: { days: 0, lastDay: null, best: 0 },
    daily: { date: null, gameTanga: 0, riddleDone: false },
    settings: { theme: 'auto', sound: false, lang: 'ru' },
    study: { cards: {} },
  };
}
