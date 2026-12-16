from common import BASE, CV, JOB, OUT  # sets up the Playwright path first
import zipfile, re
from playwright.sync_api import sync_playwright
from authctx import fresh_context

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = fresh_context(b, viewport={"width": 1400, "height": 2200}); page = ctx.new_page()
    page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    if not page.locator("#build-source").is_visible():
        page.locator("#build-options > summary").click()
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(1800)
    if not page.locator("#download-docx").is_visible():
        page.locator("#download-menu").click()
    with page.expect_download() as info: page.locator("#download-docx").click()
    dl = info.value; path = OUT / "ui_download.docx"; dl.save_as(path)
    z = zipfile.ZipFile(path)
    xml = z.read("word/document.xml").decode("utf8")
    headings = re.findall(r'<w:pStyle w:val="Heading1"/>.*?<w:t[^>]*>([^<]+)</w:t>', xml)
    print("file name:", dl.suggested_filename, "| headings:", headings)
    ok = (z.testzip() is None and dl.suggested_filename.endswith(".docx") and "word/numbering.xml" in z.namelist()
          and "Summary" in headings and "Experience" in headings and "Jane Doe" in xml)
    b.close()
print("DOCX UI TEST PASSED" if ok else "DOCX UI TEST FAILED")
