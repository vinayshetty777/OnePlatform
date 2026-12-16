"""Render actual downloads with Poppler and compare them with browser-painted pages."""
import base64
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageChops, ImageOps, ImageStat, ImageFilter
from playwright.sync_api import sync_playwright, expect
from ats_fixture import worker, sign_in, subscribe


person = {"name":"Maya Williams", "headline":"Quality Assurance & Automation Engineer",
          "email":"maya@example.invalid", "phone":"+49 151 2345678", "location":"München, Germany"}
prose = ("Verified efficient workflows with high traffic, office tools and multilingual interfaces. "
         "Worked with five delivery teams to improve accessibility across web and mobile applications. "
         "Reviewed 42 releases, reducing production defects by 31% without delaying delivery.")
resume = {"personal":person, "summary":prose, "sections":[
    {"type":"experience", "title":"Work Experience", "items":[
        {"title":"Senior QA Engineer", "company":"Example Systems", "location":"Berlin", "start":"Jan 2021", "end":"Mar 2025",
         "bullets":"\n".join(["Automated onboarding, verification and fulfilment tests with Jenkins and Python.",
                    "Improved the reliability of multilingual flows in Zürich, Düsseldorf and São Paulo."])}]},
    {"type":"skills", "title":"Technical skills", "text":"Python, SQL, CI/CD, Atlassian Jira, Tableau"},
    {"id":"more", "type":"custom", "title":"Further qualifications", "text":prose}]}
letter = {"sender":person, "recipient":{"company":"Example Systems"}, "date":"2026-03-16",
          "subject":"Application for Quality Assurance Engineer", "greeting":"Dear Hiring Manager,",
          "paragraphs":["I am applying for the Quality Assurance Engineer role.", "In my last role, I " + prose[0].lower() + prose[1:],
                        "I would welcome the opportunity to meet your team in München."], "closing":"Kind regards,"}


def inspect(page, path, template, paper, folder, simulate_shrink=False):
    name = path + "-" + template + ("-shrink" if simulate_shrink else "-phone" if page.viewport_size["width"]<500 else "")
    print("Testing", name)
    data = dict(letter if path == "cover-letter" else resume, template=template, settings={"paper":paper})
    if template=="atlas" and path=="cover-letter":
        # A long verified letter reopened with typography from another design.
        data.update(paragraphs=[" ".join([prose]*3) for _ in range(4)],fitLeading=1.5)
        data["settings"].update(size=12,autoSize=True,lengthMode="full")
    two_pages=template=="folio" or simulate_shrink or name=="enhance-cv-centred-phone"
    if two_pages:
        data["pageBreakBefore"] = "more"
        data["settings"].update(pages=2)
    if template == "folio":
        portrait = page.evaluate("""()=>{
            const img=document.createElement("canvas");
            const ctx=img.getContext("2d");
            ctx.fillStyle="#df1560";
            ctx.fillRect(0,0,img.width,img.height);
            return img.toDataURL("image/jpeg");
        }""")
        data["settings"].update(pages=2, font="Georgia", portrait=portrait)
    page.locator("#import-json").set_input_files({"name":"draft.json", "mimeType":"application/json",
                                                  "buffer":json.dumps(data).encode()})
    expect(page.locator("#sheet h1").first).to_have_text(person["name"])
    if template=="atlas":
        if path=="cover-letter":
            expect(page.locator("#print")).to_be_enabled()
            assert page.locator("#sheet .letter-blocks").inner_text().count("efficient workflows")==12
            assert page.locator("#sheet .doc").evaluate("el=>el.offsetHeight")<1008
        else:
            assert page.locator("#sheet .contact a").first.evaluate("a=>getComputedStyle(a).display")=="inline"
    if simulate_shrink:
        # Reproduce a phone that successfully paints the HTML at 1x inside
        # a 3x page image. White-page detection alone misses this failure.
        page.evaluate("""()=>{
            const original=CanvasRenderingContext2D.prototype.drawImage;
            window.shrunk=0;
            CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
                if(image instanceof HTMLImageElement && image.src.startsWith('data:image/svg+xml') &&
                    this.canvas.width>2000 && image.naturalWidth>2000){
                    window.shrunk++;
                    return original.call(this,image,0,0,this.canvas.width/3,this.canvas.height/3);
                }
                return original.call(this,image,...args);
            };
        }""")
    if not page.locator("#download-pdf").is_visible() and page.locator("#download-menu").count():
        page.locator("#download-menu").click()
    with page.expect_download(timeout=45000) as downloaded:
        page.locator("#download-pdf").click()
    dest = folder / (name + ".pdf")
    downloaded.value.save_as(dest)
    if template=="atlas":
        assert b"/Width 3175" in dest.read_bytes(), "Expected an A4 image at 384 dpi"
    if path=="enhance-cv" and template in ("centred","split"):
        assert b"/Subtype /Image" not in dest.read_bytes(), "Expected selectable vector text"
    assert not page.evaluate("()=>Boolean(window.html2canvas)"), "The primary capture path failed"
    meta = page.evaluate("""async encoded=>{
        const engine=await import('/cv-assets/pdf.js');
        engine.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
        const task=engine.getDocument({data:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))});
        try {
            const pdf=await task.promise, sheet=await pdf.getPage(1);
            const text=(await sheet.getTextContent()).items.map(item=>item.str).join(' ');
            const last=await pdf.getPage(pdf.numPages);
            const end=(await last.getTextContent()).items.map(item=>item.str).join(' ');
            const links=(await sheet.getAnnotations()).map(a=>a.url).filter(Boolean);
            return {text, end, links, count:pdf.numPages, width:sheet.view[2],height:sheet.view[3]};
        } finally {await task.destroy()}
    }""", base64.b64encode(dest.read_bytes()).decode())
    assert "efficient workflows" in meta["text"], meta
    assert abs(meta["width"] - (612 if paper=="letter" else 595.28))<0.1
    if template in ("classic","centred"):
        assert "mailto:"+person["email"] in meta["links"], meta["links"]
    if simulate_shrink:
        assert page.evaluate("window.shrunk")==2
    if two_pages:
        continuation = " ".join(meta["end"].split())
        assert "further qualifications" in continuation.lower() and "without delaying delivery" in continuation, meta
    assert meta["count"] == (2 if two_pages else 1), meta
    page.set_viewport_size({"width":1300,"height":1300})
    count = page.evaluate("""async paper=>{
        const {paginate}=await import('/cv-assets/cv-pages.js');
        const frame=document.createElement('iframe');
        frame.id='reference-sheet';
        frame.style.cssText='position:fixed;inset:0;z-index:99999;background:white;border:0;width:900px;height:1200px';
        document.body.append(frame);
        const {pages}=await paginate(frame,document.querySelector('#sheet').innerHTML,paper,'Reference');
        // A fractional page origin rounds out to a whole CSS pixel in a screenshot.
        // Exclude the surrounding gray viewer and its shadow, as in print.
        const style=frame.contentDocument.createElement("style");
        style.textContent="body{background:white!important}.pagedjs_page{box-shadow:none!important}";
        frame.contentDocument.head.append(style);
        return pages;
    }""", paper)
    assert count == meta["count"]
    for index in range(count):
        reference = page.frame_locator("#reference-sheet").locator(".pagedjs_page").nth(index)
        # A locator screenshot rounds its clip outwards to integer CSS pixels.
        # Align the paper origin to that grid without changing its content.
        reference.evaluate("""page=>{
            page.scrollIntoView({block:'start'});
            const {x,y}=page.getBoundingClientRect();
            page.style.translate=(Math.round(x)-x)+'px '+(Math.round(y)-y)+'px';
        }""")
        stem = name + ("-2" if index else "")
        preview_file = folder / (stem + "-preview.png")
        reference.screenshot(path=preview_file)
        preview = Image.open(preview_file).convert("RGB")
        subprocess.run(["pdftoppm","-png","-f",str(index+1),"-singlefile","-scale-to-x",str(preview.width),
                        "-scale-to-y",str(preview.height), str(dest),str(folder / (stem + "-export"))],check=True)
        actual = Image.open(folder / (stem + "-export.png")).convert("RGB")
        # Poppler and the browser anti-alias differently. Compare the placement
        # of ink after smoothing by one CSS pixel, rather than counting white space.
        def ink(im):
            return ImageOps.invert(im.convert("L")).filter(ImageFilter.GaussianBlur(2))
        expected = ink(preview)
        total = ImageStat.Stat(expected).sum[0]
        difference = ImageChops.difference(expected,ink(actual))
        ratio = ImageStat.Stat(difference).sum[0]/total
        print(stem, preview.size, "relative ink difference", round(ratio,3), "file bytes", dest.stat().st_size)
        assert ratio < .32, (stem,ratio)
        if template == "folio" and not index:
            red,green,_ = actual.split()
            assert ImageChops.subtract(red,green).point(lambda v:255 if v>140 else 0).getbbox(), "Portrait missing"
    page.locator("#reference-sheet").evaluate("frame=>frame.remove()")


with worker() as (base,db), sync_playwright() as pw, TemporaryDirectory() as tmp:
    folder = Path(os.getenv("PDF_VISUAL_OUTPUT",tmp))
    folder.mkdir(parents=True,exist_ok=True)
    browser = pw.chromium.launch(channel="msedge")
    for path,template,paper in [("enhance-cv","centred","a4"),("resume-builder","modern","letter"),
                                ("cover-letter","classic","a4"),("resume-builder","folio","a4"),
                                ("enhance-cv","centred","mobile"),("enhance-cv","split","mobile"),
                                ("enhance-cv","modern","mobile-proof"),("enhance-cv","atlas","mobile"),
                                ("cover-letter","atlas","a4")]:
        simulate_shrink=paper=="mobile-proof"
        if os.getenv("PDF_VECTOR_ONLY")=="1" and template not in ("centred","split"):
            continue
        mobile = template=="folio" or paper.startswith("mobile")
        if mobile: paper="a4"
        context = browser.new_context(viewport={"width":390 if mobile else 1300,"height":844 if mobile else 1300},
                                      device_scale_factor=3 if mobile and path=="enhance-cv" else 2, is_mobile=mobile, has_touch=mobile)
        user="visual-"+template+("-phone" if mobile else "")
        sign_in(context,base,db,user)
        subscribe(db,user)
        page = context.new_page()
        page.set_default_timeout(90000)
        page.on("pageerror", lambda exc:print("Browser error", str(exc)[:200]))
        page.goto(base + "/" + path)
        page.locator("#sheet .doc").first.wait_for()
        inspect(page,path,template,paper,folder,simulate_shrink)
        context.close()
    browser.close()
