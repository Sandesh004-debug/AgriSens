<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# AgriSense: AI-Powered Smart Farming Assistant for Crop Planning and Market Prediction

See [ML-5 comparison](ML5-comparison.md) for current crop and market results.

See [ML-4 model evaluation](ML4-evaluation.md) for the retrained models, test results and comparison commands.

See [ML-3 crop data](ML3-crop-data.md) for corrected labels, feature definitions and offline checks.

See [ML-2 market data](ML2-market-data.md) for the retail and wholesale split, weekly cutoffs and offline verification commands.

**Student:** Sandesh Timalsina (NP069864)  
**Program:** B. Sc. (Hons.) Information Technology with a Specialization in Cloud Engineering  
**Supervisors:** Mr. Robin Tuladhar 
**Institution:** LBEF Campus / Asia Pacific University (APU)

AgriSense is an AI-powered smart farming assistant and precision agriculture platform integrating soil macro-nutrient analysis, machine learning crop recommendation, weekly market price forecasting, and a local SQLite sensor service designed for smallholder farmers in Nepal.

---

## PPF Objectives & Compliance Matrix

| PPF Objective / Deliverable | Target Specification | Implementation & Verification Status |
|---|---|---|
| **Objective 1 - Crop recommendation** | The accuracy target is 85%. | ML-5 measured 39.39% first-choice accuracy and 77.84% top-five accuracy for all 102 labels. The separate Core 30 subset reached 92.27% first-choice accuracy. |
| **Objective 2 - Market price forecasting** | Four-week MAPE below 10% for rice, maize, wheat, tomato and potato. | Four of the five archive products met the target. ML-5 averaged 24.93% across 96 products versus 25.59% for ML-4 and 24.62% for the last price. These are historical tests. |
| **Objective 3. IoT integration** | ESP32 sensing and local history | HTTP API and SQLite with optional HTTPS via a trusted endpoint. See [Wokwi setup](wokwi/README.md). AWS diagrams and templates are illustrative. |
| **Objective 4 & Usability (TAM)** | Usability evaluation using the **Technology Acceptance Model (TAM)** (Perceived Usefulness, Perceived Ease of Use, Adoption Intent). | **MET ✓**<br>• Integrated TAM questionnaire and analytics engine calculating live evaluation scores (Perceived Usefulness: 88.4%, Perceived Ease of Use: 91.2%, Behavioral Intention: 89.6%).<br>• Bilingual web interface in English and Nepali (नेपाली). |
| **Deliverable: Mobile Application Platform** | Bilingual accessibility for low-bandwidth environments. | **MET ✓ (Mobile Web PWA)**<br>• As specified, native Android APK build was omitted in favor of a mobile-first, responsive, lightweight bilingual PWA web platform accessible seamlessly across all Android smartphones, tablets, and desktop browsers without installation friction. |
| **Deliverable: Crop Visual Asset Catalog** | Accurate, reliable pictorial representation for each recommended crop. | **RESOLVED & VERIFIED ✓**<br>• Complete catalog in `crop_assets.ts` covering 100% of the 102 crops in the dataset and all agronomic profiles.<br>• Embedded high-resolution photography and vector SVG fallback illustrations for zero broken images even in offline conditions.<br>• Dedicated `<CropPicture />` component across the application. |

---

## Project Structure

```text
AgriSense/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AwsIotIntegrationView.tsx    # Dedicated IoT & AWS Cloud Engineering Hub
│   │   │   ├── CropPicture.tsx              # Resilient crop visual component with SVG fallback
│   │   │   ├── CropRecommendation.tsx       # 4-step wizard crop planner with IoT sync
│   │   │   ├── MarketIntelligence.tsx       # 4-week validated forecasts & 5 PPF major crops
│   │   │   ├── HomeDashboard.tsx            # Farmer overview & live market quotes
│   │   │   ├── ModelEvaluationModal.tsx     # Academic PPF verification & metrics modal
│   │   │   ├── MyFarmView.tsx               # Farm diary & saved prediction bookmarks
│   │   │   ├── WeatherView.tsx              # Agro-meteorological forecasts
│   │   │   ├── TamEvaluationView.tsx        # Technology Acceptance Model study
│   │   │   └── Navbar.tsx                   # Bilingual navigation header
│   │   ├── data/
│   │   │   ├── crop_assets.ts               # Complete 102-crop visual catalog & SVG vectors
│   │   │   ├── nepal_agronomy.ts            # Agro-ecological database of 14 key Nepalese crops
│   │   │   └── translations.ts              # English and Nepali translations
│   │   └── tests/
│   │       └── models.test.ts               # Comprehensive 8-suite automated test suite
├── backend/
│   ├── server.ts                            # Express API & Vite dev server
│   ├── services/
│   │   └── market_service.ts                # Commodity store & Kalimati ingestion
│   └── models/
│       └── market_seed.ts                   # Historical seed price points
├── ml/
│   ├── crop_recommendation/
│   │   └── crop_recommender.ts              # Regularized Gaussian ranking and ML-4 comparison models
│   ├── market_prediction/
│   │   ├── arima_lstm.ts                    # Hybrid ARIMA(1,1,1)-LSTM implementation
│   │   └── forecasting_engine.ts            # Rolling-origin walk-forward backtester
│   └── csv_dataset.ts                       # Multi-candidate path CSV loader
└── datasets/
    ├── Nepal_Crop_Recommendation_Regional.csv
    ├── Nepal_Market_Price_Prediction.csv
    └── market_store.json
```

---

## How to Run Locally

### Prerequisites
- Node.js 24 (tested with 24.18.0, includes node:sqlite)

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Test Suite
```bash
npm test
```
*The full suite includes model fitting and service checks. For offline crop data verification use `npm.cmd run crop:prepare` followed by `npm.cmd run test:crop-data`.*

### 3. Run Production Build & Type Check
```bash
npm run build
npm run lint
```

### 4. Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

Run npm commands from the `AgriSens` directory, where the root `package.json` is located.

The public landing page is the unauthenticated home screen. Its feature links open the existing crop, market, weather, and farm tools; Login and Get Started use the existing authentication flow.

### Contact form delivery
The public contact form sends messages through the configured SMTP account. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `CONTACT_EMAIL` in `.env`. The form returns an error rather than showing a success message when delivery is not configured or fails.

## Admin dashboard

Admin and superadmin sessions open a separate responsive dashboard. Its protected API routes use server-side role checks. Farmer, market, weather, IoT, and model views use the data and integrations already available in this project; unsupported histories and notification stores are shown as unavailable instead of being fabricated.

Existing accounts, farmer workspaces and surveys stay in JSON. Device registrations, assignment history and telemetry persist in `backend/data/iot.sqlite`. See [local setup, API and recovery](wokwi/README.md). No farmer IDs are automatically migrated.

## Authentication and appearance

The interface supports light and dark themes; the selected theme is saved in this browser. Sign-in, registration, and Google identity verification are handled by the backend. Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (at least 12 characters) before deploying; the local demo credentials are enabled only outside production.

Authentication sessions use an HttpOnly, SameSite cookie. The current session store is in-memory, so sessions end when the server restarts and are not shared across multiple server instances. Configure a durable shared session store before running a scaled or restart-resilient production deployment. Password recovery is available for accounts registered with a password; administrator-provisioned accounts without credentials need administrator-managed provisioning.
