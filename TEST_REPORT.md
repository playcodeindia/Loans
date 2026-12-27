# PlaycodeX ATLAS v4.3 — Local Regression Test

Test environment: local Chromium / Playwright, using an in-memory mock Firebase API and non-personal demo data. No real database login or write was performed.

| Check | Result |
|---|---|
| Inline JavaScript syntax | PASS (`node --check`) |
| Age 17 automatically reveals guardian section | PASS |
| Empty guardian fields show inline errors | PASS |
| Exactly one validation toast instead of 3–4 | PASS |
| Valid guardian details allow navigation to security step | PASS |
| Age 18 hides guardian section, allows adult step | PASS |
| EMI updates after tenure selection | PASS |
| EMI changes when selecting fee spread across instalments | PASS |
| Processing fee from mocked saved value used in calculator | PASS |
| Existing interest matrix preserved during calculation | PASS |
| Horizontal overflow at 320 / 390 / 1440 px | NONE |
| JavaScript runtime errors on main tested flows | NONE |

Mock financial example (not a real offer): principal ₹12,000, rate 18.25% per annum, 12 months, fee ₹799.75. Estimated EMI ₹1,101.59 with fee upfront, ₹1,168.24 with fee spread monthly.

**Not verified:** live Firebase permissions/rules, loan approval procedures, actual guardian authorization, live production persistence, and legal eligibility. Before public use, test with a designated account and export a database backup.
