# AgriSense Nepal — Zero-NPR / AWS Free Plan Market Pipeline

This directory contains **prepared, zero-cost-by-design** AWS Infrastructure-as-Code templates and the scheduled Lambda collector for AgriSense Market Intelligence.

> **Important:** No paid AWS resources have been created by this project. Every service in [`template.yaml`](./template.yaml) stays strictly inside the **AWS Always Free Tier** (plus a free `$1.00 USD` AWS Budgets email alert guardrail).

## Services Used (Zero-NPR / Always Free Tier)

| AWS Service | Always Free Limit | AgriSense Usage | Paid Features Avoided |
| :--- | :--- | :--- | :--- |
| **Amazon DynamoDB** | 25 GB storage, 25 RCU / 25 WCU Provisioned | `2 RCU / 2 WCU` Provisioned, append-only immutable table | No DAX, no global tables, no on-demand spike risk |
| **AWS Lambda** | 1M requests/mo, 3.2M GB-sec/mo | ~30–60 invocations/mo (`nodejs22.x`, `arm64`, 128 MB) | No provisioned concurrency, no VPC/NAT |
| **Amazon EventBridge Scheduler** | 14M invocations/mo | Daily `cron(0 2 * * ? *)` (07:45 AM NPT) | No custom event buses |
| **Amazon CloudWatch** | 5 GB logs ingested/archived, 10 alarms | 7-day log retention + 2 alarms (`Errors`, `WriteThrottleEvents`) | No detailed EC2 metrics, no log hoarding |
| **Amazon SNS (Email only)** | 1,000 email deliveries/mo | Failure & stale-data emails only | **No SMS** (SMS is paid!) |
| **AWS Budgets** | First 2 budgets free | `$1.00 USD` guardrail alerting at 1% spend (`$0.01`) | None |

> **Note on Amazon S3:** Standard S3 storage is a 12-month Free Tier benefit (not permanent Always Free), so DynamoDB (`25 GB` Always Free) is used as the primary immutable store.

## Immutable Database Schema

- **Table:** `agrisense-market-observations`
- **Partition Key (`pk`):** `COMMODITY#<normalized-name>#MARKET#<normalized-market>`
- **Sort Key (`sk`):** `OBS#<YYYY-MM-DD>#<sourceId>#<sha256-16>`
- **Write Guard:** Every `PutItem` uses:
  ```
  ConditionExpression: "attribute_not_exists(pk) AND attribute_not_exists(sk)"
  ```
  Identical quotes are safely skipped (idempotent). If an official source republishes a changed price for the same date, the hash differs so **both the original quote and the revision are preserved permanently**.

## Deployment Steps (Optional — Only When You Want Live Cloud Automation)

1. Install **AWS CLI v2** and **AWS SAM CLI**, then run `aws configure` using a single region (e.g., `ap-south-1` Mumbai or `us-east-1`).
2. Compile `lambda/market-collector.ts` to JavaScript (e.g., `npx esbuild aws/lambda/market-collector.ts --bundle --platform=node --target=node22 --format=esm --external:@aws-sdk/* --outfile=aws/lambda/dist/market-collector.mjs`, or adjust `Handler`/`CodeUri`).
3. Deploy with SAM:
   ```bash
   sam deploy --template-file aws/template.yaml --stack-name agrisense-market-free --capabilities CAPABILITY_IAM --parameter-overrides AlertEmail=your-email@example.com
   ```
4. **Confirm the SNS email subscription** in your inbox so you receive error, stale-data, and budget alerts.

## Zero-Cost Verification Checklist

- Check **AWS Billing -> Budgets** to confirm `agrisense-zero-npr-guardrail` is active.
- Check **CloudWatch -> Log groups -> `/aws/lambda/agrisense-market-collector`** shows **7 days** retention.
- Confirm **DynamoDB** table billing mode is **PROVISIONED (2 RCU / 2 WCU)**.
- Confirm **SNS** subscription protocol is **email** only (never SMS).

## Safe Teardown (Remove Everything)

```bash
sam delete --stack-name agrisense-market-free
```
