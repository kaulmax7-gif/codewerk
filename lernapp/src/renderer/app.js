// Lernwerk – Oberfläche
'use strict';

const api = window.lernwerk;
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

const zustand = {
  store: { kurse: [], tests: [] },
  einstellungen: { modell: 'claude-opus-5-5', hatSchluessel: false },
  ansicht: { name: 'start' },
};

const FAECHER = [
  'Mathematik', 'Deutsch', 'Englisch', 'Französisch', 'Spanisch', 'Latein', 'Biologie', 'Chemie', 'Physik', 'Informatik',
  'Geschichte', 'Erdkunde / Geographie', 'Politik / Sozialkunde', 'Wirtschaft', 'Volks- und Betriebswirtschaftslehre',
  'Rechnungswesen', 'Philosophie / Ethik', 'Religion', 'Kunst', 'Musik', 'Sport (Theorie)', 'Pädagogik', 'Psychologie',
  'Technik', 'Ernährungslehre', 'Gesundheit und Soziales', 'Agrarwissenschaft', 'Biotechnologie',
];
const SCHULFORMEN = [
  'Allgemeinbildendes Gymnasium',
  'Berufliches Gymnasium / Fachgymnasium – Wirtschaft',
  'Berufliches Gymnasium / Fachgymnasium – Technik',
  'Berufliches Gymnasium / Fachgymnasium – Gesundheit & Soziales',
  'Berufliches Gymnasium / Fachgymnasium – Ernährung',
  'Berufliches Gymnasium / Fachgymnasium – Agrarwissenschaft',
  'Berufliches Gymnasium / Fachgymnasium – Biotechnologie',
  'Berufliches Gymnasium / Fachgymnasium – Informationstechnik',
  'Gesamtschule (gymnasiale Oberstufe)',
];
const BUNDESLAENDER = [
  '', 'Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern',
  'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen',
];
const KURSARTEN = ['Grundkurs', 'Leistungskurs', 'grundlegendes Anforderungsniveau', 'erhöhtes Anforderungsniveau', 'Profilfach', 'Basisfach'];
const AUFGABENARTEN = { offen: 'Offene Aufgaben (Text)', kurzantwort: 'Kurzantworten', rechnung: 'Rechnungen', multiple_choice: 'Multiple Choice' };
const AFB_NAMEN = { I: 'Reproduktion', II: 'Reorganisation & Transfer', III: 'Reflexion & Problemlösung' };

// ---------- Hilfen ----------

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Kleines, sicheres Markdown: Absätze, Aufzählungen, **fett**.
function md(text) {
  const zeilen = String(text ?? '').replace(/\r/g, '').split('\n');
  let html = '';
  let liste = null;
  let absatz = [];
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const absatzZu = () => { if (absatz.length) { html += `<p>${absatz.map(inline).join('<br>')}</p>`; absatz = []; } };
  const listeZu = () => { if (liste) { html += `</${liste}>`; liste = null; } };
  for (const z of zeilen) {
    const ul = z.match(/^\s*[-•*]\s+(.*)$/);
    const ol = z.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (ul || ol) {
      absatzZu();
      const typ = ul ? 'ul' : 'ol';
      if (liste !== typ) { listeZu(); html += `<${typ}>`; liste = typ; }
      html += `<li>${inline(ul ? ul[1] : ol[2])}</li>`;
    } else if (z.trim() === '') {
      absatzZu(); listeZu();
    } else {
      listeZu(); absatz.push(z);
    }
  }
  absatzZu(); listeZu();
  return html;
}

const datum = (ms) => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const datumZeit = (ms) => new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const groesse = (b) => (b > 1024 * 1024 ? (b / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const zahl = (n) => String(n).replace('.', ',');

let meldungTimer;
function melde(text, fehler = false) {
  const el = $('#meldung');
  el.textContent = text;
  el.className = 'meldung' + (fehler ? ' fehler' : '');
  clearTimeout(meldungTimer);
  meldungTimer = setTimeout(() => el.classList.add('versteckt'), fehler ? 9000 : 3500);
}

function fehlermeldung(err) {
  const t = String(err && err.message ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  melde(t, true);
}

let fortschrittAbmelden = null;
function zeigeLaden(titel, text) {
  $('#laden-titel').textContent = titel;
  $('#laden-text').textContent = text || '';
  $('#laden').classList.remove('versteckt');
  const basis = text || '';
  fortschrittAbmelden = api.beiFortschritt(({ zeichen }) => {
    if (zeichen > 0) $('#laden-text').textContent = `${basis} (${Math.round(zeichen / 100) / 10} Tsd. Zeichen geschrieben)`;
  });
}
function versteckeLaden() {
  $('#laden').classList.add('versteckt');
  if (fortschrittAbmelden) fortschrittAbmelden();
  fortschrittAbmelden = null;
}

const kursName = (k) => `${k.fach || 'Kurs'}${k.themenbereich ? ' – ' + k.themenbereich : ''}`;
const testsVon = (kursId) => zustand.store.tests.filter((t) => t.kursId === kursId).sort((a, b) => b.erstellt - a.erstellt);
const findeKurs = (id) => zustand.store.kurse.find((k) => k.id === id);
const findeTest = (id) => zustand.store.tests.find((t) => t.id === id);

function gehe(ansicht) {
  if (aktuellerTestStopp) aktuellerTestStopp();
  zustand.ansicht = ansicht;
  zeichne();
  $('#inhalt').scrollTop = 0;
}

// ---------- Seitenleiste ----------

function zeichneSeitenleiste() {
  const aktivId = zustand.ansicht.kursId;
  $('#kursliste').innerHTML = zustand.store.kurse.length
    ? zustand.store.kurse
        .map((k) => `<button class="kurs-link ${k.id === aktivId ? 'aktiv' : ''}" data-kurs="${k.id}">
            ${esc(k.fach || 'Kurs')}<span>${esc(k.themenbereich || k.schulform || '')}</span></button>`)
        .join('')
    : '<div class="leise" style="padding:4px 8px;font-size:13px">Noch keine Kurse</div>';
  $$('#kursliste [data-kurs]').forEach((b) => (b.onclick = () => gehe({ name: 'kurs', kursId: b.dataset.kurs })));
}

// ---------- Ansichten ----------

function zeichne() {
  zeichneSeitenleiste();
  const v = zustand.ansicht;
  const ziel = $('#inhalt');
  switch (v.name) {
    case 'einstellungen': return ansichtEinstellungen(ziel);
    case 'kurs-bearbeiten': return ansichtKursBearbeiten(ziel, v.kursId);
    case 'kurs': return findeKurs(v.kursId) ? ansichtKurs(ziel, v.kursId) : gehe({ name: 'start' });
    case 'neuer-test': return ansichtNeuerTest(ziel, v.kursId, v.fehlerFokus);
    case 'test': return findeTest(v.testId) ? ansichtTest(ziel, v.testId) : gehe({ name: 'start' });
    case 'ergebnis': return findeTest(v.testId) ? ansichtErgebnis(ziel, v.testId) : gehe({ name: 'start' });
    default: return ansichtStart(ziel);
  }
}

function schluesselBanner() {
  if (zustand.einstellungen.hatSchluessel) return '';
  return `<div class="banner"><div><strong>Noch kein API-Schlüssel hinterlegt.</strong><br>
    <span class="leise">Damit Lernwerk Tests erstellen und auswerten kann, braucht es einen Schlüssel für die Claude API.</span></div>
    <button class="btn btn-primaer" data-gehe="einstellungen">Jetzt einrichten</button></div>`;
}

function verbindeGehe(el) {
  $$('[data-gehe]', el).forEach((b) => (b.onclick = () => gehe({ name: b.dataset.gehe })));
}

function ansichtStart(el) {
  el.innerHTML = `<div class="seite">
    ${schluesselBanner()}
    <div class="kopf"><div><h1>Willkommen bei Lernwerk 👋</h1>
      <p class="untertitel">Aus deinen eigenen Mitschriften entstehen Probetests und Probeklausuren – passend zu deinem Fach,
      deinem Thema und den Anforderungsbereichen. Danach siehst du genau, was falsch war, und der nächste Test übt gezielt deine Fehler.</p></div></div>
    <div class="raster">
      <div class="karte"><h2>So funktioniert's</h2>
        <ol class="schritte">
          <li><strong>Kurs anlegen</strong><br><span class="leise">Fach, Schulform, Jahrgang und Themenbereich.</span></li>
          <li><strong>Mitschriften hochladen</strong><br><span class="leise">PDF (auch GoodNotes-Export mit Handschrift), Word, Text oder Fotos.</span></li>
          <li><strong>Test einstellen</strong><br><span class="leise">Test oder Klausur, Anzahl der Aufgaben, Anteile von AFB I, II und III.</span></li>
          <li><strong>Bearbeiten & abgeben</strong><br><span class="leise">Antworten tippen oder Fotos deiner handschriftlichen Lösung anhängen.</span></li>
          <li><strong>Auswertung & gezielt üben</strong><br><span class="leise">Punkte, Note, Musterlösung und Fehleranalyse – der nächste Test setzt genau dort an.</span></li>
        </ol>
      </div>
      <div class="karte"><h2>Los geht's</h2>
        <p>${zustand.store.kurse.length ? 'Wähle links einen Kurs oder lege einen neuen an.' : 'Lege deinen ersten Kurs an, z. B. „Biologie – Genetik“.'}</p>
        <button class="btn btn-primaer btn-gross" id="start-neu">+ Neuen Kurs anlegen</button>
        <p class="leise" style="margin-top:16px;font-size:13px">Tipp für GoodNotes: Notizbuch öffnen → Teilen → Exportieren → PDF. Die Handschrift wird mitgelesen.</p>
      </div>
    </div></div>`;
  verbindeGehe(el);
  $('#start-neu').onclick = () => gehe({ name: 'kurs-bearbeiten' });
}

// ----- Einstellungen -----

async function ansichtEinstellungen(el) {
  const modelle = await api.modelle();
  const e = zustand.einstellungen;
  el.innerHTML = `<div class="seite">
    <div class="kopf"><div><h1>Einstellungen</h1><p class="untertitel">KI-Zugang und Modell</p></div></div>
    <div class="karte">
      <h2>Claude API-Schlüssel</h2>
      <p>Lernwerk nutzt Claude von Anthropic, um Tests zu erstellen und zu korrigieren. Dafür brauchst du einen eigenen API-Schlüssel:
        Konto auf <strong>console.anthropic.com</strong> anlegen → „API Keys“ → „Create Key“. Die Nutzung wird dort nach Verbrauch abgerechnet.</p>
      <p class="leise">Der Schlüssel wird verschlüsselt nur auf diesem Computer gespeichert und ausschließlich an die Claude API gesendet.</p>
      <div class="feld"><label for="schluessel">API-Schlüssel ${e.hatSchluessel ? '<span class="abzeichen gruen">gespeichert</span>' : ''}</label>
        <input type="password" id="schluessel" placeholder="${e.hatSchluessel ? '•••••••• (leer lassen, um ihn zu behalten)' : 'sk-ant-…'}" autocomplete="off"></div>
      <div class="feld"><label for="modell">Modell</label>
        <select id="modell">${Object.entries(modelle).map(([id, name]) => `<option value="${id}" ${id === e.modell ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></div>
      <div class="knopfreihe">
        <button class="btn btn-primaer" id="speichern">Speichern</button>
        <button class="btn" id="testen" ${e.hatSchluessel ? '' : 'disabled'}>Verbindung testen</button>
        ${e.hatSchluessel ? '<button class="btn btn-gefahr" id="entfernen">Schlüssel entfernen</button>' : ''}
      </div>
    </div>
    <div class="karte"><h2>Über Lernwerk</h2>
      <p class="leise">Deine Kurse, Mitschriften und Ergebnisse bleiben auf diesem Computer. Zum Erstellen und Auswerten eines Tests werden die aktiven
      Mitschriften des Kurses und deine Antworten an die Claude API übertragen.</p></div>
  </div>`;
  $('#speichern').onclick = async () => {
    try {
      const s = $('#schluessel').value;
      zustand.einstellungen = await api.einstellungenSpeichern({ schluessel: s.trim() ? s : undefined, modell: $('#modell').value });
      melde('Einstellungen gespeichert.');
      zeichne();
    } catch (err) { fehlermeldung(err); }
  };
  if ($('#entfernen')) $('#entfernen').onclick = async () => {
    if (!confirm('API-Schlüssel wirklich entfernen?')) return;
    zustand.einstellungen = await api.einstellungenSpeichern({ schluessel: '' });
    zeichne();
  };
  $('#testen').onclick = async () => {
    const b = $('#testen');
    b.disabled = true; b.textContent = 'Teste …';
    try { await api.einstellungenTesten(); melde('✓ Verbindung klappt – der Schlüssel funktioniert.'); }
    catch (err) { fehlermeldung(err); }
    finally { b.disabled = false; b.textContent = 'Verbindung testen'; }
  };
}

// ----- Kurs anlegen / bearbeiten -----

function ansichtKursBearbeiten(el, kursId) {
  const k = kursId ? findeKurs(kursId) : { schulform: SCHULFORMEN[0], jahrgang: '11' };
  const optionen = (liste, wert) => liste.map((x) => `<option value="${esc(x)}" ${x === wert ? 'selected' : ''}>${esc(x || '– bitte wählen –')}</option>`).join('');
  const jahrgaenge = ['5', '6', '7', '8', '9', '10', '11', '12', '13'];
  el.innerHTML = `<div class="seite">
    <div class="kopf"><div><h1>${kursId ? 'Kurs bearbeiten' : 'Neuer Kurs'}</h1>
      <p class="untertitel">Diese Angaben helfen, Niveau und Inhalte der Tests richtig zu treffen.</p></div></div>
    <form class="karte" id="kursform">
      <div class="raster-2">
        <div class="feld"><label for="fach">Fach *</label>
          <input type="text" id="fach" list="faecher" required value="${esc(k.fach)}" placeholder="z. B. Biologie">
          <datalist id="faecher">${FAECHER.map((f) => `<option value="${esc(f)}">`).join('')}</datalist></div>
        <div class="feld"><label for="themenbereich">Themenbereich *</label>
          <input type="text" id="themenbereich" required value="${esc(k.themenbereich)}" placeholder="z. B. Genetik, Analysis, Weimarer Republik"></div>
        <div class="feld"><label for="schulform">Schulform</label>
          <select id="schulform">${optionen(SCHULFORMEN.includes(k.schulform) || !k.schulform ? SCHULFORMEN : [k.schulform, ...SCHULFORMEN], k.schulform)}</select></div>
        <div class="feld"><label for="jahrgang">Jahrgangsstufe</label>
          <select id="jahrgang">${optionen(jahrgaenge, k.jahrgang)}</select></div>
        <div class="feld"><label for="schwerpunkt">Schwerpunkt / Kursart <span class="leise">(optional)</span></label>
          <input type="text" id="schwerpunkt" list="kursarten" value="${esc(k.schwerpunkt)}" placeholder="z. B. Leistungskurs, Profil Wirtschaft">
          <datalist id="kursarten">${KURSARTEN.map((f) => `<option value="${esc(f)}">`).join('')}</datalist></div>
        <div class="feld"><label for="bundesland">Bundesland <span class="leise">(optional)</span></label>
          <select id="bundesland">${optionen(BUNDESLAENDER, k.bundesland || '')}</select></div>
      </div>
      <div class="knopfreihe">
        <button type="submit" class="btn btn-primaer">${kursId ? 'Speichern' : 'Kurs anlegen'}</button>
        <button type="button" class="btn" id="abbrechen">Abbrechen</button>
      </div>
    </form></div>`;
  $('#abbrechen').onclick = () => gehe(kursId ? { name: 'kurs', kursId } : { name: 'start' });
  $('#kursform').onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const daten = { id: kursId };
      for (const f of ['fach', 'themenbereich', 'schulform', 'jahrgang', 'schwerpunkt', 'bundesland']) daten[f] = $('#' + f).value;
      const r = await api.kursSpeichern(daten);
      zustand.store = r.store;
      gehe({ name: 'kurs', kursId: r.kursId });
    } catch (err) { fehlermeldung(err); }
  };
}

// ----- Kursübersicht -----

function dateiTyp(endung) {
  if (endung === '.pdf') return ['pdf', 'PDF'];
  if (endung === '.docx') return ['docx', 'DOCX'];
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(endung)) return ['bild', 'BILD'];
  return ['text', endung.slice(1).toUpperCase()];
}

function ansichtKurs(el, kursId) {
  const k = findeKurs(kursId);
  const tests = testsVon(kursId);
  const offeneSchw = k.schwaechen.filter((s) => s.status !== 'behoben').sort((a, b) => b.anzahl - a.anzahl);
  const behobene = k.schwaechen.filter((s) => s.status === 'behoben');
  const aktiveMat = k.materialien.filter((m) => m.aktiv).length;

  el.innerHTML = `<div class="seite">
    ${schluesselBanner()}
    <div class="kopf">
      <div><h1>${esc(kursName(k))}</h1>
        <p class="untertitel">${esc([k.schulform, k.jahrgang ? 'Jahrgang ' + k.jahrgang : '', k.schwerpunkt, k.bundesland].filter(Boolean).join(' · '))}</p></div>
      <div class="knopfreihe">
        <button class="btn" id="bearbeiten">Bearbeiten</button>
        <button class="btn btn-primaer btn-gross" id="neuer-test" ${aktiveMat ? '' : 'disabled title="Bitte zuerst Mitschriften hochladen"'}>Neuen Probetest erstellen</button>
      </div>
    </div>

    ${offeneSchw.length ? `<div class="banner" style="background:var(--primaer-hell);border-color:#c3d1ff">
      <div><strong>${offeneSchw.length} Fehlerschwerpunkt${offeneSchw.length === 1 ? '' : 'e'} zum Üben</strong><br>
      <span class="leise">Der nächste Test kann diese gezielt wiederholen – mit Hinweisen, wie es richtig geht.</span></div>
      <button class="btn btn-primaer" id="fokus-test" ${aktiveMat ? '' : 'disabled'}>Fehler gezielt üben</button></div>` : ''}

    <div class="raster">
      <div class="karte" id="materialkarte">
        <h2>Mitschriften <span class="abzeichen">${aktiveMat} aktiv</span></h2>
        ${k.materialien.length ? `<ul class="liste">${k.materialien.map((m) => {
          const [kl, kurz] = dateiTyp(m.endung);
          return `<li class="${m.aktiv ? '' : 'inaktiv'}">
            <div class="dateityp ${kl}">${kurz}</div>
            <div class="wachsen"><div class="titel" title="${esc(m.name)}">${esc(m.name)}</div>
              <small>${groesse(m.groesse)} · ${datum(m.hinzugefuegt)}</small></div>
            <button class="btn btn-klein" data-oeffnen="${m.id}" title="Öffnen">Öffnen</button>
            <button class="btn btn-klein" data-umschalten="${m.id}" title="${m.aktiv ? 'Für Tests nicht verwenden' : 'Für Tests verwenden'}">${m.aktiv ? 'Aus' : 'An'}</button>
            <button class="btn btn-klein btn-gefahr" data-material-loeschen="${m.id}" title="Entfernen">✕</button></li>`;
        }).join('')}</ul>` : '<p class="leer">Noch keine Mitschriften.</p>'}
        <div class="ablage" id="ablage">Dateien hierher ziehen oder
          <button class="btn btn-klein" id="material-plus">Dateien auswählen</button><br>
          <small>PDF (auch GoodNotes-Export), Word (.docx), Text, Fotos</small></div>
      </div>

      <div class="karte">
        <h2>Fehlerprofil</h2>
        ${offeneSchw.length ? offeneSchw.map((s) => schwaecheHtml(s)).join('') : '<p class="leer">Noch keine Fehler erkannt – nach dem ersten Test siehst du hier, woran du arbeiten solltest.</p>'}
        ${behobene.length ? `<details><summary class="leise" style="cursor:pointer">${behobene.length} behoben ✓</summary>${behobene.map((s) => schwaecheHtml(s)).join('')}</details>` : ''}
      </div>
    </div>

    <div class="karte">
      <h2>Bisherige Tests</h2>
      ${tests.length ? tests.map((t) => verlaufZeile(t)).join('') : '<p class="leer">Noch keine Tests.</p>'}
      ${tests.filter((t) => t.status === 'ausgewertet').length >= 2 ? entwicklungHtml(tests) : ''}
    </div>

    <div class="knopfreihe nicht-drucken"><button class="btn btn-gefahr" id="kurs-loeschen">Kurs löschen</button></div>
  </div>`;

  $('#bearbeiten').onclick = () => gehe({ name: 'kurs-bearbeiten', kursId });
  $('#neuer-test').onclick = () => gehe({ name: 'neuer-test', kursId, fehlerFokus: offeneSchw.length > 0 });
  if ($('#fokus-test')) $('#fokus-test').onclick = () => gehe({ name: 'neuer-test', kursId, fehlerFokus: true });
  $('#material-plus').onclick = async () => {
    try { const r = await api.materialHinzufuegen(kursId); zustand.store = r.store; r.fehler.forEach((f) => melde(f, true)); zeichne(); }
    catch (err) { fehlermeldung(err); }
  };
  const ablage = $('#ablage');
  ablage.ondragover = (e) => { e.preventDefault(); ablage.classList.add('drueber'); };
  ablage.ondragleave = () => ablage.classList.remove('drueber');
  ablage.ondrop = async (e) => {
    e.preventDefault(); ablage.classList.remove('drueber');
    try { const r = await api.materialDateien(kursId, e.dataTransfer.files); zustand.store = r.store; r.fehler.forEach((f) => melde(f, true)); zeichne(); }
    catch (err) { fehlermeldung(err); }
  };
  $$('[data-oeffnen]', el).forEach((b) => (b.onclick = () => api.materialOeffnen({ kursId, materialId: b.dataset.oeffnen })));
  $$('[data-umschalten]', el).forEach((b) => (b.onclick = async () => { zustand.store = await api.materialUmschalten({ kursId, materialId: b.dataset.umschalten }); zeichne(); }));
  $$('[data-material-loeschen]', el).forEach((b) => (b.onclick = async () => {
    if (!confirm('Diese Mitschrift aus Lernwerk entfernen? (Die Originaldatei bleibt erhalten.)')) return;
    zustand.store = await api.materialLoeschen({ kursId, materialId: b.dataset.materialLoeschen }); zeichne();
  }));
  $$('[data-schwaeche-weg]', el).forEach((b) => (b.onclick = async () => {
    zustand.store = await api.schwaecheEntfernen({ kursId, schwaecheId: b.dataset.schwaecheWeg }); zeichne();
  }));
  $$('[data-test]', el).forEach((b) => (b.onclick = () => {
    const t = findeTest(b.dataset.test);
    gehe({ name: t.status === 'ausgewertet' ? 'ergebnis' : 'test', testId: t.id, kursId });
  }));
  $$('[data-test-loeschen]', el).forEach((b) => (b.onclick = async () => {
    if (!confirm('Diesen Test löschen?')) return;
    zustand.store = await api.testLoeschen(b.dataset.testLoeschen); zeichne();
  }));
  $('#kurs-loeschen').onclick = async () => {
    if (!confirm(`Kurs „${kursName(k)}“ mit allen Mitschriften und Tests löschen?`)) return;
    zustand.store = await api.kursLoeschen(kursId);
    gehe({ name: 'start' });
  };
}

function schwaecheHtml(s) {
  return `<div class="schwaeche ${s.status === 'behoben' ? 'behoben' : ''}">
    <div class="wachsen">
      <div><strong>${esc(s.thema)}</strong> · ${esc(s.fehlerart)} ${s.anforderungsbereich ? `<span class="afb afb-${s.anforderungsbereich}">AFB ${s.anforderungsbereich}</span>` : ''}
        ${s.status === 'behoben' ? '<span class="abzeichen gruen">behoben</span>' : `<span class="abzeichen gelb">${s.anzahl}×</span>`}</div>
      <div class="leise" style="font-size:14px">${esc(s.beschreibung)}</div>
      ${s.empfehlung && s.status !== 'behoben' ? `<div style="font-size:14px;margin-top:4px">💡 ${esc(s.empfehlung)}</div>` : ''}
    </div>
    <button class="btn btn-klein" data-schwaeche-weg="${s.id}" title="Aus dem Profil entfernen">✕</button></div>`;
}

function verlaufZeile(t) {
  const a = t.auswertung;
  const status = t.status === 'ausgewertet'
    ? `<span class="abzeichen ${a.notenpunkte >= 10 ? 'gruen' : a.notenpunkte >= 5 ? 'gelb' : 'rot'}">${zahl(a.gesamtpunkte)}/${a.maxpunkte} P. · ${a.notenpunkte} NP · Note ${esc(a.note)}</span>`
    : '<span class="abzeichen blau">in Bearbeitung</span>';
  return `<div class="verlauf-zeile">
    <div class="wachsen" style="flex:1;min-width:0"><strong>${esc(t.test.titel)}</strong><br>
      <small>${datumZeit(t.erstellt)} · ${t.konfig.art === 'klausur' ? 'Klausur' : 'Test'} · ${t.test.aufgaben.length} Aufgaben
      ${t.schwaechenFokus && t.schwaechenFokus.length ? ' · 🎯 mit Fehlerschwerpunkten' : ''}</small></div>
    ${status}
    <button class="btn btn-klein" data-test="${t.id}">${t.status === 'ausgewertet' ? 'Ansehen' : 'Weiter'}</button>
    <button class="btn btn-klein btn-gefahr" data-test-loeschen="${t.id}" title="Löschen">✕</button></div>`;
}

function entwicklungHtml(tests) {
  const fertig = tests.filter((t) => t.status === 'ausgewertet').slice(0, 8).reverse();
  return `<div class="abschnitt-titel">Entwicklung</div>
    <div style="display:flex;align-items:flex-end;gap:10px;height:110px;padding-top:10px">
    ${fertig.map((t) => {
      const p = t.auswertung.prozent;
      const farbe = p >= 70 ? 'var(--gruen)' : p >= 45 ? 'var(--gelb)' : 'var(--rot)';
      return `<div style="flex:1;text-align:center" title="${esc(t.test.titel)}: ${zahl(p)} %">
        <div style="font-size:12px;font-weight:700">${t.auswertung.notenpunkte}</div>
        <div style="height:${Math.max(4, p * 0.8)}px;background:${farbe};border-radius:6px 6px 0 0"></div>
        <small>${datum(t.erstellt).slice(0, 5)}</small></div>`;
    }).join('')}</div>`;
}

// ----- Neuen Test einstellen -----

const VORLAGEN = {
  ausgewogen: { name: 'Ausgewogen', I: 30, II: 40, III: 30 },
  grundlagen: { name: 'Grundlagen festigen', I: 50, II: 35, III: 15 },
  abitur: { name: 'Abiturniveau', I: 20, II: 50, III: 30 },
  transfer: { name: 'Nur Transfer & Reflexion', I: 0, II: 60, III: 40 },
};

function ansichtNeuerTest(el, kursId, fehlerFokus) {
  const k = findeKurs(kursId);
  const offeneSchw = k.schwaechen.filter((s) => s.status !== 'behoben');
  const letzte = testsVon(kursId)[0];
  const v = (letzte && letzte.konfig) || {};
  const afb = v.afb || VORLAGEN.ausgewogen;
  const arten = v.aufgabenarten || Object.keys(AUFGABENARTEN);

  el.innerHTML = `<div class="seite">
    <div class="kopf"><div><h1>Neuer Probetest</h1><p class="untertitel">${esc(kursName(k))}</p></div></div>
    <form id="testform">
      <div class="karte">
        <h2>Art & Umfang</h2>
        <div class="feld"><label>Art</label>
          <div class="chips" id="art-chips">
            <label class="chip"><input type="radio" name="art" value="test" ${v.art !== 'klausur' ? 'checked' : ''}> Test (kurze Lernkontrolle)</label>
            <label class="chip"><input type="radio" name="art" value="klausur" ${v.art === 'klausur' ? 'checked' : ''}> Klausur (Probeklausur)</label>
          </div></div>
        <div class="raster-2">
          <div class="feld"><label for="thema">Thema dieses Tests <span class="leise">(leer = alle Inhalte)</span></label>
            <input type="text" id="thema" value="${esc(v.thema || '')}" placeholder="z. B. Proteinbiosynthese, Kurvendiskussion"></div>
          <div class="feld"><label for="anzahl">Anzahl Aufgaben <span class="leise">(Teilaufgaben einzeln)</span></label>
            <input type="number" id="anzahl" min="1" max="25" value="${v.anzahl || 6}"></div>
          <div class="feld"><label for="minuten">Bearbeitungszeit in Minuten</label>
            <input type="number" id="minuten" min="5" max="300" value="${v.minuten || 30}"></div>
        </div>
      </div>

      <div class="karte">
        <h2>Anforderungsbereiche</h2>
        <p class="leise">Wie sollen sich die Punkte verteilen? Schiebe einen Bereich auf 0, um ihn wegzulassen.</p>
        <div class="chips" style="margin-bottom:14px">${Object.entries(VORLAGEN).map(([id, x]) => `<button type="button" class="chip" data-vorlage="${id}">${x.name}</button>`).join('')}</div>
        ${['I', 'II', 'III'].map((b) => `<div class="afb-regler">
          <span><span class="afb afb-${b}">AFB ${b}</span></span>
          <div><input type="range" min="0" max="100" step="5" id="afb-${b}" value="${afb[b]}"><small>${AFB_NAMEN[b]}</small></div>
          <output id="afb-${b}-wert"></output></div>`).join('')}
        <div class="afb-balken" id="afb-balken"></div>
      </div>

      <div class="karte">
        <h2>Aufgabenarten</h2>
        <div class="chips">${Object.entries(AUFGABENARTEN).map(([id, name]) => `<label class="chip"><input type="checkbox" name="arten" value="${id}" ${arten.includes(id) ? 'checked' : ''}> ${name}</label>`).join('')}</div>
      </div>

      <div class="karte">
        <h2>Fehlerschwerpunkte</h2>
        ${offeneSchw.length ? `
          <label class="chip" style="margin-bottom:12px"><input type="checkbox" id="fehlerfokus" ${fehlerFokus ? 'checked' : ''}> Meine bisherigen Fehler gezielt üben (mit Hinweisen)</label>
          <div id="fokus-optionen">
            <div class="feld" style="max-width:360px"><label for="anteil">Anteil der Wiederholungsaufgaben: <output id="anteil-wert"></output></label>
              <input type="range" id="anteil" min="20" max="100" step="10" value="${v.wiederholungsAnteil || 50}" style="width:100%"></div>
            <div class="leise" style="font-size:14px">Geübt werden: ${offeneSchw.sort((a, b) => b.anzahl - a.anzahl).slice(0, 10).map((s) => esc(s.thema + ' (' + s.fehlerart + ')')).join(', ')}</div>
          </div>` : '<p class="leer">Noch keine Fehler gespeichert. Nach der ersten Auswertung kannst du hier deine Fehler gezielt üben.</p>'}
      </div>

      <div class="karte">
        <div class="feld"><label for="zusatz">Weitere Wünsche <span class="leise">(optional)</span></label>
          <textarea id="zusatz" style="min-height:70px" placeholder="z. B. „mit einer Materialanalyse“, „Fachbegriffe besonders abfragen“, „wie bei Frau Müller: Aufgaben mit Fallbeispiel“">${esc(v.zusatz || '')}</textarea></div>
        <div class="knopfreihe">
          <button type="submit" class="btn btn-primaer btn-gross">Test erstellen</button>
          <button type="button" class="btn" id="abbrechen">Abbrechen</button>
          <small class="leise">Die Erstellung dauert meist 1–3 Minuten.</small>
        </div>
      </div>
    </form></div>`;

  const regler = ['I', 'II', 'III'].map((b) => $('#afb-' + b));
  const aktualisiereAfb = () => {
    const werte = regler.map((r) => Number(r.value));
    const summe = werte.reduce((a, b) => a + b, 0) || 1;
    const prozent = werte.map((w) => Math.round((w / summe) * 100));
    ['I', 'II', 'III'].forEach((b, i) => ($('#afb-' + b + '-wert').textContent = prozent[i] + ' %'));
    $('#afb-balken').innerHTML = ['I', 'II', 'III'].map((b, i) => `<div style="width:${prozent[i]}%;background:var(--afb${i + 1})"></div>`).join('');
    return { I: prozent[0], II: prozent[1], III: prozent[2] };
  };
  regler.forEach((r) => (r.oninput = aktualisiereAfb));
  aktualisiereAfb();
  $$('[data-vorlage]', el).forEach((b) => (b.onclick = () => {
    const x = VORLAGEN[b.dataset.vorlage];
    regler.forEach((r, i) => (r.value = x[['I', 'II', 'III'][i]]));
    aktualisiereAfb();
  }));

  const art = () => $('input[name=art]:checked').value;
  $$('input[name=art]').forEach((r) => (r.onchange = () => {
    $('#minuten').value = art() === 'klausur' ? 90 : 30;
    $('#anzahl').value = art() === 'klausur' ? 8 : 6;
    chipsMarkieren();
  }));
  const chipsMarkieren = () => $$('.chip', el).forEach((c) => { const i = $('input', c); if (i) c.classList.toggle('an', i.checked); });
  $$('.chip input', el).forEach((i) => i.addEventListener('change', chipsMarkieren));
  chipsMarkieren();

  if ($('#fehlerfokus')) {
    const zeigeFokus = () => $('#fokus-optionen').classList.toggle('versteckt', !$('#fehlerfokus').checked);
    $('#fehlerfokus').addEventListener('change', zeigeFokus);
    zeigeFokus();
    const anteil = () => ($('#anteil-wert').textContent = $('#anteil').value + ' %');
    $('#anteil').oninput = anteil;
    anteil();
  }

  $('#abbrechen').onclick = () => gehe({ name: 'kurs', kursId });
  $('#testform').onsubmit = async (ev) => {
    ev.preventDefault();
    const aufgabenarten = $$('input[name=arten]:checked').map((i) => i.value);
    const verteilung = aktualisiereAfb();
    if (!aufgabenarten.length) return melde('Bitte mindestens eine Aufgabenart auswählen.', true);
    if (regler.every((r) => Number(r.value) === 0)) return melde('Bitte mindestens einen Anforderungsbereich auswählen.', true);
    const konfig = {
      art: art(),
      thema: $('#thema').value.trim(),
      anzahl: Math.min(25, Math.max(1, Number($('#anzahl').value) || 6)),
      minuten: Math.min(300, Math.max(5, Number($('#minuten').value) || 30)),
      afb: verteilung,
      aufgabenarten,
      fehlerFokus: !!($('#fehlerfokus') && $('#fehlerfokus').checked),
      wiederholungsAnteil: $('#anteil') ? Number($('#anteil').value) : 50,
      zusatz: $('#zusatz').value.trim(),
    };
    zeigeLaden(konfig.art === 'klausur' ? 'Probeklausur wird erstellt …' : 'Probetest wird erstellt …',
      'Die KI liest deine Mitschriften und stellt die Aufgaben zusammen.');
    try {
      const r = await api.testErstellen({ kursId, konfig });
      zustand.store = r.store;
      gehe({ name: 'test', testId: r.testId, kursId });
    } catch (err) {
      fehlermeldung(err);
    } finally {
      versteckeLaden();
    }
  };
}

// ----- Test bearbeiten -----

let aktuellerTestStopp = null;

function ansichtTest(el, testId) {
  const t = findeTest(testId);
  const k = findeKurs(t.kursId);
  const test = t.test;
  const startSchluessel = 'lernwerk-start-' + testId;
  if (!localStorage.getItem(startSchluessel)) localStorage.setItem(startSchluessel, String(Date.now()));
  const start = Number(localStorage.getItem(startSchluessel));
  const limit = (t.konfig.minuten || test.bearbeitungszeit_minuten || 30) * 60;

  el.innerHTML = `<div class="seite">
    <div class="testkopf">
      <div><strong>${esc(test.titel)}</strong><br><small class="leise">${esc(kursName(k))} · ${test.maxpunkte} Punkte</small></div>
      <div class="uhr" id="uhr" title="Bearbeitungszeit"></div>
      <div class="knopfreihe">
        <button class="btn" id="drucken" title="Test drucken oder als PDF speichern">Drucken</button>
        <button class="btn" id="spaeter">Später weiter</button>
        <button class="btn btn-primaer" id="abgeben">Abgeben & auswerten</button>
      </div>
    </div>
    ${test.einleitung ? `<div class="karte">${md(test.einleitung)}
      <div class="leise" style="font-size:14px">Bearbeitungszeit: ${t.konfig.minuten || test.bearbeitungszeit_minuten} Minuten ·
      ${['I', 'II', 'III'].map((b) => `AFB ${b}: ${test.aufgaben.filter((a) => a.anforderungsbereich === b).reduce((s, a) => s + a.punkte, 0)} P.`).join(' · ')}</div></div>` : ''}
    ${test.aufgaben.map((a, i) => aufgabeHtml(a, i, t.antworten[a.nummer] || {})).join('')}
    <div class="knopfreihe nicht-drucken" style="justify-content:flex-end">
      <button class="btn btn-primaer btn-gross" id="abgeben-unten">Abgeben & auswerten</button></div>
  </div>`;

  // Uhr
  const uhr = $('#uhr');
  const tick = () => {
    const s = Math.floor((Date.now() - start) / 1000);
    const rest = limit - s;
    const f = (x) => `${Math.floor(Math.abs(x) / 60)}:${String(Math.abs(x) % 60).padStart(2, '0')}`;
    uhr.textContent = rest >= 0 ? `⏱ ${f(rest)} übrig` : `⏱ +${f(rest)} über der Zeit`;
    uhr.classList.toggle('ueber', rest < 0);
  };
  tick();
  const uhrTimer = setInterval(tick, 1000);

  // Antworten automatisch speichern
  let speicherTimer = null;
  const sammle = () => {
    const antworten = {};
    for (const a of test.aufgaben) {
      const id = 'antwort-' + i18nId(a.nummer);
      if (a.art === 'multiple_choice' && a.optionen && a.optionen.length) {
        const r = $(`input[name="${id}"]:checked`);
        antworten[a.nummer] = { text: r ? r.value : '' };
      } else {
        const f = $('#' + id);
        antworten[a.nummer] = { text: f ? f.value : '' };
      }
    }
    return antworten;
  };
  const speichern = async () => {
    clearTimeout(speicherTimer);
    speicherTimer = null;
    try { zustand.store = await api.antwortenSpeichern({ testId, antworten: sammle() }); } catch (err) { fehlermeldung(err); }
  };
  el.addEventListener('input', () => { clearTimeout(speicherTimer); speicherTimer = setTimeout(speichern, 800); });
  el.addEventListener('change', () => { clearTimeout(speicherTimer); speicherTimer = setTimeout(speichern, 300); });

  aktuellerTestStopp = () => {
    clearInterval(uhrTimer);
    if (speicherTimer) speichern();
    aktuellerTestStopp = null;
  };

  // Bilder
  const zeigeBilder = async () => {
    for (const a of test.aufgaben) {
      const box = $('#bilder-' + i18nId(a.nummer));
      if (!box) continue;
      const bilder = ((findeTest(testId).antworten[a.nummer] || {}).bilder) || [];
      box.innerHTML = '';
      for (const b of bilder) {
        const div = document.createElement('div');
        div.className = 'bild-vorschau';
        try { div.innerHTML = `<img alt="${esc(b.name)}" src="${await api.bildVorschau(b.datei)}">`; } catch { div.textContent = b.name; }
        const x = document.createElement('button');
        x.textContent = '✕'; x.title = 'Foto entfernen'; x.type = 'button';
        x.onclick = async () => { zustand.store = await api.bildEntfernen({ testId, nummer: a.nummer, datei: b.datei }); zeigeBilder(); };
        div.appendChild(x);
        box.appendChild(div);
      }
    }
  };
  zeigeBilder();
  $$('[data-foto]', el).forEach((b) => (b.onclick = async () => {
    await speichern();
    try { zustand.store = await api.bildAnhaengen({ testId, nummer: b.dataset.foto }); zeigeBilder(); } catch (err) { fehlermeldung(err); }
  }));

  $('#drucken').onclick = () => window.print();
  $('#spaeter').onclick = async () => { await speichern(); gehe({ name: 'kurs', kursId: t.kursId }); };

  const abgeben = async () => {
    const antworten = sammle();
    const leer = test.aufgaben.filter((a) => !(antworten[a.nummer].text || '').trim() && !((findeTest(testId).antworten[a.nummer] || {}).bilder || []).length);
    if (leer.length && !confirm(`${leer.length} Aufgabe(n) sind noch unbeantwortet (${leer.map((a) => a.nummer).join(', ')}). Trotzdem abgeben?`)) return;
    if (!leer.length && !confirm('Test jetzt abgeben und auswerten lassen?')) return;
    clearTimeout(speicherTimer); speicherTimer = null;
    zeigeLaden('Dein Test wird ausgewertet …', 'Die KI korrigiert jede Aufgabe und sucht nach Fehlermustern.');
    try {
      zustand.store = await api.testAbgeben({ testId, antworten, dauerSekunden: Math.floor((Date.now() - start) / 1000) });
      localStorage.removeItem(startSchluessel);
      gehe({ name: 'ergebnis', testId, kursId: t.kursId });
    } catch (err) {
      fehlermeldung(err);
    } finally {
      versteckeLaden();
    }
  };
  $('#abgeben').onclick = abgeben;
  $('#abgeben-unten').onclick = abgeben;
}

// Aufgabennummern wie „2a“ oder „1′“ in sichere Element-IDs umwandeln.
function i18nId(nr) {
  return Array.from(String(nr)).map((c) => (/[a-zA-Z0-9]/.test(c) ? c : '_' + c.charCodeAt(0))).join('');
}

function aufgabeKopf(a, rechts) {
  return `<div class="aufgabe-kopf">
    <span class="nummer">Aufgabe ${esc(a.nummer)}</span>
    <span class="afb afb-${a.anforderungsbereich}">AFB ${a.anforderungsbereich}</span>
    ${a.operator ? `<span class="abzeichen">${esc(a.operator)}</span>` : ''}
    ${a.ist_wiederholung ? '<span class="abzeichen gelb" title="Übt einen deiner bisherigen Fehler">🎯 Fehler üben</span>' : ''}
    <span class="punkte">${rechts ?? a.punkte + ' P.'}</span></div>`;
}

function aufgabeHtml(a, i, antwort) {
  const id = 'antwort-' + i18nId(a.nummer);
  const mc = a.art === 'multiple_choice' && a.optionen && a.optionen.length;
  return `<div class="karte aufgabe">
    ${aufgabeKopf(a)}
    <div class="aufgabentext">${md(a.aufgabenstellung)}</div>
    ${a.hinweis ? `<details class="hinweis nicht-drucken" ${a.ist_wiederholung ? 'open' : ''}><summary>💡 Hinweis</summary><div class="hinweis-box">${md(a.hinweis)}</div></details>` : ''}
    <div class="nicht-drucken">
    ${mc
      ? a.optionen.map((o, j) => {
          const wert = `${String.fromCharCode(65 + j)}) ${o}`;
          return `<label class="mc-option"><input type="radio" name="${id}" value="${esc(wert)}" ${antwort.text === wert ? 'checked' : ''}> <span><strong>${String.fromCharCode(65 + j)})</strong> ${esc(o)}</span></label>`;
        }).join('')
      : `<label for="${id}" class="leise">Deine Antwort</label>
         <textarea id="${id}" placeholder="${a.art === 'rechnung' ? 'Rechenweg und Ergebnis …' : 'Deine Antwort …'}" style="min-height:${a.art === 'kurzantwort' ? 70 : 150}px">${esc(antwort.text || '')}</textarea>`}
    ${mc ? '' : `<div class="knopfreihe" style="margin-top:8px">
      <button type="button" class="btn btn-klein" data-foto="${esc(a.nummer)}">📷 Foto der handschriftlichen Lösung anhängen</button></div>
    <div class="bilder" id="bilder-${i18nId(a.nummer)}"></div>`}
    </div></div>`;
}

// ----- Ergebnis -----

function ansichtErgebnis(el, testId) {
  const t = findeTest(testId);
  const k = findeKurs(t.kursId);
  const a = t.auswertung;
  const farbe = a.notenpunkte >= 10 ? 'var(--gruen)' : a.notenpunkte >= 5 ? 'var(--gelb)' : 'var(--rot)';
  const oberstufe = Number(k.jahrgang) >= 11;
  const proAfb = ['I', 'II', 'III'].map((b) => {
    const auf = t.test.aufgaben.filter((x) => x.anforderungsbereich === b);
    const max = auf.reduce((s, x) => s + x.punkte, 0);
    const erreicht = auf.reduce((s, x) => s + ((a.aufgaben.find((r) => r.nummer === x.nummer) || {}).erreichte_punkte || 0), 0);
    return { b, max, erreicht };
  }).filter((x) => x.max > 0);
  const offeneSchw = k.schwaechen.filter((s) => s.status !== 'behoben');
  const gemeistert = (a.gemeisterte_schwaechen || []).map((id) => k.schwaechen.find((s) => s.id === id)).filter(Boolean);

  el.innerHTML = `<div class="seite">
    <div class="kopf"><div><h1>Auswertung</h1><p class="untertitel">${esc(t.test.titel)} · ${esc(kursName(k))} · abgegeben ${datumZeit(t.abgegeben)}</p></div>
      <div class="knopfreihe nicht-drucken"><button class="btn" id="drucken">Drucken</button>
        <button class="btn" id="zurueck">Zum Kurs</button></div></div>

    <div class="karte"><div class="ergebnis-kopf">
      <div class="notenkreis" style="--anteil:${a.prozent};--farbe:${farbe}"><div>
        <strong>${oberstufe ? a.notenpunkte : esc(a.note)}</strong><small>${oberstufe ? 'Notenpunkte' : 'Note'}</small></div></div>
      <div style="flex:1;min-width:260px">
        <div class="kennzahlen">
          <div class="kennzahl"><strong>${zahl(a.gesamtpunkte)} / ${a.maxpunkte}</strong><small>Punkte</small></div>
          <div class="kennzahl"><strong>${zahl(a.prozent)} %</strong><small>erreicht</small></div>
          <div class="kennzahl"><strong>${oberstufe ? 'Note ' + esc(a.note) : a.notenpunkte + ' NP'}</strong><small>${oberstufe ? 'entspricht' : 'Notenpunkte'}</small></div>
          ${t.dauerSekunden ? `<div class="kennzahl"><strong>${Math.round(t.dauerSekunden / 60)} min</strong><small>Bearbeitungszeit</small></div>` : ''}
        </div>
        <p style="margin-top:12px">${esc(a.zusammenfassung)}</p>
      </div></div>
      <div class="abschnitt-titel">Nach Anforderungsbereich</div>
      ${proAfb.map(({ b, max, erreicht }) => `<div class="afb-statistik"><span class="afb afb-${b}">AFB ${b}</span>
        <div class="fortschritt"><div style="width:${(erreicht / max) * 100}%;background:var(--afb${b.length})"></div></div>
        <small>${zahl(erreicht)} / ${max} P.</small></div>`).join('')}
      <p class="leise" style="font-size:12px;margin-top:8px">Umrechnung nach üblichem Oberstufenschlüssel (z. B. ab 95 % = 15 NP, ab 50 % = 6 NP, unter 20 % = 0 NP). Dein Bundesland oder deine Lehrkraft kann abweichen.</p>
    </div>

    <div class="raster">
      <div class="karte"><h2>👍 Das kannst du schon</h2>
        ${a.staerken && a.staerken.length ? `<ul class="fehlerliste">${a.staerken.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '<p class="leer">–</p>'}
        ${gemeistert.length ? `<div class="abschnitt-titel">Frühere Fehler jetzt richtig</div>${gemeistert.map((s) => `<div>✅ ${esc(s.thema)} – ${esc(s.fehlerart)}</div>`).join('')}` : ''}
      </div>
      <div class="karte"><h2>🎯 Daran solltest du arbeiten</h2>
        ${a.schwaechen && a.schwaechen.length ? a.schwaechen.map((s) => `<div class="schwaeche"><div class="wachsen">
          <div><strong>${esc(s.thema)}</strong> · ${esc(s.fehlerart)} <span class="afb afb-${s.anforderungsbereich}">AFB ${s.anforderungsbereich}</span></div>
          <div class="leise" style="font-size:14px">${esc(s.beschreibung)}</div>
          <div style="font-size:14px;margin-top:4px">💡 ${esc(s.empfehlung)}</div></div></div>`).join('') : '<p class="leer">Keine Schwächen gefunden – stark!</p>'}
        ${a.naechste_schritte && a.naechste_schritte.length ? `<div class="abschnitt-titel">Nächste Schritte</div><ul class="fehlerliste">${a.naechste_schritte.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>

    <div class="banner nicht-drucken" style="background:var(--primaer-hell);border-color:#c3d1ff">
      <div><strong>Weiterüben</strong><br><span class="leise">${offeneSchw.length
        ? `Der nächste Test übt gezielt ${offeneSchw.length === 1 ? 'deinen offenen Fehlerschwerpunkt' : `deine ${offeneSchw.length} offenen Fehlerschwerpunkte`} – mit Hinweisen, wie es richtig geht.`
        : 'Erstelle einen neuen Test zu diesem Kurs.'}</span></div>
      <button class="btn btn-primaer" id="weiter-ueben">${offeneSchw.length ? 'Neuen Test mit Fehlerschwerpunkten' : 'Neuen Test erstellen'}</button></div>

    <h2 style="margin-top:24px">Aufgaben im Einzelnen</h2>
    ${t.test.aufgaben.map((auf) => {
      const r = a.aufgaben.find((x) => x.nummer === auf.nummer) || {};
      const ant = t.antworten[auf.nummer] || {};
      const bewertungText = { richtig: ['gruen', 'Richtig'], teilweise: ['gelb', 'Teilweise richtig'], falsch: ['rot', 'Falsch'], nicht_bearbeitet: ['rot', 'Nicht bearbeitet'] }[r.bewertung] || ['', ''];
      return `<div class="karte aufgabe bewertung-${r.bewertung}">
        ${aufgabeKopf(auf, `<span class="abzeichen ${bewertungText[0]}">${bewertungText[1]}</span> ${zahl(r.erreichte_punkte ?? 0)} / ${auf.punkte} P.`)}
        <div class="aufgabentext">${md(auf.aufgabenstellung)}</div>
        ${auf.optionen && auf.optionen.length ? `<div class="leise" style="font-size:14px">${auf.optionen.map((o, j) => `${String.fromCharCode(65 + j)}) ${esc(o)}`).join('<br>')}</div>` : ''}
        <div class="abschnitt-titel">Deine Antwort</div>
        <div class="deine-antwort">${esc(ant.text || '') || '<span class="leise">(keine Textantwort)</span>'}${(ant.bilder || []).length ? `<br><small class="leise">+ ${ant.bilder.length} Foto(s)</small>` : ''}</div>
        <div class="abschnitt-titel">Rückmeldung</div>
        <div>${md(r.rueckmeldung)}</div>
        ${r.fehler && r.fehler.length ? `<div class="abschnitt-titel">Fehler</div><ul class="fehlerliste">${r.fehler.map((f) => `<li><strong>${esc(f.fehlerart)}:</strong> ${esc(f.beschreibung)}</li>`).join('')}</ul>` : ''}
        ${r.richtiger_weg ? `<div class="abschnitt-titel">So geht es richtig</div><div class="hinweis-box">${md(r.richtiger_weg)}</div>` : ''}
        <details ${r.bewertung !== 'richtig' ? 'open' : ''}><summary class="abschnitt-titel" style="cursor:pointer">Musterlösung</summary>
          <div class="loesung">${md(auf.musterloesung)}</div>
          ${auf.bewertungskriterien && auf.bewertungskriterien.length ? `<div class="abschnitt-titel">Erwartungshorizont</div><ul class="fehlerliste">${auf.bewertungskriterien.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        </details></div>`;
    }).join('')}
  </div>`;

  $('#drucken').onclick = () => window.print();
  $('#zurueck').onclick = () => gehe({ name: 'kurs', kursId: t.kursId });
  $('#weiter-ueben').onclick = () => gehe({ name: 'neuer-test', kursId: t.kursId, fehlerFokus: offeneSchw.length > 0 });
}

// ---------- Start ----------

async function init() {
  $('#btn-neuer-kurs').onclick = () => gehe({ name: 'kurs-bearbeiten' });
  $('#btn-einstellungen').onclick = () => gehe({ name: 'einstellungen' });
  try {
    zustand.store = await api.datenLaden();
    zustand.einstellungen = await api.einstellungenLaden();
  } catch (err) { fehlermeldung(err); }
  if (zustand.store.kurse.length) zustand.ansicht = { name: 'kurs', kursId: zustand.store.kurse[0].id };
  zeichne();
}

init();
