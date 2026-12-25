#!/usr/bin/env python3
"""Photograph scripts/social-card.html as assets/social-card.jpg (needs Chrome and Pillow)."""
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
chrome = shutil.which("google-chrome") or shutil.which("chromium")
with tempfile.TemporaryDirectory() as tmp:
    shot = Path(tmp) / "card.png"
    subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                    f"--user-data-dir={tmp}/profile", "--window-size=1200,760", "--virtual-time-budget=4000",
                    f"--screenshot={shot}", (HERE / "social-card.html").as_uri()], check=True, stderr=subprocess.DEVNULL)
    Image.open(shot).convert("RGB").crop((0, 0, 1200, 630)).save(HERE.parent / "assets" / "social-card.jpg", quality=88, optimize=True)
print("wrote assets/social-card.jpg")
