from playwright.sync_api import sync_playwright
from pathlib import Path
import uuid, sys

root = Path(__file__).resolve().parents[1]
shots = root / "tmp" / "screens"
shots.mkdir(parents=True, exist_ok=True)
base = "http://localhost:5173"
with sync_playwright() as pw:
    b = pw.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 960})
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda dialog: dialog.accept())

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def link(name):
        page.get_by_role("link", name=name, exact=True).first.click()

    def field(name):
        return page.get_by_label(name, exact=True).first

    def see(text):
        page.get_by_text(text, exact=True).first.wait_for()

    def shot(name):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=shots / (name + ".png"), animations="disabled")

    def visit(path):
        page.goto(base + "/" + path)
        page.locator("main h1").first.wait_for()

    def proof():
        page.wait_for_function(
            "document.querySelector('canvas')?.width>800", timeout=12000
        )

    try:
        page.goto(base)
        see("Create account")
        shot("home")
        page.evaluate(
            """localStorage.setItem('autoinvoice_session_user', JSON.stringify({uid:'default',email:'fake@example.invalid'}))"""
        )
        page.goto(base + "/dashboard")
        see("Create account")
        assert page.locator(".metrics").count() == 0
        assert page.title() == "AutoInvoice | Business ledger"
        click("Create account")
        shot("authentication")
        field("Full name").fill("Test Operator")
        field("Email").fill(uuid.uuid4().hex + "@example.invalid")
        field("Password (10+ characters)").fill("Example-only-pass")
        page.locator("dialog").get_by_role("button", name="Create account").click()
        field("Business Name").fill("Fieldwork Press")
        page.get_by_role("combobox", name="State", exact=True).select_option("27")
        field("GST registered").check()
        field("GSTIN").fill("27ABCDE1234F1Z5")
        field("Email").fill("billing@example.invalid")
        field("Address").fill("Pune, Maharashtra")
        click("Open workspace")
        page.locator(".metrics strong").first.wait_for()
        assert page.locator(".metrics strong").count() == 4
        shot("empty-dashboard")
        page.keyboard.press("Control+k")
        field("Find records").fill("Clients")
        page.keyboard.press("Enter")
        see("Add client")
        click("Add client")
        field("Company").fill("Clay Studio")
        field("Email").fill("studio@example.invalid")
        page.get_by_role("combobox", name="State", exact=True).select_option("27")
        click("Save client")
        see("Clay Studio")
        link("Products & services")
        click("Add item")
        field("Description").fill("Letterpress design")
        field("Unit price").fill("25000")
        field("GST %").fill("18")
        click("Save item")
        see("Letterpress design")
        link("Invoices")
        field("Document status").select_option("Paid")
        assert page.locator("tbody tr").count() == 0
        link("New invoice")
        field("Choose client").select_option(label="Clay Studio")
        field("Catalogue search").fill("letter")
        click("Letterpress design · 25000")
        click("Undo")
        click("Redo")
        proof()
        page.evaluate("scrollTo(0,0)")
        page.locator(".toast").wait_for(state="hidden")
        shot("studio")
        page.set_viewport_size({"width": 390, "height": 844})
        click("Preview ₹29,500.00")
        proof()
        shot("studio-phone")
        click("Edit")
        page.set_viewport_size({"width": 1440, "height": 960})
        click("Save draft")
        link("Edit draft")
        field("Qty").fill("2")
        click("Issue invoice")
        see("Record payment")
        proof()
        with page.expect_download() as file:
            click("Download PDF")
        assert file.value.failure() is None
        click("Email PDF")
        click("Send to test inbox")
        page.get_by_text("Document · Captured locally", exact=False).first.wait_for()
        click("Create private link")
        customer = b.new_page()
        customer.goto(page.get_by_text("Open customer link").get_attribute("href"))
        customer.get_by_label("Amount (INR)").fill("12000")
        customer.get_by_label("Unique reference").fill("UPI-example")
        customer.get_by_text("Submit reference").click()
        customer.get_by_text("Pending", exact=False).first.wait_for()
        customer.wait_for_function("document.querySelector('canvas')?.width>800")
        customer.screenshot(path=shots / "portal.png")
        click("Refresh")
        click("Verify payment")
        see("Receipt")
        with page.expect_download() as file:
            click("Receipt")
        assert not file.value.failure()
        link("Dashboard")
        see("₹47,000.00")
        see("₹12,000.00")
        page.locator(".chart").first.wait_for()
        link("Expenses")
        click("Add expense")
        field("Title").fill("Taxi ride")
        click("Use suggested category · Travel")
        field("Amount").fill("500")
        click("Save expense")
        see("Taxi ride")
        link("Dashboard")
        see("₹11,500.00")
        link("Reports")
        with page.expect_download() as file:
            click("CSV")
        assert not file.value.failure()
        print("Core browser workflow passed", flush=True)
        if "quick" not in sys.argv:
            # Populate the disposable test workspace only, after the UI assertions above.
            visit("clients")
            link("Clay Studio")
            see("Client statement")
            shot("client-profile")
            click("Close")
            from datetime import date, timedelta
            from control_checks import indian_date

            current = indian_date()

            def post(path, body):
                return page.evaluate(
                    """async ([path,body])=>{
    if(location.origin!=='http://localhost:5173') throw Error('Test host required')
    const r=await fetch('/api/'+path,{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('invoice.session')}})
    if(!r.ok)throw Error(path+' '+r.status)
    return r.json()
    }""",
                    [path, body],
                )

            clients = [
                post("clients", dict(company=name, state="27"))["clients"][0]
                for name in ["Mango House", "Leaf & Loom", "Ink Atelier"]
            ]
            for i, rate in enumerate(
                [
                    24000,
                    18500,
                    33000,
                    22500,
                    31000,
                    42500,
                    18200,
                    36500,
                    28700,
                    42000,
                    15000,
                    32000,
                ]
            ):
                dt = current - timedelta(days=(11 - i) * 30 + 3)
                c = clients[i % 3]
                item = dict(
                    rate=rate,
                    quantity=1,
                    description=["Design", "Printing", "Binding"][i % 3],
                )
                draft = dict(
                    created=str(dt),
                    due=str(dt + timedelta(days=15)),
                    clientId=c["id"],
                    client=c["company"],
                    place="27",
                    template="Atelier",
                    issue=True,
                    items=[item],
                )
                doc = post("invoices", draft)["invoices"][0]
                if i == 10:
                    post(
                        "invoices/" + doc["id"] + "/credit",
                        dict(reason="Paper stock adjustment", lines=["1500"]),
                    )
                if i != 10:
                    post(
                        "invoices/" + doc["id"] + "/record-payment",
                        dict(
                            amount=rate if i < 8 else rate // 2,
                            reference="TEST-" + str(i),
                            method="Bank transfer",
                            date=str(dt),
                        ),
                    )
                post(
                    "expenses",
                    dict(
                        title="Stock " + str(i + 1),
                        category="Supplies",
                        vendor="Paper Co.",
                        date=str(dt),
                        amount=rate // 4,
                    ),
                )
            post("invoices", {**draft, "kind": "Quotation"})
            post(
                "recurring",
                dict(
                    source=doc["id"],
                    next=str(current + timedelta(days=27)),
                    frequency="Monthly",
                ),
            )
            for theme in ["light", "dark"]:
                if theme == "dark":
                    click("Toggle theme")
                for path in [
                    "dashboard",
                    "invoices",
                    "invoices/INV-"
                    + str(
                        page.evaluate(
                            "new Date().getFullYear()-(new Date().getMonth()<3?1:0)"
                        )
                    )[-2:]
                    + "-0001",
                    "invoices/create",
                    "clients",
                    "products",
                    "expenses",
                    "reports",
                    "ledger",
                    "payments",
                    "quotations",
                    "credits",
                    "recurring",
                    "templates",
                    "settings",
                    "profile",
                ]:
                    visit(path)
                    if "INV-" in path or path in ["templates", "profile"]:
                        proof()
                    for width in [1440, 1920, 1024, 768, 390, 360]:
                        page.set_viewport_size({"width": width, "height": 960})
                        assert page.evaluate(
                            "document.documentElement.scrollWidth<=innerWidth"
                        ), (path, width)
                        if width in [1440, 390]:
                            shot(theme + str(width) + path.replace("/", "-"))
            click("Open menu")
            page.get_by_role("dialog").get_by_text("Dashboard").click()
            page.get_by_role("dialog").wait_for(state="hidden")
            print("All viewport checks passed")
        assert not errors, errors
    except Exception:
        print(page.locator("body").inner_text()[-1100:], errors)
        shot("failure")
        raise
    finally:
        b.close()
