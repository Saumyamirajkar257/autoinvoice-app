# Renaissance engineering log

Base 6cea27c, clean tree, branch codex/renaissance. No public deployment. Sequential work.

1. Audit and baseline in progress. Existing auth trusts browser state, API failures create local data, shared default records and global profile cross account boundaries. Inconsistent GST and payment logic, predictable public IDs, destructive admin route, swallowed JSON errors. Previous session printed secrets. Rotate before use.
2. Next: enforce API ownership, durable snapshots, exact amounts, document transitions and payment verification. Keep original files intact.
3. Next: editorial shell, studio and shared PDF rendering, related sales and finance workflows.
4. Next: isolated browser, PDF, API and build checks, evidence and handoff.

No real email, payment or cloud writes in tests. Credentials, merchant approval and production infrastructure outside local scope.

## Establish account-scoped billing transactions and exact GST calculations

Baseline 41 utility, PDF extraction and 20 browser checks passed. New Node tests 2/2. v3 locked atomic JSON snapshot with UID-scoped writes. Unowned legacy rows quarantined, old files unchanged. Full unpaid credits only. Next: replace PDF service and clients of the old API. Mock delivery default. Do not run this intermediate commit as a release.

## Connect editorial workspace, document studio, PDF renderer and customer portal

Production build and real signup-to-receipt browser run passed. 16 signed-in views x 6 widths x 2 themes with no page overflow. PDF matrix 24 files / 114 A4 pages. Reviewed contact sheets. Next: improve phone tables, empty Studio and validation, integration boundaries, restore and docs. Before image stays local because it includes the old preset account.

## Harden recovery, scheduling and mobile workflows with browser and PDF regression evidence

Restored snapshots into a fresh directory. Added scheduling by explicit review, protected PNG attachments, server-only disabled gateway boundary, corrected phone table layout, reduced duplicate saves. Legacy browser suite failed its local-storage shortcut and obsolete selector after migration. Updated suite passed on isolated production build. Node 8/8. 24 PDFs / 114 pages. Both dependency audits reported zero after compatible fixes and a rimraf override. Follow-up: local server smoke test, handoff and release requirements.

## Document internship demo, API, verification and release gates

Final local run on localhost:3000 and localhost:5000. Root and health 200, unauthenticated workspace 401. Updated browser suite, 8 Node tests, legacy utilities and PDF extraction passed. Wrangler dry run packaged 26 assets after explicitly selecting wrangler.jsonc. README, docs/ENGINEERING.md and docs/DELIVERY.md record evidence and limitations. No push or deployment. Remaining work includes credential revocation, history reconciliation, database migration, hosted provider checks, payment adapter and tax review.

## Fix onboarding navigation and verify workspace controls before Phase II

Reproduced profile redirect. Fixed skippable onboarding, return-to-draft paths, per-payment filtering, revoked portal state and statement print isolation. 374 click control run plus follow-up payment search test, 8/8 Node, existing Chromium flow and layout tests passed. Phase II plan: first transactional outbox, local SMTP tests and automatic recurrence; then partial credits, template rendering, UI, screenshots and release checks. Baseline entry 71.47 KB gzip. No real recipients or gateway integration.

## Persist SMTP jobs and recurring issues with tax-aware credits and eight PDF layouts

Captured real multipart messages over loopback SMTP. Tested temporary failure, backoff, competing ticks, interrupted handoffs, reminder suppression and payment acknowledgments. Verified 32 PDF files and 152 A4 pages. External transport remains opt-in.

## Refine billing workspace, live proofs, delivery controls and payment workflows

Added the interactive dashboard, setup rail, saved branding, full-size sample proofs, delivery settings, statements, date filtering, preview dialog, CSV selection and payment and credit shortcuts. Fixed an address regression in customer links. Fourteen backend tests, 192 responsive checks, 41 legacy checks, 106 dev navigation clicks and 32 A4 files passed. Expanded control rerun in progress.

## Keep session expiry guidance visible during API recovery

Abort the active workspace fetch when a session expires so its response cannot overwrite the sign-in guidance. Recovery and automation passed 62 interactions on the rebuilt UI, including the new payment and credit note selectors.
