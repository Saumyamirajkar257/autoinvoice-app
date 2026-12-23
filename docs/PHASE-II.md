# AutoInvoice · Renaissance Phase II

[Local workspace](http://localhost:3000) · [API health](http://localhost:5000) · [Installation and backup](../README.md) · [SMTP and scheduler](AUTOMATION.md) · [Architecture and API](ENGINEERING.md)

## What changed

A new account can leave Business Profile immediately. The setup rail shows the remaining steps without taking over navigation. Invoice Studio keeps local edits in the current tab when the owner adds a missing business name, customer or item. The first issue still requires a business name. Existing sign-ins open Dashboard.

The highest-priority changes are durable SMTP jobs, unattended recurrence, proportional credits and using one PDF engine for proofs and downloads. The main workspace is suitable for local evaluation. Live mail, production operations and regulatory review remain release work. No live customer email, public deployment, database replacement or payment gateway was performed.

## Feature inventory and evidence

| Area | Assessment | Evidence and limits |
| --- | --- | --- |
| Access and navigation | Implemented and verified | Sign-up, sign-in, skip, desktop and mobile navigation, command palette, notifications, quick create, theme, sidebar collapse and session recovery |
| Dashboard and records | Implemented and verified | Real account totals, fiscal and date filters, series toggles, monthly readings, current receivables, collections ratio, aging, overdue links, recent activity and setup progress. No activity produces a zero balance |
| Invoice Studio | Implemented and verified | Client and catalogue creation, draft recovery, revision checks, undo and redo, duplicate, movement controls, discounts, shipping, inclusive and exclusive tax, finalization, receipt and PDF preview |
| Document management | Implemented and verified | Search, status, dates, sorting, selected CSV export, pagination, quick preview, client link, version history and transaction timeline. Pagination happens in the browser |
| Quotations | Implemented and verified | Expiry, approval and decline by private link, one conversion to a linked invoice draft and explicit issue. The link holder makes the decision |
| Credits and payments | Implemented and verified | Partial and full line credits with cumulative tax allocation, limited to open balance. Nonzero round-off requires a full credit. Verified payments, partial and final receipts, pending evidence, rejection, refunds, methods and references. Funds move outside AutoInvoice |
| Client, catalogue and expense workflows | Implemented and verified | Address and tax fields, archives, CSV import and export, linked document history, per-currency balances, statement print and email, categories and protected PNG receipts. Client details remain in a wide dialog |
| Ledger and reports | Implemented and verified | Transaction-date cash movements, sales, expenses, tax, client and item breakdowns, aging, CSV and print. This is a cash ledger. There is no general double-entry accounting system |
| PDF and branding | Implemented and verified | Editorial, Corporate, Swiss Minimal, Modern Ledger, Classic Business, Executive, Precision and Atelier A4 layouts, embedded type, running headers and page numbers, perspective view, zoom, sample during setup, preset reload and removal. See the samples and print checks below |
| Email and recurrence | Implemented and verified | Nodemailer over isolated SMTP, PDF attachments, scheduled reminders, automatic weekly issue and stop, acknowledgment, statement, retry, restart and competing worker checks. The test transport cannot forward |
| Additional variants | Implemented but not fully verified | Quarterly and yearly dates share the month advancement code. All combinations of branding, currencies, scripts, historical data and tax treatments were not exhaustively tested. Manual retry was tested in the worker, without a browser-induced live provider error |
| Accessibility and performance | Implemented but not fully verified | Keyboard navigation, semantic controls and reduced-motion rules. Tested in Chromium. Screen-reader, physical device, Safari, Firefox, accessibility certification and load testing remain open |
| External services | Requires external credentials | New verified SMTP sender and provider credential. Optional Google sign-in and Firestore mirror require private Firebase configuration. No live provider or cloud integration was exercised |
| Assistance | Implemented and verified | Local sentence parsing, category suggestions, duplicate warnings, editable email and reminder text. No customer data is passed to an external model |
| Later work | Deferred | Delivery and bounce events, external AI, financial year settings beyond April, arbitrary recurrence intervals, relational migration, separate full-page client profiles, enterprise monitoring, certified tax integration and external review. Payment gateways are excluded by design |

## Design comparison

Both captures use isolated sample businesses. The populated dashboard after refinement uses a longer transaction history to exercise the chart. No demo records were inserted into a normal account.

| View | Before | After |
| --- | --- | --- |
| Dashboard | [Phase I](phase-ii/before-dashboard.png) | [Populated](phase-ii/light1440dashboard.png) · [Empty](phase-ii/empty-dashboard.png) · [Dark](phase-ii/dark1440dashboard.png) |
| Invoice Studio | [Phase I](phase-ii/before-studio.png) | [Desktop proof](phase-ii/studio.png) · [Mobile proof](phase-ii/studio-phone.png) |
| Template Studio | [Phase I](phase-ii/before-templates.png) | [Gallery and live proof](phase-ii/light1440templates.png) |

![Monthly performance with synthetic records](phase-ii/light1440dashboard.png)

[Authentication](phase-ii/authentication.png) · [Clients](phase-ii/client-profile.png) · [Business profile](phase-ii/light1440profile.png) · [Invoices](phase-ii/light1440invoices.png) · [Phone](phase-ii/light390invoices.png) · [Quotes](phase-ii/light1440quotations.png) · [Credits](phase-ii/light1440credits.png) · [Catalogue](phase-ii/light1440products.png) · [Payments](phase-ii/light1440payments.png) · [Expenses](phase-ii/light1440expenses.png) · [Ledger](phase-ii/light1440ledger.png) · [Reports](phase-ii/light1440reports.png) · [Recurring](phase-ii/light1440recurring.png) · [Email](phase-ii/light1440settings.png)

[Light desktop sheet](phase-ii/light1440.png) · [Dark desktop sheet](phase-ii/dark1440.png) · [Light mobile sheet](phase-ii/light390.png) · [Dark mobile sheet](phase-ii/dark390.png)

## Engineering and data

React, Vite, Express, jsPDF and the account-scoped JSON store are retained. No destructive migration ran. Existing schema 3 workspaces gain optional preferences, jobs, schedule settings, style presets, credit line indexes and payment notes on subsequent writes. Historical snapshot fields retain their original values. Existing manual schedules stay manual. New documents snapshot selected fields without copying the business preset library. Old unowned rows still require ownership reconciliation. Original store files are excluded from this change.

Calculations share integer minor-unit and BigInt logic. A credit allocates tax by subtracting the previously rounded cumulative share from the new one. The intrastate split also uses cumulative tax. Tested returns reconcile to the source invoice. The portal receives a reduced document and respects hidden contact, signature and bank options. Payment verification remains an explicit decision.

The scheduler starts with the API and requires a continuously running backend, private persistent storage and a correct system clock. No browser is required. Financial changes and job creation share a locked transaction. Jobs include a claim, event key, attempt history, timestamps and a stable Message-ID. Revalidation suppresses stale reminders. Backoff, rejection, retry and interrupted handoff behavior are documented in the [operator guide](AUTOMATION.md). Only an SMTP acceptance or controlled capture is reported. Delivery confirmation needs provider events.

### Safety and release decisions

* Rotate the old provider credential and any reused signing secret exposed earlier. No replacement live secret was supplied or used. The development backend started with email disabled. Keep all keys outside version control.
* The regression suite checks account separation, protected workspace access, invalid input, duplicate requests, lock and revision behavior, portal revocation and a restore to a new directory. Restores revoke links, skip pending work and disable automatic actions. Use encrypted backups and rehearse recovery before a real cutover.
* Serve behind HTTPS, configure the exact frontend origin, persistent signing key, private data directory, process supervision, alerting, sender authentication and provider monitoring. Verify authorization and privacy with an independent review before onboarding real clients. No production security certification is implied.
* A single file with synchronous locking and whole-workspace reads limits concurrency. Use a transactional database with indexed, account-scoped constraints and durable job claims before scaling beyond one host. Screen reports aggregate JavaScript integer totals and should stay within safe numerical limits. No currency conversion is attempted.
* Confirm business-specific tax rules, rounding and document requirements with a qualified reviewer. The app does not submit returns, create IRNs or claim certified GST compliance. Only available font glyphs can print reliably. Test actual branding, scripts and device printers before use.

## Measurements and verification

The Phase II starting point passed eight backend tests. The baseline production JavaScript entry was 71.47 kB gzip. The final Vite build measured 72.41 kB gzip for the entry, up 0.94 kB. The PDF renderer remains separate at 147.32 kB gzip, with a 1,271.92 kB worker asset. The final build took 6.61 seconds on this machine. These are bundle and build measurements. No user latency, load or throughput improvement is claimed. Unchanged polling responses now send a version number only.

[Single-page Atelier invoice](../output/pdf/Atelier1.pdf) · [Long names and addresses](../output/pdf/Atelier10.pdf) · [100-item Precision invoice](../output/pdf/Precision100.pdf) · [Rendered sample pages](phase-ii/proofs.png)


| Test | Result |
| --- | --- |
| npm test --prefix backend | 14 passed. Covers decimal and tax arithmetic, discounts, duplicate requests, account separation, invalid operations, reconciliation, backup and restore, cumulative credits, SMTP and eight templates |
| SMTP integration | Local SMTP received plain text, HTML and PDF. A 451 response retried after the simulated delay. A 550 response failed permanently. Two independent process starts drained a single durable request once. Interrupted handoffs required review. Concurrent ticks did not duplicate issues. Paid, cancelled and changed-balance reminders were suppressed |
| Chromium production workflow | Passed. Registration, profile, client and service, preview, edit and issue, PDF, email capture, private link, pending evidence, verification, receipt, expense, dashboard and reports. Additional controls cover approval, conversion, decline, credits, recurring issue and collection through the final balance |
| Responsive sweep | 192 checks passed, covering 16 views in light and dark at widths 360, 390, 768, 1024, 1440 and 1920. Reviewed contact sheets and individual screens |
| Development navigation | 106 clicks passed on the Vite UI with API requests routed to temporary data. Verified navigation before profile completion |
| Built UI controls | 423 clicks passed across all eight suites in one run. This is an interaction count, not a claim of exhaustive coverage of all possible states. Clipboard and print calls were intercepted. Chromium produced PDFs for print assertions |
| Current PDF checks | 32 files, 152 pages. Eight layouts with 1, 10, 50 and 100 items. Extracted A4 dimensions, rupee symbol, service counts, expected totals, running headers on service pages and long-address markers. Inspected rendered first and final pages and a long-address example |
| Earlier fixtures | 41 utility checks and the legacy PDF extraction script passed. These supplement the current renderer tests |

Testing used isolated accounts and temporary stores. The screenshot generator adds synthetic month-by-month transactions only after verifying the first business journey. Browser QA uncovered misplaced selection controls, stale outbox refresh timing a broken private link origin during the shortcut change and a race where the underlying API error could overwrite session-expiry guidance. The final tests exercise those paths. The payment filter test waits for the destination page and checks eight separate entries before filtering to the matching refund.

## Changed files and checkpoints

* Backend domain and persistence changes are in documents.js, schedules.js, worker.js, backup.js, routes.js, server.js, services/emailService.js and services/pdfService.js. The gateway adapter was removed. Configuration and dependencies are in .env.example, package.json and package-lock.json.
* Test infrastructure includes capture.js, test-host.js, core.test.js, automation.test.js, pdf.test.js, browser_check.py, control_checks.py, renaissance_test.py and verify_documents.py.
* The shared calculation module is frontend/src/finance.mjs. Workspace changes are in App.jsx, Mail.jsx, Portal.jsx, Records.jsx, Reports.jsx, Sales.jsx, Studio.jsx and style.css. The onboarding checkpoint also includes the earlier control and recovery fixes.
* The README, progress log, engineering guide, automation runbook, this report, docs/phase-ii and output/pdf contain operating instructions and evidence.
* Branch `codex/renaissance` starts this phase from Phase I handoff `5ed973a`. The navigation checkpoint is `234d64c`. The billing engine checkpoint is `8aec0bb`. The UI and test checkpoint is `b650d6d`. Session recovery was finalized in `7375b91`. The final evidence commit is titled **Publish local Phase II verification report and sample documents**. Run `git log -1 --oneline -- docs/PHASE-II.md` to see its hash. No remote push or deployment was made.

## Internship demonstration

1. Use the isolated SMTP edition described in the [operator guide](AUTOMATION.md). Register, skip setup and move between Dashboard and Clients. Return to setup, add the business and customize a template beside the live PDF.
2. Create one client with an example.invalid email and a service. Test the local SMTP connection, opt into acknowledgments and recurring mail, then show the outbox.
3. Issue a quotation, approve it through its private link and convert it once. Verify the values in the draft, issue the invoice and show **Captured locally**.
4. Record a partial payment, show the remaining balance and receipt, then settle the rest. Show a partial credit against a different unpaid invoice and its linked source. Record an expense and compare the ledger with invoiced sales.
5. Schedule an automatic weekly invoice with today as its first and last occurrence. Close the browser tab, leave Node running and sign in again. Show the single issued occurrence and its outbox record. End with the mobile preview and the dark dashboard.
