"""Verify certificate selection, saved thumbnails and the printed and Word footers."""
import base64
import json
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import expect, sync_playwright


with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx, url, db, "certificate-footer")
    subscribe(db, "certificate-footer")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url + "/enhance-cv")
    page.locator("#sheet .doc").wait_for()
    fixture = {
        "template":"folio", "personal":{"name":"Avery Reed","headline":"Analyst"},
        "summary":"Tests data quality.", "settings":{"pages":2}, "pageBreakBefore":"cert",
        "sections":[{"id":"work","type":"experience","items":[{"company":"Example","title":"Analyst","bullets":"Validated reports."}]},
                    {"id":"cert","type":"certifications","items":[{"name":"Credential "+letter} for letter in "ABCD"]}]}
    page.locator("#import-json").set_input_files({"name":"draft.json","mimeType":"application/json","buffer":json.dumps(fixture).encode()})
    expect(page.locator("#sheet")).to_contain_text("Avery Reed")
    page.locator("#editor-tab-setup").click()
    page.locator("#manual > summary").click()
    page.locator("#certificate-panel > summary").click()
    png = base64.b64decode(page.evaluate("""()=>{const c=document.createElement('canvas');c.width=90;c.height=50;
        const g=c.getContext('2d');g.fillStyle='navy';g.fillRect(0,0,90,50);return c.toDataURL().split(',')[1]}"""))
    upload = {"name":"badge.png","mimeType":"image/png","buffer":png}
    if "--live-issuer" not in sys.argv:
        page.route("**/api/certificate-image", lambda r: r.fulfill(body=png,content_type="image/png"))
    rows = page.locator("#certificate-options .certificate-choice")
    images = page.locator("#sheet .certificate-footer img")
    for i in [0,1]:
        rows.nth(i).get_by_label("Upload image").set_input_files(upload)
        expect(rows.nth(i).locator("img")).to_have_count(1)
        expect(images).to_have_count(i)
        rows.nth(i).get_by_role("checkbox").check()
        expect(images).to_have_count(i+1)
    third = rows.nth(2)
    third.get_by_label("Issuer page or image link").fill("https://www.credly.com/org/amazon-web-services/badge/aws-certified-cloud-practitioner")
    third.get_by_role("checkbox").click()
    expect(images).to_have_count(3,timeout=30000)
    rows.nth(3).get_by_label("Upload image").set_input_files(upload)
    expect(page.locator("#certificate-status")).to_contain_text("fourth")
    rows.nth(1).get_by_role("checkbox").uncheck()
    expect(images).to_have_count(2)
    page.wait_for_function("""async()=>{const {document:d}=await(await fetch('/api/studio/resume')).json();
        return d?.sections?.find(s=>s.id==='cert')?.items.filter(i=>i.badge?.shown).length===2}""")
    page.reload()
    expect(images).to_have_count(2)
    with page.expect_download() as downloaded:
        if not page.locator("#download-docx").is_visible():
            page.locator("#download-menu").click()
        page.locator("#download-docx").click()
    with ZipFile(downloaded.value.path()) as archive:
        xml = ET.fromstring(archive.read("word/footer1.xml"))
        assert [x.get("name") for x in xml.findall(".//{*}docPr")] == ["Credential A","Credential C"]
        align = xml.find(".//{*}jc")
        assert "right" in align.attrib.values()
        rels = ET.fromstring(archive.read("word/_rels/footer1.xml.rels"))
        assert len(rels)==2
        assert all(archive.read("word/"+r.get("Target")).startswith(b"\xff\xd8") for r in rels)
        assert ET.fromstring(archive.read("word/document.xml")).find(".//{*}footerReference") is not None
    page.locator("#preview-pages").click()
    expect(page.locator("#preview-print")).to_be_enabled(timeout=30000)
    frame = page.frame_locator("#preview-frame")
    pages = frame.locator(".pagedjs_page")
    expect(pages).to_have_count(2)
    for printed_page in pages.all():
        footer = printed_page.locator(".certificate-footer")
        expect(footer.locator("img")).to_have_count(2)
        assert footer.evaluate("""node=>{const f=node.getBoundingClientRect(),p=node.closest('.pagedjs_page').getBoundingClientRect();
            return f.left>p.left+p.width/2 && p.right-f.right>10 && p.right-f.right<85 && p.bottom-f.bottom>3 && p.bottom-f.bottom<40
                 && [...node.querySelectorAll('img')].every(i=>i.naturalWidth>0)}""")
    printed = ctx.new_page()
    printed.set_content(frame.locator("html").evaluate("""el=>{const copy=el.cloneNode(true);
        copy.querySelectorAll('script').forEach(s=>s.remove());return copy.outerHTML}"""))
    pdf = base64.b64encode(printed.pdf(prefer_css_page_size=True)).decode()
    printed.close()
    image_counts = page.evaluate("""async raw=>{
        const js=await import('/cv-assets/pdf.js');js.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
        const pdf=await js.getDocument({data:Uint8Array.from(atob(raw),c=>c.charCodeAt(0))}).promise;
        const count=[];for(let i=1;i<=pdf.numPages;i++){const ops=await(await pdf.getPage(i)).getOperatorList();
          count.push(ops.fnArray.filter(op=>[js.OPS.paintImageXObject,js.OPS.paintInlineImageXObject].includes(op)).length)}
        return count}""",pdf)
    assert image_counts==[2,2],image_counts
    page.locator("#preview-close").click()
    page.locator("#editor-tab-edit").click()
    page.locator("#sections-panel > summary").click()
    page.locator('#sections [data-section="cert"] > details > summary').click()
    inline = page.locator("#entry-certificate-options")
    inline.get_by_label("Badge placement").select_option("header")
    last = inline.locator(".certificate-choice").nth(2)
    last.get_by_role("button",name="Remove image").click()
    last.get_by_label("Upload image").set_input_files(upload)
    expect(page.locator("#sheet .credential-badges img")).to_have_count(2)
    expect(last.get_by_role("checkbox")).to_be_checked()
    with page.expect_download() as downloaded:
        if not page.locator("#download-docx").is_visible():
            page.locator("#download-menu").click()
        page.locator("#download-docx").click()
    with ZipFile(downloaded.value.path()) as archive:
        document=ET.fromstring(archive.read("word/document.xml"))
        assert len(document.findall(".//{*}tbl/{*}tr/{*}tc//{*}blip"))==2
        assert "word/footer1.xml" not in archive.namelist()
    page.locator("#preview-pages").click()
    expect(page.locator("#preview-print")).to_be_enabled(timeout=30000)
    expect(pages.first.locator(".credential-badges img")).to_have_count(2)
    expect(pages.nth(1).locator(".credential-badges img")).to_have_count(0)
    assert not errors,errors
    browser.close()
print("Verified certificate uploads, issuer lookup, three-image limit, selection, reload, two PDF pages and Word footer.")
