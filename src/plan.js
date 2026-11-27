// Analysis of the sessions, deterministic next-exercise plan, German fallback texts and the Ollama prompt.
export const DE = {
  runner: 'City Runner (Ausweichen und Springen)',
  squat: 'Kraft-Level (Kniebeugen)',
  balance: 'Gleichgewicht (Einbeinstand)',
  walk: 'Geh-Mission (Marschieren auf der Stelle)',
};
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const holdOf = s => parseFloat((/([\d.]+)\s*s/.exec(s.extra || '') || [])[1]) || 0;

export function analyse(sessions) {
  const ss = [...sessions].sort((a, b) => a.ts - b.ts);
  const per = {};
  for (const g of Object.keys(DE)) {
    const l = ss.filter(s => s.game === g);
    const lastQ = avg(l.slice(-2).map(s => s.quality));
    const prevQ = avg(l.slice(-4, -2).map(s => s.quality));
    per[g] = {
      n: l.length, last: l[l.length - 1], lastQ, prevQ: l.length > 2 ? prevQ : null,
      trend: l.length > 2 ? Math.round(lastQ - prevQ) : null,
      avgQ: Math.round(avg(l.map(s => s.quality))),
      bestReps: Math.max(0, ...l.map(s => s.reps)), bestHold: Math.max(0, ...l.map(holdOf)),
    };
  }
  return {
    n: ss.length, first: ss[0]?.ts, lastTs: ss[ss.length - 1]?.ts,
    seconds: ss.reduce((a, s) => a + s.dur, 0), reps: ss.reduce((a, s) => a + s.reps, 0),
    avgQ: Math.round(avg(ss.map(s => s.quality))), per,
  };
}

const lim = (v, a, b) => Math.round(Math.min(b, Math.max(a, v)));

/** Rule-based progression: quality >= 80 % -> increase, 60-79 % -> keep, < 60 % -> reduce and consolidate technique. */
export function nextPlan(an) {
  return Object.entries(DE).map(([g, title]) => {
    const p = an.per[g], q = p.lastQ, l = p.last;
    let status, up = 0;
    if (!p.n) status = 'Einstieg';
    else if (q >= 80) { status = 'Steigern'; up = 1; } else if (q >= 60) status = 'Halten';
    else { status = 'Technik festigen'; up = -1; }
    const base = {
      squat: l ? l.reps : 6, balance: l ? (holdOf(l) || 8) : 8, walk: l ? l.reps : 30, runner: l ? l.dur / 60 : 1.5,
    }[g];
    const t = up > 0 ? 1.15 : up < 0 ? 0.8 : 1;
    const target = {
      squat: `${lim(base * t + (up > 0 ? 1 : 0), 5, 30)} Wiederholungen, 2 Sätze, 60 s Pause`,
      balance: `Haltezeit ${lim(base * t + (up > 0 ? 3 : 0), 5, 60)} s, 3 Versuche`,
      walk: `${lim(base * t + (up > 0 ? 5 : 0), 20, 120)} Schritte auf der Stelle`,
      runner: (m => `${String(m).replace('.', ',')} ${m === 1 ? 'Minute' : 'Minuten'}`)(Math.min(5, Math.max(1, Math.round(base * t * 2) / 2))),
    }[g];
    const why = {
      'Einstieg': 'Noch keine Daten vorhanden, daher ein vorsichtiger Einstieg.',
      'Steigern': `Bewegungsqualität zuletzt ${Math.round(q)} %, die Belastung kann leicht erhöht werden.`,
      'Halten': `Bewegungsqualität zuletzt ${Math.round(q)} %, Umfang beibehalten und Ausführung verbessern.`,
      'Technik festigen': `Bewegungsqualität zuletzt ${Math.round(q)} %, Umfang reduzieren; Technik vor Umfang, ggf. Rücksprache mit der Therapeutin/dem Therapeuten.`,
    }[status];
    return { game: g, title, status, target, why };
  });
}

export const dDate = ts => new Date(ts).toLocaleDateString('de-DE');
const dMin = s => `${Math.round(s / 60)} Min.`;

/** Fallback texts used when Ollama is off or unreachable. */
export function fallbackTexts(name, an, plan, kcal) {
  const ranked = Object.entries(an.per).filter(([, p]) => p.n).sort((a, b) => a[1].avgQ - b[1].avgQ);
  const weak = ranked[0], strong = ranked[ranked.length - 1];
  const trend = Object.entries(an.per).filter(([, p]) => p.trend !== null).map(([g, p]) =>
    `${DE[g]}: ${p.trend > 3 ? 'Verbesserung' : p.trend < -3 ? 'Verschlechterung' : 'gleichbleibend'} (${p.trend > 0 ? '+' : ''}${p.trend} Prozentpunkte)`);
  return {
    zusammenfassung: `${name} hat zwischen dem ${dDate(an.first)} und dem ${dDate(an.lastTs)} ${an.n} Trainingseinheiten absolviert `
      + `(Gesamtdauer ${dMin(an.seconds)}, ${an.reps} erfasste Bewegungen). Die durchschnittliche Bewegungsqualität beträgt ${an.avgQ} %.`
      + (kcal ? ` Der geschätzte Energieverbrauch durch das Training liegt bei ca. ${kcal} kcal.` : ''),
    verlauf: (trend.length ? `Verlauf der Bewegungsqualität (letzte Einheiten im Vergleich zu den vorherigen): ${trend.join('; ')}. ` : 'Für eine Verlaufsbewertung sind noch zu wenige Einheiten pro Übung vorhanden. ')
      + (weak && strong && weak[0] !== strong[0] ? `Die beste Ausführung zeigt sich bei „${DE[strong[0]]}“ (Ø ${strong[1].avgQ} %), der größte Übungsbedarf bei „${DE[weak[0]]}“ (Ø ${weak[1].avgQ} %).` : ''),
    begruendung: 'Die vorgeschlagenen Ziele ergeben sich aus der zuletzt erreichten Bewegungsqualität: ab 80 % wird die Belastung leicht gesteigert, zwischen 60 und 79 % beibehalten, darunter reduziert und die Technik gefestigt.',
    motivation: 'Regelmäßiges Training zahlt sich aus. Bleiben Sie dran und achten Sie auf eine saubere Ausführung.',
  };
}

export const SYSTEM = 'Du bist ein Assistenzsystem, das Texte für Physiotherapie-Berichte formuliert. Schreibe ausschließlich auf Deutsch, sachlich und verständlich. '
  + 'Nutze NUR die gelieferten Daten. Erfinde keine Zahlen, stelle keine Diagnosen, nenne keine Medikamente und schlage keine Übungen vor, die nicht in "naechste_uebungen" stehen. '
  + 'Antworte ausschließlich mit einem JSON-Objekt mit den String-Schlüsseln: zusammenfassung, verlauf, begruendung, motivation.';

export function buildPrompt(kind, p, prof, an, plan, kcal) {
  const data = {
    patient: { name: p.name, alter: prof?.age, geschlecht: { m: 'männlich', f: 'weiblich', d: 'divers' }[prof?.sex] },
    zeitraum: `${dDate(an.first)} bis ${dDate(an.lastTs)}`, einheiten: an.n, gesamtdauer_min: Math.round(an.seconds / 60), bewegungen: an.reps,
    durchschnittliche_qualitaet_prozent: an.avgQ, geschaetzter_kalorienverbrauch_kcal: kcal ?? 'nicht berechnet',
    pro_uebung: Object.entries(an.per).filter(([, v]) => v.n).map(([g, v]) => ({ uebung: DE[g], einheiten: v.n, durchschnitt_qualitaet: v.avgQ, trend_prozentpunkte: v.trend, beste_wiederholungen: v.bestReps, laengste_haltezeit_s: v.bestHold || undefined })),
    naechste_uebungen: plan.map(x => ({ uebung: x.title, status: x.status, ziel: x.target })),
  };
  const how = kind === 'medical'
    ? 'Schreibe für eine Therapeutin/einen Arzt: "zusammenfassung" = Kurzbefund der Trainingsdaten (3-4 Sätze), "verlauf" = beobachtende Beurteilung der Bewegungsqualität und ihres Verlaufs (4-5 Sätze, keine Diagnose), "begruendung" = Begründung der nächsten Übungen (3-4 Sätze), "motivation" = leerer String.'
    : 'Schreibe für den Patienten (freundlich, Sie-Form): "zusammenfassung" = 3 Sätze, "verlauf" = 3-4 Sätze zum Verlauf, "begruendung" = 2-3 Sätze zu den nächsten Übungen, "motivation" = 1-2 aufmunternde Sätze.';
  return `${how}\n\nDaten:\n${JSON.stringify(data, null, 1)}`;
}
