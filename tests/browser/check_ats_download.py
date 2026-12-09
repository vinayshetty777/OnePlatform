"""Exercise the ATS download UI against a local upload. Pass a PDF or DOCX path."""
import base64
import pathlib
import sys

from common import BASE, PROJECT
from playwright.sync_api import sync_playwright


def verify(upload):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page()
        # Isolate the paid page from account state. The browser uses its real upload,
        # parser, review, build and download handlers and the local preview assets.
        menu = (PROJECT / "platform-menu.html").read_text(encoding="utf-8")
        html = (PROJECT / "ats-checker.html").read_text(encoding="utf-8")
        page.route("**/ats-checker", lambda route: route.fulfill(
            content_type="text/html", body=html.replace("__PLATFORM_MENU__", menu)))
        page.route("**/api/account", lambda route: route.fulfill(json={"storageKey":"test","displayName":"Test"}))
        page.goto(BASE + "/ats-checker")
        page.locator("#file").set_input_files(str(upload))
        page.locator("#run").click(timeout=60000)
        # Synthetic agent response keeps this upload on the device.
        page.route("**/api/draft", lambda route: route.fulfill(json={"edits": []}))
        page.locator("#build").click()
        with page.expect_download() as downloaded:
            page.locator("#download-pdf").click()
        encoded = base64.b64encode(pathlib.Path(downloaded.value.path()).read_bytes()).decode()
        result = page.evaluate("""async raw=>{
          const pdfjs=await import('/cv-assets/pdf.js');
          const pdf=await pdfjs.getDocument({data:Uint8Array.from(atob(raw),c=>c.charCodeAt(0))}).promise;
          const pages=[];
          let paintedHeader=false;
          for(let index=1;index<=pdf.numPages;index++){
            const pg=await pdf.getPage(index),view=pg.getViewport({scale:1});
            const items=(await pg.getTextContent()).items;
            pages.push(items.filter(x=>x.str?.trim() && x.transform[4]>=0 && x.transform[4]<view.width &&
              x.transform[5]>=0 && x.transform[5]<view.height).map(x=>x.str).join(' '));
            if(index===1){
              const canvas=document.createElement('canvas');canvas.width=view.width;canvas.height=view.height;
              const ctx=canvas.getContext('2d');await pg.render({canvasContext:ctx,viewport:view}).promise;
              paintedHeader=ctx.getImageData(0,20,canvas.width,85).data.some((n,k)=>k%4===0&&n<100);
            }
          }
          return {pages,paintedHeader};
        }""", encoded)
        def norm(value):
            return " ".join(value.lower().split())
        first = norm(result["pages"][0])
        assert result["paintedHeader"]
        for field in ("name", "email", "phone", "location"):
            value = page.locator(f'[data-path="personal.{field}"]').input_value()
            if field == "name":
                assert value.strip()
            assert norm(value) in first, field
        titles = page.locator('[data-path^="sections."][data-path$=".name"]').evaluate_all(
            "(els)=>els.map(el=>el.value).filter(Boolean)")
        text = norm(" ".join(result["pages"]))
        for title in titles:
            assert norm(title) in text, title
        print(f"Verified the painted header, reviewed contact fields and {len(titles)} named entries across {len(result['pages'])} PDF pages.")


if __name__ == "__main__":
    verify(pathlib.Path(sys.argv[1]).resolve())
