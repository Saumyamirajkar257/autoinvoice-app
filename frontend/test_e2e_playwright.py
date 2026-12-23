"""Browser entry point. Use backend/test-host.js with an isolated production build."""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).with_name("renaissance_test.py")),run_name="__main__")
