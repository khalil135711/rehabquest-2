// Calorie calculator: BMR (Mifflin-St Jeor), daily energy need, and per-session exercise burn via MET values.
export const ACTIVITY = [
  { id: 'sedentary', f: 1.2, label: 'Sedentary (little movement)' },
  { id: 'light', f: 1.375, label: 'Light (1-3 training days/week)' },
  { id: 'moderate', f: 1.55, label: 'Moderate (3-5 training days/week)' },
  { id: 'high', f: 1.725, label: 'High (6-7 training days/week)' },
];
export const GOALS = [
  { id: 'lose', f: 0.85, label: 'Lose weight (about -15 %)' },
  { id: 'keep', f: 1, label: 'Maintain weight' },
  { id: 'gain', f: 1.1, label: 'Gain weight (about +10 %)' },
];
// Approximate MET values (Compendium of Physical Activities): light movement games vs. resistance / marching.
export const MET = { runner: 3.0, squat: 5.0, balance: 2.5, walk: 3.5 };

export const profileOk = p => !!(p && p.age > 0 && p.weight > 0 && p.height > 0 && p.sex);

export function bmr(p) {
  const base = 10 * p.weight + 6.25 * p.height - 5 * p.age;
  return Math.round(base + (p.sex === 'm' ? 5 : p.sex === 'f' ? -161 : -78));
}
export const bmi = p => p.weight / ((p.height / 100) ** 2);
export const bmiClass = v => v < 18.5 ? 'Untergewicht' : v < 25 ? 'Normalgewicht' : v < 30 ? 'Übergewicht' : 'Adipositas';

export function energy(p) {
  const act = ACTIVITY.find(a => a.id === p.activity) || ACTIVITY[1];
  const goal = GOALS.find(g => g.id === p.goal) || GOALS[1];
  const b = bmr(p), tdee = Math.round(b * act.f);
  // Never recommend eating below the basal metabolic rate.
  const target = Math.max(b, Math.round(tdee * goal.f));
  return { bmr: b, tdee, target, bmi: bmi(p) };
}

export const sessionKcal = (game, seconds, weightKg) => Math.round((MET[game] ?? 3) * weightKg * seconds / 3600);

export function burned(sessions, p, now = Date.now()) {
  if (!p || !(p.weight > 0)) return null;
  const k = s => sessionKcal(s.game, s.dur, p.weight);
  return {
    total: sessions.reduce((a, s) => a + k(s), 0),
    week: sessions.filter(s => now - s.ts < 7 * 864e5).reduce((a, s) => a + k(s), 0),
    of: k,
  };
}
