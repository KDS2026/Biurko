# Talerz

Apka (PWA), która podpowiada, **co zjeść i ile kcal ma to nieść**, oraz ocenia posiłki pod dietę **białkowo-tłuszczową bez mięsa, ryb i owoców morza** (jajka i nabiał są w bazie).

## Co robi
- **Dziś**: ile kcal zostało, paski białka, tłuszczu, węgli i błonnika, woda, dziennik posiłków z oceną A–D.
- **Co zjeść**: z ~20 gotowych posiłków wybiera te, które najlepiej pasują do tego, co Ci zostało na dziś i do pory dnia, a porcję dopasowuje do limitu.
- **Oceń**: składasz posiłek z produktów (ok. 70 w bazie + Twoje własne z etykiety), apka daje ocenę i konkretne uwagi (za mało białka, za dużo węgli, przekroczony limit…).
- **Waga**: pomiary, wykres i linia planu do celu.
- **Profil**: wyliczenie celu i uczciwa informacja, ile wymagałoby tempo, którego chcesz.

## Jak liczy
- Zapotrzebowanie: wzór Mifflina–St Jeora × aktywność.
- Deficyt: 15 / 20 / 25% (domyślnie 25%, najszybsze bezpieczne tempo), **nigdy poniżej 1200 kcal** (K) / 1500 kcal (M).
- Białko 2 g/kg, węglowodany ok. 15% energii (bez błonnika, jak na etykietach w UE), reszta to tłuszcz.
- 1 kg tkanki tłuszczowej ≈ 7700 kcal.

Wartości produktów są orientacyjne. Apka nie zastępuje lekarza ani dietetyka.

## Uruchomienie
Dowolny serwer statyczny z HTTPS (np. GitHub Pages). Dane zostają na urządzeniu (localStorage).
Testy: `node talerz/tests/calc.test.js`.
