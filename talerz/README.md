# Talerz

Apka (PWA), która podpowiada, **co zjeść i ile kcal ma to nieść**, oraz ocenia posiłki pod dietę **keto (białkowo-tłuszczową) bez mięsa, ryb i owoców morza** (jajka i nabiał są w bazie).

## Co robi
- **Start**: dane (wiek, wzrost, waga, cel, ruch) wpisujesz raz; potem apka sama liczy cele i pilnuje postępów.
- **Postępy**: średnia z 7 dni, tempo z ostatnich tygodni vs plan, prognoza daty celu, tydzień w kolorach (kcal + keto), seria dni, kamienie milowe, przypomnienie o ważeniu, ostrzeżenie o zastoju.
- **Dziś**: ile kcal zostało, paski białka, tłuszczu, węgli i błonnika, woda, dziennik posiłków z oceną A–D.
- **Co zjeść**: z ~20 gotowych posiłków wybiera te, które najlepiej pasują do tego, co Ci zostało na dziś i do pory dnia, a porcję dopasowuje do limitu.
- **Zdjęcie talerza**: Claude rozpoznaje składniki i szacuje gramy, kalorie liczą się z bazy (±20–30%). W Claude (artefakt) działa bez klucza; jako samodzielna apka potrzebuje klucza Claude API zapisanego na urządzeniu.
- **Oceń**: składasz posiłek z produktów (ok. 100 w bazie, z gotowymi formami jak jajko na twardo czy sadzone, + Twoje własne z etykiety), apka daje ocenę i konkretne uwagi (za mało białka, za dużo węgli, ryzyko wyjścia z ketozy, przekroczony limit…).
- **Tabela kalorii**: grupy produktów z kcal na porcję i na 100 g.
- **Profil**: wyliczenie celu i uczciwa informacja, ile wymagałoby tempo, którego chcesz.

## Jak liczy
- Zapotrzebowanie: wzór Mifflina–St Jeora × aktywność.
- Deficyt: 15 / 20 / 25% (domyślnie 25%, najszybsze bezpieczne tempo), **nigdy poniżej 1200 kcal** (K) / 1500 kcal (M).
- Białko 2 g/kg, węgle netto (bez błonnika, jak na etykietach w UE): keto ~25 g/dzień (domyślnie) albo ~15% energii, reszta to tłuszcz.
- Każdy gotowy posiłek ma ≤ 10 g węgli netto.
- 1 kg tkanki tłuszczowej ≈ 7700 kcal.

Wartości produktów są orientacyjne. Apka nie zastępuje lekarza ani dietetyka.

## Uruchomienie
Dowolny serwer statyczny z HTTPS (np. GitHub Pages). Dane zostają na urządzeniu (localStorage); w Claude dodatkowo w prywatnej bazie artefaktu (`data/users/<id>/`).
Testy: `node talerz/tests/calc.test.js`.
