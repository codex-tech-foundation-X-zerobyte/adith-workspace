# Renders each view of the "Group HQ workspace" design (Workspace.dc.html) on its own, so a page can be compared with its design.
# The design files are plain HTML/CSS; they show unresolved {{placeholders}} and open overlays, so overlays are hidden first.
# Usage: python3 render-views.py /path/to/artifact/project   -> writes /tmp/vw/NN.png (index = order of .vw blocks in the file)
import sys
from playwright.sync_api import sync_playwright
base = "file://" + sys.argv[1].rstrip("/") + "/"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.goto(base + "Workspace.dc.html", wait_until="load"); pg.wait_for_timeout(1000)
    pg.add_style_tag(content=".ov{display:none!important}*{animation:none!important;transition:none!important}")
    import os; os.makedirs("/tmp/vw", exist_ok=True)
    for i, el in enumerate(pg.query_selector_all(".vw")):
        print(i, el.evaluate("e=>{const h=e.querySelector('h1,h2,h3');return h?h.innerText.slice(0,40):''}"))
        el.screenshot(path=f"/tmp/vw/{i:02d}.png")
    b.close()
