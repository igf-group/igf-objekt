# IGF Abnahme (Handy-App)

Installierbare Web-App (PWA) für die Mängel-Freimeldung auf der Baustelle.

- Aufruf: https://igf-group.github.io/igf-objekt/
- Installation (Android/Chrome): Adresse öffnen → Menü „⋮“ → „App installieren“
- Anmeldung mit den von der Bauleitung vergebenen Zugangsdaten

Dieses Repository enthält **nur Programmcode**. Alle Daten (Mängel, Fotos, Grundrisse) liegen geschützt in der Datenbank und sind nur nach Anmeldung und Freigabe sichtbar. Der Schlüssel in `config.js` ist der öffentliche (publishable) Schlüssel und für die Veröffentlichung vorgesehen.

Quelle und Entwicklung: igf-group/abnahme-app, Ordner `online/mobil/`.

## Büro-Ansicht

`buero.html` (https://igf-group.github.io/igf-objekt/buero.html) – für Bauleitung und Mängelmanagement am Rechner:
Freimeldungen prüfen (abnehmen/ablehnen), alle Mängel filtern, Freimeldung mit nachgereichtem Foto, „kein Zutritt“, Termine, Gewerkelisten drucken/PDF.
Gleiche Anmeldung wie die Handy-App; nur Rollen `bauleitung` und `admin`.

Der Status jedes Mangels wird in der Datenbank aus den Meldungen berechnet (Handy, Büro, Surface). Meldungen werden nie geändert oder gelöscht, sondern bei Bedarf mit Begründung zurückgenommen.
