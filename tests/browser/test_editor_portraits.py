"""Run synthetic photo uploads against the disposable worker and real editor headers."""
import re
import struct
import zlib
from common import BASE
from authctx import fresh_context
from playwright.sync_api import sync_playwright, expect


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


# A solid RGB test image avoids external services and dependencies.
image = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 80, 100, 8, 2, 0, 0, 0)) +
         chunk(b"IDAT", zlib.compress((b"\0" + bytes([150, 32, 214])*80)*100)) + chunk(b"IEND", b""))
upload = {"name":"portrait.png", "mimeType":"image/png", "buffer":image}


def expand(panel):
    if panel.get_attribute("open") is None:
        panel.locator(":scope > summary").click()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for route, style, photo, upload_id in [("resume-builder", "manual", "portrait-controls", "portrait-file"),
                                            ("cover-letter", "letter-style", "letter-photo", "letter-image")]:
        page = fresh_context(browser, viewport={"width":1440, "height":900}).new_page()
        page.set_default_timeout(12000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        response = page.goto(BASE+"/"+route)
        assert response.ok
        if route == "resume-builder":
            page.locator("#guide-full").click()
            page.get_by_label("Full name", exact=True).fill("Alex Example")
        else:
            page.locator("#editor-tab-edit").click()
            expand(page.locator("#letter-details"))
            page.get_by_label("Your name", exact=True).fill("Alex Example")
            expand(page.locator("#letter-body"))
            expand(page.locator("#body .outline-item").first)
            page.locator("#body textarea").first.fill("I am applying for the analyst position.")
        expect(page.locator("#sheet")).to_contain_text("Alex Example")
        page.locator("#editor-tab-setup").click()
        expand(page.locator("#"+style))
        page.locator("#style-picker").click()
        page.locator('#gallery button[value="studio"]').click()
        page.locator("#use-layout").click()
        expand(page.locator("#"+photo))
        page.locator("#"+upload_id).set_input_files(upload)
        for reload in [False, True]:
            if reload:
                page.reload()
            page.wait_for_function("() => document.querySelector('#sheet img.resume-portrait')?.naturalWidth===144")
            expect(page.locator("#sheet")).to_contain_text("Alex Example")
        if route == "resume-builder":
            page.locator("#preview-pages").click()
            image = page.frame_locator("#preview-frame").locator(".pagedjs_page img.resume-portrait").first
            expect(image).to_be_visible(timeout=20000)
            assert image.evaluate("el=>el.complete && el.naturalWidth===144")
        else:
            pdf = page.pdf(print_background=True)
            assert re.search(rb"/Subtype /Image\s+/Width 144\s+/Height 144",pdf), "Missing uploaded image in PDF"
        assert not errors, errors
        page.close()
    browser.close()
print("Portrait upload, reload and print checks passed.")
