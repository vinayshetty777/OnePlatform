"""Exercise portrait import, authenticated paste history, cover editing, and profile navigation."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from xml.etree import ElementTree
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
from PIL import Image, ImageDraw
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader

CV = """Alex Chen
Data Engineer
alex@example.org
Summary
I build Python data pipelines and SQL reporting for analytics teams.
Experience
Data Engineer, Example Systems, Berlin
2021 - 2024
Built Python pipelines and maintained SQL reports for ten teams.
Skills
Python, SQL, data modelling"""
JOB = "Data Engineer\nDevelop and maintain Python data pipelines and SQL reports for analytics teams."


def portrait_pdf(path, photo=True):
    pdf=Canvas(str(path),pagesize=(595,842))
    if photo:
        image=Image.linear_gradient("L").resize((140,140)).convert("RGB")
        draw=ImageDraw.Draw(image)
        draw.ellipse((45,22,95,78),fill="#98644a")
        draw.ellipse((26,78,114,188),fill="#415c6e")
        pdf.drawImage(ImageReader(image),456,710,78,96)
    for i,line in enumerate(CV.splitlines()):
        pdf.drawString(48,797-i*22,line)
    pdf.save()


def open_fold(page,id):
    fold=page.locator("#"+id)
    fold.wait_for()
    if not fold.evaluate("e=>e.open"):
        fold.locator(":scope > summary").click()


def paste(page,id,value):
    with page.expect_response(lambda r:r.url.endswith("/api/posting-history") and r.request.method=="POST") as result:
        page.locator("#"+id).evaluate("""(field,text)=>{const data=new DataTransfer();data.setData('text/plain',text);field.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data}));}""",value)
    assert result.value.ok


with TemporaryDirectory() as tmp,worker() as (url,db),sync_playwright() as pw:
    path=Path(tmp,"example.pdf")
    portrait_pdf(path)
    browser=pw.chromium.launch(channel="msedge")
    ctx=browser.new_context()
    sign_in(ctx,url,db,"studio-one");subscribe(db,"studio-one")
    page=ctx.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(url+"/enhance-cv")
    open_fold(page,"build-panel")
    page.locator("#cv-file").set_input_files(path)
    expect(page.locator("#build-status")).to_contain_text("profile photo imported")
    for value in ["First posting","Second posting","Third posting",JOB,"Second posting"]:
        paste(page,"build-job",value)
    history=page.locator("#build-panel .recent-postings")
    history.locator("summary").click()
    buttons=history.locator("button")
    expect(buttons).to_have_count(3)
    assert buttons.all_text_contents()==["Second posting",JOB.replace("\n"," "),"Third posting"]
    buttons.nth(1).click()
    expect(page.locator("#build-job")).to_have_value(JOB)
    open_fold(page,"build-options")
    page.locator("#build-ai").uncheck()
    page.locator("#build").click()
    image=page.locator("#sheet img.resume-portrait")
    expect(image).to_have_count(1,timeout=45000)
    assert image.evaluate("el=>el.complete && el.naturalWidth===192")
    expect(page.locator("#sheet h1")).to_contain_text("Alex Chen",ignore_case=True)
    page.locator("#download-menu").click()
    with page.expect_download() as downloaded:page.locator("#download-docx").click()
    word=Path(tmp,"export.docx");downloaded.value.save_as(word)
    with ZipFile(word) as archive:
        assert archive.read("word/media/portrait.jpg").startswith(b"\xff\xd8")
        ElementTree.fromstring(archive.read("word/document.xml"))
    page.locator("#preview-pages").click()
    expect(page.frame_locator("#preview-frame").locator(".pagedjs_page .resume-portrait")).to_have_count(1)
    markup=page.frame_locator("#preview-frame").locator("html").evaluate("""el=>{
      const css=[...document.styleSheets].flatMap(s=>[...s.cssRules].map(r=>r.cssText)).join(' ');
      return '<style>'+css+'</style>'+document.querySelector('.pagedjs_pages').outerHTML;
    }""")
    printed=ctx.new_page()
    printed.set_content(markup)
    output=Path(os.environ.get("CHECK_PDF_DIR",tmp),"portrait-resume.pdf")
    printed.pdf(path=output,prefer_css_page_size=True)
    printed.close()
    page.locator("#preview-close").click()
    assert output.read_bytes().startswith(b"%PDF-")
    # Read the actual printed document using the same PDF importer a returning customer uses.
    page.locator("#cv-file").set_input_files(output)
    expect(page.locator("#build-status")).to_contain_text("profile photo imported")
    assert "alex chen" in page.locator("#cv-text").input_value().lower()
    page.goto(url+"/cover-letter")
    open_fold(page,"letter-draft")
    page.locator("#cv-file").set_input_files(word)
    expect(page.locator("#draft-status")).to_contain_text("profile photo loaded")
    page.locator("#letter-length").select_option("half")
    page.locator("#job").fill(JOB)
    # Choose a deterministic, source-based model response that fits this header in the half-page template.
    sample=page.evaluate("""async(job)=>{
      const {emptyCover,parseCv,renderCoverHtml,postingTitle,postingCompany,coverReference}=await import('/cv-assets/studio-core.js');
      const letter=emptyCover();
      letter.sender=parseCv(document.querySelector('#cv-text').value).personal;
      letter.job.role=postingTitle(job);letter.recipient.company=postingCompany(job);
      letter.settings.lengthMode='half';
      letter.settings.portrait=(await (await fetch('/api/studio/resume')).json()).document.settings.portrait;
      const sheet=document.createElement('div');sheet.className='sheet length-measure';document.body.append(sheet);
      try{
        const limit=(297*coverReference('half').baseline/841.89-14)*96/25.4+8;
        const line='I built Python pipelines and maintained SQL reports for ten teams.';
        for(let n=5;n<26;n++){
          const blocks=['I am applying for the Data Engineer role. '+line.repeat(2),'', 'I would welcome the opportunity to discuss how our teams use these reports.'];
          blocks[1]=Array(n).fill(line).join(' ');
          letter.paragraphs=blocks;sheet.innerHTML=renderCoverHtml(letter);
          const height=sheet.firstElementChild.offsetHeight;
          if(height<=limit && height>=limit-28 && blocks.join(' ').split(/ +/).length>=114)return blocks;
        }
        throw Error('Could not construct a fitting model fixture');
      }finally{sheet.remove();}
    }""",JOB)
    def draft(route):
        assert len(sample)==3
        route.fulfill(json={"validated":True,"language":"en","cover_letter":"\n\n".join(sample)})
    page.route("**/api/draft",draft)
    page.locator("#generate").click()
    expect(page.locator("#generate")).to_be_enabled(timeout=15000)
    assert "checked against" in page.locator("#draft-status").inner_text(),page.locator("#draft-status").inner_text()
    expect(page.locator("#sheet .resume-portrait")).to_have_count(1)
    expect(page.locator("#sheet h1")).to_contain_text("Alex Chen",ignore_case=True)
    page.locator("#edit-letter").click()
    expect(page.get_by_role("tab",name="Edit",exact=True)).to_have_attribute("aria-selected","true")
    page.locator("#body .outline-item > summary").first.click()
    page.locator("#body textarea").first.fill("I build reliable reporting systems.")
    expect(page.locator("#sheet .letter-blocks")).to_contain_text("I build reliable reporting systems.")
    page.get_by_role("tab",name="Review").click()
    open_fold(page,"letter-checks")
    expect(page.locator("#checks")).to_be_visible()
    plain=Path(tmp,"plain.pdf");portrait_pdf(plain,False)
    page.goto(url+"/resume-builder")
    page.locator("#guide-full").click()
    page.get_by_label("Full name",exact=True).click()
    expect(page.locator("#contact-panel input").first).to_be_focused()
    page.get_by_role("tab",name="Set up").click()
    open_fold(page,"build-panel")
    open_fold(page,"build-options")
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-file").set_input_files(plain)
    expect(page.locator("#build-status")).to_contain_text("CV imported.")
    assert page.locator("#example-sheet .resume-portrait").count()==0
    page.goto(url+"/profile#about")
    expect(page.locator("#headline")).to_be_visible()
    expect(page.locator("#settings")).to_be_hidden()
    page.locator("#headline").fill("Platform Engineer")
    page.locator("#index a[href='#settings']").click()
    expect(page.locator("#billing-status")).to_be_visible()
    page.go_back()
    expect(page.locator("#headline")).to_have_value("Platform Engineer")
    if os.environ.get("CHECK_PDF_DIR"):
        page.screenshot(path=Path(os.environ["CHECK_PDF_DIR"],"profile-desktop.png"))
    page.set_viewport_size({"width":375,"height":812})
    page.locator("#profile-jump").select_option("support")
    expect(page.locator("#support a[href='/support']")).to_be_visible()
    assert not page.locator("#op-main-menu a[href='/support']").count()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    if os.environ.get("CHECK_PDF_DIR"):
        page.screenshot(path=Path(os.environ["CHECK_PDF_DIR"],"profile-mobile.png"))
    page.locator("#support a[href='/support']").click()
    expect(page).to_have_url(url+"/support")
    sign_in(ctx,url,db,"studio-two")
    page.goto(url+"/ats-checker")
    recent=page.locator(".recent-postings").first
    recent.locator("summary").click()
    expect(recent).to_contain_text("Your last three pasted descriptions will appear here.")
    paste(page,"jd","Private second account posting")
    sign_in(ctx,url,db,"studio-one")
    recent.locator("summary").click()
    expect(recent).to_contain_text("Could not load suggestions for this account.")
    page.goto(url+"/cover-letter")
    open_fold(page,"letter-draft")
    recent=page.locator(".recent-postings").first
    recent.locator("summary").click()
    expect(recent.locator("button")).to_have_count(3)
    assert "Private second account posting" not in recent.inner_text()
    assert not errors,errors
    browser.close()
print("Verified PDF and DOCX portraits, document exports, cover editing, profile navigation and two-account paste history.")
