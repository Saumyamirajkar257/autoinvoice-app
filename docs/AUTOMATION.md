# Operating email and recurring invoices

## Local test

Run the two install commands in the [README](../README.md) including development packages, build the frontend, then run `node backend/test-host.js` from the repository root. This serves [a disposable edition](http://localhost:5173) using a fresh temporary data directory, local sign-in, a loopback SMTP receiver on a random port and a 500 ms worker interval. The receiver acknowledges SMTP and discards the messages. It does not relay them. Use invented contacts ending in example.invalid. Stop this process before running the browser checks. The regular local application at [port 3000](http://localhost:3000) uses the persistent store and defaults to email disabled.

## Connect an external provider

Use a new sender credential. Revoke the provider key exposed earlier and rotate any reused signing secret. Store private variables in the backend process environment or the untracked backend .env. Never use a VITE_ variable for secrets. Keep this disabled on copies of real customer data.

| Variable | Value |
| --- | --- |
| EMAIL_MODE | disabled by default. Use smtp for real delivery |
| EMAIL_FROM | Verified sender mailbox without a display name |
| EMAIL_PROVIDER | smtp for generic SMTP. Presets also support gmail, resend or sendgrid |
| SMTP_HOST, SMTP_PORT | Provider host and port. Default port 587 with required STARTTLS |
| SMTP_SECURE | Use true for implicit TLS. Port 465 always uses implicit TLS |
| SMTP_USER, SMTP_PASS | Credentials for generic SMTP |
| EMAIL_APP_PASSWORD | Gmail preset only |
| EMAIL_API_KEY | Resend or SendGrid preset only |

Only the loopback test receiver disables TLS. Restart the backend after changing server configuration. In Settings, check the transport, choose **Test connection**, set the sender display name, reply-to address and IANA timezone, then save. Connection verification alone cannot confirm sender permission, inbox delivery, or sender domain authentication. Start with a new isolated business and a mailbox you control. Check the PDF, HTML, plain text and reply address there before enabling any automation. Validate SPF, DKIM and DMARC with the provider and arrange bounce monitoring.

## Scheduled processing

The API starts one worker on startup and runs it every 15 seconds. Keep Node running under a supervisor with a writable, private and persistent DATA_DIR. No open browser or cron task is required. Use one API instance per store. The database is still a locked JSON snapshot on one host. Multiple hosts, shared network disks and distributed worker deployments have not been qualified.

* Create an active source invoice and choose Recurring → Add schedule. Pick a first date, optional inclusive end date and weekly, monthly, quarterly or yearly frequency. Enable **Issue automatically** for locked invoices. Otherwise **Prepare draft** advances the date once for manual review. Automatic issue and automatic email are separate settings. The scheduler catches up one occurrence per active schedule per sweep. Review old start dates before activation.
* Dates follow the configured timezone, default Asia/Kolkata. The source supplies items, terms interval and customer snapshot. Review the source if a contact or contract changes. New business details are applied on issue. A tax-total mismatch or invalid source pauses the schedule. Check the reason, correct the source or replace the schedule and review the next date. Previously issued documents remain locked.
* Settings controls automatic email on finalization, recurring issue, payment verification, upcoming and overdue reminders. Each reminder stage runs once per invoice due date. Upcoming reminders run on the specified calendar day. Overdue processing includes older eligible invoices after downtime. Paid and cancelled balances are skipped. Existing manual reminder reviews remain in-app notifications. Only verified payments receive acknowledgments. New issues without email addresses still save.
* PDFs are rendered from the persisted document for preview, download and SMTP attachment. Unsent recurring invoices have no separate PDF file on disk. A statement is generated from the current client account at processing time. The scheduler can run with email disabled.

## Delivery state and recovery

Document jobs live in deliveries, statement jobs in statements, and automation rules in mail. These are additive fields in schema 3. No destructive migration is required. Existing schedules default to manual. Historical mock records remain history and are never replayed. Keep an operator backup before upgrading. Restore into a fresh directory, verify balances, review links and schedules, then deliberately re-enable automation. See the [backup commands](../README.md#backups).

The API writes jobs alongside the financial change, keyed by request or event. A worker records a unique claim before SMTP handoff. Queued → Sending can end in Captured locally, Provider accepted, Skipped, Retry scheduled, Failed or Check provider. A stable Message-ID correlates attempts. Provider accepted means the SMTP relay accepted the handoff. Delivery and bounce webhooks are deferred. Neither delivery nor a bounce can be inferred from this response.

Settings → Outbox shows recipient, status, ID when available, and retry timing. The default allows three retries with waits of 1, 2 and 4 minutes. Choose zero through five. Known temporary rejections or connection setup failures retry. Permanent rejection stops. Ambiguous handoffs and claims older than five minutes require provider review. Check the Message-ID and recipient in the provider console before using **Retry email**. A manual retry after acceptance could send a duplicate. SMTP has no general exactly-once guarantee.

The worker limits dispatches to 20 jobs per workspace per minute in normal single-instance operation. API limits also apply. Check logs, disk capacity, queued jobs, paused schedules and the outbox regularly. Connection failures use sanitized errors. Never log customer PDFs, credentials or private links. The host operator must arrange uptime monitoring and encrypted, access-controlled backups.
