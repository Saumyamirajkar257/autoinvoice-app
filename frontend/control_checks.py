"""Exercise controls on the disposable, local SMTP capture host only."""

import io
import json
import re
import sys
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

TEST_HOST = "http://localhost:5173"
BASE = "http://localhost:3000" if "--dev" in sys.argv else TEST_HOST
ADDRESS = uuid.uuid4().hex + "@example.invalid"
PASSWORD = "test-only-" + uuid.uuid4().hex
ERRORS = []
CLICKS = []
NAV = {
    "Dashboard": "Overview",
    "Invoices": "Invoices",
    "Quotations": "Quotations",
    "Credit notes": "Credit notes",
    "Clients": "Clients",
    "Products & services": "Products & services",
    "Payments": "Payments",
    "Expenses": "Expenses",
    "Ledger": "Ledger",
    "Reports": "Financial reports",
    "Business profile": "Set up your business",
    "Invoice templates": "Invoice templates",
    "Recurring": "Recurring invoices",
    "Settings": "Settings",
}


def instrument(page):
    page.set_default_timeout(6000)
    page.on("pageerror", lambda e: ERRORS.append(str(e)))
    page.on(
        "dialog",
        lambda d: d.accept("Returned items") if d.type == "prompt" else d.accept(),
    )
    page.on(
        "console",
        lambda msg: (
            CLICKS.append(msg.text[6:]) if msg.text.startswith("CLICK ") else None
        ),
    )
    page.add_init_script("""document.addEventListener('click', e=>{
        const el=e.target.closest('button, a, summary')
        if(el) console.log("CLICK "+(el.getAttribute('aria-label') || el.innerText).trim().replace(/\\s+/g,' '))
    },true)
    window.printCalls=0
    window.print=()=>window.printCalls++
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})
    """)


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def click(scope, name):
    button(scope, name).click()


def link(scope, name):
    scope.get_by_role("link", name=name, exact=True).click()


def fill(scope, name, value):
    scope.get_by_label(name, exact=True).fill(value)


def heading(p, title):
    expect(p.get_by_role("heading", name=title, exact=True).first).to_be_visible()


def signup(p):
    p.goto(BASE)
    click(p, "Remove print")
    expect(button(p, "Remove print")).to_be_disabled()
    click(p, "Add print")
    expect(p.get_by_text("₹2,750.00")).to_be_visible()
    for mode in ["Privacy", "Terms", "Support"]:
        click(p, mode)
        heading(p, mode)
        click(p, "Close")
    click(p, "Toggle theme")
    expect(p.locator("html")).to_have_attribute("data-theme", "dark")
    click(p, "Toggle theme")
    click(p, "Sign in")
    click(p.locator("dialog"), "Create account")
    click(p, "Sign in instead")
    click(p, "Close")
    click(p, "Create account")
    form = p.locator("dialog")
    fill(form, "Full name", "Button Tester")
    fill(form, "Email", ADDRESS)
    fill(form, "Password (10+ characters)", PASSWORD)
    click(form, "Create account")
    heading(p, "Set up your business")
    link(p.locator("aside"), "Dashboard")
    heading(p, "Overview")
    expect(p).to_have_url(BASE + "/dashboard")
    print("Passed: dashboard before profile completion", flush=True)
    for mobile in [False, True]:
        p.set_viewport_size({"width": 390 if mobile else 1440, "height": 925})
        for destination, title in NAV.items():
            nav(p, destination, mobile)
            heading(p, title)
            expect(p.locator("dialog")).to_have_count(0)
    p.set_viewport_size({"width": 1440, "height": 960})
    nav(p, "Dashboard")
    link(p, "Set up business")
    link(p, "Skip for now")
    heading(p, "Overview")
    p.reload()
    heading(p, "Overview")
    click(p, "Collapse navigation")
    expect(p.locator(".shell")).to_have_class(re.compile("collapsed"))
    click(p, "Collapse navigation")
    link(p, "AutoInvoice")
    click(p, "Account")
    link(p.locator("dialog"), "Business profile")
    click(p, "Account")
    link(p.locator("dialog"), "Business profile")
    expect(p.locator("dialog")).to_have_count(0)
    click(p, "Notifications")
    click(p, "Refresh records")
    expect(p.get_by_text("No payments need attention.")).to_be_visible()
    click(p, "Close")
    click(p, "Search")
    fill(p, "Find records", "Settings")
    link(p.locator("dialog"), "Settings")
    heading(p, "Settings")
    for action, title in [
        ("New invoice", "Invoice Studio"),
        ("New quotation", "Invoice Studio"),
        ("Add client", "Add client"),
        ("New expense", "Add expense"),
        ("Add product", "Add item"),
    ]:
        click(p, "Quick create")
        link(p.locator("dialog"), action)
        heading(p, title)
        if title != "Invoice Studio":
            click(p, "Close")
    nav(p, "Clients")
    click(p, "Add client")
    fill(p, "Company", "Acme")
    click(p, "Save client")
    expect(p.get_by_role("link", name="Acme")).to_be_visible()
    click(p, "Account")
    click(p.locator("dialog"), "Sign out")
    sign_in(p, ADDRESS, PASSWORD)
    heading(p, "Overview")
    link(p, "New invoice")
    choose(p, "Choose client", "Acme")
    fill(p, "Description", "Unfinished entry")
    fill(p, "Unit price", "1200")
    expect(button(p, "Save draft").first).to_be_disabled()
    link(p, "Add business name")
    click(p, "Back to Studio")
    expect(p.get_by_label("Description", exact=True)).to_have_value("Unfinished entry")
    link(p, "Add business name")
    fill(p, "Business Name", "Studio Test")
    click(p, "Save and return to Studio")
    expect(button(p, "Save draft").first).to_be_enabled()
    link(p, "Add client")
    fill(p, "Company", "Another Client")
    click(p, "Save client")
    expect(p.get_by_label("Choose client").locator("option:checked")).to_have_text(
        "Another Client"
    )
    fill(p, "Catalogue search", "Paper")
    link(p, "Add to catalogue")
    fill(p.locator("dialog"), "Description", "Paper")
    fill(p.locator("dialog"), "Unit price", "45")
    click(p, "Save item")
    expect(p.locator(".item")).to_have_count(2)
    expect(p.get_by_label("Description", exact=True).last).to_have_value("Paper")
    button(p, "Save draft").last.click()
    heading(p, "INV-" + fy() + "-0001")
    nav(p, "Settings")
    click(p, "Sign out")
    expect(button(p, "Sign in")).to_be_visible()


def nav(p, label, mobile=False):
    if mobile:
        click(p, "Open menu")
    link(p.locator("dialog" if mobile else "aside"), label)


def choose(p, label, option):
    p.get_by_role("combobox", name=label, exact=True).select_option(label=option)


def indian_date():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


def fy():
    d = indian_date()
    return str(d.year - (d.month < 4))[-2:]


def sign_in(p, email, password):
    click(p, "Sign in")
    fill(p, "Email", email)
    fill(p, "Password", password)
    click(p.locator("dialog"), "Sign in")


def fixture(p, docs=(), empty=False):
    """Seed only the disposable server. Use the same UI login as a normal owner."""
    email = uuid.uuid4().hex + "@example.invalid"

    def request(endpoint, body, token="", method="POST"):
        response = p.request.fetch(
            TEST_HOST + "/api/" + endpoint,
            method=method,
            data=body,
            headers={"Authorization": "Bearer " + token},
        )
        assert response.ok, (endpoint, response.status)
        return response.json()

    owner = request(
        "auth/signup", {"email": email, "password": PASSWORD, "fullName": "QA"}
    )["token"]
    request("profile", {"businessName": "Test Press", "email": email}, owner, "PUT")
    if not empty:
        client = request(
            "clients",
            {"company": "Studio Lab", "email": "client@example.invalid"},
            owner,
        )["clients"][0]
        product = request(
            "products", {"description": "Design", "sku": "DS", "rate": "100"}, owner
        )["products"][0]
        request("clients", {"company": "Unrelated Party"}, owner)
        for fields in docs:
            item = {
                "description": "Design",
                "quantity": "1",
                "rate": "100",
                "productId": product["id"],
            }
            doc = {
                "clientId": client["id"],
                "client": client["company"],
                "clientEmail": client["email"],
                "template": "Editorial",
                "created": str(indian_date() - timedelta(days=5)),
                "due": str(indian_date() - timedelta(days=1)),
                "issue": True,
                "items": [item],
            }
            request("invoices", {**doc, **fields}, owner)
    p.goto(BASE)
    sign_in(p, email, PASSWORD)
    heading(p, "Overview")


def download(p, locator, suffix=".csv"):
    with p.expect_download(timeout=15000) as event:
        locator.click()
    file = event.value
    assert file.suggested_filename.endswith(suffix), file.suggested_filename
    content = file.path().read_bytes()
    assert len(content) > 2
    if suffix == ".pdf":
        assert content.startswith(b"%PDF-")
        return "\n".join(
            page.extract_text() for page in PdfReader(io.BytesIO(content)).pages
        )
    return content


def print_text(p, label):
    count = p.evaluate("printCalls")
    click(p, label)
    assert p.evaluate("printCalls") == count + 1
    pdf = PdfReader(io.BytesIO(p.pdf(format="A4")))
    return "\n".join(page.extract_text() for page in pdf.pages)


def upload_png(scope, label):
    img = io.BytesIO()
    Image.new("RGB", (60, 20), "green").save(img, format="PNG")
    with scope.page.expect_file_chooser() as chooser:
        scope.get_by_label(label, exact=True).click()
    chooser.value.set_files(
        {"name": "fixture.png", "mimeType": "image/png", "buffer": img.getvalue()}
    )


def records(p):
    fixture(p, empty=True)
    dialog = p.locator("dialog")
    nav(p, "Business profile")
    heading(p, "Business profile")
    form = p.locator("main form")
    upload_png(form, "Business logo")
    click(p, "Remove image")
    upload_png(form, "Business logo")
    expect(button(p, "Remove image")).to_have_count(1)
    upload_png(form, "Signature")
    expect(button(p, "Remove image")).to_have_count(2)
    fill(p, "Bank and IFSC details", "Test only")
    click(p, "Save business")
    expect(p.get_by_text("Saved business", exact=True)).to_be_visible()
    nav(p, "Invoice templates")
    for family in [
        "Corporate",
        "Swiss Minimal",
        "Modern Ledger",
        "Classic Business",
        "Executive",
        "Precision",
        "Atelier",
        "Editorial",
    ]:
        option = p.locator(".gallery button").filter(has_text=family)
        option.click()
        expect(option).to_have_attribute("aria-pressed", "true")
    choose(p, "Font", "Serif")
    click(p, "Save default template")
    expect(p.get_by_text("Saved template", exact=True)).to_be_visible()
    p.reload()
    expect(p.get_by_role("combobox", name="Font")).to_have_value("Serif")
    for dest, csv_text, company, save_name in [
        (
            "Clients",
            "company,email\nImport Client,demo@example.invalid",
            "Import Client",
            "client",
        ),
        (
            "Products & services",
            "description,rate,sku\nImport item,900,DES",
            "Import item",
            "item",
        ),
    ]:
        nav(p, dest)
        template = download(p, button(p, "CSV template"))
        assert csv_text.split(",")[0].encode() in template
        with p.expect_file_chooser() as chooser:
            p.get_by_text("Import CSV", exact=True).click()
        chooser.value.set_files(
            {"name": "data.csv", "mimeType": "text/csv", "buffer": csv_text.encode()}
        )
        link(p, company)
        fill(dialog, "Contact" if save_name == "client" else "SKU", "Edited")
        click(dialog, "Save " + save_name)
        expect(dialog).to_have_count(0)
        link(p, company)
        click(p, "Archive")
        expect(dialog).to_have_count(0)
        expect(p.locator("tbody tr")).to_have_count(0)
        click(p, "Archived")
        expect(p.get_by_role("link", name=company)).to_be_visible()
        click(p, "Show active")
        click(p, "Archived")
        link(p, company)
        click(p, "Reactivate")
        expect(dialog).to_have_count(0)
        fill(p, "Search records", "Edited")
        assert b"Edited" in download(p, button(p, "Export CSV"))
    nav(p, "Expenses")
    click(p, "Add expense")
    fill(dialog, "Title", "Hosting")
    click(dialog, "Use suggested category · Software")
    fill(dialog, "Amount", "25")
    upload_png(dialog, "Receipt attachment")
    expect(dialog.locator("img")).to_be_visible()
    click(dialog, "Save expense")
    link(p, "Hosting")
    assert download(
        p, dialog.get_by_role("link", name="Download attachment"), ".png"
    ).startswith(b"\x89PNG")
    click(dialog, "Remove image")
    fill(dialog, "Amount", "36")
    click(dialog, "Save expense")
    expect(p.locator("tbody").get_by_text("₹36.00", exact=True)).to_be_visible()
    expect(p.locator(".expense-summary")).to_contain_text("₹36.00")
    assert b"Hosting" in download(p, button(p, "Export CSV"))
    nav(p, "Settings")
    snapshot = json.loads(download(p, button(p, "Export JSON"), ".json"))
    assert snapshot["expenses"][0]["total"] == 3600
    assert snapshot["profile"]["signature"].startswith("data:image/png")


def proof(p):
    p.wait_for_function("document.querySelector('canvas')?.width>800", timeout=15000)
    expect(p.locator(".preview [role=status]")).to_have_count(0)


def disclosure(p, label):
    p.locator("summary").filter(has_text=label).first.click()


def studio(p):
    fixture(p)
    link(p, "New invoice")
    disclosure(p, "Draft from a sentence")
    fill(p, "Draft text", "Invoice for Studio Lab for design, ₹1,200, due in 15 days")
    click(p, "Prepare draft")
    expect(p.get_by_label("Unit price")).to_have_value("1200")
    disclosure(p, "Addresses and references")
    fill(p, "Purchase order", "ABC")
    click(p, "Duplicate item")
    item = p.locator(".item")
    fill(item.last, "Description", "Another")
    click(item.last, "Move up")
    expect(item.first.get_by_label("Description")).to_have_value("Another")
    click(item.first, "Move down")
    expect(item.last.get_by_label("Description")).to_have_value("Another")
    click(item.last, "Remove item")
    click(p, "+ Add item")
    fill(item.last, "Description", "Printing")
    fill(item.last, "Unit price", "700")
    click(p, "+ Shipping")
    fill(item.last, "Unit price", "50")
    disclosure(p, "HSN, tax treatment and discount")
    fill(item.first, "HSN / SAC", "01234")
    fill(item.first, "Discount", "10")
    fill(p, "Overall discount", "5")
    p.get_by_label("Round to whole unit").check()
    p.get_by_label("Tax inclusive").check()
    click(p, "Undo")
    expect(p.get_by_label("Tax inclusive")).not_to_be_checked()
    click(p, "Redo")
    expect(p.get_by_label("Tax inclusive")).to_be_checked()
    proof(p)
    click(p, "Zoom in")
    expect(p.locator(".tools")).to_contain_text("125%")
    click(p, "Zoom out")
    expect(p.locator(".tools")).to_contain_text("100%")
    click(p, "Perspective view")
    expect(button(p, "Perspective view")).to_have_attribute("aria-pressed", "true")
    click(p, "Perspective view")
    click(p, "Full screen")
    expect(p.locator(".preview")).to_have_class(re.compile("full"))
    click(p, "Full screen")
    expect(p.locator(".preview")).not_to_have_class(re.compile("full"))
    link(p, "Business and bank details")
    click(p, "Save and return to Studio")
    expect(item).to_have_count(3)
    fill(p, "Number", "TEST-DR")
    button(p, "Save draft").first.click()
    heading(p, "TEST-DR")
    link(p, "Edit draft")
    fill(item.first, "Description", "Edited")
    button(p, "Save draft").last.click()
    heading(p, "TEST-DR")
    disclosure(p, "Version history")
    link(p, "Edit draft")
    p.get_by_role("button", name=re.compile("Load revision 1")).click()
    expect(item.first.get_by_label("Description")).to_have_value("design")
    button(p, "Issue invoice").last.click()
    heading(p, "TEST-DR")
    assert "ABC" in download(p, button(p, "Download PDF"), ".pdf")
    link(p, "Duplicate")
    expect(item).to_have_count(3)
    fill(p, "Number", "COPY-1")
    button(p, "Save draft").first.click()
    heading(p, "COPY-1")
    click(p, "Cancel document")
    expect(p.locator(".pageTitle")).to_contain_text("Cancelled")
    nav(p, "Quotations")
    link(p, "New quotation")
    click(p, "Discard local changes")
    heading(p, "Quotations")
    nav(p, "Invoices")
    link(p, "New invoice")
    choose(p, "Choose client", "Studio Lab")
    fill(p, "Catalogue search", "DS")
    click(p, "Design · 100")
    for _ in range(16):
        click(item.first, "Duplicate item")
    expect(item).to_have_count(17)
    expect(button(p, "Next page")).to_be_enabled(timeout=12000)
    click(p, "Next page")
    expect(p.locator(".tools")).to_contain_text("2 / ")
    click(p, "Previous page")
    expect(p.locator(".tools")).to_contain_text("1 / ")
    p.set_viewport_size({"width": 390, "height": 844})
    p.get_by_role("button", name=re.compile("^Preview")).click()
    expect(p.locator(".proof")).to_be_visible()
    click(p, "Edit")
    expect(p.locator(".editor")).to_be_visible()
    click(p, "Discard local changes")
    heading(p, "Invoices")


def customer_page(p):
    # The popup has its own test tab. Only the link, never an owner session, should be needed.
    with p.expect_popup() as event:
        link(p, "Open customer link")
    popup = event.value
    instrument(popup)
    popup.reload()
    heading(popup, "Test Press")
    assert not popup.evaluate("sessionStorage.getItem('invoice.session')")
    return popup


def mail(p, label):
    click(p, label)
    heading(p, "Email preview")
    click(p, "Send to test inbox")
    expect(p.locator("dialog")).to_have_count(0, timeout=12000)
    expect(p.locator(".detail")).to_contain_text("Captured locally")


def recorded(p, label, reference, amount, method):
    click(p, label)
    dialog = p.locator("dialog")
    fill(dialog, "Amount (INR)", amount)
    choose(dialog, "Method", method)
    fill(dialog, "Unique reference", reference)
    click(dialog, label)
    expect(dialog).to_have_count(0)


def payments(p):
    fixture(p, [{"number": "SALE-1"}])
    link(p, "Review oldest overdue invoice")
    heading(p, "SALE-1")
    mail(p, "Email PDF")
    disclosure(p, "Schedule reminder review")
    click(p, "Set reminder")
    expect(button(p, "Clear reminder")).to_be_visible()
    click(p, "Notifications")
    link(p.locator("dialog"), "SALE-1 · Reminder due")
    expect(p.locator("dialog")).to_have_count(0)
    click(p, "Clear reminder")
    expect(button(p, "Clear reminder")).to_have_count(0)
    mail(p, "Reminder")
    click(p, "Create private link")
    click(p, "Copy link")
    old = p.get_by_role("link", name="Open customer link").get_attribute("href")
    assert p.evaluate("window.copied") == old
    click(p, "Replace link")
    p.wait_for_function(
        "url=>document.querySelector('a[target=_blank]')?.href!==url", arg=old
    )
    inactive = p.context.new_page()
    inactive.goto(old)
    expect(inactive.get_by_text("Link unavailable or expired.")).to_be_visible()
    inactive.close()
    c = customer_page(p)
    assert "SALE-1" in download(c, button(c, "Download PDF"), ".pdf")
    for reference, decision in [("ABC-1", "Reject"), ("ABC-2", "Verify payment")]:
        fill(c, "Amount (INR)", "10")
        fill(c, "Unique reference", reference)
        click(c, "Submit reference")
        expect(c.locator(".detail")).to_contain_text("Pending")
        click(p, "Refresh")
        expect(p.locator(".detail h1")).to_have_text("₹100.00")
        click(p, decision)
        expect(button(p, decision)).to_have_count(0)
        click(c, "Refresh status")
        expect(c.locator(".detail")).not_to_contain_text("Pending")
    expect(c.locator(".detail h1")).to_have_text("₹90.00")
    expect(c.get_by_label("Amount (INR)")).to_have_value("90.00")
    assert "SALE-1" in download(c, button(c, "Receipt"), ".pdf")
    assert "ABC-2" in download(p, button(p, "Receipt"), ".pdf")
    mail(p, "Email receipt")
    for index, method in enumerate(["Cash", "Bank transfer", "Cheque", "Other", "UPI"]):
        recorded(p, "Record payment", "MANUAL-" + str(index), "18", method)
    expect(p.locator(".pageTitle")).to_contain_text("Paid")
    recorded(p, "Refund", "REF-1", "15", "Bank transfer")
    expect(p.locator(".detail h1")).to_have_text("₹15.00")
    assert "Refund receipt" in download(p, button(p, "Receipt").first, ".pdf")
    click(p, "Revoke")
    expect(button(p, "Revoke")).to_have_count(0)
    click(c, "Refresh status")
    expect(c.get_by_text("Link unavailable or expired.")).to_be_visible()
    expect(c.get_by_role("heading", name="Test Press")).to_have_count(0)
    c.close()
    nav(p, "Invoices")
    fill(p, "Filter documents", "REF-1")
    expect(p.locator("tbody tr")).to_have_count(1)
    nav(p, "Payments")
    heading(p, "Payments")
    expect(p.locator("tbody tr")).to_have_count(8)
    fill(p, "Filter documents", "REF-1")
    expect(p.locator("tbody")).to_contain_text("REF-1")
    expect(p.locator("tbody tr")).to_have_count(1)
    link(p, "SALE-1")
    heading(p, "SALE-1")


def reports(p):
    fixture(p, [{"number": "SALES-A"}])
    nav(p, "Invoices")
    link(p, "SALES-A")
    recorded(p, "Record payment", "TRANSFER-1", "40", "Bank transfer")
    nav(p, "Dashboard")
    click(p, "Quick create")
    link(p.locator("dialog"), "New expense")
    fill(p, "Title", "Trip")
    fill(p, "Category", "Travel")
    fill(p, "Amount", "14")
    click(p, "Save expense")
    link(p, "Trip")
    click(p, "Close")
    for page_name, table_count in [("Dashboard", 4), ("Ledger", 1), ("Reports", 9)]:
        nav(p, page_name)
        heading(p, NAV[page_name])
        click(p, "Refresh")
        expect(p.locator(".toast")).to_have_text("Records refreshed")
        fill(p, "From", str(indian_date() - timedelta(days=10)))
        exports = button(p, "CSV")
        expect(exports).to_have_count(table_count)
        for n in range(table_count):
            result = download(p, exports.nth(n))
            assert len(result.decode("utf-8-sig").splitlines()) > 1
        if page_name != "Dashboard":
            printed = print_text(p, "Print / PDF")
            assert "SALES-A" in printed and "Trip" in printed, printed[:300]
        click(p, "Last FY")
        expect(p.get_by_label("To", exact=True)).to_have_value("20" + fy() + "-03-31")
    for dest, which in [("Clients", "Studio Lab"), ("Products & services", "Design")]:
        nav(p, dest)
        link(p, which)
        printed = print_text(p, "Print statement")
        assert (
            "SALES-A" in printed
            and "Unrelated Party" not in printed
            and "Edit client" not in printed
            and "Edit item" not in printed
        ), printed[:500]
        link(p.locator("dialog"), "SALES-A")
        heading(p, "SALES-A")
    nav(p, "Recurring")
    click(p, "Add schedule")
    choose(p, "Source invoice", "SALES-A")
    click(p, "Save schedule")
    click(p, "Notifications")
    link(p.locator("dialog"), "Prepare recurring draft · SALES-A")
    expect(p.locator("dialog")).to_have_count(0)
    link(p, "SALES-A")
    p.get_by_label("Paused").check()
    click(p, "Save schedule")
    expect(p.locator("tbody")).to_contain_text("Paused")
    link(p, "SALES-A")
    p.get_by_label("Paused").uncheck()
    click(p, "Save schedule")
    click(p, "Prepare draft")
    heading(p, "Invoice Studio")
    expect(p.get_by_label("Description", exact=True)).to_have_value("Design")
    nav(p, "Recurring")
    expect(button(p, "Prepare draft")).to_be_disabled()


def documents(p):
    fixture(p, [{"number": f"BILL-{n:02d}"} for n in range(32)])
    nav(p, "Invoices")
    click(p, "Next")
    expect(p.locator("tbody tr")).to_have_count(2)
    click(p, "Previous")
    expect(p.locator("tbody tr")).to_have_count(30)
    choose(p, "Document status", "Overdue")
    fill(p, "Filter documents", "BILL-30")
    link(p, "BILL-30")
    click(p, "Issue credit note")
    fill(p, "Credit reason", "Service returned")
    click(p, "Confirm credit")
    heading(p, "CN-" + fy() + "-0001")
    nav(p, "Credit notes")
    click(p, "Refresh")
    link(p, "CN-" + fy() + "-0001")
    assert "Credit note" in download(p, button(p, "Download PDF"), ".pdf")
    for dest, kind, number in [
        ("Quotations", "Quotation", "Q-1"),
        ("Invoices", "Proforma", "P-1"),
        ("Invoices", "Delivery challan", "DC-1"),
    ]:
        nav(p, dest)
        link(p, "New quotation" if kind == "Quotation" else "New invoice")
        choose(p, "Document", kind)
        choose(p, "Choose client", "Studio Lab")
        fill(p, "Number", number)
        fill(p, "Description", "Services")
        fill(p, "Unit price", "125")
        button(p, "Issue " + kind.lower()).first.click()
        heading(p, number)
        if kind == "Delivery challan":
            assert "Delivery challan" in download(p, button(p, "Download PDF"), ".pdf")
            continue
        if kind == "Quotation":
            mail(p, "Email PDF")
            click(p, "Create private link")
            c = customer_page(p)
            click(c, "Approve quotation")
            expect(c.locator("main")).to_contain_text("Approved")
            assert "Approved" in download(c, button(c, "Download PDF"), ".pdf")
            c.close()
            click(p, "Refresh")
        click(p, "Convert to invoice")
        expect(p.locator(".pageTitle")).to_contain_text("Invoice · Studio Lab · Draft")
        converted = p.locator(".pageTitle h1").inner_text()
        nav(p, dest)
        link(p, number)
        link(p, "View " + converted)
        heading(p, converted)
        link(p, "Edit draft")
        expect(p.get_by_label("Unit price")).to_have_value("125")
        button(p, "Issue invoice").first.click()
        heading(p, converted)
        expect(button(p, "Record payment")).to_be_visible()


def recovery(p):
    fixture(p, empty=True)
    link(p, "Add a client")
    click(p, "Close")
    nav(p, "Dashboard")
    link(p, "Record an expense")
    click(p, "Close")
    nav(p, "Dashboard")

    # Fail one request at a time in the disposable browser, then allow a normal retry.
    def fail_workspace(status):
        p.route(
            "**/api/workspace",
            lambda r: r.fulfill(status=status, json={"error": "Test failure"}),
            times=1,
        )
        p.reload()

    fail_workspace(503)
    click(p, "Retry")
    heading(p, "Overview")
    for action in ["Reload", "Dashboard"]:
        p.route("**/assets/Reports-*.js", lambda r: r.abort(), times=1)
        p.reload()
        heading(p, "Unable to open this view")
        if action == "Reload":
            click(p, action)
        else:
            link(p, action)
        heading(p, "Overview")
    fail_workspace(401)
    expect(p.get_by_text("Session expired. Sign in again.")).to_be_visible()
    click(p, "Sign in")
    fill(p, "Email", "no-login@example.invalid")
    fill(p, "Password", "wrong-test-password")
    click(p.locator("dialog"), "Sign in")
    expect(p.locator("dialog [role=alert]")).to_have_text(
        "Check your email and password."
    )
    click(p, "Close")
    fixture(p)
    fail_workspace(503)
    click(p, "Sign out")
    expect(button(p, "Sign in")).to_be_visible()


def automation(p):
    fixture(
        p,
        [
            {"number": "AUTOMATION"},
            {
                "number": "DECLINE",
                "kind": "Quotation",
                "due": str(indian_date() + timedelta(days=7)),
            },
        ],
    )
    click(p, "This month")
    click(p, "This FY")
    click(p, "Expenses")
    click(p, "Expenses")
    nav(p, "Settings")
    click(p, "Test connection")
    expect(p.locator(".toast")).to_contain_text(
        "Local capture connection verified", timeout=12000
    )
    for label in [
        "Newly issued invoices",
        "Automatically issued recurring invoices",
        "Receipts for verified payments",
        "Upcoming due dates",
        "Overdue balances",
    ]:
        p.get_by_label(label).check()
    fill(p, "Days past due", "1")
    fill(p, "Sender name", "Test billing")
    fill(p, "Reply-to address", "reply@example.invalid")
    click(p, "Save email preferences")
    expect(p.locator(".outbox")).to_contain_text("Captured locally", timeout=16000)
    nav(p, "Invoice templates")
    p.locator(".gallery button").filter(has_text="Atelier").click()
    choose(p, "Spacing", "Airy")
    choose(p, "Table Style", "Solid")
    choose(p, "Business details order", "Buyer first")
    choose(p, "Logo Position", "Right")
    choose(p, "Signature Position", "Left")
    choose(p, "Header Style", "Underlined")
    fill(p, "Preset name", "Paper white")
    click(p, "Save preset")
    expect(p.locator(".toast")).to_have_text("Saved template")
    p.reload()
    click(p, "Paper white")
    expect(p.get_by_role("combobox", name="Spacing", exact=True)).to_have_value("Airy")
    p.wait_for_function("document.querySelector('canvas')?.width>800", timeout=12000)
    click(p, "Remove preset")
    expect(button(p, "Paper white")).to_have_count(0)
    nav(p, "Invoices")
    choose(p, "Sort documents", "Number")
    fill(p, "From date", str(indian_date() - timedelta(days=10)))
    click(p, "Preview AUTOMATION")
    p.wait_for_function("document.querySelector('canvas')?.width>800", timeout=12000)
    click(p, "Close")
    p.get_by_label("Select AUTOMATION").check()
    p.get_by_label("Select AUTOMATION").uncheck()
    click(p, "Select filtered")
    assert b"AUTOMATION" in download(p, button(p, "Export 1 selected"))
    click(p, "Clear selection")
    nav(p, "Credit notes")
    click(p, "New credit note")
    p.locator("dialog").get_by_role("link", name=re.compile("AUTOMATION")).click()
    fill(p, "Credit line 1", "25")
    fill(p, "Credit reason", "Partial return")
    click(p, "Confirm credit")
    link(p, "Source · AUTOMATION")
    expect(p.locator(".detail h1")).to_have_text("₹75.00")
    nav(p, "Payments")
    heading(p, "Payments")
    click(p, "Record payment")
    p.locator("dialog").get_by_role("link", name=re.compile("AUTOMATION")).click()
    fill(p.locator("dialog"), "Unique reference", "AUTOMATIC-RECEIPT")
    click(p.locator("dialog"), "Record payment")
    expect(p.locator(".detail")).to_contain_text(
        "Receipt · Captured locally", timeout=16000
    )
    link(p, "Client profile · Studio Lab")
    click(p, "Email statement")
    disclosure(p, "Communication history")
    expect(p.locator("dialog")).to_contain_text(
        "Client statement · Captured locally", timeout=16000
    )
    click(p, "Close")
    nav(p, "Quotations")
    link(p, "DECLINE")
    click(p, "Create private link")
    c = customer_page(p)
    click(c, "Decline quotation")
    expect(c.locator("main")).to_contain_text("Declined")
    c.close()
    nav(p, "Invoices")
    link(p, "New invoice")
    choose(p, "Choose client", "Studio Lab")
    fill(p, "Number", "SUBSCRIPTION")
    fill(p, "Description", "Design retainer")
    fill(p, "Unit price", "1700")
    fill(p, "Payment instructions", "Test bank only")
    button(p, "Issue invoice").first.click()
    expect(p.locator(".detail")).to_contain_text(
        "Document · Captured locally", timeout=16000
    )
    nav(p, "Recurring")
    click(p, "Add schedule")
    choose(p, "Source invoice", "SUBSCRIPTION")
    choose(p, "Frequency", "Weekly")
    fill(p, "End date", str(indian_date()))
    p.get_by_label("Issue automatically").check()
    click(p, "Save schedule")
    expect(p.locator("tbody")).to_contain_text("Paused", timeout=16000)
    nav(p, "Settings")
    expect(p.locator(".outbox")).to_contain_text("Invoice · INV-", timeout=16000)
    expect(p.locator(".outbox")).not_to_contain_text("Queued", timeout=16000)
    expect(p.locator(".outbox")).not_to_contain_text("Failed")


SUITES = [signup, records, studio, payments, reports, documents, recovery, automation]


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            for fn in SUITES:
                if "--only" in sys.argv and fn.__name__ not in sys.argv:
                    continue
                p = browser.new_context(
                    viewport={"width": 1440, "height": 960}
                ).new_page()

                # Keep even the Vite browser pass on disposable records and captured mail.
                def local_only(route):
                    url = urlsplit(route.request.url)
                    if url.path.startswith("/api/"):
                        route.continue_(
                            url=TEST_HOST
                            + url.path
                            + ("?" + url.query if url.query else "")
                        )
                    elif url.hostname == "localhost":
                        route.fallback()
                    else:
                        route.abort()

                p.context.route("**/*", local_only)
                instrument(p)
                print("Checking", fn.__name__, flush=True)
                fn(p)
                assert not ERRORS, ERRORS
                print("Passed", fn.__name__, flush=True)
                p.context.close()
            print(len(CLICKS), "button, link and disclosure clicks")
            print(" | ".join(sorted(set(CLICKS))))
        except Exception:
            print("Visible heading:", p.locator("h1").all_inner_texts(), ERRORS)
            print("Feedback:", p.get_by_role("alert").all_inner_texts())
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
