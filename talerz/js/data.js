/* Talerz — baza produktów (bez mięsa, ryb i owoców morza) i pomysły na posiłki.
 * Wartości na 100 g, orientacyjne (tabele USDA / typowe etykiety w PL).
 * c = węglowodany przyswajalne (BEZ błonnika, tak jak na etykietach w UE), fib = błonnik.
 * por = typowa porcja w gramach [nazwa, gramy]. */
(function (root) {
    const F = (id, name, cat, kcal, p, f, c, fib, por) => ({ id, name, cat, kcal, p, f, c, fib, por: por || [] });

    const FOODS = [
        // Jajka i nabiał
        F('jajko', 'Jajko kurze (całe)', 'Jajka i nabiał', 143, 12.6, 9.5, 0.7, 0, [['1 szt. (M)', 55], ['2 szt.', 110], ['3 szt.', 165]]),
        F('bialko-jaja', 'Białko jaja', 'Jajka i nabiał', 52, 10.9, 0.2, 0.7, 0, [['z 1 jajka', 33]]),
        F('twarog-poltl', 'Twaróg półtłusty', 'Jajka i nabiał', 133, 18.7, 4.7, 3.7, 0, [['pół kostki', 125], ['kostka', 250]]),
        F('twarog-chudy', 'Twaróg chudy', 'Jajka i nabiał', 99, 19.8, 0.5, 3.5, 0, [['pół kostki', 125], ['kostka', 250]]),
        F('twarog-tlusty', 'Twaróg tłusty', 'Jajka i nabiał', 175, 17.7, 10.1, 3.5, 0, [['pół kostki', 125]]),
        F('serek-wiejski', 'Serek wiejski', 'Jajka i nabiał', 97, 11, 5, 2, 0, [['opakowanie', 200]]),
        F('skyr', 'Skyr naturalny', 'Jajka i nabiał', 63, 11, 0.2, 4, 0, [['kubek', 150], ['duży kubek', 200]]),
        F('jogurt-grecki', 'Jogurt grecki 5% (odcedzony)', 'Jajka i nabiał', 93, 9, 5, 3, 0, [['pół kubka', 100], ['kubek', 170]]),
        F('kefir', 'Kefir 2%', 'Jajka i nabiał', 50, 3.4, 2, 4.7, 0, [['szklanka', 250]]),
        F('mleko', 'Mleko 2%', 'Jajka i nabiał', 51, 3.4, 2, 4.8, 0, [['szklanka', 250], ['do kawy', 30]]),
        F('smietana18', 'Śmietana 18%', 'Jajka i nabiał', 184, 2.5, 18, 3.6, 0, [['łyżka', 20]]),
        F('maslo', 'Masło', 'Jajka i nabiał', 717, 0.9, 81, 0.1, 0, [['łyżeczka', 5], ['łyżka', 12]]),
        F('gouda', 'Ser żółty (gouda)', 'Sery', 356, 25, 27.4, 2.2, 0, [['plaster', 15], ['3 plastry', 45]]),
        F('mozzarella', 'Mozzarella (kulka)', 'Sery', 240, 18, 18, 1, 0, [['kulka', 125], ['pół kulki', 62]]),
        F('feta', 'Feta', 'Sery', 264, 14.2, 21.3, 4.1, 0, [['plaster', 30], ['pół kostki', 100]]),
        F('halloumi', 'Halloumi', 'Sery', 320, 21, 25, 2, 0, [['3 plastry', 80]]),
        F('parmezan', 'Parmezan', 'Sery', 392, 35.8, 25.8, 3.2, 0, [['łyżka tarty', 8], ['garść tarty', 15]]),
        F('ricotta', 'Ricotta', 'Sery', 174, 11.3, 13, 3, 0, [['pół opakowania', 125]]),
        F('ser-kozi', 'Ser kozi miękki', 'Sery', 264, 18.5, 21.1, 0.9, 0, [['plaster', 30]]),

        // Białko roślinne
        F('tofu', 'Tofu naturalne', 'Białko roślinne', 125, 13, 7.5, 1.5, 0.3, [['kostka', 180], ['pół kostki', 90]]),
        F('tofu-wedzone', 'Tofu wędzone', 'Białko roślinne', 140, 15, 8, 2, 0.3, [['kostka', 180], ['pół kostki', 90]]),
        F('tempeh', 'Tempeh', 'Białko roślinne', 192, 20.3, 10.8, 7.6, 0, [['porcja', 100]]),
        F('seitan', 'Seitan', 'Białko roślinne', 140, 25, 2, 6, 0.5, [['porcja', 120]]),
        F('edamame', 'Edamame łuskane', 'Białko roślinne', 121, 11.9, 5.2, 3.7, 5.2, [['garść', 50], ['miseczka', 100]]),
        F('ciecierzyca', 'Ciecierzyca gotowana', 'Białko roślinne', 164, 8.9, 2.6, 19.8, 7.6, [['pół puszki (odsącz.)', 120]]),
        F('soczewica', 'Soczewica gotowana', 'Białko roślinne', 116, 9, 0.4, 12.2, 7.9, [['pół szklanki', 100]]),
        F('hummus', 'Hummus', 'Białko roślinne', 166, 7.9, 9.6, 8.3, 6, [['2 łyżki', 50]]),
        F('napoj-sojowy', 'Napój sojowy niesłodzony', 'Białko roślinne', 33, 3.3, 1.8, 0.2, 0.5, [['szklanka', 250]]),
        F('bialko-serw', 'Odżywka białkowa serwatkowa', 'Białko roślinne', 390, 75, 6, 8, 0, [['miarka', 30]]),
        F('bialko-groch', 'Odżywka białkowa z grochu', 'Białko roślinne', 380, 80, 6, 2, 1, [['miarka', 30]]),

        // Tłuszcze, orzechy, nasiona
        F('awokado', 'Awokado', 'Tłuszcze i orzechy', 160, 2, 14.7, 1.8, 6.7, [['połówka', 70], ['całe', 140]]),
        F('oliwa', 'Oliwa z oliwek', 'Tłuszcze i orzechy', 884, 0, 100, 0, 0, [['łyżeczka', 5], ['łyżka', 12]]),
        F('oliwki', 'Oliwki zielone', 'Tłuszcze i orzechy', 145, 1, 15, 0.5, 3.3, [['10 szt.', 35]]),
        F('orzechy-wloskie', 'Orzechy włoskie', 'Tłuszcze i orzechy', 654, 15.2, 65.2, 7, 6.7, [['garść', 20], ['3 połówki', 10]]),
        F('migdaly', 'Migdały', 'Tłuszcze i orzechy', 579, 21.2, 49.9, 9.1, 12.5, [['garść', 25], ['10 szt.', 12]]),
        F('nerkowce', 'Orzechy nerkowca', 'Tłuszcze i orzechy', 553, 18.2, 43.9, 26.9, 3.3, [['garść', 25]]),
        F('maslo-orzech', 'Masło orzechowe 100%', 'Tłuszcze i orzechy', 588, 25.1, 50.4, 13.6, 6, [['łyżeczka', 8], ['łyżka', 15]]),
        F('tahini', 'Tahini (pasta sezamowa)', 'Tłuszcze i orzechy', 595, 17, 53.8, 11.9, 9.3, [['łyżka', 15]]),
        F('pestki-dyni', 'Pestki dyni', 'Tłuszcze i orzechy', 559, 30.2, 49, 4.7, 6, [['łyżka', 10], ['garść', 20]]),
        F('slonecznik', 'Słonecznik łuskany', 'Tłuszcze i orzechy', 584, 20.8, 51.5, 11.4, 8.6, [['łyżka', 10]]),
        F('siemie', 'Siemię lniane mielone', 'Tłuszcze i orzechy', 534, 18.3, 42.2, 1.6, 27.3, [['łyżka', 10]]),
        F('chia', 'Nasiona chia', 'Tłuszcze i orzechy', 486, 16.5, 30.7, 7.7, 34.4, [['łyżka', 10]]),

        // Warzywa
        F('szpinak', 'Szpinak', 'Warzywa', 23, 2.9, 0.4, 1.4, 2.2, [['garść', 30], ['miska', 100]]),
        F('brokul', 'Brokuł', 'Warzywa', 34, 2.8, 0.4, 4, 2.6, [['porcja', 150]]),
        F('kalafior', 'Kalafior', 'Warzywa', 25, 1.9, 0.3, 3, 2, [['porcja', 200]]),
        F('cukinia', 'Cukinia', 'Warzywa', 17, 1.2, 0.3, 2.1, 1, [['połówka', 150]]),
        F('pomidor', 'Pomidor', 'Warzywa', 18, 0.9, 0.2, 2.7, 1.2, [['1 szt.', 120]]),
        F('ogorek', 'Ogórek', 'Warzywa', 15, 0.7, 0.1, 3.1, 0.5, [['1 szt.', 150]]),
        F('papryka', 'Papryka czerwona', 'Warzywa', 31, 1, 0.3, 3.9, 2.1, [['połówka', 80], ['cała', 160]]),
        F('rzodkiewka', 'Rzodkiewka', 'Warzywa', 16, 0.7, 0.1, 1.8, 1.6, [['5 szt.', 60]]),
        F('pieczarki', 'Pieczarki', 'Warzywa', 22, 3.1, 0.3, 2.3, 1, [['5 szt.', 100]]),
        F('salata', 'Sałata', 'Warzywa', 15, 1.4, 0.2, 1.6, 1.3, [['garść', 40]]),
        F('jarmuz', 'Jarmuż', 'Warzywa', 35, 2.9, 1.5, 0.3, 4.1, [['garść', 40]]),
        F('kapusta-kiszona', 'Kapusta kiszona', 'Warzywa', 19, 0.9, 0.1, 1.4, 2.9, [['porcja', 100]]),
        F('szparagi', 'Szparagi', 'Warzywa', 20, 2.2, 0.1, 1.8, 2.1, [['5 szt.', 100]]),
        F('fasolka', 'Fasolka szparagowa', 'Warzywa', 31, 1.8, 0.2, 4.3, 2.7, [['porcja', 150]]),

        // Owoce
        F('maliny', 'Maliny', 'Owoce', 52, 1.2, 0.7, 5.4, 6.5, [['garść', 60]]),
        F('truskawki', 'Truskawki', 'Owoce', 32, 0.7, 0.3, 5.7, 2, [['garść', 100]]),
        F('borowki', 'Borówki', 'Owoce', 57, 0.7, 0.3, 12.1, 2.4, [['garść', 60]]),
        F('jablko', 'Jabłko', 'Owoce', 52, 0.3, 0.2, 11.4, 2.4, [['1 szt.', 180]]),

        // Węglowodany (z umiarem)
        F('owsiane', 'Płatki owsiane', 'Węglowodany', 379, 13.2, 6.5, 57.6, 10.1, [['3 łyżki', 30], ['porcja', 50]]),
        F('chleb-zytni', 'Chleb żytni razowy', 'Węglowodany', 213, 5.9, 1.7, 41, 8, [['kromka', 40]]),
        F('kasza-gryczana', 'Kasza gryczana gotowana', 'Węglowodany', 92, 3.4, 0.6, 17.2, 2.7, [['porcja', 150]]),
        F('ryz', 'Ryż biały gotowany', 'Węglowodany', 130, 2.7, 0.3, 27.8, 0.4, [['porcja', 150]]),
        F('ziemniaki', 'Ziemniaki gotowane', 'Węglowodany', 87, 1.9, 0.1, 18.3, 1.8, [['2 szt.', 200]]),
        F('makaron', 'Makaron gotowany', 'Węglowodany', 158, 5.8, 0.9, 29.1, 1.8, [['porcja', 150]]),
    ];

    FOODS.find(x => x.id === 'jajko').unit = 55; // jajka liczymy w sztukach

    const M = (id, name, type, items, tip) => ({ id, name, type, items, tip });
    // type: 'sniadanie' | 'obiad' | 'kolacja' | 'przekaska' | 'dowolny'
    const MEALS = [
        M('jajecznica-awokado', 'Jajecznica z 3 jaj na maśle, szpinak, pół awokado', 'sniadanie',
            [['jajko', 165], ['maslo', 5], ['szpinak', 60], ['awokado', 70]], 'Klasyk białkowo-tłuszczowy, syci do obiadu.'),
        M('omlet-feta', 'Omlet z 2 jaj z fetą i pomidorem', 'sniadanie',
            [['jajko', 110], ['feta', 30], ['pomidor', 120], ['oliwa', 5]], 'Szybki, słony, mało węgli.'),
        M('twarog-rzodkiewka', 'Twaróg z rzodkiewką, ogórkiem, śmietaną i siemieniem', 'sniadanie',
            [['twarog-poltl', 200], ['rzodkiewka', 60], ['ogorek', 100], ['smietana18', 20], ['siemie', 10]], 'Dużo białka, siemię daje omega-3 i błonnik.'),
        M('skyr-maliny', 'Skyr z malinami, orzechami włoskimi i chia', 'dowolny',
            [['skyr', 200], ['maliny', 60], ['orzechy-wloskie', 15], ['chia', 10]], 'Na słodko, a nadal białkowo.'),
        M('serek-pestki', 'Serek wiejski z pomidorem i pestkami dyni', 'dowolny',
            [['serek-wiejski', 200], ['pomidor', 120], ['pestki-dyni', 15]], 'Zero gotowania, 2 minuty.'),
        M('szakszuka', 'Szakszuka z 2 jaj z papryką i fetą', 'dowolny',
            [['jajko', 110], ['pomidor', 200], ['papryka', 80], ['feta', 20], ['oliwa', 8]], 'Ciepło i sycąco, dobre na kolację.'),
        M('tofu-brokul', 'Tofu wędzone smażone z brokułem i sosem tahini', 'obiad',
            [['tofu-wedzone', 180], ['brokul', 150], ['oliwa', 10], ['tahini', 10]], 'Pełnowartościowe białko sojowe + wapń.'),
        M('tempeh-kalafior', 'Tempeh z pieczonym kalafiorem', 'obiad',
            [['tempeh', 120], ['kalafior', 200], ['oliwa', 10]], 'Tempeh to fermentowana soja: dużo białka i jelitom też dobrze.'),
        M('halloumi-salatka', 'Sałatka z grillowanym halloumi, pomidorem i oliwkami', 'obiad',
            [['halloumi', 80], ['salata', 60], ['pomidor', 120], ['oliwki', 20], ['oliwa', 8]], 'Śródziemnomorsko, sporo tłuszczu.'),
        M('seitan-pieczarki', 'Seitan z pieczarkami i cukinią z patelni', 'obiad',
            [['seitan', 150], ['pieczarki', 150], ['cukinia', 150], ['oliwa', 10]], 'Najwięcej białka na kalorię w całej bazie.'),
        M('krem-kalafior-tofu', 'Krem z kalafiora z tofu i śmietaną', 'obiad',
            [['kalafior', 250], ['tofu', 150], ['smietana18', 30], ['pestki-dyni', 10]], 'Zupa, która jest pełnym obiadem.'),
        M('bowl-edamame', 'Miska: tofu, edamame, kapusta kiszona, oliwa', 'obiad',
            [['tofu', 120], ['edamame', 80], ['kapusta-kiszona', 100], ['oliwa', 8]], 'Kiszonki + soja, pełna miska bez ryżu.'),
        M('salatka-jarmuz', 'Jarmuż z jajkami na twardo, awokado i parmezanem', 'kolacja',
            [['jarmuz', 60], ['jajko', 110], ['awokado', 60], ['parmezan', 15], ['oliwa', 8]], 'Kolacja, po której nie podjadasz.'),
        M('caprese', 'Caprese: mozzarella, pomidor, oliwa', 'kolacja',
            [['mozzarella', 125], ['pomidor', 180], ['oliwa', 8]], 'Lekko i szybko.'),
        M('jajka-hummus', 'Jajka na twardo z hummusem i warzywami do maczania', 'kolacja',
            [['jajko', 110], ['hummus', 50], ['papryka', 100], ['ogorek', 100]], 'Chrupiące, dobre też do pracy.'),
        M('ricotta-truskawki', 'Ricotta z truskawkami i migdałami', 'kolacja',
            [['ricotta', 120], ['truskawki', 100], ['migdaly', 15]], 'Na słodko wieczorem.'),
        M('shake-serw', 'Shake: białko serwatkowe, napój sojowy, masło orzechowe', 'przekaska',
            [['bialko-serw', 30], ['napoj-sojowy', 250], ['maslo-orzech', 10]], 'Gdy brakuje białka na koniec dnia.'),
        M('shake-groch', 'Shake roślinny: białko z grochu, napój sojowy, maliny', 'przekaska',
            [['bialko-groch', 30], ['napoj-sojowy', 250], ['maliny', 60]], 'Wersja bez nabiału.'),
        M('jogurt-orzechy', 'Jogurt grecki z orzechami włoskimi', 'przekaska',
            [['jogurt-grecki', 150], ['orzechy-wloskie', 15]], 'Mała, konkretna przekąska.'),
        M('kefir', 'Kefir', 'przekaska', [['kefir', 250]], 'Na szybko, w biegu.'),
        M('edamame-solo', 'Edamame z solą', 'przekaska', [['edamame', 100]], 'Coś do chrupania przy serialu.'),
        M('jajka-2', '2 jajka na twardo', 'przekaska', [['jajko', 110]], 'Przekąska awaryjna.'),
    ];

    const MEAL_TYPES = { sniadanie: 'Śniadanie', obiad: 'Obiad', kolacja: 'Kolacja', przekaska: 'Przekąska' };

    const api = { FOODS, MEALS, MEAL_TYPES };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.TalerzData = api;
})(typeof self !== 'undefined' ? self : this);
