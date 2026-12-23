# Renaissance engineering log

Base 6cea27c, clean tree, branch codex/renaissance. No public deployment. Sequential work.

1. Audit and baseline in progress. Existing auth trusts browser state, API failures create local data, shared default records and global profile cross account boundaries. Inconsistent GST and payment logic, predictable public IDs, destructive admin route, swallowed JSON errors. Previous session printed secrets. Rotate before use.
2. Next: enforce API ownership, durable snapshots, exact amounts, document transitions and payment verification. Keep original files intact.
3. Next: editorial shell, studio and shared PDF rendering, related sales and finance workflows.
4. Next: isolated browser, PDF, API and build checks, evidence and handoff.

No real email, payment or cloud writes in tests. Credentials, merchant approval and production infrastructure outside local scope.

## Establish account-scoped billing transactions and exact GST calculations

Baseline 41 utility, PDF extraction and 20 browser checks passed. New Node tests 2/2. v3 locked atomic JSON snapshot with UID-scoped writes. Unowned legacy rows quarantined, old files unchanged. Full unpaid credits only. Next: replace PDF service and clients of the old API. Mock delivery default. Do not run this intermediate commit as a release.
