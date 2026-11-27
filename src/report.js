// Collects the data, lets Ollama phrase the German texts (with rule-based fallback) and renders the PDF.
import { analyse, nextPlan, fallbackTexts, buildPrompt, SYSTEM, DE, dDate } from './plan.js';
import { energy, burned, profileOk, bmiClass, ACTIVITY, GOALS } from './calories.js';
import { cfg, askJson } from './ollama.js';
import { makePdf } from './pdf.js';

const SEX = { m: 'männlich', f: 'weiblich', d: 'divers' };
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\W+/g, '_');

export async function buildReport(kind, p, sessions, { logoUrl, onStatus = () => {} } = {}) {
  const prof = p.profile, full = profileOk(prof), medical = kind === 'medical';
  const an = analyse(sessions), plan = nextPlan(an);
  const kc = prof?.weight > 0 ? burned(sessions, prof) : null, en = full ? energy(prof) : null;

  // Texts: Ollama if enabled and reachable, otherwise rule-based German fallback.
  let tx = fallbackTexts(p.name, an, plan, kc?.total), note = 'Texte regelbasiert erstellt (ohne KI).';
  const c = cfg();
  if (c.enabled) {
    try {
      onStatus('Ollama formuliert den Bericht … (kann bis zu einer Minute dauern)');
      const r = await askJson(SYSTEM, buildPrompt(kind, p, prof, an, plan, kc?.total));
      let used = 0;
      for (const k of Object.keys(tx)) if (typeof r[k] === 'string' && r[k].trim()) { tx[k] = r[k].trim(); used++; }
      if (!used) throw new Error('unbrauchbare Antwort');
      note = `Texte mit dem lokalen KI-Modell „${c.model}“ (Ollama) formuliert, auf Basis der Trainingsdaten.`;
    } catch (e) { note = `Ollama nicht verfügbar (${e.message}) – Texte regelbasiert erstellt.`; }
  }

  const today = new Date().toLocaleDateString('de-DE'), ss = [...sessions].sort((a, b) => b.ts - a.ts);
  const blob = await makePdf({
    title: medical ? 'Medizinischer Bericht: Trainingsverlauf' : 'Verlaufsbericht Rehabilitationstraining',
    subtitle: `Patient/in: ${p.name}   |   Erstellt am ${today}`, logoUrl,
    footer: 'RehabQuest · automatisch erstellt · kein Medizinprodukt',
    build(d) {
      d.h('Patientendaten');
      d.kv([
        ['Name', p.name],
        ['Alter / Geschlecht', full ? `${prof.age} Jahre / ${SEX[prof.sex]}` : 'nicht angegeben'],
        ['Größe / Gewicht', full ? `${prof.height} cm / ${prof.weight} kg` : 'nicht angegeben'],
        ...(full ? [['BMI', `${en.bmi.toFixed(1).replace('.', ',')} (${bmiClass(en.bmi)})`]] : []),
        ['Auswertungszeitraum', `${dDate(an.first)} bis ${dDate(an.lastTs)}`],
      ]);
      d.h('Zusammenfassung'); d.p(tx.zusammenfassung);

      d.h('Kennzahlen');
      d.kv([
        ['Trainingseinheiten', `${an.n}`],
        ['Gesamtdauer', `${Math.round(an.seconds / 60)} Minuten`],
        ['Erfasste Bewegungen', `${an.reps}`],
        ['Ø Bewegungsqualität', `${an.avgQ} %`],
        ...(kc ? [['Trainingsverbrauch (geschätzt)', `${kc.total} kcal gesamt, ${kc.week} kcal in den letzten 7 Tagen`]] : [['Kalorien', 'nicht berechnet (Gewicht fehlt im Profil)']]),
        ...(en ? [
          ['Grundumsatz (BMR)', `${en.bmr} kcal/Tag`],
          ['Gesamtumsatz pro Tag', `${en.tdee} kcal (${ACTIVITY.find(a => a.id === prof.activity)?.label.split(' (')[0] || 'leicht'} aktiv)`],
          ['Kalorienziel pro Tag', `${en.target} kcal (${GOALS.find(g => g.id === prof.goal)?.label.split(' (')[0] || 'Gewicht halten'})`],
        ] : []),
      ]);
      d.p('Kalorienwerte sind Schätzungen (Mifflin-St-Jeor-Formel, MET-Werte) und ersetzen keine Ernährungsberatung.', { size: 8, color: [90, 100, 115] });

      d.h('Verlauf der Bewegungsqualität');
      const rec = ss.slice(0, 12).reverse();
      d.bars(rec.map(s => s.quality), rec.map(s => new Date(s.ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })), 'Bewegungsqualität in Prozent je Einheit (grün ab 80 %, gelb 60 bis 79 %, rot darunter).');
      d.p(tx.verlauf);

      if (medical) {
        d.h('Auswertung je Übung');
        d.table([{ t: 'Übung', w: 72 }, { t: 'Einheiten', w: 22 }, { t: 'Ø Qualität', w: 28 }, { t: 'Trend', w: 24 }, { t: 'Bestwert', w: 28 }],
          Object.entries(an.per).filter(([, v]) => v.n).map(([g, v]) => [DE[g], v.n, `${v.avgQ} %`,
            v.trend === null ? 'offen' : `${v.trend > 0 ? '+' : ''}${v.trend} %-Pkt.`, g === 'balance' ? `${v.bestHold} s` : `${v.bestReps}`]));
      }
      d.h('Letzte Einheiten');
      d.table([{ t: 'Datum', w: 26 }, { t: 'Übung', w: 78 }, { t: 'Dauer', w: 20 }, { t: 'Score', w: 18 }, { t: 'Qualität', w: 20 }, { t: 'kcal', w: 12 }],
        ss.slice(0, 10).map(s => [dDate(s.ts), DE[s.game], `${s.dur} s`, s.score, `${s.quality} %`, kc ? kc.of(s) : '-']));

      d.h('Nächste Übungen');
      d.table([{ t: 'Übung', w: 50 }, { t: 'Status', w: 26 }, { t: 'Ziel', w: 46 }, { t: 'Begründung', w: 52 }], plan.map(x => [x.title, x.status, x.target, x.why]));
      d.p(tx.begruendung);

      if (medical) {
        d.h('Sicherheitshinweise');
        ['Training bei Schmerzen, Schwindel, Atemnot oder Unwohlsein sofort abbrechen.',
          'Übungen mit sicherem Stand und ausreichend Platz durchführen, bei Gleichgewichtsübungen eine Haltemöglichkeit bereithalten.',
          'Belastung und Ziele vor Änderungen mit der behandelnden Fachperson abstimmen.'].forEach(t => d.p('•  ' + t, { gap: 1.5 }));
        d.gap(2);
        d.p('Dieser Bericht wurde automatisch aus Trainingsdaten (kamerabasierte Bewegungserkennung) erstellt. Er ist ein Entwurf, enthält keine Diagnose und muss vor Verwendung von einer Ärztin/einem Arzt oder Therapeutin/Therapeuten geprüft werden.', { size: 8.5, color: [90, 100, 115] });
        d.sign('Datum, Ort', 'Unterschrift Therapeut/in bzw. Ärztin/Arzt');
      } else {
        d.h('Weiter so!'); d.p(tx.motivation);
      }
      d.gap(2); d.p(note, { size: 8, color: [90, 100, 115] });
    },
  });
  return { blob, note, name: `RehabQuest_${medical ? 'Medizinischer_Bericht' : 'Verlaufsbericht'}_${slug(p.name)}_${new Date().toISOString().slice(0, 10)}.pdf` };
}
