# AgriSense ML-5 comparison

28 December 2026 · Local evaluation · [Two-page report](ml/results/ML5/AgriSense_ML5_Comparison.pdf)

The crop recommender and four-week price forecast now use ML-5 in the application source. ML-4 remains the saved baseline. The same records and dates let us compare versions directly. They do not provide a new independent field test.

## Crop recommendation

The full model ranks 102 crop labels. It fits Gaussian Naive Bayes across regions and uses the label frequencies in each region as prior probabilities. For each feature, it pulls uncertain variance estimates towards the median across labels. This replaces the earlier blend of Gaussian and Random Forest predictions. The separate Core 30 and 74-group experiments cover different tasks and remain unchanged.

Five internal splits of the 8,174 training rows gave the lowest average log loss at a regularisation strength of 0.75 (1.74618 versus 1.76883 without regularisation). The fixed test set contains 2,026 rows. The five-fold check reuses ML-4 assignments across all 10,200 rows with the chosen strength held fixed. Some rows participated in development, so treat this second check as descriptive.

| Metric | ML-4 | ML-5 |
| --- | ---: | ---: |
| First choice | 39.19% | 39.39% |
| Top three | 65.79% | 65.99% |
| Top five | 77.15% | 77.84% |
| Macro F1 | 38.19% | 38.21% |
| Five-fold first choice | 40.27% | 40.80% |
| Five-fold top five | 78.00% | 78.88% |

ML-5 corrected 89 first choices and lost 85, for a net gain of four. First-choice accuracy rose in the Hills and Mountains but fell in the Terai from 45.62% to 44.97%. The full model remains below the 85% target. The labels measure agreement with recorded crops. There are no farm IDs or sampling dates to test performance on unseen farms or future seasons, and these scores cannot establish yield benefits.

## Four-week market forecasts

The primary test uses the same 96 historical products and 384 prices as ML-4. Each series reserves its final four weeks for scoring. Forecast dates differ by product. Rolling validation compares repeating the last price with moving gradually towards a weighted median of up to 26 past weeks. Lower prices receive more weight, with a limit to reduce the influence of outliers. On 1,496 development prices ending by 20 April 2014, a 12-week half-life gave 12.84% mean absolute percentage error (MAPE) versus 13.04% for repeating the last price.

ML-5 requires at least three validation windows and more than a 15% relative reduction in error for a more complex candidate to replace the better simple forecast. This threshold is a design choice. The selection process excludes the final four test prices.

| Four-week MAPE, lower is better | ML-4 | ML-5 |
| --- | ---: | ---: |
| Primary 96 products | 25.59% | 24.93% |
| Rice | 2.71% | 1.47% |
| Maize | 1.10% | 1.10% |
| Wheat | 9.05% | 9.05% |
| Tomato Big (Nepali) | 10.39% | 9.95% |
| Potato Red | 12.98% | 13.20% |
| All 245 historical segments | 19.79% | 19.01% |

Error fell for 33 products, rose for 23 and stayed the same for 40. The number below 10% rose from 42 to 43. Repeating the last price still scored better overall at 24.62% on the primary test and 18.39% across all segments. Keep that comparison in future evaluations. The 2013–2021 archive has an unverified market and price channel. Retail data stays separate. No live series qualified for this evaluation.

## Reproduce locally

Run these commands from the folder containing package.json with the project's installed dependencies.

```powershell
npm.cmd run test:crop-data
npm.cmd run test:market-data
npm.cmd run ml4:verify
npm.cmd run ml5:verify
node --import tsx frontend/src/tests/models.test.ts
npm.cmd run lint
```

To refit and repeat the comparison, run `npm.cmd run ml5`. This checks the saved ML-4 results first, then regenerates ML-5 development scores, crop fits, predictions and market comparisons before verifying them. It leaves the original datasets, ML-4 results and PDF untouched. The app's benchmark summary is a snapshot, and verification checks its values against the results.

See [development scores](ml/results/ML5/development.json), [crop scores](ml/results/ML5/crop.json), [scores by crop](ml/results/ML5/crop-comparison.csv), [forecast scores](ml/results/ML5/market.json) and [scores by product](ml/results/ML5/market-comparison.csv). Keep the saved ML-4 predictions available for paired comparison.
