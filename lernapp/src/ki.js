// Lernwerk – KI-Anbindung (Claude API)
// Erstellt Probetests aus den Mitschriften und wertet die Antworten aus.

const Anthropic = require('@anthropic-ai/sdk');
const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');

const MODELLE = {
  'claude-opus-5-5': 'Claude Opus 5.5 – beste Qualität (empfohlen)',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5 – schneller und günstiger',
  'claude-haiku-5-5': 'Claude Haiku 5.5 – am günstigsten, einfache Tests',
};

const MAX_ANFRAGE_BYTES = 30 * 1024 * 1024; // API-Grenze: 32 MB pro Anfrage

function client(apiKey) {
  return new Anthropic({ apiKey, timeout: 15 * 60 * 1000 });
}

async function pruefeSchluessel(apiKey, modell) {
  try {
    await client(apiKey).models.retrieve(modell);
  } catch (err) {
    throw new Error(fehlertext(err));
  }
}

// ---------- Mitschriften in Inhaltsblöcke umwandeln ----------

async function materialBloecke(materialien) {
  const bloecke = [];
  let bytes = 0;
  for (const m of materialien) {
    const daten = fs.readFileSync(m.pfad);
    bytes += daten.length;
    if (bytes > MAX_ANFRAGE_BYTES) {
      throw new Error('Die aktiven Mitschriften sind zusammen zu groß (über 30 MB). Bitte einige Dateien deaktivieren.');
    }
    const titel = m.name;
    if (m.endung === '.pdf') {
      bloecke.push({
        type: 'document',
        title: titel,
        source: { type: 'base64', media_type: 'application/pdf', data: daten.toString('base64') },
      });
    } else if (m.endung === '.docx') {
      const { value } = await mammoth.extractRawText({ buffer: daten });
      bloecke.push({ type: 'document', title: titel, source: { type: 'text', media_type: 'text/plain', data: value || '(leer)' } });
    } else if (m.endung === '.txt' || m.endung === '.md') {
      bloecke.push({ type: 'document', title: titel, source: { type: 'text', media_type: 'text/plain', data: daten.toString('utf8') || '(leer)' } });
    } else {
      const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }[m.endung];
      bloecke.push({ type: 'text', text: `Mitschrift (Bild): ${titel}` });
      bloecke.push({ type: 'image', source: { type: 'base64', media_type: mime, data: daten.toString('base64') } });
    }
  }
  // Mitschriften stehen vorne und werden gecacht – die Auswertung nutzt denselben Anfang.
  if (bloecke.length) bloecke[bloecke.length - 1].cache_control = { type: 'ephemeral' };
  return bloecke;
}

function kursBeschreibung(kurs) {
  return [
    `Fach: ${kurs.fach || 'nicht angegeben'}`,
    `Schulform: ${kurs.schulform || 'Gymnasium'}`,
    kurs.bundesland ? `Bundesland: ${kurs.bundesland}` : null,
    `Jahrgangsstufe: ${kurs.jahrgang || 'nicht angegeben'}`,
    `Themenbereich: ${kurs.themenbereich || 'nicht angegeben'}`,
    kurs.schwerpunkt ? `Schwerpunkt / Kursart: ${kurs.schwerpunkt}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

const SYSTEM = `Du bist eine erfahrene Gymnasiallehrkraft in Deutschland und erstellst und korrigierst Probetests und Probeklausuren für Schülerinnen und Schüler.

Grundsätze:
- Grundlage sind die hochgeladenen Mitschriften der Schülerin / des Schülers. Prüfe nur, was dort behandelt wurde oder sich direkt daraus ergibt. Erfinde keine Inhalte, die über den Unterrichtsstoff hinausgehen.
- Arbeite mit den drei Anforderungsbereichen nach den KMK-Bildungsstandards und den üblichen Operatoren des Faches:
  • AFB I (Reproduktion): wiedergeben, nennen, beschreiben, darstellen, berechnen nach bekanntem Verfahren …
  • AFB II (Reorganisation und Transfer): erklären, erläutern, analysieren, anwenden, vergleichen, einordnen …
  • AFB III (Reflexion und Problemlösung): beurteilen, bewerten, erörtern, begründet Stellung nehmen, entwickeln, überprüfen …
- Der Operator jeder Aufgabe muss zum Anforderungsbereich passen.
- Schreibe in klarem, schülergerechtem Deutsch passend zur Jahrgangsstufe.
- Formeln schreibst du gut lesbar als Text mit Unicode (z. B. x², √x, ½, ≤, π, Δ, →), nicht als LaTeX.
- Hinweise und Rückmeldungen sind ermutigend, konkret und zeigen den richtigen Lösungsweg, ohne herablassend zu sein.`;

// ---------- Schemas für strukturierte Ausgabe ----------

const TEST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['titel', 'einleitung', 'bearbeitungszeit_minuten', 'aufgaben'],
  properties: {
    titel: { type: 'string' },
    einleitung: { type: 'string', description: 'Kurze Hinweise zur Bearbeitung für die Schüler.' },
    bearbeitungszeit_minuten: { type: 'integer' },
    aufgaben: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'nummer', 'anforderungsbereich', 'operator', 'thema', 'aufgabenstellung', 'art', 'optionen',
          'punkte', 'ist_wiederholung', 'bezug_schwaeche_id', 'hinweis', 'musterloesung', 'bewertungskriterien',
        ],
        properties: {
          nummer: { type: 'string', description: 'z. B. "1", "2a", "2b"' },
          anforderungsbereich: { type: 'string', enum: ['I', 'II', 'III'] },
          operator: { type: 'string' },
          thema: { type: 'string', description: 'Kurzes Unterthema, z. B. "Ableitungsregeln"' },
          aufgabenstellung: { type: 'string', description: 'Vollständige Aufgabenstellung inkl. benötigter Materialien/Werte. Absätze mit Leerzeilen, Aufzählungen mit "- ".' },
          art: { type: 'string', enum: ['offen', 'kurzantwort', 'rechnung', 'multiple_choice'] },
          optionen: { type: 'array', items: { type: 'string' }, description: 'Nur bei multiple_choice die Antwortmöglichkeiten, sonst leer.' },
          punkte: { type: 'integer' },
          ist_wiederholung: { type: 'boolean', description: 'true, wenn die Aufgabe gezielt eine frühere Schwäche übt.' },
          bezug_schwaeche_id: { type: 'string', description: 'ID der geübten Schwäche oder leer.' },
          hinweis: { type: 'string', description: 'Bei Wiederholungsaufgaben: Hinweis, wie man es richtig angeht (ohne die Lösung zu verraten). Sonst leer.' },
          musterloesung: { type: 'string' },
          bewertungskriterien: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

const AUSWERTUNG_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['zusammenfassung', 'aufgaben', 'staerken', 'schwaechen', 'gemeisterte_schwaechen', 'naechste_schritte'],
  properties: {
    zusammenfassung: { type: 'string' },
    aufgaben: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nummer', 'erreichte_punkte', 'bewertung', 'rueckmeldung', 'fehler', 'richtiger_weg'],
        properties: {
          nummer: { type: 'string' },
          erreichte_punkte: { type: 'number' },
          bewertung: { type: 'string', enum: ['richtig', 'teilweise', 'falsch', 'nicht_bearbeitet'] },
          rueckmeldung: { type: 'string', description: 'Was war gut, was fehlt oder ist falsch – direkt an die Schülerin/den Schüler.' },
          fehler: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['fehlerart', 'beschreibung'],
              properties: { fehlerart: { type: 'string' }, beschreibung: { type: 'string' } },
            },
          },
          richtiger_weg: { type: 'string', description: 'Wie man die Aufgabe richtig löst (Schritt für Schritt), leer wenn voll richtig.' },
        },
      },
    },
    staerken: { type: 'array', items: { type: 'string' } },
    schwaechen: {
      type: 'array',
      description: 'Verallgemeinerte Schwächen für das Lernprofil – je Thema und Fehlerart nur einmal.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['thema', 'fehlerart', 'anforderungsbereich', 'beschreibung', 'empfehlung'],
        properties: {
          thema: { type: 'string' },
          fehlerart: { type: 'string', description: 'z. B. "Fachbegriff verwechselt", "Rechenfehler", "Operator nicht erfüllt", "Begründung fehlt"' },
          anforderungsbereich: { type: 'string', enum: ['I', 'II', 'III'] },
          beschreibung: { type: 'string' },
          empfehlung: { type: 'string' },
        },
      },
    },
    gemeisterte_schwaechen: {
      type: 'array',
      items: { type: 'string' },
      description: 'IDs bisheriger Schwächen, die in diesem Test nachweislich richtig gelöst wurden.',
    },
    naechste_schritte: { type: 'array', items: { type: 'string' } },
  },
};

// ---------- Anfrage ----------

async function frage({ apiKey, modell, inhalt, schema, onFortschritt, phase }) {
  const c = client(apiKey);
  let zeichen = 0;
  try {
    // Bei einer Ablehnung durch die Sicherheitsfilter springt serverseitig ein passendes Ersatzmodell ein
    // (für Haiku gibt es das nicht).
    const ersatz = modell.startsWith('claude-haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
    const stream = c.beta.messages.stream({
      model: modell,
      max_tokens: 64000,
      ...ersatz,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: { type: 'json_schema', schema } },
      system: SYSTEM,
      messages: [{ role: 'user', content: inhalt }],
    });
    stream.on('text', (delta) => {
      zeichen += delta.length;
      onFortschritt && onFortschritt({ phase, zeichen });
    });
    const antwort = await stream.finalMessage();

    if (antwort.stop_reason === 'refusal') {
      throw new Error('Die KI hat die Anfrage abgelehnt. Bitte prüfe, ob die Mitschriften zum Unterrichtsstoff passen.');
    }
    if (antwort.stop_reason === 'max_tokens') {
      throw new Error('Die Antwort war zu lang und wurde abgeschnitten. Bitte weniger Aufgaben wählen.');
    }
    const text = antwort.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('Die Antwort der KI konnte nicht gelesen werden. Bitte noch einmal versuchen.');
    }
  } catch (err) {
    throw new Error(fehlertext(err));
  }
}

function fehlertext(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'Der API-Schlüssel ist ungültig. Bitte unter „Einstellungen“ prüfen.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'Der API-Schlüssel hat keinen Zugriff auf dieses Modell.';
  if (err instanceof Anthropic.NotFoundError) return 'Das gewählte Modell wurde nicht gefunden. Bitte in den Einstellungen ein anderes wählen.';
  if (err instanceof Anthropic.RateLimitError) return 'Zu viele Anfragen in kurzer Zeit. Bitte eine Minute warten und erneut versuchen.';
  if (err instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(err.message)) return 'Das Guthaben des API-Kontos ist aufgebraucht. Bitte in der Claude Console aufladen.';
    return 'Die Anfrage wurde abgelehnt: ' + err.message;
  }
  if (err instanceof Anthropic.APIConnectionError) return 'Keine Verbindung zum KI-Dienst. Bitte Internetverbindung prüfen.';
  if (err instanceof Anthropic.APIError) return `Fehler beim KI-Dienst (${err.status ?? '?'}). Bitte später erneut versuchen.`;
  return err && err.message ? err.message : String(err);
}

// ---------- Test erstellen ----------

async function erstelleTest({ apiKey, modell, kurs, materialien, konfig, schwaechen, onFortschritt }) {
  const afb = konfig.afb || { I: 30, II: 40, III: 30 };
  const art = konfig.art === 'klausur' ? 'Probeklausur' : 'Probetest (kürzere Lernkontrolle)';

  let schwaechenText = '';
  if (schwaechen.length) {
    schwaechenText =
      `\n\nFEHLERSCHWERPUNKTE aus früheren Tests (gezielt wiederholen!):\n` +
      schwaechen
        .map((s) => `- ID ${s.id} | Thema: ${s.thema} | Fehlerart: ${s.fehlerart} | AFB ${s.anforderungsbereich} | ${s.anzahl}× aufgetreten | ${s.beschreibung}`)
        .join('\n') +
      `\n\nEtwa ${konfig.wiederholungsAnteil ?? 50} % der Punkte sollen auf Aufgaben entfallen, die genau diese Schwächen üben – ` +
      `mit neuen Aufgaben (nicht dieselben wie vorher), möglichst in anderem Kontext. ` +
      `Markiere solche Aufgaben mit ist_wiederholung = true, trage die ID in bezug_schwaeche_id ein und gib einen hilfreichen „hinweis“, ` +
      `der zeigt, worauf man achten muss und wie man richtig vorgeht – ohne die Lösung zu verraten. Häufigere Schwächen haben Vorrang.`;
  }

  const auftrag = `Erstelle eine ${art} auf Basis der oben stehenden Mitschriften.

KURS
${kursBeschreibung(kurs)}

VORGABEN
- Thema dieses Tests: ${konfig.thema || kurs.themenbereich || 'alle Inhalte der Mitschriften'}
- Anzahl der Aufgaben (Teilaufgaben zählen einzeln): ca. ${konfig.anzahl || 6}
- Bearbeitungszeit: ca. ${konfig.minuten || (konfig.art === 'klausur' ? 90 : 30)} Minuten
- Verteilung der Punkte auf die Anforderungsbereiche: AFB I ${afb.I} %, AFB II ${afb.II} %, AFB III ${afb.III} %
- Erlaubte Aufgabenarten: ${(konfig.aufgabenarten && konfig.aufgabenarten.length ? konfig.aufgabenarten : ['offen', 'kurzantwort', 'rechnung', 'multiple_choice']).join(', ')}
${konfig.zusatz ? `- Zusätzliche Wünsche: ${konfig.zusatz}\n` : ''}${schwaechenText}

ANFORDERUNGEN
- Die Aufgaben müssen ohne die Mitschriften lösbar sein: Gib in der Aufgabenstellung alle nötigen Angaben (Werte, kurze Textauszüge, Situationen) mit.
- Eine Klausur hat einen zusammenhängenden Aufbau (z. B. Material/Ausgangssituation mit Teilaufgaben a, b, c steigender Schwierigkeit).
- Die Musterlösung ist vollständig und entspricht dem Erwartungshorizont; die Bewertungskriterien sagen, wofür es wie viele Punkte gibt.
- Bei Aufgaben ohne Schwächenbezug sind hinweis und bezug_schwaeche_id leer und ist_wiederholung false.
- Bei multiple_choice steht die richtige Option eindeutig in der Musterlösung.`;

  const inhalt = [...(await materialBloecke(materialien)), { type: 'text', text: auftrag }];
  onFortschritt && onFortschritt({ phase: 'erstellen', zeichen: 0 });
  const test = await frage({ apiKey, modell, inhalt, schema: TEST_SCHEMA, onFortschritt, phase: 'erstellen' });

  if (!Array.isArray(test.aufgaben) || test.aufgaben.length === 0) {
    throw new Error('Die KI hat keine Aufgaben erzeugt. Bitte erneut versuchen.');
  }
  // Nummern eindeutig machen, damit Antworten sicher zugeordnet werden.
  const gesehen = new Set();
  test.aufgaben.forEach((a, i) => {
    let nr = String(a.nummer || i + 1).trim();
    while (gesehen.has(nr)) nr += '′';
    gesehen.add(nr);
    a.nummer = nr;
    a.punkte = Math.max(1, Math.round(Number(a.punkte) || 1));
  });
  test.maxpunkte = test.aufgaben.reduce((s, a) => s + a.punkte, 0);
  return test;
}

// ---------- Auswerten ----------

async function werteAus({ apiKey, modell, kurs, materialien, test, antworten, antwortBildPfad, schwaechen, onFortschritt }) {
  const antwortBloecke = [];
  for (const a of test.aufgaben) {
    const ant = antworten[a.nummer] || {};
    const text = (ant.text || '').trim();
    antwortBloecke.push({
      type: 'text',
      text:
        `=== Aufgabe ${a.nummer} (AFB ${a.anforderungsbereich}, ${a.punkte} P., Thema: ${a.thema}) ===\n` +
        `AUFGABENSTELLUNG:\n${a.aufgabenstellung}\n` +
        (a.optionen && a.optionen.length ? `OPTIONEN:\n${a.optionen.map((o, i) => `${String.fromCharCode(65 + i)}) ${o}`).join('\n')}\n` : '') +
        `MUSTERLÖSUNG:\n${a.musterloesung}\n` +
        `BEWERTUNGSKRITERIEN:\n${(a.bewertungskriterien || []).map((k) => '- ' + k).join('\n')}\n` +
        (a.ist_wiederholung ? `(Wiederholungsaufgabe zur Schwäche ID ${a.bezug_schwaeche_id})\n` : '') +
        `ANTWORT DER SCHÜLERIN / DES SCHÜLERS:\n${text || '(keine Textantwort)'}` +
        ((ant.bilder || []).length ? `\n(+ ${ant.bilder.length} Foto(s) der handschriftlichen Lösung, siehe folgende Bilder)` : ''),
    });
    for (const b of ant.bilder || []) {
      const p = antwortBildPfad(b.datei);
      if (!fs.existsSync(p)) continue;
      const endung = path.extname(p).toLowerCase();
      const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }[endung];
      antwortBloecke.push({ type: 'image', source: { type: 'base64', media_type: mime, data: fs.readFileSync(p).toString('base64') } });
    }
  }

  const schwaechenText = schwaechen.length
    ? schwaechen.map((s) => `- ID ${s.id} | ${s.thema} | ${s.fehlerart} | ${s.beschreibung}`).join('\n')
    : '(keine)';

  const auftrag = `Korrigiere den folgenden Test „${test.titel}“ wie eine faire, sorgfältige Lehrkraft.

KURS
${kursBeschreibung(kurs)}

REGELN
- Bewerte jede Aufgabe anhand von Musterlösung und Bewertungskriterien. Gleichwertige richtige Lösungswege und Formulierungen zählen voll.
- Vergib Teilpunkte (auch halbe), höchstens die Punkte der Aufgabe. Leere Antworten: 0 Punkte, bewertung "nicht_bearbeitet".
- Achte darauf, ob der Operator erfüllt wurde (z. B. „erläutern“ verlangt mehr als „nennen“).
- Fotos handschriftlicher Lösungen gehören zur Antwort der jeweiligen Aufgabe davor.
- In "fehler" stehen konkrete Fehler dieser Aufgabe; "richtiger_weg" erklärt Schritt für Schritt, wie es richtig geht.
- In "schwaechen" fasst du die Fehler zu allgemeinen Lernschwächen zusammen (Thema + Fehlerart), damit der nächste Test sie gezielt üben kann. Nutze für dieselbe Schwäche dieselbe Formulierung von Thema und Fehlerart wie in der Liste der bisherigen Schwächen, falls passend.
- In "gemeisterte_schwaechen" stehen nur IDs aus der Liste unten, deren Thema in diesem Test nachweislich richtig gelöst wurde.
- Gib die Aufgaben in derselben Reihenfolge und mit denselben Nummern zurück.

BISHERIGE SCHWÄCHEN
${schwaechenText}

TEST MIT ANTWORTEN`;

  const inhalt = [
    ...(await materialBloecke(materialien)),
    { type: 'text', text: auftrag },
    ...antwortBloecke,
  ];
  onFortschritt && onFortschritt({ phase: 'auswerten', zeichen: 0 });
  const roh = await frage({ apiKey, modell, inhalt, schema: AUSWERTUNG_SCHEMA, onFortschritt, phase: 'auswerten' });

  // Punkte gegen die Aufgaben absichern und Note selbst berechnen.
  const proAufgabe = {};
  for (const r of roh.aufgaben || []) proAufgabe[String(r.nummer).trim()] = r;
  const aufgaben = test.aufgaben.map((a) => {
    const r = proAufgabe[a.nummer] || {
      nummer: a.nummer, erreichte_punkte: 0, bewertung: 'nicht_bearbeitet', rueckmeldung: 'Keine Bewertung erhalten.', fehler: [], richtiger_weg: '',
    };
    const p = Math.round(Math.min(a.punkte, Math.max(0, Number(r.erreichte_punkte) || 0)) * 2) / 2;
    return { ...r, nummer: a.nummer, erreichte_punkte: p, max_punkte: a.punkte };
  });
  const gesamt = aufgaben.reduce((s, a) => s + a.erreichte_punkte, 0);
  const max = test.aufgaben.reduce((s, a) => s + a.punkte, 0);
  const gueltigeIds = new Set(schwaechen.map((s) => s.id));

  return {
    ...roh,
    aufgaben,
    gesamtpunkte: gesamt,
    maxpunkte: max,
    prozent: max ? Math.round((gesamt / max) * 1000) / 10 : 0,
    ...note(max ? gesamt / max : 0),
    gemeisterte_schwaechen: (roh.gemeisterte_schwaechen || []).filter((id) => gueltigeIds.has(id)),
  };
}

// Übliche Umrechnung Prozent → Notenpunkte (Oberstufe) und Note (Sek I).
function note(anteil) {
  const p = anteil * 100;
  const tabelle = [[95, 15], [90, 14], [85, 13], [80, 12], [75, 11], [70, 10], [65, 9], [60, 8], [55, 7], [50, 6], [45, 5], [40, 4], [33, 3], [27, 2], [20, 1]];
  const np = (tabelle.find(([grenze]) => p >= grenze) || [0, 0])[1];
  const noten = ['6', '5-', '5', '5+', '4-', '4', '4+', '3-', '3', '3+', '2-', '2', '2+', '1-', '1', '1+'];
  return { notenpunkte: np, note: noten[np] };
}

module.exports = { MODELLE, pruefeSchluessel, erstelleTest, werteAus, note, materialBloecke };
