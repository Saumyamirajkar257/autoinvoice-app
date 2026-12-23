from pathlib import Path
from pypdf import PdfReader
import re, subprocess
from PIL import Image

tmp = Path(__file__).resolve().parents[1] / "tmp"


def sheet(paths, out, w, h):
    result = Image.new("RGB", (4 * w, ((len(paths) + 3) // 4) * h), "#cccccc")
    for i, path in enumerate(paths):
        with Image.open(path) as img:
            img.thumbnail((w - 4, h - 4))
            result.paste(img, (i % 4 * w, i // 4 * h))
    result.save(tmp / (out + ".png"))


for theme in ["light", "dark"]:
    for width in [390, 1440]:
        shots = sorted((tmp / "screens").glob(f"{theme}{width}*.png"))
        if shots:
            sheet(
                shots,
                f"{theme}{width}",
                380 if width == 1440 else 180,
                260 if width == 1440 else 444,
            )
files = sorted((tmp / "pdfs").glob("*.pdf"))
assert len(files) == 32
pages = 0
samples = []
for file in files:
    doc = PdfReader(file)
    n = int(re.search(r"\d+", file.name)[0])
    text = ""
    for j, page in enumerate(doc.pages):
        assert (
            abs(float(page.mediabox.width) - 595.28) < 1
            and abs(float(page.mediabox.height) - 841.89) < 1
        )
        content = page.extract_text()
        if "Service " in content:
            assert "Description / HSN" in content
        pages += 1
        text += content
    assert "₹" in text and "Outstanding" in text and "Total · INR" in text, (
        file,
        text[-400:],
    )
    expected = {1: "1,180.00", 10: "11,800.00", 50: "59,000.00", 100: "1,18,000.00"}[n]
    assert expected in text.split("Total · INR")[-1], file
    if n == 10:
        assert all(
            x in text for x in ["Pune", "Mumbai", "invoice number with your transfer"]
        ), file
    assert len(re.findall(r"Service \d+", text)) == n, file
    if n == 10 and file.name == "Atelier10.pdf":
        subprocess.run(
            [
                "pdftoppm",
                "-scale-to",
                "800",
                "-png",
                "-singlefile",
                str(file),
                str(tmp / "long-header"),
            ],
            check=True,
        )
    for j in [1] if n == 1 else [len(doc.pages)] if n == 100 else []:
        dest = file.with_suffix("")
        subprocess.run(
            [
                "pdftoppm",
                "-scale-to",
                "620",
                "-png",
                "-singlefile",
                "-f",
                str(j),
                str(file),
                str(dest),
            ],
            check=True,
        )
        samples.append(dest.with_suffix(".png"))
print("Verified", len(files), "PDFs and", pages, "pages")
sheet(samples, "proofs", 330, 470)
