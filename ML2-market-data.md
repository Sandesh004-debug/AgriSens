# ML-2 market data

The local dashboard separates three sources. In Market Intelligence, open **Monthly retail prices by market (WFP)** and choose a product. The table shows the latest completed month available for each market and unit. Dates can differ between markets. The API route is `GET /api/market/retail`.

| Source | How AgriSense uses it |
| --- | --- |
| WFP retail | Preserve the original market ID, product ID, label, month, unit and NPR price. Keep wheat flour distinct from wheat, preserve rice varieties and retain generic produce names. No weekly forecasting or wholesale alerts. |
| Kalimati wholesale | Display the most recent quote available at the requested time. Track price revisions by publication date, product, market and unit. Only identified products can contribute to a live forecasting series. |
| Supplied 2013–2021 archive | Use for retrospective analysis only. Original market, price channel, collection times and revisions cannot be verified from the CSV. Only the product, date, unit, minimum, maximum and average columns enter the calculation. |

## Offline reproduction

Run these commands from the application folder with the existing dependencies. The integrity test uses Node 24 module hooks to substitute a simple price rule for the hybrid model. It stops if the substitute is missing.

```powershell
npm.cmd run market:prepare
npm.cmd run test:market-data
node --import tsx backend/services/price_alerts.test.ts
npm.cmd run lint
```

Preparation rewrites derived files in `datasets/market-processed/`. It reads the same data and calendar functions as the service. The service builds its views directly from the source inputs, so preparation is only needed to refresh the offline exports. None of these commands starts the application, retrieves market quotes, or trains models. The full project test suite and the normal forecast endpoint can invoke model fitting.

| Derived file | Purpose |
| --- | --- |
| `manifest.json` | Snapshot cutoff, source checksums, counts and provenance limitations |
| `archive-products.ndjson`, `archive-weekly.ndjson` | Stable commodity references, original labels, units and weekly aggregates with observed day counts |
| `wfp-retail-monthly.ndjson` | Original retail observations with source row numbers |
| `kalimati-wholesale-daily.ndjson`, `kalimati-wholesale-closed-weeks.ndjson` | Latest daily versions and separate frozen weekly aggregates. Each includes source observation IDs. Records with `identified=false` are for inspection only. |
| `legacy-lineage.ndjson` | Links to every original ledger row and the preceding entry for each legacy slot. Old national WFP averages used changing market counts. Their repeated entries are audit evidence only. |
| `calendar-gaps.ndjson` | Missing weekly intervals between contiguous runs |
| `weekly-features.ndjson`, `four-week-targets.ndjson` | Separate inputs and complete labels, keyed by series ID, segment and date |
| `evaluation-windows.ndjson` | Training cutoffs, validation dates and independent final test dates per contiguous run |

The original mixed store remains on disk. The app skips this cache and reads only Kalimati entries from the original ledger. Legacy imports lost the exact matched product. They remain visible as quotes, with duplicate local cabbage entries suppressed from the daily series.

Future Kalimati records and the market cache go under `datasets/market-runtime/`. The WFP importer validates an entire snapshot before switching the active retail file. Its default input is the original local CSV. An explicit path uses another local CSV. Only an explicit `--fetch` requests a download. The importer preserves the previous runtime CSV before replacement. It leaves the supplied inputs intact.

## Calendar and evaluation

- Close weeks at midnight after Sunday in Nepal. A closed week requires at least one observed day. The weekly price is the mean of the available daily averages. Check `observationCount` for sparse coverage. A Sunday label is the week ending date, even when the last observation was earlier.
- Use the latest version known before that close. A later correction can update the displayed quote while the earlier weekly input remains frozen. Never fill a missing week or join the archive to live quotes.
- At the end of week t, the current weekly price is known. Lags use 1, 4 and 52 prior weeks. Rolling means use the prior 4 and 12 weeks, excluding t. Missing history stays null. Targets require all four consecutive weeks following t.
- For any future supervised experiment, join by `id`, `segment` and `date`. Only use training labels with `targetThrough <= historyThrough` for the relevant window. The latest eligible training row is listed as `latestCompleteLabelOrigin`. Keep future target fields out of the model inputs.
- Start with at least 12 weeks, use at least four more for validation, then reserve the final four for testing. Each validation forecast receives only the preceding prices. The annual candidate needs 52 prior weeks, plus validation and test weeks. Candidate selection uses validation MAPE. The displayed final errors compare the selected method and the last-price baseline on the same held-out weeks. Four test points give limited evidence.
- Live projections require 20 consecutive closed weeks ending on the last closed Sunday and a quote no more than seven days old. Historical projections cannot trigger live forecast alerts. Approximate uncertainty ranges have no measured coverage guarantee.

## Initial snapshot on 28 December 2026

The supplied archive yielded 28,017 weeks for 102 products, 391 gaps and 26,347 complete targets. The WFP export retained 49,705 rows across 42 markets and 26 products. The original 202 Kalimati records yielded 198 distinct daily quotes after resolving two revisions and two duplicate cabbage entries. Sixty-five product-week aggregates survived the time cutoff, all with unresolved legacy product matches. No series qualified for a live forecast.

A later local refresh added 65 identified Kalimati quotes dated Monday, 28 December. The refreshed daily export contains 263 rows across the legacy and identified series. The legacy rows are retained separately for audit. Those 65 new quotes belong to the open week and do not enter the week ending 27 December. The closed-week count remains 65.

The offline audit verified the inputs, calendar windows and transformations. It did not measure new model accuracy.
