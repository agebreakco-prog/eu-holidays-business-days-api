// European Public Holidays & Business Days API - Cloudflare Worker (single file, no deps).
// Holidays are computed offline from rules (fixed dates, Western + Orthodox Easter, weekday rules,
// substitute days, known one-off holidays). No upstream data source, no data stored.
// Endpoints: GET /holidays  GET /is-business-day  GET /business-days/add  GET /business-days/between
//            GET /next-holidays  GET /countries  GET /health
// AI-assisted code (Claude), reviewed and tested by Pajaron OU. Apache-2.0.

const json = (obj, status = 200) => new Response(JSON.stringify(obj, null, 2), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
});

const MIN_YEAR = 2020, MAX_YEAR = 2035;
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------------------------------------------------------------- date helpers (UTC day numbers)
const D = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5; // day number
const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const dow = (n) => new Date(n * 864e5).getUTCDay();
const parseDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const n = D(+m[1], +m[2], +m[3]);
  return iso(n) === m[0] ? n : null;
};
function westernEaster(y) { // Anonymous Gregorian algorithm
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return D(y, month, day);
}
function orthodoxEaster(y) { // Meeus Julian algorithm + 13 days (valid 1900-2099)
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  return D(y, month, day) + 13;
}
const nthWeekday = (y, m, wd, n) => { // n-th weekday wd (0=Sun) of month; n=-1 => last
  if (n > 0) { const first = D(y, m, 1); return first + ((wd - dow(first) + 7) % 7) + 7 * (n - 1); }
  const last = D(y, m + 1, 0); return last - ((dow(last) - wd + 7) % 7);
};
const weekdayBetween = (y, m, d1, wd) => { const s = D(y, m, d1); return s + ((wd - dow(s) + 7) % 7); }; // first wd on/after date

// ---------------------------------------------------------------- rule language
// Each rule: [name, localName, dateFn(y, ctx) -> day number | null, opts]
// opts.type: 'public' (default) or 'bank' (de-facto day off / banks closed, not a statutory public holiday)
// opts.from / opts.to: year validity; opts.sub: 'uk' substitute day when on weekend; 'next-mon' moved to Monday
const fx = (m, d) => (y) => D(y, m, d);
const ea = (off) => (y, c) => c.E + off;
const oe = (off) => (y, c) => c.OE + off;

const COMMON = {
  ny: ['New Year\'s Day', fx(1, 1)], epiph: ['Epiphany', fx(1, 6)], gf: ['Good Friday', ea(-2)], es: ['Easter Sunday', ea(0)],
  em: ['Easter Monday', ea(1)], may1: ['Labour Day', fx(5, 1)], asc: ['Ascension Day', ea(39)], pent: ['Whit Sunday', ea(49)],
  wm: ['Whit Monday', ea(50)], cc: ['Corpus Christi', ea(60)], aug15: ['Assumption Day', fx(8, 15)], nov1: ['All Saints\' Day', fx(11, 1)],
  dec8: ['Immaculate Conception', fx(12, 8)], xmas: ['Christmas Day', fx(12, 25)], box: ['St. Stephen\'s Day', fx(12, 26)],
  mth: ['Maundy Thursday', ea(-3)], xeve: ['Christmas Eve', fx(12, 24)], nye: ['New Year\'s Eve', fx(12, 31)],
};
const c = (key, local, opts) => [COMMON[key][0], local, COMMON[key][1], opts || {}];
const r = (name, local, fn, opts) => [name, local, fn, opts || {}];

const COUNTRIES = {
  AT: ['Austria', [c('ny', 'Neujahr'), c('epiph', 'Heilige Drei Könige'), c('em', 'Ostermontag'), r('National Holiday', 'Staatsfeiertag', fx(5, 1)), c('asc', 'Christi Himmelfahrt'), c('wm', 'Pfingstmontag'), c('cc', 'Fronleichnam'), c('aug15', 'Mariä Himmelfahrt'), r('National Day', 'Nationalfeiertag', fx(10, 26)), c('nov1', 'Allerheiligen'), c('dec8', 'Mariä Empfängnis'), c('xmas', 'Christtag'), c('box', 'Stefanitag'), c('xeve', 'Heiliger Abend', { type: 'bank' }), c('nye', 'Silvester', { type: 'bank' })]],
  BE: ['Belgium', [c('ny', 'Nieuwjaar'), c('es', 'Pasen'), c('em', 'Paasmaandag'), c('may1', 'Dag van de Arbeid'), c('asc', 'Onze Lieve Heer Hemelvaart'), c('pent', 'Pinksteren'), c('wm', 'Pinkstermaandag'), r('National Day', 'Nationale feestdag', fx(7, 21)), c('aug15', 'Onze Lieve Vrouw Hemelvaart'), c('nov1', 'Allerheiligen'), r('Armistice Day', 'Wapenstilstand', fx(11, 11)), c('xmas', 'Kerstmis')]],
  BG: ['Bulgaria', [c('ny', 'Нова година', { sub: 'bg' }), r('Liberation Day', 'Ден на Освобождението', fx(3, 3), { sub: 'bg' }), r('Good Friday', 'Велики петък', oe(-2)), r('Holy Saturday', 'Велика събота', oe(-1)), r('Easter Sunday', 'Великден', oe(0)), r('Easter Monday', 'Великден', oe(1)), c('may1', 'Ден на труда', { sub: 'bg' }), r('St. George\'s Day', 'Гергьовден', fx(5, 6), { sub: 'bg' }), r('Culture and Literacy Day', 'Ден на славянската писменост', fx(5, 24), { sub: 'bg' }), r('Unification Day', 'Ден на Съединението', fx(9, 6), { sub: 'bg' }), r('Independence Day', 'Ден на Независимостта', fx(9, 22), { sub: 'bg' }), c('xeve', 'Бъдни вечер', { sub: 'bg' }), c('xmas', 'Рождество Христово', { sub: 'bg' }), r('Second Day of Christmas', 'Рождество Христово', fx(12, 26), { sub: 'bg' }), r('Euro Changeover Day', 'Неработен ден (въвеждане на еврото)', (y) => (y === 2025 ? D(2025, 12, 31) : y === 2026 ? D(2026, 1, 2) : null))]],
  HR: ['Croatia', [c('ny', 'Nova godina'), c('epiph', 'Sveta tri kralja'), c('es', 'Uskrs'), c('em', 'Uskrsni ponedjeljak'), c('may1', 'Praznik rada'), r('Statehood Day', 'Dan državnosti', fx(5, 30)), r('Anti-Fascist Struggle Day', 'Dan antifašističke borbe', fx(6, 22)), c('cc', 'Tijelovo'), r('Victory and Homeland Thanksgiving Day', 'Dan pobjede i domovinske zahvalnosti', fx(8, 5)), c('aug15', 'Velika Gospa'), c('nov1', 'Svi sveti'), r('Remembrance Day', 'Dan sjećanja na žrtve Domovinskog rata', fx(11, 18)), c('xmas', 'Božić'), c('box', 'Sveti Stjepan')]],
  CY: ['Cyprus', [c('ny', 'Πρωτοχρονιά'), c('epiph', 'Θεοφάνεια'), r('Green Monday', 'Καθαρά Δευτέρα', oe(-48)), r('Greek Independence Day', 'Ευαγγελισμός της Θεοτόκου', fx(3, 25)), r('Cyprus National Day', 'Εθνική Επέτειος', fx(4, 1)), r('Good Friday', 'Μεγάλη Παρασκευή', oe(-2)), r('Easter Sunday', 'Πάσχα', oe(0)), r('Easter Monday', 'Δευτέρα του Πάσχα', oe(1)), r('Easter Tuesday', 'Τρίτη της Διακαινησίμου', oe(2), { type: 'bank' }), c('may1', 'Πρωτομαγιά'), r('Whit Monday', 'Αγίου Πνεύματος', oe(50)), c('aug15', 'Κοίμηση της Θεοτόκου'), r('Cyprus Independence Day', 'Ημέρα Ανεξαρτησίας', fx(10, 1)), r('Ochi Day', 'Επέτειος του Όχι', fx(10, 28)), c('xeve', 'Παραμονή Χριστουγέννων', { type: 'bank' }), c('xmas', 'Χριστούγεννα'), r('Second Day of Christmas', 'Δεύτερη μέρα Χριστουγέννων', fx(12, 26))]],
  CZ: ['Czechia', [r('Restoration Day of the Czech State', 'Den obnovy samostatného českého státu', fx(1, 1)), c('gf', 'Velký pátek'), c('em', 'Velikonoční pondělí'), c('may1', 'Svátek práce'), r('Liberation Day', 'Den vítězství', fx(5, 8)), r('Saints Cyril and Methodius Day', 'Den slovanských věrozvěstů Cyrila a Metoděje', fx(7, 5)), r('Jan Hus Day', 'Den upálení mistra Jana Husa', fx(7, 6)), r('Statehood Day', 'Den české státnosti', fx(9, 28)), r('Independent Czechoslovak State Day', 'Den vzniku samostatného československého státu', fx(10, 28)), r('Struggle for Freedom and Democracy Day', 'Den boje za svobodu a demokracii', fx(11, 17)), c('xeve', 'Štědrý den'), c('xmas', '1. svátek vánoční'), r('St. Stephen\'s Day', '2. svátek vánoční', fx(12, 26))]],
  DK: ['Denmark', [c('ny', 'Nytårsdag'), c('mth', 'Skærtorsdag'), c('gf', 'Langfredag'), c('es', 'Påskedag'), c('em', '2. påskedag'), r('Great Prayer Day', 'Store bededag', ea(26), { to: 2023 }), c('asc', 'Kristi himmelfartsdag'), r('Day after Ascension Day', 'Fredag efter Kristi himmelfart', ea(40), { type: 'bank' }), c('pent', 'Pinsedag'), c('wm', '2. pinsedag'), r('Constitution Day', 'Grundlovsdag', fx(6, 5), { type: 'bank' }), c('xeve', 'Juleaftensdag', { type: 'bank' }), c('xmas', '1. juledag'), r('Second Day of Christmas', '2. juledag', fx(12, 26)), c('nye', 'Nytårsaftensdag', { type: 'bank' })]],
  EE: ['Estonia', [c('ny', 'Uusaasta'), r('Independence Day', 'Iseseisvuspäev', fx(2, 24)), c('gf', 'Suur reede'), c('es', 'Ülestõusmispühade 1. püha'), r('Spring Day', 'Kevadpüha', fx(5, 1)), c('pent', 'Nelipühade 1. püha'), r('Victory Day', 'Võidupüha', fx(6, 23)), r('Midsummer Day', 'Jaanipäev', fx(6, 24)), r('Restoration of Independence Day', 'Taasiseseisvumispäev', fx(8, 20)), c('xeve', 'Jõululaupäev'), c('xmas', 'Esimene jõulupüha'), r('Second Day of Christmas', 'Teine jõulupüha', fx(12, 26))]],
  FI: ['Finland', [c('ny', 'Uudenvuodenpäivä'), c('epiph', 'Loppiainen'), c('gf', 'Pitkäperjantai'), c('es', 'Pääsiäispäivä'), c('em', '2. pääsiäispäivä'), r('May Day', 'Vappu', fx(5, 1)), c('asc', 'Helatorstai'), c('pent', 'Helluntaipäivä'), r('Midsummer Eve', 'Juhannusaatto', (y) => weekdayBetween(y, 6, 19, 5), { type: 'bank' }), r('Midsummer Day', 'Juhannuspäivä', (y) => weekdayBetween(y, 6, 20, 6)), r('All Saints\' Day', 'Pyhäinpäivä', (y) => weekdayBetween(y, 10, 31, 6)), r('Independence Day', 'Itsenäisyyspäivä', fx(12, 6)), c('xeve', 'Jouluaatto', { type: 'bank' }), c('xmas', 'Joulupäivä'), r('Second Day of Christmas', 'Tapaninpäivä', fx(12, 26))]],
  FR: ['France', [c('ny', 'Jour de l\'an'), c('em', 'Lundi de Pâques'), r('Labour Day', 'Fête du Travail', fx(5, 1)), r('Victory in Europe Day', 'Victoire 1945', fx(5, 8)), c('asc', 'Ascension'), c('wm', 'Lundi de Pentecôte'), r('Bastille Day', 'Fête nationale', fx(7, 14)), c('aug15', 'Assomption'), c('nov1', 'Toussaint'), r('Armistice Day', 'Armistice 1918', fx(11, 11)), c('xmas', 'Noël')]],
  DE: ['Germany', [c('ny', 'Neujahr'), c('gf', 'Karfreitag'), c('em', 'Ostermontag'), r('Labour Day', 'Tag der Arbeit', fx(5, 1)), c('asc', 'Christi Himmelfahrt'), c('wm', 'Pfingstmontag'), r('German Unity Day', 'Tag der Deutschen Einheit', fx(10, 3)), r('Christmas Day', '1. Weihnachtstag', fx(12, 25)), r('Second Day of Christmas', '2. Weihnachtstag', fx(12, 26)), c('xeve', 'Heiliger Abend', { type: 'bank' }), c('nye', 'Silvester', { type: 'bank' })]],
  GR: ['Greece', [c('ny', 'Πρωτοχρονιά'), c('epiph', 'Θεοφάνεια'), r('Clean Monday', 'Καθαρά Δευτέρα', oe(-48)), r('Independence Day', 'Εικοστή Πέμπτη Μαρτίου', fx(3, 25)), r('Good Friday', 'Μεγάλη Παρασκευή', oe(-2)), r('Easter Sunday', 'Κυριακή του Πάσχα', oe(0)), r('Easter Monday', 'Δευτέρα του Πάσχα', oe(1)), r('Labour Day', 'Πρωτομαγιά', (y) => ({ 2021: D(2021, 5, 4), 2024: D(2024, 5, 7) })[y] ?? D(y, 5, 1)), r('Whit Monday', 'Δευτέρα του Αγίου Πνεύματος', oe(50)), c('aug15', 'Κοίμηση της Θεοτόκου'), r('Ochi Day', 'Ημέρα του Όχι', fx(10, 28)), c('xmas', 'Χριστούγεννα'), r('Second Day of Christmas', 'Σύναξη της Υπεραγίας Θεοτόκου', fx(12, 26))]],
  HU: ['Hungary', [c('ny', 'Újév'), r('National Day', 'Nemzeti ünnep', fx(3, 15)), c('gf', 'Nagypéntek'), c('es', 'Húsvétvasárnap'), c('em', 'Húsvéthétfő'), r('Labour Day', 'A munka ünnepe', fx(5, 1)), c('pent', 'Pünkösdvasárnap'), c('wm', 'Pünkösdhétfő'), r('State Foundation Day', 'Az államalapítás ünnepe', fx(8, 20)), r('National Day', 'Nemzeti ünnep', fx(10, 23)), c('nov1', 'Mindenszentek'), c('xmas', 'Karácsony'), c('xeve', 'Szenteste', { from: 2026 }), r('Second Day of Christmas', 'Karácsony másnapja', fx(12, 26))]],
  IE: ['Ireland', [c('ny', 'Lá Caille', { sub: 'uk' }), r('St. Brigid\'s Day', 'Lá Fhéile Bríde', (y) => (y < 2023 ? null : (dow(D(y, 2, 1)) === 5 ? D(y, 2, 1) : nthWeekday(y, 2, 1, 1)))), r('St. Patrick\'s Day', 'Lá Fhéile Pádraig', fx(3, 17), { sub: 'uk' }), r('Day of Remembrance and Recognition', 'Lá Cuimhneacháin agus Aitheantais', (y) => (y === 2022 ? D(2022, 3, 18) : null)), c('gf', 'Aoine an Chéasta', { type: 'bank' }), c('em', 'Luan Cásca'), r('May Bank Holiday', 'Lá Bealtaine', (y) => nthWeekday(y, 5, 1, 1)), r('June Bank Holiday', 'Lá Saoire i mí an Mheithimh', (y) => nthWeekday(y, 6, 1, 1)), r('August Bank Holiday', 'Lá Saoire i mí Lúnasa', (y) => nthWeekday(y, 8, 1, 1)), r('October Bank Holiday', 'Lá Saoire i mí Dheireadh Fómhair', (y) => nthWeekday(y, 10, 1, -1)), r('Christmas Day', 'Lá Nollag', fx(12, 25), { sub: 'uk' }), r('St. Stephen\'s Day', 'Lá Fhéile Stiofáin', fx(12, 26), { sub: 'uk' })]],
  IT: ['Italy', [c('ny', 'Capodanno'), c('epiph', 'Epifania'), c('es', 'Pasqua'), c('em', 'Lunedì dell\'Angelo'), r('Liberation Day', 'Festa della Liberazione', fx(4, 25)), r('Labour Day', 'Festa del Lavoro', fx(5, 1)), r('Republic Day', 'Festa della Repubblica', fx(6, 2)), r('Assumption Day', 'Ferragosto', fx(8, 15)), r('St. Francis of Assisi Day', 'San Francesco d\'Assisi', fx(10, 4), { from: 2026 }), c('nov1', 'Tutti i Santi'), c('dec8', 'Immacolata Concezione'), c('xmas', 'Natale'), r('St. Stephen\'s Day', 'Santo Stefano', fx(12, 26))]],
  LV: ['Latvia', [c('ny', 'Jaungada diena'), c('gf', 'Lielā Piektdiena'), c('es', 'Lieldienas'), c('em', 'Otrās Lieldienas'), r('Labour Day', 'Darba svētki', fx(5, 1)), r('Restoration of Independence Day', 'Latvijas Republikas Neatkarības atjaunošanas diena', fx(5, 4), { sub: 'next-mon' }), r('Ice Hockey Bronze Medal Day', 'Hokeja bronzas medaļas diena', (y) => (y === 2023 ? D(2023, 5, 29) : null)), c('pent', 'Vasarsvētki'), r('Midsummer Eve', 'Līgo diena', fx(6, 23)), r('Midsummer Day', 'Jāņu diena', fx(6, 24)), r('Song and Dance Festival Closing Day', 'Dziesmu un deju svētku noslēguma diena', (y) => (y === 2023 ? D(2023, 7, 10) : null)), r('Proclamation Day', 'Latvijas Republikas proklamēšanas diena', fx(11, 18), { sub: 'next-mon' }), c('xeve', 'Ziemassvētku vakars'), c('xmas', 'Pirmie Ziemassvētki'), r('Second Day of Christmas', 'Otrie Ziemassvētki', fx(12, 26)), c('nye', 'Vecgada vakars')]],
  LT: ['Lithuania', [c('ny', 'Naujieji metai'), r('Restoration of the State Day', 'Lietuvos valstybės atkūrimo diena', fx(2, 16)), r('Restoration of Independence Day', 'Lietuvos nepriklausomybės atkūrimo diena', fx(3, 11)), c('es', 'Velykos'), c('em', 'Antroji Velykų diena'), r('Labour Day', 'Tarptautinė darbo diena', fx(5, 1)), r('Mother\'s Day', 'Motinos diena', (y) => nthWeekday(y, 5, 0, 1)), r('Father\'s Day', 'Tėvo diena', (y) => nthWeekday(y, 6, 0, 1)), r('St. John\'s Day', 'Joninės', fx(6, 24)), r('Statehood Day', 'Valstybės diena', fx(7, 6)), r('Assumption Day', 'Žolinė', fx(8, 15)), c('nov1', 'Visų Šventųjų diena'), r('All Souls\' Day', 'Vėlinės', fx(11, 2)), c('xeve', 'Kūčios'), c('xmas', 'Kalėdos'), r('Second Day of Christmas', 'Antroji Kalėdų diena', fx(12, 26))]],
  LU: ['Luxembourg', [c('ny', 'Neijoerschdag'), c('em', 'Ouschterméindeg'), r('Labour Day', 'Dag vun der Aarbecht', fx(5, 1)), r('Europe Day', 'Europadag', fx(5, 9)), c('asc', 'Christi Himmelfaart'), c('wm', 'Péngschtméindeg'), r('National Day', 'Nationalfeierdag', fx(6, 23)), c('aug15', 'Léiffrawëschdag'), c('nov1', 'Allerhellgen'), c('xmas', 'Chrëschtdag'), r('St. Stephen\'s Day', 'Stiefesdag', fx(12, 26))]],
  MT: ['Malta', [c('ny', 'L-Ewwel tas-Sena'), r('St. Paul\'s Shipwreck', 'In-Nawfraġju ta\' San Pawl', fx(2, 10)), r('St. Joseph\'s Day', 'San Ġużepp', fx(3, 19)), r('Freedom Day', 'Jum il-Ħelsien', fx(3, 31)), c('gf', 'Il-Ġimgħa l-Kbira'), r('Labour Day', 'Jum il-Ħaddiem', fx(5, 1)), r('Sette Giugno', 'Sette Giugno', fx(6, 7)), r('St. Peter and St. Paul', 'L-Imnarja', fx(6, 29)), r('Assumption Day', 'Santa Marija', fx(8, 15)), r('Victory Day', 'Jum il-Vitorja', fx(9, 8)), r('Independence Day', 'Jum l-Indipendenza', fx(9, 21)), c('dec8', 'Il-Kunċizzjoni'), r('Republic Day', 'Jum ir-Repubblika', fx(12, 13)), c('xmas', 'Il-Milied')]],
  NL: ['Netherlands', [c('ny', 'Nieuwjaarsdag'), c('gf', 'Goede Vrijdag', { type: 'bank' }), c('es', 'Eerste Paasdag'), c('em', 'Tweede Paasdag'), r('King\'s Day', 'Koningsdag', (y) => (dow(D(y, 4, 27)) === 0 ? D(y, 4, 26) : D(y, 4, 27))), r('Liberation Day', 'Bevrijdingsdag', (y) => (y % 5 === 0 ? D(y, 5, 5) : null)), c('asc', 'Hemelvaartsdag'), c('pent', 'Eerste Pinksterdag'), c('wm', 'Tweede Pinksterdag'), c('xmas', 'Eerste Kerstdag'), r('Second Day of Christmas', 'Tweede Kerstdag', fx(12, 26))]],
  PL: ['Poland', [c('ny', 'Nowy Rok'), c('epiph', 'Święto Trzech Króli'), c('es', 'Wielkanoc'), c('em', 'Poniedziałek Wielkanocny'), r('Labour Day', 'Święto Pracy', fx(5, 1)), r('Constitution Day', 'Święto Konstytucji 3 Maja', fx(5, 3)), c('pent', 'Zielone Świątki'), c('cc', 'Boże Ciało'), c('aug15', 'Wniebowzięcie Najświętszej Maryi Panny'), c('nov1', 'Wszystkich Świętych'), r('Independence Day', 'Narodowe Święto Niepodległości', fx(11, 11)), c('xeve', 'Wigilia Bożego Narodzenia', { from: 2025 }), c('xmas', 'Boże Narodzenie (pierwszy dzień)'), r('Second Day of Christmas', 'Boże Narodzenie (drugi dzień)', fx(12, 26))]],
  PT: ['Portugal', [c('ny', 'Ano Novo'), r('Carnival', 'Carnaval', ea(-47), { type: 'bank' }), c('gf', 'Sexta-feira Santa'), c('es', 'Páscoa'), r('Freedom Day', 'Dia da Liberdade', fx(4, 25)), r('Labour Day', 'Dia do Trabalhador', fx(5, 1)), c('cc', 'Corpo de Deus'), r('Portugal Day', 'Dia de Portugal', fx(6, 10)), c('aug15', 'Assunção de Nossa Senhora'), r('Republic Day', 'Implantação da República', fx(10, 5)), c('nov1', 'Dia de Todos os Santos'), r('Restoration of Independence', 'Restauração da Independência', fx(12, 1)), c('dec8', 'Imaculada Conceição'), c('xmas', 'Natal')]],
  RO: ['Romania', [c('ny', 'Anul Nou'), r('Day after New Year\'s Day', 'A doua zi după Anul Nou', fx(1, 2)), r('Epiphany', 'Boboteaza', fx(1, 6), { from: 2024 }), r('St. John the Baptist', 'Sfântul Ioan Botezătorul', fx(1, 7), { from: 2024 }), r('Union Day', 'Ziua Unirii Principatelor Române', fx(1, 24)), r('Good Friday', 'Vinerea Mare', oe(-2)), r('Easter Sunday', 'Paștele', oe(0)), r('Easter Monday', 'A doua zi de Paște', oe(1)), r('Labour Day', 'Ziua Muncii', fx(5, 1)), r('Children\'s Day', 'Ziua Copilului', fx(6, 1)), r('Whit Sunday', 'Rusaliile', oe(49)), r('Whit Monday', 'A doua zi de Rusalii', oe(50)), r('Assumption Day', 'Adormirea Maicii Domnului', fx(8, 15)), r('St. Andrew\'s Day', 'Sfântul Andrei', fx(11, 30)), r('National Day', 'Ziua Națională', fx(12, 1)), c('xmas', 'Crăciunul'), r('Second Day of Christmas', 'A doua zi de Crăciun', fx(12, 26))]],
  SK: ['Slovakia', [r('Day of the Establishment of the Slovak Republic', 'Deň vzniku Slovenskej republiky', fx(1, 1)), c('epiph', 'Zjavenie Pána'), c('gf', 'Veľký piatok'), c('em', 'Veľkonočný pondelok'), r('Labour Day', 'Sviatok práce', fx(5, 1)), r('Victory over Fascism Day', 'Deň víťazstva nad fašizmom', fx(5, 8), { except: [2026] }), r('Saints Cyril and Methodius Day', 'Sviatok svätého Cyrila a Metoda', fx(7, 5)), r('Slovak National Uprising Anniversary', 'Výročie SNP', fx(8, 29)), r('Constitution Day', 'Deň Ústavy Slovenskej republiky', fx(9, 1), { to: 2023 }), r('Our Lady of Seven Sorrows', 'Sedembolestná Panna Mária', fx(9, 15), { except: [2026] }), c('nov1', 'Sviatok Všetkých svätých'), r('Struggle for Freedom and Democracy Day', 'Deň boja za slobodu a demokraciu', fx(11, 17), { to: 2024 }), c('xeve', 'Štedrý deň'), c('xmas', 'Prvý sviatok vianočný'), r('Second Day of Christmas', 'Druhý sviatok vianočný', fx(12, 26))]],
  SI: ['Slovenia', [c('ny', 'Novo leto'), r('New Year\'s Day (2nd day)', 'Novo leto', fx(1, 2)), r('Prešeren Day', 'Prešernov dan', fx(2, 8)), c('es', 'Velika noč'), c('em', 'Velikonočni ponedeljek'), r('Day of Uprising Against Occupation', 'Dan upora proti okupatorju', fx(4, 27)), r('Labour Day', 'Praznik dela', fx(5, 1)), r('Labour Day (2nd day)', 'Praznik dela', fx(5, 2)), c('pent', 'Binkošti'), r('Statehood Day', 'Dan državnosti', fx(6, 25)), r('Solidarity Day', 'Dan solidarnosti', (y) => (y === 2023 ? D(2023, 8, 14) : null)), c('aug15', 'Marijino vnebovzetje'), r('Reformation Day', 'Dan reformacije', fx(10, 31)), r('Remembrance Day', 'Dan spomina na mrtve', fx(11, 1)), c('xmas', 'Božič'), r('Independence and Unity Day', 'Dan samostojnosti in enotnosti', fx(12, 26))]],
  ES: ['Spain', [c('ny', 'Año Nuevo'), c('epiph', 'Epifanía del Señor'), c('gf', 'Viernes Santo'), r('Labour Day', 'Fiesta del Trabajo', fx(5, 1)), c('aug15', 'Asunción de la Virgen'), r('National Day', 'Fiesta Nacional de España', fx(10, 12)), c('nov1', 'Todos los Santos'), r('Constitution Day', 'Día de la Constitución', fx(12, 6)), c('dec8', 'Inmaculada Concepción'), c('xmas', 'Natividad del Señor')]],
  SE: ['Sweden', [c('ny', 'Nyårsdagen'), c('epiph', 'Trettondedag jul'), c('gf', 'Långfredagen'), c('es', 'Påskdagen'), c('em', 'Annandag påsk'), r('May Day', 'Första maj', fx(5, 1)), c('asc', 'Kristi himmelsfärdsdag'), c('pent', 'Pingstdagen'), r('National Day', 'Sveriges nationaldag', fx(6, 6)), r('Midsummer Eve', 'Midsommarafton', (y) => weekdayBetween(y, 6, 19, 5), { type: 'bank' }), r('Midsummer Day', 'Midsommardagen', (y) => weekdayBetween(y, 6, 20, 6)), r('All Saints\' Day', 'Alla helgons dag', (y) => weekdayBetween(y, 10, 31, 6)), c('xeve', 'Julafton', { type: 'bank' }), c('xmas', 'Juldagen'), r('Second Day of Christmas', 'Annandag jul', fx(12, 26)), c('nye', 'Nyårsafton', { type: 'bank' })]],
  GB: ['United Kingdom (England & Wales)', null], // built below
  NO: ['Norway', [c('ny', 'Første nyttårsdag'), c('mth', 'Skjærtorsdag'), c('gf', 'Langfredag'), c('es', 'Første påskedag'), c('em', 'Andre påskedag'), r('Labour Day', 'Arbeidernes dag', fx(5, 1)), r('Constitution Day', 'Grunnlovsdag', fx(5, 17)), c('asc', 'Kristi himmelfartsdag'), c('pent', 'Første pinsedag'), c('wm', 'Andre pinsedag'), c('xeve', 'Julaften', { type: 'bank' }), c('xmas', 'Første juledag'), r('Second Day of Christmas', 'Andre juledag', fx(12, 26)), c('nye', 'Nyttårsaften', { type: 'bank' })]],
  IS: ['Iceland', [c('ny', 'Nýársdagur'), c('mth', 'Skírdagur'), c('gf', 'Föstudagurinn langi'), c('es', 'Páskadagur'), c('em', 'Annar í páskum'), r('First Day of Summer', 'Sumardagurinn fyrsti', (y) => weekdayBetween(y, 4, 19, 4)), r('Labour Day', 'Verkalýðsdagurinn', fx(5, 1)), c('asc', 'Uppstigningardagur'), c('pent', 'Hvítasunnudagur'), c('wm', 'Annar í hvítasunnu'), r('National Day', 'Þjóðhátíðardagurinn', fx(6, 17)), r('Commerce Day', 'Frídagur verslunarmanna', (y) => nthWeekday(y, 8, 1, 1)), c('xeve', 'Aðfangadagur (from 13:00)', { type: 'bank' }), c('xmas', 'Jóladagur'), r('Second Day of Christmas', 'Annar í jólum', fx(12, 26)), c('nye', 'Gamlársdagur (from 13:00)', { type: 'bank' })]],
};

// United Kingdom: bank holidays per nation (gov.uk), substitute days and one-offs.
const ukSpecialMay = (y) => (y === 2020 ? D(2020, 5, 8) : nthWeekday(y, 5, 1, 1));
const ukSpring = (y) => (y === 2022 ? D(2022, 6, 2) : nthWeekday(y, 5, 1, -1));
const UK_ONE_OFF = [
  r('Platinum Jubilee Bank Holiday', 'Platinum Jubilee Bank Holiday', (y) => (y === 2022 ? D(2022, 6, 3) : null)),
  r('State Funeral of Queen Elizabeth II', 'State Funeral of Queen Elizabeth II', (y) => (y === 2022 ? D(2022, 9, 19) : null)),
  r('Coronation of King Charles III', 'Coronation of King Charles III', (y) => (y === 2023 ? D(2023, 5, 8) : null)),
];
const GB_ENG = [c('ny', 'New Year\'s Day', { sub: 'uk' }), c('gf', 'Good Friday'), c('em', 'Easter Monday'), r('Early May Bank Holiday', 'Early May Bank Holiday', ukSpecialMay), r('Spring Bank Holiday', 'Spring Bank Holiday', ukSpring), r('Summer Bank Holiday', 'Summer Bank Holiday', (y) => nthWeekday(y, 8, 1, -1)), r('Christmas Day', 'Christmas Day', fx(12, 25), { sub: 'uk' }), r('Boxing Day', 'Boxing Day', fx(12, 26), { sub: 'uk' }), ...UK_ONE_OFF];
const GB_SCT = [c('ny', 'New Year\'s Day', { sub: 'uk' }), r('2nd January', '2nd January', fx(1, 2), { sub: 'uk' }), c('gf', 'Good Friday'), r('Early May Bank Holiday', 'Early May Bank Holiday', ukSpecialMay), r('Spring Bank Holiday', 'Spring Bank Holiday', ukSpring), r('Summer Bank Holiday', 'Summer Bank Holiday', (y) => nthWeekday(y, 8, 1, 1)), r('World Cup Bank Holiday', 'World Cup Bank Holiday', (y) => (y === 2026 ? D(2026, 6, 15) : null)), r('St Andrew\'s Day', 'St Andrew\'s Day', fx(11, 30), { sub: 'uk' }), r('Christmas Day', 'Christmas Day', fx(12, 25), { sub: 'uk' }), r('Boxing Day', 'Boxing Day', fx(12, 26), { sub: 'uk' }), ...UK_ONE_OFF];
const GB_NIR = [...GB_ENG.slice(0, 1), r('St Patrick\'s Day', 'St Patrick\'s Day', fx(3, 17), { sub: 'uk' }), ...GB_ENG.slice(1, 6), r('Battle of the Boyne (Orangemen\'s Day)', 'Battle of the Boyne', fx(7, 12), { sub: 'uk' }), ...GB_ENG.slice(6)];
COUNTRIES.GB[1] = GB_ENG;

// Regions (subdivisions): extra holidays on top of the national list, or a replacement list.
const DE_ADD = {
  BW: ['Baden-Württemberg', ['epiph', 'cc', 'nov1']], BY: ['Bavaria', ['epiph', 'cc', 'nov1']], BE: ['Berlin', ['womens']],
  BB: ['Brandenburg', ['es', 'pent', 'ref']], HB: ['Bremen', ['ref']], HH: ['Hamburg', ['ref']], HE: ['Hesse', ['cc']],
  MV: ['Mecklenburg-Western Pomerania', ['ref', 'womens2023']], NI: ['Lower Saxony', ['ref']], NW: ['North Rhine-Westphalia', ['cc', 'nov1']],
  RP: ['Rhineland-Palatinate', ['cc', 'nov1']], SL: ['Saarland', ['cc', 'aug15', 'nov1']], SN: ['Saxony', ['ref', 'bbt']],
  ST: ['Saxony-Anhalt', ['epiph', 'ref']], SH: ['Schleswig-Holstein', ['ref']], TH: ['Thuringia', ['ref', 'kids']],
};
const DE_EXTRA = {
  epiph: c('epiph', 'Heilige Drei Könige'), cc: c('cc', 'Fronleichnam'), nov1: c('nov1', 'Allerheiligen'), aug15: c('aug15', 'Mariä Himmelfahrt'),
  es: c('es', 'Ostersonntag'), pent: c('pent', 'Pfingstsonntag'), ref: r('Reformation Day', 'Reformationstag', fx(10, 31)),
  womens: r('International Women\'s Day', 'Internationaler Frauentag', fx(3, 8)), womens2023: r('International Women\'s Day', 'Internationaler Frauentag', fx(3, 8), { from: 2023 }),
  kids: r('World Children\'s Day', 'Weltkindertag', fx(9, 20)),
  bbt: r('Day of Repentance and Prayer', 'Buß- und Bettag', (y) => D(y, 11, 22) - ((dow(D(y, 11, 22)) - 3 + 7) % 7)),
};
const DE_BE_ONE_OFF = r('Anniversary of the End of World War II', '80. Jahrestag der Befreiung', (y) => (y === 2020 || y === 2025 ? D(y, 5, 8) : null));
const REGIONS = { GB: { ENG: ['England', GB_ENG], WLS: ['Wales', GB_ENG], SCT: ['Scotland', GB_SCT], NIR: ['Northern Ireland', GB_NIR] }, DE: {} };
for (const [code, [name, keys]] of Object.entries(DE_ADD)) {
  const extra = keys.map((k) => DE_EXTRA[k]);
  if (code === 'BE') extra.push(DE_BE_ONE_OFF);
  REGIONS.DE[code] = [name, [...COUNTRIES.DE[1], ...extra]];
}

// ---------------------------------------------------------------- computation
const cache = new Map();
function resolveCountry(raw) {
  let s = String(raw || '').trim().toUpperCase().replace('_', '-');
  if (s === 'UK') s = 'GB';
  if (s.startsWith('UK-')) s = 'GB-' + s.slice(3);
  const [cc, reg] = s.split('-');
  if (!COUNTRIES[cc]) return { error: `Unknown country "${raw}". Use an ISO 3166-1 alpha-2 code from GET /countries, e.g. DE, FR, GB.` };
  if (reg) {
    const r0 = REGIONS[cc]?.[reg];
    if (!r0) return { error: `Unknown region "${raw}". Supported regions: ${Object.entries(REGIONS).flatMap(([k, v]) => Object.keys(v).map((x) => `${k}-${x}`)).join(', ')}` };
    return { code: `${cc}-${reg}`, country: cc, name: `${COUNTRIES[cc][0].replace(/ \(.*\)$/, '')} - ${r0[0]}`, rules: r0[1], sub: cc === 'BG' ? 'bg' : null };
  }
  return { code: cc, country: cc, name: COUNTRIES[cc][0], rules: COUNTRIES[cc][1] };
}
function holidaysFor(loc, y) {
  const key = loc.code + y;
  if (cache.has(key)) return cache.get(key);
  const ctx = { E: westernEaster(y), OE: orthodoxEaster(y) };
  const list = [];
  for (const [name, local, fn, o] of loc.rules) {
    if ((o.from && y < o.from) || (o.to && y > o.to) || (o.except && o.except.includes(y))) continue;
    const n = fn(y, ctx);
    if (n == null) continue;
    list.push({ n, name, local_name: local, type: o.type || 'public', sub: o.sub });
  }
  list.sort((a, b) => a.n - b.n);
  // substitute days
  const taken = new Set(list.map((h) => h.n));
  const extra = [];
  for (const h of list) {
    const wd = dow(h.n);
    if (h.sub === 'uk' && (wd === 0 || wd === 6)) {
      let s = h.n + 1; while (dow(s) === 0 || dow(s) === 6 || taken.has(s)) s++;
      taken.add(s); extra.push({ n: s, name: `${h.name} (substitute day)`, local_name: `${h.local_name} (substitute day)`, type: h.type, substitute_for: iso(h.n) });
    } else if (h.sub === 'next-mon' && (wd === 0 || wd === 6)) {
      const s = h.n + (wd === 6 ? 2 : 1);
      if (!taken.has(s)) { taken.add(s); extra.push({ n: s, name: `${h.name} (moved)`, local_name: h.local_name, type: h.type, substitute_for: iso(h.n) }); }
    } else if (h.sub === 'bg' && (wd === 0 || wd === 6)) {
      let s = h.n + 1; while (dow(s) === 0 || dow(s) === 6 || taken.has(s)) s++;
      taken.add(s); extra.push({ n: s, name: `${h.name} (substitute day)`, local_name: `${h.local_name} (заместващ ден)`, type: h.type, substitute_for: iso(h.n) });
    }
  }
  const out = [...list, ...extra].sort((a, b) => a.n - b.n).map((h) => ({
    date: iso(h.n), weekday: DOW[dow(h.n)], name: h.name, local_name: h.local_name, type: h.type,
    ...(h.substitute_for ? { substitute_for: h.substitute_for } : {}), _n: h.n,
  }));
  cache.set(key, out);
  return out;
}
const pub = (h) => { const { _n, ...rest } = h; return rest; };

function parseWeekend(s) {
  if (s == null || s === '') return new Set([0, 6]);
  const map = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  const set = new Set();
  for (const p of String(s).toLowerCase().split(',').map((x) => x.trim()).filter(Boolean)) {
    if (p === 'none') continue;
    if (!(p.slice(0, 3) in map)) return null;
    set.add(map[p.slice(0, 3)]);
  }
  if (set.size >= 7) return null;
  return set;
}
function makeCal(loc, opts) {
  const offIndex = new Map();
  const yearMap = (y) => {
    if (!offIndex.has(y)) {
      const m = new Map();
      for (const h of holidaysFor(loc, y)) if (opts.includeBank || h.type === 'public') if (!m.has(h._n)) m.set(h._n, h);
      offIndex.set(y, m);
    }
    return offIndex.get(y);
  };
  const yearOf = (n) => new Date(n * 864e5).getUTCFullYear();
  const holidayOn = (n) => yearMap(yearOf(n)).get(n) || null;
  const isWeekend = (n) => opts.weekend.has(dow(n));
  const isBiz = (n) => !isWeekend(n) && !holidayOn(n);
  return { holidayOn, isWeekend, isBiz, yearOf };
}

function commonOpts(q) {
  const loc = resolveCountry(q('country'));
  if (loc.error) return { error: loc.error };
  const weekend = parseWeekend(q('weekend'));
  if (!weekend) return { error: 'Invalid "weekend". Use comma-separated day names, e.g. weekend=sat,sun (default) or weekend=fri,sat or weekend=none.' };
  const bank = (q('include_bank') ?? 'true').toLowerCase();
  if (!['true', 'false', '1', '0'].includes(bank)) return { error: '"include_bank" must be true or false' };
  return { loc, weekend, includeBank: bank === 'true' || bank === '1' };
}
const inRange = (n) => { const y = new Date(n * 864e5).getUTCFullYear(); return y >= MIN_YEAR && y <= MAX_YEAR; };
const rangeErr = `Dates must be between ${MIN_YEAR}-01-01 and ${MAX_YEAR}-12-31`;
const locOut = (o) => ({ country: o.loc.code, country_name: o.loc.name, weekend: [...o.weekend].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map((d) => DOW[d]), include_bank: o.includeBank });

// ---------------------------------------------------------------- handlers
function hHolidays(q) {
  const o = commonOpts(q); if (o.error) return json({ error: o.error }, 400);
  const yRaw = q('year') ?? String(new Date().getUTCFullYear());
  if (!/^\d{4}$/.test(yRaw) || +yRaw < MIN_YEAR || +yRaw > MAX_YEAR) return json({ error: `"year" must be ${MIN_YEAR}-${MAX_YEAR}` }, 400);
  const type = (q('type') || 'all').toLowerCase();
  if (!['all', 'public', 'bank'].includes(type)) return json({ error: '"type" must be all, public or bank' }, 400);
  const list = holidaysFor(o.loc, +yRaw).filter((h) => type === 'all' || h.type === type).map(pub);
  const weekdayCount = list.filter((h) => !o.weekend.has(DOW.indexOf(h.weekday))).length;
  return json({ country: o.loc.code, country_name: o.loc.name, year: +yRaw, count: list.length, on_weekdays: weekdayCount, holidays: list });
}
function hIsBiz(q) {
  const o = commonOpts(q); if (o.error) return json({ error: o.error }, 400);
  const n = parseDate(q('date')); if (n == null) return json({ error: '"date" is required as YYYY-MM-DD, e.g. date=2026-12-24' }, 400);
  if (!inRange(n)) return json({ error: rangeErr }, 400);
  const cal = makeCal(o.loc, o);
  const h = cal.holidayOn(n), we = cal.isWeekend(n);
  let next = n + 1; while (!cal.isBiz(next)) next++;
  let prev = n - 1; while (!cal.isBiz(prev)) prev--;
  return json({ ...locOut(o), date: iso(n), weekday: DOW[dow(n)], is_business_day: !h && !we, is_weekend: we, is_holiday: !!h, holiday: h ? pub(h) : null, next_business_day: iso(next), previous_business_day: iso(prev) });
}
function hAdd(q) {
  const o = commonOpts(q); if (o.error) return json({ error: o.error }, 400);
  const n = parseDate(q('date') ?? q('start')); if (n == null) return json({ error: '"date" is required as YYYY-MM-DD' }, 400);
  if (!inRange(n)) return json({ error: rangeErr }, 400);
  const dRaw = q('days'); if (!/^[+-]?\d{1,4}$/.test(dRaw || '')) return json({ error: '"days" is required: integer between -2500 and 2500 (negative = subtract)' }, 400);
  const days = parseInt(dRaw, 10); if (Math.abs(days) > 2500) return json({ error: '"days" must be between -2500 and 2500' }, 400);
  const cal = makeCal(o.loc, o);
  const step = days < 0 ? -1 : 1; let cur = n, left = Math.abs(days); const skipped = [];
  if (days === 0) { while (!cal.isBiz(cur)) cur++; }
  while (left > 0) {
    cur += step;
    if (!inRange(cur)) return json({ error: `Result falls outside ${MIN_YEAR}-${MAX_YEAR}` }, 400);
    if (cal.isBiz(cur)) left--; else { const h = cal.holidayOn(cur); if (h && !cal.isWeekend(cur)) skipped.push({ date: h.date, name: h.name }); }
  }
  return json({ ...locOut(o), start_date: iso(n), business_days: days, result_date: iso(cur), result_weekday: DOW[dow(cur)], calendar_days: cur - n, holidays_skipped: skipped, note: days === 0 ? 'days=0 returns the start date, or the next business day if the start date is not one' : 'The start date itself is not counted' });
}
function hBetween(q) {
  const o = commonOpts(q); if (o.error) return json({ error: o.error }, 400);
  const a = parseDate(q('start')), b = parseDate(q('end'));
  if (a == null || b == null) return json({ error: '"start" and "end" are required as YYYY-MM-DD' }, 400);
  if (!inRange(a) || !inRange(b)) return json({ error: rangeErr }, 400);
  const incRaw = (q('inclusive') ?? 'true').toLowerCase();
  if (!['true', 'false', '1', '0'].includes(incRaw)) return json({ error: '"inclusive" must be true or false' }, 400);
  const inclusive = incRaw === 'true' || incRaw === '1';
  const cal = makeCal(o.loc, o);
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  let biz = 0, we = 0; const hol = [];
  for (let n = inclusive ? lo : lo + 1; n <= hi; n++) {
    if (cal.isWeekend(n)) we++; else if (cal.holidayOn(n)) { const h = cal.holidayOn(n); hol.push({ date: h.date, name: h.name, type: h.type }); } else biz++;
  }
  const sign = a <= b ? 1 : -1;
  return json({ ...locOut(o), start: iso(a), end: iso(b), inclusive, business_days: sign * biz, calendar_days: sign * (hi - lo + (inclusive ? 1 : 0)), weekend_days: we, holidays_on_weekdays: hol.length, holidays: hol, note: inclusive ? 'Both start and end dates are counted (like Excel NETWORKDAYS)' : 'Start date excluded, end date included' });
}
function hNext(q) {
  const o = commonOpts(q); if (o.error) return json({ error: o.error }, 400);
  const n = q('date') ? parseDate(q('date')) : Math.floor(Date.now() / 864e5);
  if (n == null) return json({ error: '"date" must be YYYY-MM-DD (default: today)' }, 400);
  if (!inRange(n)) return json({ error: rangeErr }, 400);
  const cRaw = q('count') ?? '5'; if (!/^\d{1,2}$/.test(cRaw) || +cRaw < 1 || +cRaw > 50) return json({ error: '"count" must be 1-50' }, 400);
  const out = []; let y = new Date(n * 864e5).getUTCFullYear();
  while (out.length < +cRaw && y <= MAX_YEAR) {
    for (const h of holidaysFor(o.loc, y)) if (h._n >= n && (o.includeBank || h.type === 'public') && out.length < +cRaw) out.push({ ...pub(h), days_until: h._n - n });
    y++;
  }
  return json({ country: o.loc.code, country_name: o.loc.name, from: iso(n), count: out.length, holidays: out });
}
function hCountries() {
  const list = Object.entries(COUNTRIES).map(([code, [name]]) => ({ code, name, regions: REGIONS[code] ? Object.entries(REGIONS[code]).map(([rc, [rn]]) => ({ code: `${code}-${rc}`, name: rn })) : [] }));
  return json({ count: list.length, years: `${MIN_YEAR}-${MAX_YEAR}`, countries: list });
}

const ENDPOINTS = ['GET /holidays?country=DE&year=2026', 'GET /is-business-day?country=FR&date=2026-07-14', 'GET /business-days/add?country=GB&date=2026-12-23&days=3', 'GET /business-days/between?country=NL&start=2026-04-01&end=2026-04-30', 'GET /next-holidays?country=IE&count=5', 'GET /countries'];

export default {
  async fetch(request, env = {}) {
    const PROXY_SECRET = env.RAPIDAPI_PROXY_SECRET || '';
    const u = new URL(request.url);
    const path = u.pathname.replace(/\/+$/, '') || '/';
    if (path === '/health' || path === '/') return json({ ok: true, service: 'European Public Holidays & Business Days API', endpoints: ENDPOINTS });
    if (PROXY_SECRET && request.headers.get('x-rapidapi-proxy-secret') !== PROXY_SECRET) return json({ error: 'Forbidden: use the API through RapidAPI' }, 403);
    if (request.method !== 'GET') return json({ error: 'Only GET is supported', endpoints: ENDPOINTS }, 405);
    const q = (k) => u.searchParams.get(k);
    try {
      switch (path) {
        case '/holidays': return hHolidays(q);
        case '/is-business-day': return hIsBiz(q);
        case '/business-days/add': return hAdd(q);
        case '/business-days/between': return hBetween(q);
        case '/next-holidays': return hNext(q);
        case '/countries': return hCountries();
        default: return json({ error: 'Not found', endpoints: ENDPOINTS }, 404);
      }
    } catch (e) {
      return json({ error: 'Internal error', detail: String(e && e.message || e) }, 500);
    }
  },
};
