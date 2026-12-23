"""Run the built UI against disposable records with SMTP capture."""

from pathlib import Path
import subprocess, sys, time
from urllib.request import urlopen
from socket import socket

root = Path(__file__).resolve().parents[1]
if not (root / "frontend/dist/index.html").exists():
    raise RuntimeError("Run npm run build --prefix frontend first")
with socket() as sock:
    sock.bind(("127.0.0.1", 5173))
host = subprocess.Popen(["node", "backend/test-host.js"], cwd=root)
try:
    for _ in range(100):
        if host.poll() is not None:
            raise RuntimeError("Test host exited")
        try:
            with urlopen("http://127.0.0.1:5173/", timeout=1) as r:
                if r.status == 200:
                    break
        except OSError:
            time.sleep(0.2)
    else:
        raise RuntimeError("Test host timed out")
    suite = (
        "frontend/control_checks.py"
        if "--controls" in sys.argv
        else "frontend/test_e2e_playwright.py"
    )
    sys.exit(
        subprocess.call([sys.executable, "-X", "utf8", suite, *sys.argv[1:]], cwd=root)
    )
finally:
    host.terminate()
    host.wait()
