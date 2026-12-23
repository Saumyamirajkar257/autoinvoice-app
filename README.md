# AutoInvoice

AutoInvoice is a single-business billing workspace for Indian small businesses. It connects a quotation, invoice, payment evidence, verified receipt and cash ledger. This is an internship edition for local demonstration. It does not file GST returns, generate IRNs, collect funds or verify bank transfers automatically.

[Engineering guide](docs/ENGINEERING.md) · [Phase II report and screenshots](docs/PHASE-II.md) · [Historical Phase I report](docs/DELIVERY.md) · [Progress log](RENAISSANCE_PROGRESS.md)

![Studio with a sample invoice](docs/phase-ii/studio.png)

## Run locally

Use a current Node installation supporting synchronous require of ES modules. Tested with Node 25.9.0 on Windows. From the repository root run the installation once.

```powershell
npm ci --prefix backend
npm ci --prefix frontend
```

In two separate terminals run one command each.

```powershell
npm run dev --prefix backend
```

```powershell
npm run dev --prefix frontend -- --host localhost --strictPort
```

Open [the workspace](http://localhost:3000). [API health](http://localhost:5000/) should say online. The local Vite proxy maps /api to port 5000. Neither a cloud account nor an email account is needed. The local signing key is generated at startup by default. After an API restart sign in again. A browser refresh keeps the current tab's session.

New accounts can choose **Skip for now** on the profile screen. All sections are accessible before setup. A business name is needed for the actual document proof and server save. Follow **Add business name** in Studio to finish setup and return to the draft. When signing in again, you start at Dashboard.

See [backend configuration](backend/.env.example) and [frontend configuration](frontend/.env.example). Keep private values out of version control. Do not overwrite an existing .env. For this checkout, revoke the email provider key printed in the earlier terminal session and retire the earlier JWT secret anywhere else it is used. The new code ignores JWT_SECRET and uses SESSION_SIGNING_KEY or a fresh local key. Mail defaults to Disabled. See [SMTP and scheduled processing](docs/AUTOMATION.md) before enabling email.

## Demonstrate safely

For a separate workspace with temporary storage, build the UI and start the isolated host. Use a fresh browser context and close it afterwards. Stop the host with Ctrl+C. Restarting this host creates a new empty store. Use made-up records only. The host leaves the previous temporary directory on disk.

```powershell
npm run build --prefix frontend
node backend/test-host.js
```

Open [the test edition](http://localhost:5173). It uses a non-forwarding loopback SMTP inbox and disables Firestore. Stop this host before running the automated browser suite.

1. Create a test account using an example.invalid address and a new test password. Enter Fieldwork Press, Maharashtra and the illustrative GSTIN 27ABCDE1234F1Z5. Use this fabricated identifier only in the isolated demonstration.
2. Create Clay Studio with an example.invalid email and Maharashtra as its state. Add a design service at ₹25,000, taxable at 18% for this exercise. The app does not determine which rate applies.
3. Open Invoice Studio and select the client and catalogue item. Show the live proof, then save a draft. Edit the quantity to 2 and issue. The total should be ₹59,000 including ₹4,500 each of CGST and SGST.
4. Download the A4 PDF, use Email PDF and check **Captured locally**. Create a private link and open it in another browser context. A localhost link works only on this computer.
5. Submit a sample ₹12,000 reference. In the owner view refresh and show that the outstanding amount is still ₹59,000. Verify the test payment and download its receipt. The balance should now be ₹47,000.
6. Record a ₹500 expense. Show collected cash of ₹12,000, net movement of ₹11,500 and the CSV report. Explain why the ₹59,000 billed total differs from cash.
7. Revoke the customer link. For a second example, issue a quotation with a validity date, approve via its link and convert once to an editable invoice draft.

## Verify

The Python checks require Playwright with Chromium, pypdf, Pillow and the Poppler pdftoppm executable on PATH. Use an isolated Python environment. The browser check uses port 5173 and the built frontend. It creates only disposable demo accounts.

```powershell
python -m pip install playwright pypdf Pillow
python -m playwright install chromium
npm run build --prefix frontend
npm test --prefix backend
python -X utf8 frontend/browser_check.py
python -X utf8 frontend/browser_check.py --controls
python -X utf8 frontend/verify_documents.py
node frontend/test_audit_suite.mjs
python -X utf8 frontend/test_inspect_pdfs.py
```

The last two commands cover the previous utility and PDF fixtures. New renderer proofs are generated in tmp/pdfs and browser screenshots in tmp/screens. See the [test report](docs/PHASE-II.md) for coverage and gaps.

The controls suite exercises the built site against temporary accounts. It uses local SMTP capture, captures clipboard writes inside the test tab and checks print output via Chromium's PDF renderer. It never operates a physical printer. With Vite already running on port 3000, use `python -X utf8 frontend/browser_check.py --controls --dev --only signup` to repeat the navigation test against the development UI while keeping API traffic on the isolated test host.

## Backups

The Settings export is a private, single-workspace JSON download. It omits active link tokens and cannot restore logins. An operator snapshot includes all accounts, password hashes and private links. Store it outside the repository with restricted permissions and encryption. Run the following from backend with the same DATA_DIR as the server. Use fresh paths each time.

```powershell
node backup.js save D:\PrivateBackups\billing-v3.json
node backup.js restore D:\PrivateBackups\billing-v3.json D:\PrivateBackups\rehearsal-v3
```

The parent directory must exist. Restore reads a trusted snapshot, checks payment balances, strips shared links, skips unfinished sends, turns off automatic issue and email, and creates a new directory. It refuses an existing destination. Test the new store with a separate local instance before any cutover. Never put backups under the frontend or a public web directory.
