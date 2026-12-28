# ML-4 model retraining and evaluation

28 December 2026. Local, offline evaluation on the ML-3 crop data and the ML-2 market snapshot. No model was selected for deployment based on these tests. The app continues to train its models on demand. The stored fits are for replay at their original cutoffs.

## Reproduce

Use Node 24 and the installed dependencies in the AgriSens application directory.

```powershell
npm.cmd run ml4:verify
npm.cmd run ml4
npm.cmd run lint
node --import tsx frontend/src/tests/models.test.ts
```

The first command rechecks existing results. The second repeats both data integrity suites, fitting and verification, replacing the named outputs under `ml/results/ML4`. Run `npm.cmd run ml4:crop` or `npm.cmd run ml4:market` to repeat just one experiment. Preserve this directory before running on a different snapshot. The verifier compares against reviewed dashboard values and will flag changes. Do not tune on these test sets.

## Crop recommendation

The first table uses the exact saved ML-3 split for each task. Accuracy measures agreement with the dataset label, not farm yield. Top-k means the label was among the first k choices. Macro F1 averages class F1 scores equally over labels represented in the test. All scores are percentages.

| Task and model | Training | Test | Top-1 | Top-3 | Top-5 | Macro F1 | Five-fold Top-1 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 102 labels, regional frequency | 8,174 | 2,026 | 2.96 | 8.39 | 13.13 | 0.48 | 2.94 |
| 102 labels, Random Forest | 8,174 | 2,026 | 37.22 | 62.19 | 73.64 | 36.45 | 37.46 |
| 102 labels, Gaussian Naive Bayes | 8,174 | 2,026 | 39.29 | 65.45 | 77.25 | 38.03 | 40.86 |
| 102 labels, equal-weight ensemble | 8,174 | 2,026 | 39.19 | 65.79 | 77.15 | 38.19 | 40.27 |
| 74 groups, Gaussian Naive Bayes | 8,174 | 2,026 | 51.09 | 75.72 | 86.77 | 50.86 | 50.79 |
| Core 30, Gaussian Naive Bayes | 3,050 | 750 | 92.27 | 99.73 | 100.00 | 93.06 | 91.89 |

The full ensemble got 794 first choices right. Gaussian Naive Bayes got 796. A two-row difference does not justify replacing a model. The prior 102-label result was also 39.19%. The former 75-group result is not directly comparable with the corrected 74 groups. Core 30 is a restricted subset. Only the full first-choice score is used here for the 85% project target.

The regional forests use 75 trees, maximum depth 16 and minimum leaf size 2. Gaussian statistics pool the training regions and apply region-specific priors. The fixed split uses a seeded shuffle starting at 94013. A second shuffle starting at 481516 distributes each region and class across five folds. Fold models are freshly fitted and evaluated once per excluded row. Test and training records cannot share an exact region and feature vector. The holdout has been used in past releases. Cross-validation reuses the source data and is an internal stability check.

The full model scored 385/1,171 in the Hills, 354/776 in the Terai and 55/79 in the Mountains. Only eight labels occur in the Mountains. Across the dataset 86 labels occur in one region only. There are no farm IDs, sampling dates or independent field labels. Collect those before making claims about new farms. Review the unresolved Clive label and rainfall period before field use.

## Market forecasting

The archive has 181,176 daily records, 28,017 weekly means and 493 uninterrupted segments. Of these, 245 have at least 20 weeks. Six of 102 products lack an eligible segment. The main comparison uses the app's latest eligible segment per product, falling back to the longest if the latest is too short. This gives 96 products, each weighted equally, with 384 held-out prices. Dates differ by product. The last Sunday label may cover a partial week.

| Model | Primary MAPE | All 245 segments | Matched 49 products with annual history |
|---|---:|---:|---:|
| Repeat last price | 24.62% | 18.39% | 27.41% |
| Validation-selected model | 25.59% | 19.79% | 28.53% |
| ARIMA–LSTM | 25.92% | 20.90% | 28.07% |
| Damped Holt | 26.29% | 19.74% | 28.96% |
| Repeat prior year | — | — | 32.14% |

Lower mean absolute percentage error (MAPE) is better. The final four weeks were excluded from validation. Each validation origin refits with preceding prices only. The selection criterion is validation MAPE, breaking ties by MAE, RMSE, then candidate order favouring the last price. The hybrid uses an ARIMA grid fit and a four-unit LSTM with eight differences, five epochs and seed 41. No gap filling, retail, live quotes or precomputed future labels enter fitting.

The selector beat the last price on 21 products, tied on 50 and lost on 25. Its MAPE across weeks 1–4 was 10.09%, 17.29%, 38.79% and 36.17%. The simple baseline deserves priority in a prospective test. Keep current model selection unchanged until a fresh period can confirm the difference. The broader 245-segment comparison includes the primary results and weights fragmented products more heavily.

| Archive product | Test weeks ending | Selected model | Test MAPE | Last price |
|---|---|---|---:|---:|
| Rice | 2020-08-23 to 2020-09-13 | Damped Holt | 2.71% | 1.47% |
| Maize | 2020-08-23 to 2020-09-13 | Damped Holt | 1.10% | 1.10% |
| Wheat | 2020-08-23 to 2020-09-13 | ARIMA–LSTM | 9.05% | 9.05% |
| Tomato Big (Nepali) | 2017-07-16 to 2017-08-06 | Damped Holt | 10.39% | 11.52% |
| Potato Red | 2021-04-25 to 2021-05-16 | ARIMA–LSTM | 12.98% | 13.20% |

Only 42 of 96 products fell below 10%, including three of these five examples. Each product contributes only four test prices. The archive does not establish the original market or price channel. No identified live Kalimati series qualified at the snapshot date. Verify prospective results separately after 20 consecutive closed weeks and a recent quote.

## Saved evidence

- `crop.json` contains scores, regional counts, fold metrics and source hashes. The full, grouped and core30 files include held-out fitted models, class metrics and compressed per-row predictions for both protocols.
- `market.json` reports aggregate metrics, errors by horizon and by unit. `market-comparison.csv` includes candidate scores by segment. `market-tests.json` contains forecasts, actuals and excluded segments. `market-hybrid.json.gz` contains fitted ARIMA and LSTM states for each eligible prefix.
- The verifier reconstructs weekly means from raw daily prices, checks cutoff independence by changing only test prices in a fixture, replays saved fits and recomputes accuracy from predictions. The dashboard uses a checked summary rather than loading training files in the browser.
