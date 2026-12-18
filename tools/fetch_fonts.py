"""Download the OFL fonts used by the game into assets/fonts/.

The Google Fonts CSS endpoint serves variable woff2 files split by subset.
We keep cyrillic + latin subsets so the page works fully offline.
"""

from __future__ import annotations

import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "fonts"
OUT.mkdir(parents=True, exist_ok=True)

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)
FAMILIES = {
    "Oswald": "https://fonts.googleapis.com/css2?family=Oswald:wght@400..700&display=swap",
    "Roboto": "https://fonts.googleapis.com/css2?family=Roboto:wght@400..700&display=swap",
}
WANTED = {"cyrillic", "latin"}


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


for family, css_url in FAMILIES.items():
    css = fetch(css_url).decode("utf-8")
    blocks = re.findall(r"/\*\s*([\w-]+)\s*\*/\s*@font-face\s*\{(.*?)\}", css, re.S)
    for subset, body in blocks:
        if subset not in WANTED:
            continue
        url_match = re.search(r"url\((https://[^)]+\.woff2)\)", body)
        if not url_match:
            continue
        target = OUT / f"{family.lower()}-{subset}.woff2"
        target.write_bytes(fetch(url_match.group(1)))
        print(f"saved {target.relative_to(ROOT)} ({target.stat().st_size} bytes)")
