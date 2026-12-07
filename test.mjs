// Local tests: node test.mjs (copies worker.js to worker.mjs first). Live: BASE=https://... node test.mjs
import fs from 'fs';
const BASE = process.env.BASE;
let w; if (!BASE) { fs.copyFileSync(new URL('./worker.js', import.meta.url), new URL('./worker.mjs', import.meta.url)); w = (await import('./worker.mjs')).default; }
const call = async (p) => { const r = BASE ? await fetch(BASE + p) : await w.fetch(new Request('https://x.dev' + p)); return [r.status, await r.json()]; };
let pass = 0, fail = 0;
const eq = (label, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log('FAIL', label, 'got', JSON.stringify(got), 'want', JSON.stringify(want)); } };
const hol = async (c, y) => (await call(`/holidays?country=${c}&year=${y}`))[1].holidays;
const has = async (c, d, yes = true) => eq(`${c} ${d}`, (await hol(c, d.slice(0, 4))).some((h) => h.date === d), yes);
// Easter (Western / Orthodox)
for (const [y, d] of [[2024, '2024-03-31'], [2025, '2025-04-20'], [2026, '2026-04-05'], [2027, '2027-03-28'], [2030, '2030-04-21']]) eq('easter ' + y, (await hol('EE', y)).find((h) => h.name === 'Easter Sunday').date, d);
for (const [y, d] of [[2024, '2024-05-05'], [2025, '2025-04-20'], [2026, '2026-04-12'], [2027, '2027-05-02']]) eq('orthodox easter ' + y, (await hol('GR', y)).find((h) => h.name === 'Easter Sunday').date, d);
// Known official dates
await has('GB', '2022-06-03'); await has('GB', '2023-05-08'); await has('GB', '2026-12-28'); await has('GB-SCT', '2026-06-15'); await has('GB', '2026-06-15', false);
await has('DE', '2026-10-03'); await has('DE-BY', '2026-06-04'); await has('DE', '2026-06-04', false); await has('DE-SN', '2026-11-18'); await has('DE-BE', '2026-03-08');
await has('IE', '2026-02-02'); await has('IE', '2025-02-03'); await has('IE', '2022-03-18'); await has('IT', '2026-10-04'); await has('IT', '2025-10-04', false);
await has('PL', '2025-12-24'); await has('PL', '2024-12-24', false); await has('DK', '2023-05-05'); await has('DK', '2024-04-26', false);
await has('NL', '2025-04-26'); await has('NL', '2026-04-27'); await has('SK', '2026-05-08', false); await has('SK', '2027-05-08'); await has('RO', '2026-01-07');
await has('BG', '2026-01-02'); await has('BG', '2023-12-27'); await has('FI', '2026-06-20'); await has('SE', '2026-10-31'); await has('IS', '2024-04-25');
// Business days
const g = async (p) => (await call(p))[1];
eq('is-bd FR 14 Jul', (await g('/is-business-day?country=FR&date=2026-07-14')).is_business_day, false);
eq('is-bd FR next', (await g('/is-business-day?country=FR&date=2026-07-14')).next_business_day, '2026-07-15');
eq('is-bd DE Sat', (await g('/is-business-day?country=DE&date=2026-12-26')).is_weekend, true);
eq('add DE +3', (await g('/business-days/add?country=DE&date=2026-12-23&days=3')).result_date, '2026-12-30');
eq('add DE +3 no bank', (await g('/business-days/add?country=DE&date=2026-12-23&days=3&include_bank=false')).result_date, '2026-12-29');
eq('add GB +3', (await g('/business-days/add?country=GB&date=2026-12-23&days=3')).result_date, '2026-12-30');
eq('add GB -1', (await g('/business-days/add?country=GB&date=2026-12-29&days=-1')).result_date, '2026-12-24');
eq('add EE +10', (await g('/business-days/add?country=EE&date=2026-06-19&days=10')).result_date, '2026-07-07');
eq('add 0 on holiday', (await g('/business-days/add?country=FR&date=2026-07-14&days=0')).result_date, '2026-07-15');
eq('between NL Apr', (await g('/business-days/between?country=NL&start=2026-04-01&end=2026-04-30')).business_days, 19);
eq('between NL Apr excl', (await g('/business-days/between?country=NL&start=2026-04-01&end=2026-04-30&inclusive=false')).business_days, 18);
eq('between reversed', (await g('/business-days/between?country=NL&start=2026-04-30&end=2026-04-01')).business_days, -19);
eq('between weekend=fri,sat', (await g('/business-days/between?country=DE&start=2026-01-05&end=2026-01-11&weekend=fri,sat')).business_days, 5);
eq('next IE count', (await g('/next-holidays?country=IE&date=2026-12-01&count=3')).holidays.map((h) => h.date), ['2026-12-25', '2026-12-26', '2026-12-28']);
eq('countries', (await g('/countries')).count, 30);
// Errors
for (const [p, s] of [['/holidays?country=XX', 400], ['/holidays?country=DE&year=1999', 400], ['/is-business-day?country=DE&date=2026-02-30', 400], ['/business-days/add?country=DE&date=2026-01-01&days=abc', 400], ['/business-days/add?country=DE-ZZ&date=2026-01-01&days=1', 400], ['/nope', 404], ['/health', 200], ['/holidays?country=uk&year=2026', 200]]) eq('status ' + p, (await call(p))[0], s);
console.log(`pass ${pass} fail ${fail}`);
