// Sichere Brücke zwischen Oberfläche und Hauptprozess.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const rufe = (kanal) => (arg) => ipcRenderer.invoke(kanal, arg);

contextBridge.exposeInMainWorld('lernwerk', {
  einstellungenLaden: rufe('einstellungen:laden'),
  einstellungenSpeichern: rufe('einstellungen:speichern'),
  einstellungenTesten: rufe('einstellungen:testen'),
  modelle: rufe('modelle:liste'),

  datenLaden: rufe('daten:laden'),
  kursSpeichern: rufe('kurs:speichern'),
  kursLoeschen: rufe('kurs:loeschen'),
  schwaecheEntfernen: rufe('kurs:schwaeche-entfernen'),

  materialHinzufuegen: rufe('material:hinzufuegen'),
  materialDateien: (kursId, dateien) =>
    ipcRenderer.invoke('material:dateien', { kursId, pfade: Array.from(dateien).map((f) => webUtils.getPathForFile(f)) }),
  materialUmschalten: rufe('material:umschalten'),
  materialLoeschen: rufe('material:loeschen'),
  materialOeffnen: rufe('material:oeffnen'),

  testErstellen: rufe('test:erstellen'),
  antwortenSpeichern: rufe('test:antworten-speichern'),
  bildAnhaengen: rufe('test:bild-anhaengen'),
  bildEntfernen: rufe('test:bild-entfernen'),
  bildVorschau: rufe('test:bild-vorschau'),
  testAbgeben: rufe('test:abgeben'),
  testLoeschen: rufe('test:loeschen'),

  beiFortschritt: (fn) => {
    const h = (_e, info) => fn(info);
    ipcRenderer.on('ki:fortschritt', h);
    return () => ipcRenderer.removeListener('ki:fortschritt', h);
  },
});
