// Economy constants (spec 5.1–5.2). Everything that pays or costs lives here.

export const REWARDS = {
  theory: { tanga: 10, bilim: 10 },
  homework: { tanga: 20, bilim: 20, firstTryMul: 1.5, hintMul: 0.5 },
  olympiadTask: { tanga: 10, bilim: 15 },
  olympiadSet: { tanga: 50, bilim: 50, perfectBonusTanga: 100 },
  mock: { tanga: 300, bilim: 150, placeBonus: [50, 30, 10] },
  streak: { 3: 30, 7: 150, 30: 1000 },
  riddle: { tanga: 20 },
  game: { perCorrect: 5, maxCombo: 3, dailyCap: 300, perfectBonus: 50 },
};

export const LEVEL_THRESHOLDS = [0, 100, 250, 500, 900, 1400, 2000, 2800, 3800, 5000];

export const PRICES = { rename: 100, streakFreeze: 200 };
