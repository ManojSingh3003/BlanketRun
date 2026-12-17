# BlanketRun — AWS Free Tier ($0) Architecture & Cost Guardrails

> Verified against 2026 AWS Free Tier & Winter Hacks rules. Goal: **\$0 total spend**.

## 1. Free-Tier Allowance Breakdown

| Service | Usage in BlanketRun | Verified Free-Tier Limit | Cost Trap Avoided |
|---|---|---|---|
| **AWS Lambda** | Backend API router + Stream reconciler | **1M requests/mo + 400,000 GB-sec/mo** (Always Free, never expires) | Placed outside VPC (avoids ~\$32/mo NAT Gateway) |
| **Lambda Function URL** | Public HTTPS API endpoint with CORS | Included with Lambda requests (**\$0** extra) | Replaces API Gateway HTTP/REST fees |
| **Amazon DynamoDB** | Single-table store (`CollectionPoints`, `Bundles`, `ShelterRequests`, `Claims`, `Ledger`) | **25 GB + 25 RCUs + 25 WCUs** (Always Free, never expires) | Explicitly configured as **Provisioned `5 RCU / 5 WCU`** (well below 25/25 cap) |
| **AWS Amplify Hosting** | Static SPA CDN hosting (`apps/web/dist`) | Covered by **\$100–\$200 new-account credits** + Free Account Plan | Static Vite build avoids Next.js SSR compute charges |
| **Amazon Cognito** *(optional)* | Role auth (or lightweight signed session token) | **10,000 MAUs/mo** on Lite/Essentials tiers | Never enable Plus tier (no free tier) |
| **Leaflet + OpenStreetMap** | Interactive collection/shelter map | **\$0** open-source + public OSM tiles + Haversine math | Replaces Google Maps / Mapbox billing cards |

## 2. Single-Table DynamoDB Design (`BlanketRunTable`)

- **Primary Key**: `PK` (Partition Key), `SK` (Sort Key)
- **GSI1 (`GSI1PK`, `GSI1SK`)**: Query open shelter requests by status/urgency and claims by volunteer.
- **TTL Attribute (`expiresAt`)**: Automatically expires abandoned `CLAIMED` leases so unpicked stock returns cleanly.
- **DynamoDB Stream (`NEW_AND_OLD_IMAGES`)**: Captures shelter need changes (`OPEN` / `PARTIAL` / `CANCELLED`) to trigger mid-route reconciliation events.

### Core Entity Key Layout

| Entity | `PK` | `SK` | Key Concurrency / State Fields |
|---|---|---|---|
| Collection Point | `CP#<cpId>` | `META` | `name`, `lat`, `lng`, `address` |
| Stock Bundle | `CP#<cpId>` | `BUNDLE#<bundleId>` | `category`, `size`, `availableQty`, `reservedQty`, `version` |
| Shelter Request | `SHELTER#<shelterId>` | `REQ#<requestId>` | `needQty`, `allocatedQty`, `deliveredQty`, `needStatus`, `needVersion`, `lat`, `lng` |
| Volunteer Claim | `CLAIM#<claimId>` | `META` | `volunteerId`, `cpId`, `bundleId`, `shelterId`, `qty`, `status`, `expiresAt`, `version` |
| Idempotency Guard | `IDEMP#<key>` | `CLAIM` | `claimId`, `expiresAt` (`attribute_not_exists(PK)`) |
| Audit Ledger | `LEDGER#<date>` | `<isoTs>#<txId>` | `action`, `actorId`, `delta`, `reason`, `outcome` |

## 3. Atomic Guarantees ("The Hard Part")

1. **Double-Claim Prevention (`TransactWriteItems`)**:
   - ConditionCheck/Update on `BUNDLE#<bundleId>`: `availableQty >= :qty AND #v = :expectedVersion`
   - Put `IDEMP#<idempotencyKey>` with `attribute_not_exists(PK)`
   - Put `CLAIM#<claimId>` + Update `REQ#<requestId>` (`allocatedQty + :qty`, `needStatus`) + Put `LEDGER`
   - If two volunteers click concurrently, DynamoDB commits **1** and rejects the other with `TransactionCanceledException` (`ConditionalCheckFailed`) → API returns **`409 Conflict`** with fresh stock snapshot.
2. **Mid-Route Shelter Need Change**:
   - When a shelter lowers `needQty` below `allocatedQty` (or cancels), any `IN_TRANSIT` claim with surplus (`claim.qty > remainingNeed`) is flagged `SURPLUS_REROUTE_REQUIRED`.
   - The volunteer UI automatically surfaces the nearest `OPEN`/`PARTIAL` shelter needing that exact category/qty (ranked by Haversine distance) for a 1-tap atomic **Reallocate** transaction.

## 4. Fresh AWS Account Day-1 Checklist (Free Account Plan)

1. Sign up with **AWS Free Account Plan** (\$100 onboarding credits, auto-protection against surprise charges).
2. Open **AWS Budgets** → create a **Zero-Spend / \$1 Cost Budget** alert emailed to all 4 teammates.
3. Run `sam build && sam deploy --guided` inside `infra/` to provision `BlanketRunTable` + `BlanketRunApiFunction` + Function URL.
4. Connect GitHub repo in **AWS Amplify Hosting** (`amplify.yml` auto-deploys `apps/web`).
