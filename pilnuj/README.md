# Pilnuj

Apka (PWA), która pilnuje obietnic i terminów: Twoich i cudzych. Przypomina, dopóki nie odhaczysz „Zrobione”.

## Skąd bierze sprawy
- **Głos**: nagrywasz, przeglądarka zamienia mowę na tekst (pl-PL), apka wyłapuje obietnice, osoby i terminy. Nagranie zostaje przy zadaniu.
- **WhatsApp**: eksport czatu (.txt/.zip). Na Androidzie po zainstalowaniu apki: *Eksportuj czat → Pilnuj*.
- **Poczta**: pliki .eml / .mbox albo wklejona treść.
- **Spotkania**: wklejone notatki lub protokół.
- **Ręcznie**: przycisk +; termin i osoba wyłapują się z tekstu same.

Rozumie m.in. „jutro”, „do piątku”, „w przyszły wtorek”, „za 2 tygodnie”, „do końca miesiąca”, „15.12”, „10 stycznia”, „o 15:30”, „rano”.
Rozróżnia: *ja obiecałam*, *ktoś mi obiecał*, *ktoś mnie prosi*, *ja kogoś prosiłam*.

## Przypominanie
Przed terminem co 3 h (od 24 h przed), po terminie co godzinę, bez terminu raz dziennie, z ciszą nocną 21–8. Wszystko można zmienić w Ustawieniach.
Powiadomienia mają przyciski **✓ Zrobione** i **Za godzinę**.
Gdy apka jest zamknięta, przeglądarka może wstrzymać przypomnienia, dlatego jest eksport do kalendarza (.ics) z alarmami przed terminem i ponagleniami po nim.

## Prywatność
Wszystko zostaje na urządzeniu (IndexedDB). Brak serwera.

## Uruchomienie
Wystarczy dowolny serwer statyczny z HTTPS (np. GitHub Pages). Lokalnie: `cd pilnuj && python3 -m http.server`.
Testy: `node pilnuj/tests/extract.test.js && node pilnuj/tests/importers.test.js`.
