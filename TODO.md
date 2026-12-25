# Irgendwann

Ideen, die besprochen, aber noch nicht gebaut sind. Erst bauen, wenn der Nutzer
es anstößt.

## Statblock-Einstellungen im Kampf-Tab

Entwurf vom Dezember 2026, so mit dem Nutzer abgestimmt. Ein Knopf „Statblocks“
(Lucide-Icon, kein Emoji) bei „Gegner“ öffnet ein einklappbares Feld. Gilt je
Kampagne.

1. **Vorlage**: System wählen (Hyperborea, OSE, Dolmenwood, Swyvers, Into the …,
   The One Ring). Setzt Begriffe, angezeigte Werte und HD-Würfel; danach frei
   änderbar.
2. **Eigene Begriffe**: Wort aus dem Buch → Ziel. Ziele: bekannte Werte (AC, ARM,
   HD, HP, #A, D, SV, ML, MV, INI, #E, XP, TC, AL, SZ), „eigener Wert“ (bleibt mit
   eigenem Namen, auch außerhalb von `|`-Zeilen) oder „Special“ (kommt zu den
   Specials). Gilt zusätzlich zu den eingebauten Synonymen in `js/sbparse.js`.
3. **Im Kampf anzeigen**: Werte antippen = an/aus, welche im Kampf groß stehen.
   „⋯“ am Gegner zeigt weiterhin alles.
4. **Trefferpunkte**: HD-Würfel (hierher verschieben) und Wahl, ob ein HP-Wert
   wie „4d8 (18)“ gewürfelt oder der Wert in Klammern übernommen wird.
5. **Ausprobieren**: Statblock einfügen, live sehen, was erkannt wird; Treffer
   aus eigenen Begriffen markiert, nicht Erkanntes hervorgehoben.

Noch offen (vor dem Bauen fragen):
- Vorlagen ja oder nein?
- Reihenfolge der angezeigten Werte änderbar (z. B. Pfeile)?
- Einstellungen je Kampagne oder für alle Kampagnen?
