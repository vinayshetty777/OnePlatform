"""Exercise the template pickers and read the actual exported PDF text using PDF.js."""
from pathlib import Path
from tempfile import TemporaryDirectory
import base64
import re
import os

from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


def inspect_pdf(page, path, required):
    result = page.evaluate("""async encoded=>{
        const pdfjs=await import('/cv-assets/pdf.js');
        pdfjs.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
        const task=pdfjs.getDocument({data:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))});
        try {
            const pdf=await task.promise, pages=[];
            for(let i=1;i<=pdf.numPages;i++){
                const content=await (await pdf.getPage(i)).getTextContent();
                pages.push(content.items.map(item=>item.str).join(" "));
            }
            return pages;
        } finally {await task.destroy()}
    }""", base64.b64encode(path.read_bytes()).decode())
    assert all(p.strip() for p in result), path
    text = " ".join(" ".join(result).lower().split())
    pos = -1
    for part in required:
        pos = text.find(part.lower(), pos + 1)
        assert pos >= 0, (path, part, text[:300])
    return len(result)


def check(context, base, db, width, folder):
    user = "ats-pairs-" + str(width)
    page = context.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base + "/#templates")
    gallery = page.locator(".design-wave .paired-sample")
    expect(gallery).to_have_count(15)
    expect(page.locator("a.reel")).to_have_count(16)
    previews = gallery.evaluate_all("""async nodes=>Promise.all(nodes.map(async card=>{
        const img=card.querySelector('img');
        img.loading='eager';
        await img.decode();
        return new URL(card.href).searchParams.get('template');
    }))""")
    gallery.last.evaluate("card=>card.click()")
    expect(page.locator(".sample-dialog[open] .paired-sample a")).to_have_attribute("href","/resume-builder?template=north")
    page.keyboard.press("Escape")
    sign_in(context, base, db, user, "germany")
    subscribe(db, user)
    for tool, button, total in [("enhance-cv", "#view-layout", 28),
                                ("cover-letter", "#choose-letter", 23),
                                ("resume-builder", "#guide-compare", 28)]:
        letter = tool == "cover-letter"
        page.goto(base + "/" + tool)
        if letter and not page.locator(button).is_visible():
            page.locator("#letter-draft > summary").click()
        page.locator(button).click()
        cards = page.locator("#gallery button")
        expect(cards).to_have_count(total)
        filters = page.locator("#letter-filter" if letter else "#template-filter")
        filters.select_option("photo")
        expect(cards).to_have_count(4)
        filters.select_option("ats")
        expect(cards).to_have_count(15)
        ids = cards.evaluate_all("nodes=>nodes.map(n=>n.value)")
        assert len(set(ids)) == 15 and ids == previews
        for index, key in enumerate(ids):
            cards.nth(index).click()
            expect(page.locator("#layout-paper .ats-pair").first).to_have_class(
                re.compile(r"\btpl-" + key + r"\b"))
            expect(page.locator("#layout-name")).to_have_text(key.capitalize())
            if tool=="resume-builder" or (index % 2 == 0) != (width == 390):
                continue
            with page.expect_download(timeout=45000) as fetch:
                page.evaluate("""async ({tool,key})=>{
                    const {downloadDocumentPdf}=await import('/cv-assets/document-download.mjs');
                    const markup=document.querySelector('#layout-paper').innerHTML;
                    await downloadDocumentPdf(markup,'a4',tool+'-'+key);
                }""", {"tool":tool,"key":key})
            file=folder/(tool+"-"+key+".pdf")
            fetch.value.save_as(file)
            parts=["Alex Morgan","alex@example.com"]
            parts += (["Application for Product Analyst","Dear Northbridge team","Kind regards","Alex Morgan"]
                      if letter else ["Northbridge Market","Linden Parcel","Subscription retention explorer","Education","Languages"])
            count=inspect_pdf(page,file,parts)
            assert count == 1, (key, tool, "sample unexpectedly overflowed")
            print(width, tool, key, count, "page(s)")
        page.locator("#use-layout").click()
        expect(page.locator("#sheet .tpl-north").first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    assert not errors, errors


with worker() as (base, db), sync_playwright() as pw, TemporaryDirectory() as tmp:
    folder=Path(os.environ.get("TEMPLATE_PDF_DIR",tmp))
    folder.mkdir(parents=True,exist_ok=True)
    browser=pw.chromium.launch(channel="msedge")
    for width in [390,1366]:
        ctx=browser.new_context(viewport={"width":width,"height":844},reduced_motion="reduce")
        check(ctx,base,db,width,folder)
        ctx.close()
    browser.close()
