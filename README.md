# European Public Holidays & Business Days API

Small, fast HTTP API (Cloudflare Worker, single file, no dependencies, no data stored) for **public holidays and business-day math in 30 European countries**: all 27 EU states + United Kingdom (England & Wales, Scotland, Northern Ireland), Norway and Iceland, plus the 16 German states. Years 2020-2035.

Holidays are **computed offline from rules** (fixed dates, Western and Orthodox Easter, "first Monday of ..." rules, Midsummer/All Saints Saturdays, UK/Irish/Bulgarian/Latvian substitute days) plus known one-off holidays (UK 2022 Jubilee and State Funeral, 2023 Coronation, Scotland's 2026 World Cup holiday, Ireland 2022, Slovenia 2023, Bulgaria's 2025/26 euro changeover days, Greek moved May Days, ...). Law changes inside the range are handled (Denmark dropped Great Prayer Day after 2023, Poland added Christmas Eve from 2025, Romania added 6/7 January from 2024, Italy added 4 October from 2026, Hungary added Christmas Eve from 2026, Slovakia's 2024-2026 holiday cuts).

## Endpoints (all GET, JSON)

| Endpoint | What it does |
|---|---|
| `/holidays?country=DE&year=2026` | All holidays of a year. `type` = all, public or bank. Region codes: `DE-BY`, `GB-SCT`, ... |
| `/is-business-day?country=FR&date=2026-07-14` | Business day? Weekend? Which holiday? Next / previous business day. |
| `/business-days/add?country=GB&date=2026-12-23&days=3` | Add (or subtract with negative `days`) business days. Lists skipped holidays. |
| `/business-days/between?country=NL&start=2026-04-01&end=2026-04-30` | Count business days in a range (inclusive like Excel NETWORKDAYS; `inclusive=false` excludes the start). |
| `/next-holidays?country=IE&count=5` | Upcoming holidays from today (or `date=`). |
| `/countries` | Supported countries and regions. |

Common options: `weekend=sat,sun` (default; e.g. `fri,sat` or `none`), `include_bank=true` or `false`.

### Holiday types

- `public` - statutory public holiday (day off by law).
- `bank` - not a statutory public holiday, but banks and most offices are closed (e.g. Christmas Eve / New Year's Eve in DE, AT, DK, NO, SE; Good Friday in IE and NL; Carnival in PT; Midsummer Eve in SE/FI). By default business-day calculations treat these as non-working; pass `include_bank=false` to count them as working days.

### Example

```
curl "https://euholidays-api.agebreak-co.workers.dev/business-days/add?country=DE&date=2026-12-23&days=3"
```
```json
{
  "country": "DE",
  "country_name": "Germany",
  "weekend": ["Saturday", "Sunday"],
  "include_bank": true,
  "start_date": "2026-12-23",
  "business_days": 3,
  "result_date": "2026-12-30",
  "result_weekday": "Wednesday",
  "calendar_days": 7,
  "holidays_skipped": [
    { "date": "2026-12-24", "name": "Christmas Eve" },
    { "date": "2026-12-25", "name": "Christmas Day" }
  ],
  "note": "The start date itself is not counted"
}
```

## Accuracy and limits

- Tested against the official UK government list (gov.uk bank-holidays.json, 2021-2029, all three UK divisions: every official date matches), against Nager.Date (2025-2026, all other countries) and against the open-source date-holidays library (2020-2030); every difference was checked against official/government sources. Run `node test.mjs` (61 known-answer tests).
- National holidays only, except the German states and UK nations. Not included: Spanish/Italian/French regional or municipal holidays, Swiss holidays, Hungarian "bridge" rest days that are swapped with Saturdays by yearly decree, and future one-off holidays not yet announced.
- Holidays that fall on a weekend are still listed (with their weekday); substitute days are listed separately with `substitute_for`.
- Not legal advice: check official sources for payroll or legal deadlines.

Available with free and paid plans on RapidAPI: https://rapidapi.com/agebreak/api/european-public-holidays-business-days (search "European Public Holidays & Business Days"). Demo host: https://euholidays-api.agebreak-co.workers.dev

Built with AI assistance (Claude) and reviewed/tested by Pajaron OU. License: Apache-2.0.
