# Renaissance delivery report

Local edition on branch codex/renaissance. The production build, mock email path and a representative billing cycle were exercised locally. No public deployment, remote push, customer mail, live gateway or production migration took place.

## Implemented and verified

- Real local registration and login, hashed passwords, signed sessions, mandatory API authentication, account scoping, rejection of the old browser login shortcut and protection of the admin overview.
- One business profile, client and catalogue creation, atomic import validation, product and client archival, expense creation and dashboard updates. Real record search through Ctrl/Cmd + K and responsive navigation.
- Studio with editable drafts, undo/redo, catalogue selection, quantity changes, GST, server-generated proofs, mobile edit/preview switch, saved versions and locked issue. Tests include duplicate creation keys and document numbers, stale edits, cancellation and invalid payments.
- Minor-unit calculations for mixed tax rates, fixed and percentage discounts, inclusive tax, state split, fractional quantities, a three-decimal currency, zero values, large amounts and invalid precision.
- Link creation and revocation, pending reference, owner confirmation, partial and full payment, duplicate rejection, overpayment refusal, refund, PDF receipt download and cash reporting. The customer workflow was exercised in a separate browser context.
- API checks for quotation approval and single conversion, a full credit, a recurring draft generated once per due date, month-end handling, mock reminder delivery, duplicate send refusal and operator backup restoration into a new directory.
- Six PDF families with embedded DejaVu fonts, selectable text, item wrapping, repeated headings, page numbering and QR rendering. The browser proof rasterises the actual server PDF. Downloaded text remains selectable.
- Editorial light and dark themes, local Newsreader and IBM Plex Sans, responsive financial rows, production build, local frontend/API proxy, Cloudflare packaging dry run.

## Implemented with limited verification

- Proforma and delivery challan variants, full client statement printing, CSV round trips, report printing, restored draft history, optional business branding, non-INR displays, drag sorting, configurable footer and signature. Delivery challans are basic document variants and need review before transport use.
- Pending rejection, date-based expiry, permissioned link-holder quotation approval, send status history and manual reminder scheduling. A failed message can be reviewed and re-composed with a fresh key. There is no autonomous retry or confirmed inbox-delivery signal.
- PNG-only expense receipt, logo and signature input. Invalid images were rejected in tests. Valid upload combinations, unusually large images, different scripts and long multilingual invoices need more coverage. The embedded fonts do not cover all Indian languages. A rendered UPI QR was inspected visually, without scanning or sending funds.
- Date-filtered reporting, current aging, comparison by April financial year, client and product rankings. Only representative figures were independently asserted. The dashboard uses separate currencies. Product totals exclude document round-off.
- Keyboard support, native dialogs, reduced-motion styles, interactive perspective, editing recovery within a tab and public sample controls. No full screen-reader, assistive-device, contrast, Safari or physical phone certification.
- Local sentence parsing, matching-item duplicate warnings and expense category suggestions are deterministic rules. Review every result. There is no AI inference service.

## Requires external setup

Google sign-in requires matching Firebase web and Admin settings. Firestore mirroring requires a service account and restrictive access rules. Both remain unverified. SMTP requires a verified sender and fresh server-only credentials. Any hosted version needs an HTTPS API, durable storage, a new signing key, private backups and a production origin allowlist. The Cloudflare dry run tested packaging only.

## Deferred and release blockers

- Revoke previously exposed credentials. Inspect any other environment using the old key. This installation ignores the old JWT secret. The mock mail default is intentional.
- Establish ownership of unassigned historical records. Plan a reviewed migration for previous browser and Firestore data. Local JSON is suitable for this internship build. Multi-instance commercial use needs a transactional database, constraints, indexed queries, object storage and tested recovery. Full workspace responses and synchronous writes limit scale.
- Payment adapters, signed checkout verification, webhook event storage, bank reconciliation and real merchant onboarding are outstanding. The server boundary is disabled. Supplying keys alone cannot turn it on.
- No statutory certification, GST filing, IRN, tax-rate lookup, UTGST handling, partial credits or paid-invoice adjustment workflow. GST summaries are internal reports. A qualified review of local rules and exceptions is needed before real billing.
- No unattended scheduler, provider delivery callbacks, AI model, OCR, comprehensive localisation, account recovery, local email verification, central session revocation, independently verified customer identity or tamper-evident audit log. Sign-out clears this tab. A stolen local token remains valid until expiry or signing-key rotation.
- Review the policy text, data retention, consent, abuse prevention, support contact, backup encryption and hosted security headers. Perform independent security review, accessibility and load testing. Restrict access to email sending before any public signup launch.

## Evidence

| Check | Actual result |
| --- | --- |
| Baseline local utility audit and legacy extraction | 41/41, extraction passed |
| Original Playwright baseline | 20/20 before replacement. The original test subsequently timed out at the old metrics selector after trying a browser-only identity. The updated entry point rejects that identity and exercises real signup. |
| Current legacy checks | 41/41, seven previous PDF fixtures passed extraction |
| Node test runner | 8/8 top-level tests. Two suites contain multiple assertions and six generate the PDF matrix |
| PDF matrix | 6 families × 1, 10, 50, 100 lines. 24 files, 114 A4 pages. pypdf checked page size, item count, item headings, rupee text and total labels. Poppler rendered representative first, continuation and last pages. |
| Production Chromium | Signup through receipt, expense and CSV export passed. Verified ₹59,000 billed, ₹12,000 collected, ₹47,000 open, ₹11,500 net cash after ₹500 expense |
| Responsive checks | 16 signed-in views × 2 themes × widths 360, 390, 768, 1024, 1440, 1920. No document-level horizontal overflow. Separate landing checks at all six widths. Screenshot review sampled desktop and phone views. |
| Dependency audit | Initial backend 15 and frontend 12 advisories. Both reported zero after lockfile updates and a backend rimraf override. This is a registry snapshot, not a security guarantee. Recheck the override against real Firebase operations. |
| Wrangler | Initial stale redirect failed. Explicit wrangler.jsonc fixed it. npm run check:cloudflare --prefix frontend completed with 26 assets and no public deployment. |

### Performance observations

Measured once per build on this workstation using Vite output. The initial and final dependency versions and cache states differ. These numbers do not measure interaction latency or guarantee a speedup.

| Metric | Original | Final |
| --- | ---: | ---: |
| Main JS, gzip | 79.43 KB | 71.39 KB |
| Firebase chunk, gzip | 205.16 KB | 31.93 KB |
| Vite reported build time | 14.16 s | 5.98 s |

The final PDF viewer module is 147.32 KB gzipped plus a 1,271.92 KB worker before compression, requested separately from the initial route. The old client-side generator and new viewer perform different jobs. No Lighthouse, concurrency benchmark or actual customer latency was measured.

### Screenshots

The [local baseline](before.png) is excluded from Git because it shows the previous preset account. The following images are from disposable test records.

[Public home](home.png) · [Studio](studio.png) · [Studio on phone](studio-phone.png) · [Customer portal](portal.png) · [PDF contact sheet](proofs.png) · [Overview](light1440dashboard.png) · [Dark overview](dark1440dashboard.png) · [Phone invoice list](dark390invoices.png)

### Code and checkpoints

| Area | Main files |
| --- | --- |
| Accounting | frontend/src/finance.mjs, backend/documents.js, backend/schedules.js |
| API and storage | backend/server.js, routes.js, database.js, backup.js, middleware and services |
| UI | frontend/src/App.jsx, Welcome.jsx, Studio.jsx, Preview.jsx, Records.jsx, Sales.jsx, Portal.jsx, Reports.jsx, ui.jsx, api.js, style.css |
| Configuration | Both environment examples and npm lockfiles, frontend/vite.config.js, wrangler.jsonc, static/_headers |
| Verification | backend/core.test.js, pdf.test.js, test-host.js, frontend/browser_check.py, test_e2e_playwright.py, renaissance_test.py, verify_documents.py |

Use `git diff --name-status 6cea27c HEAD` for every path. The clean base is 6cea27c. The planning checkpoint is a01c902, the transaction checkpoint is 4a76662, the integrated UI checkpoint is 065c726 and the hardening checkpoint is 18b223a. Superseded UI modules and old browser email and Firebase helpers are recoverable from 065c726. See the [walkthrough](../README.md) for the demonstration and [engineering guide](ENGINEERING.md) for diagrams, API and deployment details.
