# Lernwerk – Probetests aus deinen Mitschriften

Desktop-App (Windows, macOS, Linux) für Schülerinnen und Schüler an allgemeinbildenden und beruflichen Gymnasien (Fachgymnasien).

## Was die App kann

1. **Kurs anlegen**: Fach, Schulform, Jahrgang, Themenbereich, Kursart/Schwerpunkt, Bundesland
2. **Mitschriften hochladen**: PDF (auch GoodNotes-Export, die Handschrift wird mitgelesen), Word (.docx), Text/Markdown, Fotos. Einzelne Dateien lassen sich für Tests an- und ausschalten.
3. **Probetest einstellen**: Test oder Klausur, Thema, Anzahl der Aufgaben, Bearbeitungszeit, **Verteilung auf AFB I / II / III** (mit Vorlagen), Aufgabenarten (offen, Kurzantwort, Rechnung, Multiple Choice), eigene Wünsche
4. **Bearbeiten**: mit Zeitanzeige, automatischem Speichern, „Später weiter“, Fotos handschriftlicher Lösungen und Drucken
5. **Auswertung**: Punkte je Aufgabe (auch Teilpunkte), Notenpunkte und Note, Ergebnis je Anforderungsbereich, Rückmeldung, konkrete Fehler, „So geht es richtig“, Musterlösung und Erwartungshorizont
6. **Fehlerprofil**: Fehler werden pro Kurs als Schwächen (Thema + Fehlerart) gesammelt. Der nächste Test übt sie gezielt (Anteil einstellbar), **mit Hinweisen**, wie man richtig vorgeht. Schwächen, die später richtig gelöst werden, gelten irgendwann als behoben.

## Starten (Entwicklung)

```bash
cd lernapp
npm install
npm start
```

Beim ersten Start unter **Einstellungen** einen API-Schlüssel für die Claude API eintragen
(console.anthropic.com → API Keys). Der Schlüssel wird mit der Verschlüsselung des Betriebssystems lokal gespeichert.
Wählbar sind Claude Opus 5.5 (Standard, beste Qualität), Sonnet 5.5 und Haiku 5.5 (günstiger).

## Installer bauen / veröffentlichen

```bash
npm run dist:win     # Windows-Installer (.exe)
npm run dist:mac     # macOS (.dmg), nur auf einem Mac
npm run dist:linux   # Linux (.AppImage)
```

Alternativ baut der GitHub-Workflow `.github/workflows/lernwerk-build.yml` alle drei Installer
(manuell starten oder ein Tag `lernwerk-v1.0.0` pushen) und stellt sie als Artefakte bereit.

Vor einer Veröffentlichung:
- **Code-Signatur**: Ohne Zertifikat zeigen Windows (SmartScreen) und macOS (Gatekeeper) Warnungen. Für macOS braucht es einen Apple-Developer-Account (Signieren und Notarisieren), für Windows ein Code-Signing-Zertifikat.
- **App-Symbol**: `build/icon.png` (512×512) bzw. `.ico`/`.icns` ergänzen.
- **KI-Kosten**: Aktuell trägt jede Person ihren eigenen API-Schlüssel ein und zahlt ihren Verbrauch selbst. Soll die App ohne eigenen Schlüssel funktionieren (z. B. als Abo), braucht es einen eigenen Server, der die Anfragen weiterleitet und abrechnet.
- **Datenschutz**: Mitschriften und Antworten gehen zur Erstellung und Auswertung an die Claude API von Anthropic. Für Schülerinnen und Schüler (oft minderjährig) gehören eine Datenschutzerklärung und ein Hinweis in der App dazu.

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/main.js` | Electron-Hauptprozess: Fenster, Datenspeicher (`daten.json` im App-Datenordner), Dateien, Fehlerprofil |
| `src/ki.js` | Claude API: Mitschriften einlesen, Test erstellen, Auswerten (strukturierte JSON-Ausgabe), Notenschlüssel |
| `src/preload.js` | Sichere Brücke zur Oberfläche |
| `src/renderer/` | Oberfläche (HTML/CSS/JS, ohne Build-Schritt) |
