# Engineering guide

## Problem and objectives

A small studio can send a bill and receive a transfer on different days. Treating a sent invoice or a customer-entered reference as cash gives a misleading balance. The design keeps the issued document, the evidence and the payment decision separate. A second goal is reproducibility. The seller, rates and tax details visible on an existing bill must survive later catalogue edits.

## System

```mermaid
flowchart LR
  Owner[React workspace] -->|Bearer token| API[Express API]
  Customer[Customer portal] -->|Private link| API
  Owner --> Calc[Shared integer calculator]
  API --> Calc
  API -->|Lock, validate, replace| JSON[(Local JSON snapshot)]
  JSON -. optional mirror .-> FS[(Firestore)]
  API --> PDF[jsPDF and embedded fonts]
  PDF --> Preview[PDF.js proof or download]
  PDF --> Mail[Mock or Nodemailer SMTP]
  API --> Gate[Disabled gateway adapter]
```

The Vite app uses React Router. Authenticated screens load on demand. The browser asks the API for a workspace snapshot, replaces its copy after writes and refreshes on request. There is no offline financial fallback. Search uses the current account snapshot. A network failure leaves a visible error. Unsaved Studio edits can recover from session storage in the same tab. Signed-out users cannot enter through the old localStorage profile. Explicit logout clears recovery copies.

## Logical schema

```mermaid
erDiagram
  ACCOUNT ||--o| WORKSPACE : owns
  WORKSPACE ||--o| PROFILE : configures
  WORKSPACE ||--o{ CLIENT : maintains
  WORKSPACE ||--o{ PRODUCT : prices
  WORKSPACE ||--o{ EXPENSE : records
  WORKSPACE ||--o{ EVENT : logs
  CLIENT ||--o{ DOCUMENT : receives
  DOCUMENT ||--|{ ITEM : snapshots
  PRODUCT o|--o{ ITEM : supplies
  DOCUMENT ||--o{ PAYMENT : reconciles
  DOCUMENT ||--o{ REVISION : retains
  DOCUMENT ||--o{ DELIVERY : tracks
  DOCUMENT ||--o| LINK : shares
  DOCUMENT ||--o{ SCHEDULE : seeds
```

| Record | Keys and meaning |
| --- | --- |
| Account | Local UUID, email, bcrypt hash and creation date, or a Firebase UID with a distinct namespace |
| Workspace | Indexed by authenticated UID, with one profile, version, event log and business collections |
| Document | Per-workspace number, kind, client ID, dates, business and item snapshots, computed totals, status and version |
| Payment | Server UUID, unique active reference per business, date, method, minor-unit amount, review status and balance at review |
| Delivery | Request UUID, kind, queue timestamp and transport outcome |
| Expense | UUID, category, date, amount including any recorded tax, vendor, mode and optional validated PNG |
| Schedule | Source ID, frequency, next occurrence, pause flag, original day and last generated ID |

The authoritative database is backend/data/workspace-v3.json or DATA_DIR/workspace-v3.json. Each mutation acquires a directory lock, reloads the latest data, runs a synchronous transition, flushes a unique file and renames it in the same directory. Failed validation cannot persist a partial conversion or payment. Lock contention can fail a request. This design is for a single host. It re-reads the whole store, copies images into snapshots and has no secondary indexes for search. The optional versioned Firestore mirror is best effort. A mirror failure is logged without a payload. There is no automatic retry or merge. Keep the mirror private and monitor document size.

If v3 is absent, local account records are read from auth_users.json. The first successful write materialises the new snapshot. Explicitly owned clients are copied, and explicitly owned legacy invoices remain in a read-only legacy collection in the export. No owner is inferred from email, the old global profile, a default ID or browser state. This checkout had two unowned clients and two unowned invoices. Original files remain intact. Reconcile their ownership manually before a reviewed import. Browser-only and old Firestore-only records are not automatically migrated. Do not run old and new writers against the same store. Retain both the original files and a current operator snapshot.

## Authentication and privacy

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Express
  participant S as Store
  B->>A: Sign up or sign in
  A->>S: Create hash or load account
  A-->>B: Local JWT valid for eight hours
  B->>A: Request with bearer token
  A->>A: Verify local issuer and algorithm or Firebase ID token
  A->>S: Select only verified UID
  S-->>B: Scoped workspace
```

Admin access requires a verified claim. An email string alone is insufficient. Local registrations never receive admin privileges. The old destructive account reset route is absent. Helmet, an exact origin list, body limits, schema validation, prototype-key rejection and API, email and login rate limits run server-side. HTML is rendered through React text escaping. Email content is plain text. PNG uploads are bounded and decoded on the server. JSON APIs send no-store. User-visible failures avoid server stack traces.

Shared links are 32 random bytes encoded as hex. A replacement invalidates the old URL. Links expire after 30 days. Anyone holding a link can see its document, including the billing contact and payment information. Approval means the link holder clicked approve, not a verified legal signature. Keep tokens out of logs and analytics. Revocation cannot retract a downloaded file. The server removes histories, delivery jobs, catalogue IDs, client IDs and payment references from portal responses.

## Financial engine

[finance.mjs](../frontend/src/finance.mjs) is imported directly by both runtimes. A decimal string becomes an integer before multiplication. Quantities support four decimal places, rates use currency precision, and percentages use hundredths of a percent. INR uses paise, JPY uses whole units and KWD uses thousandths. Negative rates, nonpositive quantities, excessive discounts and unsupported precision are rejected. Inputs have a bounded range.

1. Multiply quantity by unit price and round half up to the nearest minor unit.
2. Subtract the line discount. Allocate the invoice discount by differences between rounded cumulative shares. This guarantees the line discounts add back to the invoice discount.
3. For tax-exclusive pricing, multiply the net value by rate divided by 100. For inclusive pricing, extract tax using rate divided by 100 plus rate, with the entire sum in the denominator. See [CBIC CGST Rules, rule 35](https://cbic-gst.gov.in/pdf/23042019-CGST-Rules-2017-Part-A-Rules.pdf#page=28).
4. For the ordinary domestic case, compare supplier state with selected place of supply. Equal codes use CGST and SGST, with an odd paise assigned to SGST by application convention. Different codes use IGST. See [CBIC guidance on inter-state and intra-state supply](https://cbic-gst.gov.in/aces/Documents/faq-on-gst.pdf#page=51). Tax treatment and rate require user review. The app does not determine statutory place of supply, UTGST, cess, reverse charge, SEZ or export exceptions. GSTIN validation checks shape and supplier state for registered profiles, not registration or checksum.
5. Add exempt and non-GST amounts, post the selected round-off and derive outstanding from total less net verified payments and credits. Shipping is an item with its own rate. The server discards submitted totals.

Monthly sales include active invoices less credits by document date, including tax. Cash uses verified payment dates less refunds and expenses. Current receivables use all dates in the selected currency. Product performance uses line totals before document round-off. The April financial year convention is used for numbering and comparisons. No exchange-rate conversion is applied.

## Document lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Draft: Save revision
  Draft --> Issued: Confirm
  Issued --> Sent: SMTP accepts document
  Issued --> Partial: Verified part
  Sent --> Partial: Verified part
  Issued --> Paid: Verified full amount
  Sent --> Paid: Verified full amount
  Partial --> Paid: Balance cleared
  Paid --> Partial: Part refund
  Paid --> Issued: Full refund
  Partial --> Issued: Full refund
  Issued --> Credited: Full unpaid correction
  Sent --> Credited: Full unpaid correction
  Draft --> Cancelled
  Issued --> Cancelled: No payments
  Sent --> Cancelled: No payments
```

Overdue is derived from a positive balance and a due date before today in India. It never destroys the underlying collection status. Draft writes carry a revision number and retain ten previous snapshots. Manual custom numbers are reserved per account. Issued content is locked. Full credits are separate documents. A customer approves a valid quotation by private link. The owner converts it once inside a locked write. The resulting draft still needs review. Recurring schedules advance only on an explicit due-date action and generate drafts.

```mermaid
flowchart LR
  Link[Customer reference] --> Pending[Pending]
  Pending -->|Owner checks bank| Verified
  Pending -->|Owner rejects| Rejected
  Manual[Owner records payment] --> Verified
  Verified --> Receipt
  Verified --> Ledger
  Refund[Owner records refund] --> Ledger
  Ledger --> Balance[Recomputed outstanding]
```

A reference never proves payment. The owner should verify against an independent statement. Reusing a non-rejected reference or reviewing a payment twice is blocked. Refunds are recorded movements only. A receipt reflects the remaining balance at that transaction.

## API inventory

All paths below have prefix /api except the health check. Requests and responses use JSON except PDF downloads. Protected routes require Authorization bearer credentials. A successful record write normally returns the updated workspace. GET /workspace adds account and integration metadata. Typical failures include 401 for authentication, 403 for denied access, 404 for unavailable records, 422 for invalid input or transitions and 429 for throttling.

| Method and route | Purpose |
| --- | --- |
| GET / on API host | Health |
| POST /auth/signup or /auth/login | fullName on signup, email and password, returns token |
| GET /workspace, /profile, /invoices | Account data |
| PUT /profile | Business and document preferences |
| GET or POST /clients, /products, /expenses, /recurring | List or create records |
| PUT /{collection}/{id} | Edit records or set archived on clients and products |
| POST /clients/import or /products/import | Atomic array of at most 500 rows |
| POST /recurring/{id}/generate | Generate due draft with occurrence date |
| POST /preview | Render validated draft without saving |
| POST /invoices or PUT /invoices/{id} | Create or revise. Use issue true for finalisation, requestKey UUID for create retries, version on edits |
| GET /invoices/{id}/pdf | Document or receipt with receipt query parameter |
| POST /invoices/{id}/{action} | share, revoke, cancel, convert, credit with reason, reminder with date |
| POST /invoices/{id}/{paymentAction} | record-payment or refund with method, amount, reference and date. verify or reject with payment id |
| POST /invoices/{id}/send | Document, Receipt or Reminder kind, message, request key UUID and optional receipt ID |
| GET /public/invoices/{token} and /pdf suffix | Redacted customer view and downloads |
| POST /public/invoices/{token}/approve or /confirm-payment | Quotation approval or pending reference |
| GET /admin/overview | Privileged health response |

For complete field constraints and executable request examples see [documents.js](../backend/documents.js) and [core.test.js](../backend/core.test.js).

## Hosting and integrations

Build the frontend with VITE_API_URL set to the production HTTPS API including /api. With a relative path the host must reverse proxy /api before the SPA fallback. A static build alone cannot run Express. Wrangler serves dist using the SPA fallback. For Pages use dist as the static output. Confirm deep links, security headers, no-store on portal responses and absence of token logging on the actual host. Avoid analytics on private URLs.

Run Express separately behind HTTPS. Include frontend/src/finance.mjs at its existing relative path in the backend deployment. Set HOST for hosted mode, a long fresh random SESSION_SIGNING_KEY, exact FRONTEND_URL and persistent DATA_DIR outside any web root. Check proxy IP handling before relying on rate limits. Use a private service account path and matching frontend Firebase project for Google login. Require server-only access to workspaceSnapshots before enabling FIRESTORE_MIRROR. The server's mock mail transport creates a Nodemailer JSON message only. SMTP mode requires a verified sender and provider secrets. Accepted by SMTP does not mean delivered. Retrying with the same request UUID is blocked. Investigate unknown queued outcomes before a manual retry.

[Gateway boundary](../backend/services/gateway.js) refuses operation without a registered sandbox adapter. [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) maps to server orders and server verification. [Cashfree](https://www.cashfree.com/devstudio/preview/pg/web/card) instead passes an order payment session into checkout. Razorpay would be the first sandbox candidate because the order and signature flow matches the adapter split. No provider was called. Before offering checkout, implement that adapter, verify signed results and raw webhooks, persist unique event IDs, reconcile captured amount and currency with open orders and test duplicate and delayed events. Never treat a browser success callback as settlement.
