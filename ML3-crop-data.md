# ML-3 crop recommendation data

The original `datasets/Nepal_Crop_Recommendation_Regional.csv` remains the source of record. The recommender and offline preparation use the same reader in `ml/crop_recommendation/crop_dataset.ts`. The exports are reproducible snapshots. Editing an export has no effect on recommendations.

## Offline checks

Run from the AgriSens application folder with the existing Node installation.

```powershell
npm.cmd run crop:prepare
npm.cmd run test:crop-data
npm.cmd run lint
```

Preparation replaces only the named files in `datasets/crop-processed/`. These checks do not invoke model fitting. The normal recommendation endpoint and full test suite can fit models in memory.

| Output | Contents |
| --- | --- |
| `manifest.json` | Source hash, schema, bounds, observed ranges, region counts, duplicate log and known limitations |
| `crop-features.ndjson` | Seven numeric inputs and region, keyed by the physical CSV row |
| `crop-labels.ndjson` | Original label, standardized label and reporting group for the same row |
| `label-dictionary.json` | All 102 mappings, regional counts, Core 30 membership and unresolved terms |
| `holdouts.json` | Separate train and test row numbers for each evaluation task |

## Interpretation

All 10,200 rows in the supplied snapshot are distinct. Each original label has 100 rows. The file gives no sampling dates, field identifiers, acquisition method or independent evidence of field coverage. The 86 labels seen in only one region make region especially informative. A split within the same region and crop cannot demonstrate accuracy on new farms.

| Region | Rows | Labels observed |
| --- | ---: | ---: |
| Hills | 5,890 | 68 |
| Terai | 3,905 | 44 |
| Mountains | 405 | 8 |

The 102 distinct labels remain separate for the full ranking. Eleven spellings or abbreviations changed in addition to spacing normalization. The 74 reporting groups separate broccoli from cauliflower, combine cowpea spelling variants and place red cabbage with cabbage. The existing Core 30 subset retains its source rows. The name Clive remains unresolved for both Dry and Green. Treat those results as requiring human review.

The full and grouped splits each have 8,174 training rows and 2,026 holdout rows. Core 30 has 3,050 and 750 respectively. The same deterministic shuffle is used within each region and target class for offline preparation and evaluation. These are three different prediction tasks. The previous benchmark scores predate this correction.

## Feature rules

`frontend/src/data/crop_contract.ts` defines the order and accepted ranges for both the form and API. The seven numeric values are nitrogen, phosphorus, potassium, air temperature, relative humidity, pH and rainfall, in that order. Region determines which classes have support and contributes to their prior weights. The model never uses row numbers, labels, target groups or split memberships as predictors.

- NPK values retain the source scale. No unit conversion is justified by the CSV. Avoid treating these numbers as fertilizer doses.
- The form uses degrees Celsius, relative humidity in percent and a manually supplied rainfall scenario in mm. The CSV does not establish the rainfall period. Neither annual district rainfall nor seven-day forecasts are converted to model inputs. Zero is a valid input. Missing rain stays missing until supplied.
- District values are estimates. Current temperature and humidity are proxies when selected. The form shows the actual inputs before submission. Values inside the application's bounds but outside the chosen region and mode's observed ranges produce warnings.
- Season and soil texture can inform profile guidance. Irrigation, planting month, district name and altitude are contextual. They do not directly affect the numeric ranking.
- Missing, nonnumeric and out-of-bounds values fail validation. Repeated feature vectors within a region with the same label are recorded once in the derived view. Conflicting labels halt preparation for review. The original CSV remains untouched.
