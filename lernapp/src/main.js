// Lernwerk – Hauptprozess (Electron)
// Hält Daten, Dateien und den API-Schlüssel; die Oberfläche spricht nur über preload.js mit diesem Prozess.

const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ki = require('./ki');

const DATA_DIR = () => app.getPath('userData');
const STORE_FILE = () => path.join(DATA_DIR(), 'daten.json');
const SETTINGS_FILE = () => path.join(DATA_DIR(), 'einstellungen.json');
const MATERIAL_DIR = () => path.join(DATA_DIR(), 'materialien');
const ANTWORT_DIR = () => path.join(DATA_DIR(), 'antwortbilder');

const ERLAUBTE_ENDUNGEN = ['.pdf', '.docx', '.txt', '.md', '.png', '.jpg', '.jpeg', '.webp', '.gif'];
const BILD_ENDUNGEN = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

const neueId = () => crypto.randomUUID();

// ---------- Speicher ----------

function leseJson(datei, standard) {
  try {
    return JSON.parse(fs.readFileSync(datei, 'utf8'));
  } catch {
    return standard;
  }
}

function schreibeJson(datei, daten) {
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  const tmp = datei + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(daten, null, 2));
  fs.renameSync(tmp, datei);
}

const ladeStore = () => leseJson(STORE_FILE(), { kurse: [], tests: [] });
const speichereStore = (s) => schreibeJson(STORE_FILE(), s);

function ladeEinstellungen() {
  return leseJson(SETTINGS_FILE(), { modell: 'claude-opus-5-5', schluessel: null });
}

function apiSchluessel() {
  const e = ladeEinstellungen();
  if (!e.schluessel) return null;
  try {
    const buf = Buffer.from(e.schluessel, 'base64');
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
  } catch {
    return null;
  }
}

function findeKurs(store, kursId) {
  const kurs = store.kurse.find((k) => k.id === kursId);
  if (!kurs) throw new Error('Kurs nicht gefunden.');
  return kurs;
}

// ---------- Fenster ----------

let fenster;

function erstelleFenster() {
  fenster = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'Lernwerk',
    backgroundColor: '#f6f7fb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  fenster.setMenuBarVisibility(false);
  fenster.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  fenster.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  erstelleFenster();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) erstelleFenster();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---------- IPC: Einstellungen ----------

ipcMain.handle('einstellungen:laden', () => {
  const e = ladeEinstellungen();
  return { modell: e.modell, hatSchluessel: !!apiSchluessel() };
});

ipcMain.handle('einstellungen:speichern', (_e, { schluessel, modell }) => {
  const e = ladeEinstellungen();
  if (typeof modell === 'string' && ki.MODELLE[modell]) e.modell = modell;
  if (typeof schluessel === 'string') {
    const s = schluessel.trim();
    if (s === '') {
      e.schluessel = null;
    } else {
      const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(s) : Buffer.from(s, 'utf8');
      e.schluessel = buf.toString('base64');
    }
  }
  schreibeJson(SETTINGS_FILE(), e);
  return { modell: e.modell, hatSchluessel: !!apiSchluessel() };
});

ipcMain.handle('einstellungen:testen', async () => {
  const key = apiSchluessel();
  if (!key) throw new Error('Es ist noch kein API-Schlüssel gespeichert.');
  await ki.pruefeSchluessel(key, ladeEinstellungen().modell);
  return true;
});

ipcMain.handle('modelle:liste', () => ki.MODELLE);

// ---------- IPC: Kurse ----------

ipcMain.handle('daten:laden', () => ladeStore());

ipcMain.handle('kurs:speichern', (_e, kurs) => {
  const store = ladeStore();
  const felder = ['fach', 'schulform', 'jahrgang', 'themenbereich', 'schwerpunkt', 'bundesland'];
  if (kurs.id) {
    const k = findeKurs(store, kurs.id);
    for (const f of felder) k[f] = String(kurs[f] ?? '').trim();
  } else {
    const k = { id: neueId(), erstellt: Date.now(), materialien: [], schwaechen: [] };
    for (const f of felder) k[f] = String(kurs[f] ?? '').trim();
    store.kurse.push(k);
    kurs.id = k.id;
  }
  speichereStore(store);
  return { store, kursId: kurs.id };
});

ipcMain.handle('kurs:loeschen', (_e, kursId) => {
  const store = ladeStore();
  const kurs = findeKurs(store, kursId);
  for (const m of kurs.materialien) fs.rmSync(path.join(MATERIAL_DIR(), m.datei), { force: true });
  for (const t of store.tests.filter((t) => t.kursId === kursId)) loescheAntwortbilder(t);
  store.kurse = store.kurse.filter((k) => k.id !== kursId);
  store.tests = store.tests.filter((t) => t.kursId !== kursId);
  speichereStore(store);
  return store;
});

ipcMain.handle('kurs:schwaeche-entfernen', (_e, { kursId, schwaecheId }) => {
  const store = ladeStore();
  const kurs = findeKurs(store, kursId);
  kurs.schwaechen = kurs.schwaechen.filter((s) => s.id !== schwaecheId);
  speichereStore(store);
  return store;
});

// ---------- IPC: Materialien ----------

ipcMain.handle('material:hinzufuegen', async (_e, kursId) => {
  const auswahl = await dialog.showOpenDialog(fenster, {
    title: 'Mitschriften hinzufügen',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Mitschriften', extensions: ERLAUBTE_ENDUNGEN.map((e) => e.slice(1)) },
      { name: 'Alle Dateien', extensions: ['*'] },
    ],
  });
  if (auswahl.canceled) return { store: ladeStore(), fehler: [] };
  return materialAufnehmen(kursId, auswahl.filePaths);
});

ipcMain.handle('material:dateien', (_e, { kursId, pfade }) => materialAufnehmen(kursId, pfade));

function materialAufnehmen(kursId, pfade) {
  const store = ladeStore();
  const kurs = findeKurs(store, kursId);
  const fehler = [];
  fs.mkdirSync(MATERIAL_DIR(), { recursive: true });
  for (const p of pfade) {
    const name = path.basename(p);
    const endung = path.extname(p).toLowerCase();
    if (endung === '.goodnotes') {
      fehler.push(`${name}: GoodNotes-Dateien bitte in GoodNotes als PDF exportieren (Teilen → Exportieren → PDF).`);
      continue;
    }
    if (endung === '.doc') {
      fehler.push(`${name}: Alte Word-Dateien (.doc) bitte in Word als .docx oder PDF speichern.`);
      continue;
    }
    if (!ERLAUBTE_ENDUNGEN.includes(endung)) {
      fehler.push(`${name}: Dieses Format wird nicht unterstützt (erlaubt: PDF, Word .docx, Text, Bilder).`);
      continue;
    }
    const groesse = fs.statSync(p).size;
    if (groesse > 30 * 1024 * 1024) {
      fehler.push(`${name}: Die Datei ist größer als 30 MB. Bitte teilen oder verkleinern.`);
      continue;
    }
    const id = neueId();
    const datei = id + endung;
    fs.copyFileSync(p, path.join(MATERIAL_DIR(), datei));
    kurs.materialien.push({ id, name, datei, endung, groesse, aktiv: true, hinzugefuegt: Date.now() });
  }
  speichereStore(store);
  return { store, fehler };
}

ipcMain.handle('material:umschalten', (_e, { kursId, materialId }) => {
  const store = ladeStore();
  const m = findeKurs(store, kursId).materialien.find((m) => m.id === materialId);
  if (m) m.aktiv = !m.aktiv;
  speichereStore(store);
  return store;
});

ipcMain.handle('material:loeschen', (_e, { kursId, materialId }) => {
  const store = ladeStore();
  const kurs = findeKurs(store, kursId);
  const m = kurs.materialien.find((m) => m.id === materialId);
  if (m) fs.rmSync(path.join(MATERIAL_DIR(), m.datei), { force: true });
  kurs.materialien = kurs.materialien.filter((m) => m.id !== materialId);
  speichereStore(store);
  return store;
});

ipcMain.handle('material:oeffnen', (_e, { kursId, materialId }) => {
  const store = ladeStore();
  const m = findeKurs(store, kursId).materialien.find((m) => m.id === materialId);
  if (m) shell.openPath(path.join(MATERIAL_DIR(), m.datei));
});

function aktiveMaterialien(kurs) {
  return kurs.materialien
    .filter((m) => m.aktiv)
    .map((m) => ({ ...m, pfad: path.join(MATERIAL_DIR(), m.datei) }));
}

// ---------- IPC: Tests ----------

function brauchtSchluessel() {
  const key = apiSchluessel();
  if (!key) throw new Error('Bitte zuerst unter „Einstellungen“ einen API-Schlüssel eintragen.');
  return key;
}

function fortschritt(kanal) {
  return (info) => {
    if (fenster && !fenster.isDestroyed()) fenster.webContents.send(kanal, info);
  };
}

ipcMain.handle('test:erstellen', async (_e, { kursId, konfig }) => {
  const key = brauchtSchluessel();
  const store = ladeStore();
  const kurs = findeKurs(store, kursId);
  const materialien = aktiveMaterialien(kurs);
  if (materialien.length === 0) throw new Error('Bitte zuerst mindestens eine Mitschrift hochladen (und aktiviert lassen).');

  const schwaechen = konfig.fehlerFokus
    ? kurs.schwaechen.filter((s) => s.status !== 'behoben').sort((a, b) => b.anzahl - a.anzahl).slice(0, 10)
    : [];

  const test = await ki.erstelleTest({
    apiKey: key,
    modell: ladeEinstellungen().modell,
    kurs,
    materialien,
    konfig,
    schwaechen,
    onFortschritt: fortschritt('ki:fortschritt'),
  });

  const eintrag = {
    id: neueId(),
    kursId,
    erstellt: Date.now(),
    konfig,
    schwaechenFokus: schwaechen.map((s) => s.id),
    test,
    antworten: {},
    status: 'offen',
  };
  const aktuell = ladeStore();
  aktuell.tests.push(eintrag);
  speichereStore(aktuell);
  return { store: aktuell, testId: eintrag.id };
});

ipcMain.handle('test:antworten-speichern', (_e, { testId, antworten }) => {
  const store = ladeStore();
  const t = store.tests.find((t) => t.id === testId);
  if (!t) throw new Error('Test nicht gefunden.');
  if (t.status !== 'offen') return store;
  for (const [nr, a] of Object.entries(antworten || {})) {
    const alt = t.antworten[nr] || {};
    t.antworten[nr] = { ...alt, text: String(a.text ?? alt.text ?? '') };
  }
  speichereStore(store);
  return store;
});

ipcMain.handle('test:bild-anhaengen', async (_e, { testId, nummer }) => {
  const auswahl = await dialog.showOpenDialog(fenster, {
    title: 'Foto der handschriftlichen Lösung anhängen',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Bilder', extensions: BILD_ENDUNGEN.map((e) => e.slice(1)) }],
  });
  const store = ladeStore();
  if (auswahl.canceled) return store;
  const t = store.tests.find((t) => t.id === testId);
  if (!t || t.status !== 'offen') return store;
  fs.mkdirSync(ANTWORT_DIR(), { recursive: true });
  const a = (t.antworten[nummer] = t.antworten[nummer] || { text: '' });
  a.bilder = a.bilder || [];
  for (const p of auswahl.filePaths) {
    const endung = path.extname(p).toLowerCase();
    if (!BILD_ENDUNGEN.includes(endung)) continue;
    const datei = neueId() + endung;
    fs.copyFileSync(p, path.join(ANTWORT_DIR(), datei));
    a.bilder.push({ datei, name: path.basename(p) });
  }
  speichereStore(store);
  return store;
});

ipcMain.handle('test:bild-entfernen', (_e, { testId, nummer, datei }) => {
  const store = ladeStore();
  const t = store.tests.find((t) => t.id === testId);
  const a = t && t.antworten[nummer];
  if (a && a.bilder && t.status === 'offen') {
    a.bilder = a.bilder.filter((b) => b.datei !== datei);
    fs.rmSync(path.join(ANTWORT_DIR(), path.basename(datei)), { force: true });
  }
  speichereStore(store);
  return store;
});

ipcMain.handle('test:bild-vorschau', (_e, datei) => {
  const p = path.join(ANTWORT_DIR(), path.basename(datei));
  const endung = path.extname(p).toLowerCase().slice(1);
  const mime = endung === 'jpg' ? 'jpeg' : endung;
  return `data:image/${mime};base64,` + fs.readFileSync(p).toString('base64');
});

function loescheAntwortbilder(t) {
  for (const a of Object.values(t.antworten || {})) {
    for (const b of a.bilder || []) fs.rmSync(path.join(ANTWORT_DIR(), path.basename(b.datei)), { force: true });
  }
}

ipcMain.handle('test:loeschen', (_e, testId) => {
  const store = ladeStore();
  const t = store.tests.find((t) => t.id === testId);
  if (t) loescheAntwortbilder(t);
  store.tests = store.tests.filter((t) => t.id !== testId);
  speichereStore(store);
  return store;
});

ipcMain.handle('test:abgeben', async (_e, { testId, antworten, dauerSekunden }) => {
  const key = brauchtSchluessel();
  let store = ladeStore();
  const t = store.tests.find((t) => t.id === testId);
  if (!t) throw new Error('Test nicht gefunden.');
  for (const [nr, a] of Object.entries(antworten || {})) {
    t.antworten[nr] = { ...(t.antworten[nr] || {}), text: String(a.text ?? '') };
  }
  speichereStore(store);

  const kurs = findeKurs(store, t.kursId);
  const offeneSchwaechen = kurs.schwaechen.filter((s) => s.status !== 'behoben');

  const auswertung = await ki.werteAus({
    apiKey: key,
    modell: ladeEinstellungen().modell,
    kurs,
    materialien: aktiveMaterialien(kurs),
    test: t.test,
    antworten: t.antworten,
    antwortBildPfad: (datei) => path.join(ANTWORT_DIR(), path.basename(datei)),
    schwaechen: offeneSchwaechen,
    onFortschritt: fortschritt('ki:fortschritt'),
  });

  store = ladeStore();
  const test = store.tests.find((x) => x.id === testId);
  const k = findeKurs(store, test.kursId);
  test.antworten = t.antworten;
  test.auswertung = auswertung;
  test.status = 'ausgewertet';
  test.abgegeben = Date.now();
  test.dauerSekunden = Number(dauerSekunden) || null;
  aktualisiereSchwaechen(k, auswertung, testId);
  speichereStore(store);
  return store;
});

// Fehlerprofil des Kurses fortschreiben: neue Fehler zählen hoch, gemeisterte Schwerpunkte zählen herunter.
function aktualisiereSchwaechen(kurs, auswertung, testId) {
  const schluessel = (thema, art) => `${thema}`.trim().toLowerCase() + '|' + `${art}`.trim().toLowerCase();
  const jetzt = Date.now();

  for (const s of auswertung.schwaechen || []) {
    const vorhanden = kurs.schwaechen.find((x) => schluessel(x.thema, x.fehlerart) === schluessel(s.thema, s.fehlerart));
    if (vorhanden) {
      vorhanden.anzahl += 1;
      vorhanden.beschreibung = s.beschreibung || vorhanden.beschreibung;
      vorhanden.empfehlung = s.empfehlung || vorhanden.empfehlung;
      vorhanden.anforderungsbereich = s.anforderungsbereich || vorhanden.anforderungsbereich;
      vorhanden.zuletzt = jetzt;
      vorhanden.status = 'offen';
      vorhanden.tests = [...new Set([...(vorhanden.tests || []), testId])];
    } else {
      kurs.schwaechen.push({
        id: neueId(),
        thema: s.thema,
        fehlerart: s.fehlerart,
        beschreibung: s.beschreibung,
        empfehlung: s.empfehlung,
        anforderungsbereich: s.anforderungsbereich,
        anzahl: 1,
        erkannt: jetzt,
        zuletzt: jetzt,
        status: 'offen',
        tests: [testId],
      });
    }
  }

  for (const id of auswertung.gemeisterte_schwaechen || []) {
    const s = kurs.schwaechen.find((x) => x.id === id);
    if (!s) continue;
    s.anzahl = Math.max(0, s.anzahl - 1);
    s.zuletzt = jetzt;
    if (s.anzahl === 0) s.status = 'behoben';
  }
}
