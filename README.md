# Notilla für Obsidian

Notillas Ideen als Obsidian-Plugin, für Mac und iPhone:

- Stichwortseite mit allen Stichworten (Suche, Anlegen, Umbenennen, Löschen in allen Notizen) und eine Seite je Stichwort
- Leiste unter jeder Notiz: Stichworte, Speicherstand und Werkzeuge (Verbindungen, Gliederung, Randnotiz, Aufgaben, Notiz-Info, Karte)
- Stichwort-Widget in der linken Seitenleiste unter den Ordnern
- Farbige Icons für Ordner und Notizen (Rechtsklick bzw. lange drücken → „Icon ändern …“)
- Literatur wie in Notilla: Regal und Liste aller Quellen, eine Seite je Art und eine Werkseite je Buch, Film, Serie,
  Podcast oder Artikel (Gesetze kommen später)

## Einbauen über BRAT (Mac und iPhone)

1. In Obsidian unter Einstellungen → Community-Plugins das Plugin „BRAT“ installieren und einschalten.
2. In BRAT „Add Beta plugin“ wählen und `gawlix/notilla-obsidian` eintragen.
3. Unter Community-Plugins „Notilla“ einschalten.

BRAT holt neue Versionen von hier von selbst.

## Einbauen aus dem Quelltext

In einen Tresor auf dem Mac (der Tresor muss in Obsidian schon einmal geöffnet worden sein):

```bash
npm install            # nur beim ersten Mal
npm run einbauen       # zeigt die Tresore in iCloud
npm run einbauen -- "/Pfad/zum/Tresor"
```

Der Befehl baut das Plugin frisch und kopiert `main.js`, `manifest.json` und `styles.css` nach
`.obsidian/plugins/notilla` im Tresor. Die Einstellungen des Tresors (`data.json`) bleiben, wie sie sind. Danach in
Obsidian unter Einstellungen → Community-Plugins „Notilla“ einschalten. Liegt der Tresor in iCloud, kommt das Plugin
von selbst aufs iPhone.

Beim ersten Start in einem neuen Tresor fragt das Plugin einmal, was es an Obsidian ändern darf: Anhänge in einen
festen Ordner, Dateiliste im Notilla-Stil, Plugin-Ordner ausblenden, jede Notiz nur einmal offen. Bis dahin ändert es
nichts. Der Befehl „Einrichten: was das Plugin an Obsidian ändern darf“ öffnet die Frage später wieder. Schaltest du
das Plugin ab, stellt es Obsidians Anhang-Ordner und den Ort für neue Notizen auf die alten Werte zurück.

Tastenkürzel gibt das Plugin keine vor. Du legst sie unter Einstellungen → Tastenkürzel fest, etwa für
„Notilla: Suchen“ und „Notilla: Stichwort hinzufügen“.

## Literatur

Werke sind die Notizen direkt im Literatur-Ordner (Einstellung, Standard „Literatur“), die eine `art` haben. Ohne
`art` zählt eine Notiz nicht als Quelle. Das Plugin liest dieselben
Eigenschaften wie Notilla (`art`, `status`, `autor`, `jahr`, `kapitel`, `beendet`, `cover` …) und schreibt sie auch so.

- Öffnen: Symbol „Literatur“ links, Befehl „Literatur öffnen“ oder der Eintrag „Literatur“ im Stichwort-Widget.
- Ein Werk öffnet sich immer als Werkseite, egal woher. Den Text gibt es über „⋯ → Notiz bearbeiten“ oder „Bearbeiten“
  bei „Meine Notizen“. Abschalten unter Einstellungen → Literatur.
- Zettel gehören zu einem Werk, wenn sie in `quelle:` darauf verlinken. Neue Zettel aus der Schnellzeile landen im Ordner aus
  Einstellungen → Literatur → „Ordner für neue Zettel“. Leer heißt: der Ordner „Zettelkasten“ oben im Tresor.
- Cover: „⋯ → Cover ändern …“. Im Reiter „Aus Link“ einen Link einfügen: ein Bild, ein YouTube- oder Vimeo-Video,
  eine Webseite (nimmt deren Vorschaubild) oder eine PDF (nimmt Seite 1). Das Bild wird höchstens 1600 px groß im
  Anhänge-Ordner gespeichert. Bei Videos lassen sich Titel und Kanal gleich mit übernehmen. Lokale Adressen
  (localhost, Heimnetz) gehen absichtlich nicht. Der Reiter „Aus dem Tresor“ nimmt ein Bild, das schon da ist.
- Beim ersten Öffnen legt das Plugin `Literatur.base` an, mit den Ansichten „Regal“ und „Tabelle“. Eine vorhandene Datei
  bleibt, wie sie ist.

Stichworte stehen im Frontmatter unter `stichworte:`. Der alte Name aus Notilla (`schlagwörter:`) wird weiter gelesen
und beim nächsten Ändern einer Notiz unter `stichworte:` übernommen. `maps:` zählt nicht als Stichwort. Befehl „Stichworte: alte Eigenschaft umstellen“
stellt alle Notizen auf einmal um (mit Rückfrage). Eigene Einstellungen (Farben, Pins, Icons, Werkzeuge)
liegen in `.obsidian/plugins/notilla/data.json` und reisen mit iCloud.

## Seitenleiste

Obsidians Dateiliste im Notilla-Stil, abschaltbar unter Einstellungen → Seitenleiste.

- Oben eine Leiste mit drei Knöpfen: neue Notiz (in der Akzentfarbe), neuer Ordner und „⋯“ mit Sortieren, Alle
  ausklappen, Alle zuklappen, Aktuelle Notiz zeigen und Seitenleiste anpassen. Obsidians kleine Symbolreihe ist versteckt.
- Direkt darunter die angepinnten Bereiche als Reihe von Symbolen ohne Namen (Standard: Literatur, Stichworte,
  Projekte, Anhänge), am Ende „⋯ Mehr“ mit allem, was nicht angepinnt ist. Darunter Ordnerbaum und Stichworte.
- Rechtsklick auf einen Pin: „In Mehr verschieben“. In „Mehr“: „Oben anpinnen“. Rechtsklick auf einen Ordner im Baum:
  „Oben anpinnen“. Reihenfolge und Auswahl unter „⋯ → Seitenleiste anpassen …“.

### Ordner im Ordnerbaum

Unter Einstellungen → Ordner im Ordnerbaum stehen alle Ordner des Tresors als Baum, jeder mit einem Schalter. Aus
heißt: Der Ordner verschwindet aus Obsidians Ordnerbaum, mit allen Unterordnern. Er bleibt im Tresor, Suche und Links
finden seine Notizen weiter. Ordner mit eigenem Symbol (Literatur, Projekte, Canvas, Anhänge, Tagesnotizen) sind
anfangs aus, solange „Plugin-Ordner von selbst ausblenden“ an ist. Neue Ordner erscheinen von selbst und sind an. Rechtsklick auf einen Ordner im Baum: „Im Ordnerbaum
ausblenden“. Rechtsklick auf ein Symbol mit Ordner: „Ordner im Baum zeigen“. Gilt auch ohne Notilla-Seitenleiste.

## Inbox

Abschaltbar unter Einstellungen → Inbox (Standard: aus). Eingeschaltet sammelt ein Ordner (Standard „Inbox“) alle neuen
Notizen. Unter „Neue Notizen anlegen in“ wählst du Inbox, direkt im Tresor oder einen anderen Ordner. Das Plugin stellt
dafür Obsidians „Standardort für neue Notizen“ um und beim Ausschalten wieder zurück.

- Das Inbox-Symbol steht vorne in der Symbolreihe, mit der Zahl der wartenden Notizen.
- Die Seite zeigt die Notizen nach Heute, Gestern, Diese Woche und Älter, mit Filtern „Ohne Stichwort“ und „Mit Anhang“.
- Mac: Klick öffnet die Notiz rechts daneben, Pfeil hoch und runter springt weiter. Cmd-Klick markiert mehrere.
  Beim Drüberfahren: Verschieben, Stichwort, Löschen. Rechtsklick zeigt dieselben Punkte. Eine Zeile lässt sich auf
  einen Ordner im Ordnerbaum ziehen, danach kommt eine Meldung mit „Rückgängig“.
- iPhone: Antippen öffnet die Notiz. Langes Drücken: Verschieben nach …, Stichwort hinzufügen, In neuem Tab öffnen,
  Löschen. „Verschieben nach …“ zeigt die zuletzt benutzten Ordner oben.

## Leiste ganz links

Alle Notilla-Seiten haben ein Symbol in Obsidians Leiste ganz links: Inbox (wenn an), Literatur (wenn an), Stichworte,
Projekte, Aufgaben, Anhänge, Canvas und Suchen. Cmd-Klick öffnet in einem neuen Tab.

## Anhänge

- Ist „Anhänge immer in einen festen Ordner“ an, landen neue Anhänge im Ordner „Anhänge“. Das Plugin setzt dafür Obsidians Einstellung „Ordner für neue Anhänge“
  und legt den Ordner an, wenn er fehlt. Ordner und Schalter stehen unter Einstellungen → Anhänge. Ausschalten stellt
  Obsidians alten Wert wieder her.
- Befehl „Anhänge öffnen“: alle Anhänge als Tabelle mit Datum, Name, Art, Größe und „Verwendet in“.
  Klick auf einen Spaltenkopf sortiert, ein zweiter dreht die Richtung. Klick zeigt den Anhang rechts im Seitenfeld
  (Vorschau, Info mit Umbenennen, Verwendet in), Esc schließt es. ⌘-Klick öffnet ihn als Tab.
- Rechtsklick: Im Seitenfeld zeigen, Als Tab öffnen, Im Finder zeigen, In Notiz zeigen, Löschen. Löschen fragt nach und
  legt die Datei in den Papierkorb, nie endgültig. Cover von Werken zählen bei „Verwendet in“ mit.

## Canvas

- Klick auf Canvas (Pin, „Mehr“ oder Befehl „Canvas öffnen“) öffnet die Canvas-Seite: alle Canvas mit
  Name, Ordner und Geändert, neueste zuerst, dazu eine Suche.
- Klick öffnet das Canvas im selben Tab, der Zurück-Pfeil führt zur Liste. ⌘-Klick öffnet es als Tab.
- „Neues Canvas“ legt „Unbenannt.canvas“ im Canvas-Ordner an (Einstellungen → Anhänge, Vorgabe „Spaces“) und öffnet es.
- Rechtsklick: Öffnen, Als Tab öffnen, Im Finder zeigen, Löschen (mit Rückfrage, in den Papierkorb).

## Projekte

- Ein Projekt ist ein Ordner im Projektordner (Einstellungen → Projekte und Aufgaben, Vorgabe „Projekte“) mit einer
  Notiz gleichen Namens, etwa `Projekte/Webseite/Webseite.md`. Im Kopf stehen `status` (aktiv, pausiert, fertig, archiv),
  `frist` und `farbe`, darunter „Ziel: …“ und die Aufgaben unter `## Aufgaben`, gern mit `###`-Abschnitten.
- Klick auf „Projekte“ in der Seitenleiste öffnet die Projekte-Seite. Oben schaltest du zwischen Liste und Kanban um.
  Die Liste zeigt je Projekt Farbe, Ziel, die nächste offene Aufgabe, den Fortschritt und die Frist. Im Kanban ziehst
  du ein Projekt nach Aktiv, Pausiert oder Abgeschlossen. Am iPhone geht das über langes Drücken. Archivierte
  Projekte stehen nur in der Liste, zugeklappt ganz unten.
- „Neues Projekt“ fragt nach Name, Ziel, Farbe und Frist und legt Ordner und Notiz an.
- Die Projektseite zeigt oben Fortschritt, Ziel, Stand und Frist. Ein Klick auf den Stand schaltet zwischen Aktiv,
  Pausiert, Abgeschlossen und Archiv um, ein Klick auf die Frist setzt, ändert oder entfernt sie. Die Aufgaben stehen als Liste nach Abschnitten,
  Erledigte hinter „erledigte Aufgaben zeigen“. Im Kanban stehen sie nach Stand: Offen, In Arbeit (`- [/]`) und
  Erledigt. Abhaken oder nach Erledigt ziehen schreibt `- [x]` mit `✅ Datum` in die Notiz.
- Gezählt werden nur die Aufgaben der Projektnotiz selbst, nicht die anderer Notizen im Ordner. Abgebrochene
  Aufgaben (`- [-]`) zählen nicht. Wiederkehrende Aufgaben (`🔁`) hakst du in der Notiz ab.

## Aufgaben

- Klick auf „Aufgaben“ (Pin, „Mehr“ oder Befehl „Aufgaben öffnen“) öffnet die Aufgaben-Seite. Links steht eine
  Leiste wie in Things, der Knopf oben links blendet sie aus und wieder ein:
  - **Eingang**: offene Aufgaben ohne Datum aus der Eingangsnotiz (Einstellungen → Projekte und Aufgaben, Vorgabe
    `Aufgaben.md`).
  - **Heute**: alles mit `⏳` heute oder früher oder mit Frist `📅` heute oder früher, aus aktiven Projekten und der
    Eingangsnotiz. Überfällige zeigen „seit gestern“ oder „seit N Tagen“.
  - **Geplant**: alles mit `⏳` oder Frist in der Zukunft, nach Tag.
  - **Jederzeit**: offene Aufgaben aktiver Projekte ohne Datum, nach Projekt. Was unter Heute oder Geplant steht,
    steht hier nicht noch einmal.
  - **Logbuch**: alles Erledigte nach dem Tag im `✅`-Datum, neuestes oben, aus allen Projekten und der Eingangsnotiz.
    Erledigtes ohne Datum steht unten unter „Ohne Datum“. Haken wegnehmen öffnet die Aufgabe wieder.
  - Darunter die aktiven Projekte, die noch offene Aufgaben haben, mit Fortschrittsring. Klick öffnet die Projektseite.
- Am iPhone ist die Leiste die Startseite, „Listen“ oben links führt zurück.
- Der Stern holt eine Aufgabe nach Heute (schreibt `⏳` mit dem heutigen Datum) oder nimmt sie wieder heraus.
  Abhaken schreibt `- [x]` mit `✅ Datum`. Klick auf eine Aufgabe öffnet sie (siehe unten), ⌘-Klick die Notiz an der
  Stelle in einem neuen Tab.

### Neue Aufgabe

Knopf „Neue Aufgabe“ auf der Aufgaben-Seite und auf jeder Projektseite (dort ist das Projekt schon gewählt) oder Befehl
„Neue Aufgabe“ (Tastenkürzel in Obsidians Einstellungen frei wählbar).

- Einfach den Titel tippen. Erkannte Wörter werden sofort farbig: `heute`, `morgen`, `übermorgen`, Wochentage,
  `nächste woche`, `in 3 tagen`, `in 2 wochen`, `15.12.`, `15. dezember` setzen **Wann**, mit `bis` davor (`bis
  freitag`) die **Frist**. `#` zeigt die Projekte, `/` die Abschnitte des Projekts.
- Klick mitten in ein farbiges Wort nimmt die Erkennung zurück, das Wort bleibt dann normaler Titel.
- Gespeichert wird ohne die erkannten Wörter: „Steuer abgeben heute“ wird `- [ ] Steuer abgeben ⏳ <Datum>`. Die Aufgabe
  kommt ans Ende des gewählten Abschnitts. Ohne Abschnitt steht sie in `## Aufgaben` vor dem ersten `###`, damit sie
  nicht zum letzten Abschnitt gezählt wird. Ohne Projekt landet sie in der
  Eingangsnotiz (wird angelegt, wenn sie fehlt).
- Enter legt an, Esc schließt, Shift-Enter macht in der Beschreibung eine neue Zeile (am iPhone reicht Enter, dort
  legt der Knopf „Aufgabe anlegen“ an). Knöpfe: Heute, Frist, Unterpunkte
  und ⋯ (Offen oder In Arbeit). Unten links lassen sich Projekt und Abschnitt wählen.

### Aufgabe geöffnet

Links Titel, Beschreibung und Unterpunkte, rechts Projekt, Abschnitt, Wann, Frist und Stand. Jede Änderung wird beim
Verlassen des Feldes in die Notiz geschrieben. Ein anderes Projekt oder ein anderer Abschnitt verschiebt die Aufgabe mit
Beschreibung und Unterpunkten. „Steht in …“ springt zur Zeile in der Notiz. Am iPhone sind beide Fenster Vollbild.

## Bauen und testen

```bash
npm install
npm test            # Logik-Tests (Node 24)
npm run typecheck
npm run build       # main.js mit Sourcemap
npm run install-test   # schlanker Endbau und Kopie in den Test-Tresor „Notilla Test“
```

`install-dev` kopiert die Entwickler-Fassung mit Sourcemap. Nur sie hat die Test-Befehle „Stichworte zählen (Test)“,
„Literatur messen (Test)“ und „Suchverzeichnis messen (Test)“. Ein anderer Test-Tresor geht über
`NOTILLA_TEST_VAULT=/pfad/zum/tresor`.
