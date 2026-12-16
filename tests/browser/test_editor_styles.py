"""Check explicit template choices before and after a build, including the saved document."""
from ats_fixture import worker, sign_in, subscribe
from common import CV
from playwright.sync_api import sync_playwright, expect
import re

JOB = "Data Engineer\nAt Northbridge we develop reliable analytics pipelines using Python, SQL, Kafka and Delta Lake."
def click(p,selector):
    p.locator(selector).evaluate("el=>el.click()")

def check_catalog(p,letter):
    results=p.evaluate("""async letter=>{
        const {emptyResume,emptyCover,RESUME_TEMPLATES,COVER_TEMPLATES,renderResumeHtml,renderCoverHtml}
          =await import('/cv-assets/studio-core.js');
        const base=letter?emptyCover():emptyResume();
        if(letter){
            base.sender.name="Alex Gray";base.job.role="Engineer";
            base.paragraphs=["I build analytics pipelines."];
            base.fitLeading=1.21;
        }else{
            base.personal.name="Alex Gray";base.summary="I build analytics pipelines.";
        }
        Object.assign(base.settings,{font:"Verdana",size:12,sizeSelected:true,accent:"#982a35",
            accentSelected:true,leading:1.5,leadingSelected:true});
        const probe=document.createElement("div");
        probe.className="sheet length-measure";document.body.append(probe);
        const failures=[],choices=letter?COVER_TEMPLATES:RESUME_TEMPLATES;
        for(const t of choices){
            base.template=t.id;
            probe.innerHTML=(letter?renderCoverHtml:renderResumeHtml)(base);
            const doc=probe.querySelector('.doc'),body=getComputedStyle(doc);
            const title=doc.querySelector(letter?'.subject':'h2');
            if(!title || getComputedStyle(title).color!=='rgb(152, 42, 53)' ||
               !body.fontFamily.includes('Verdana') || body.fontSize!=='16px' ||
               body.lineHeight!=='24px')failures.push(t.id);
        }
        probe.remove();
        return {count:choices.length,failures};
    }""",letter)
    assert results["count"]==(23 if letter else 28) and not results["failures"],results

def style(p,letter,second=False):
    key=("classic" if letter else "centred") if second else "atlas"
    click(p,"#style-picker")
    click(p,'#gallery button[value="'+key+'"]')
    click(p,"#use-layout")
    values={"letter-font" if letter else "resume-font":"Georgia" if second else "Verdana",
            "size":"11" if second else "12","leading":("1.35" if letter else "1.2") if second else ("1.6" if letter else "1.5"),
            "paper":"letter" if second else "a4","accent":"#176383" if second else "#982a35"}
    if not letter:values["pages"]="1" if second else "2"
    for id,value in values.items():
        p.locator("#"+id).evaluate("""(el,value)=>{
            el.value=value;
            if(el.value!==value)throw Error(el.id+" missing "+value);
            el.dispatchEvent(new Event(el.type==='color'?'input':'change',{bubbles:true}));
        }""",value)
    verify(p,letter,second)

def verify(p,letter,second):
    status=p.evaluate("""letter=>{
        const el=document.querySelector('#sheet .doc');
        const style=getComputedStyle(el);
        const heading=el.querySelector(letter?'.subject':'h2')||el.querySelector('.headline,.fhl');
        return [el.className,style.fontFamily,el.style.fontSize,el.style.lineHeight,
          heading && getComputedStyle(heading).color,document.querySelector('#sheet').classList.contains('letter')];
    }""",letter)
    assert (("ref-letter" if letter else "fmt-centred") if second else "tpl-atlas") in status[0],status
    assert ("Georgia" if second else "Verdana") in status[1],status
    assert status[2:]==(["11pt","1.35" if letter else "1.2","rgb(23, 99, 131)",True] if second else
                       ["12pt","1.6" if letter else "1.5","rgb(152, 42, 53)",False]),status

def check(p,base,tool):
    letter=tool=="cover-letter"
    requests=[]
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    def draft(route):
        data=route.request.post_data_json
        requests.append(data["kind"])
        if data["kind"]=="cover_letter":
            route.fulfill(json={"source":"model","validated":True,"language":"en","warnings":[],
                "cover_letter":"I am applying for the Data Engineer role at Northbridge. I build streaming pipelines using Python and Kafka.\n\nI used SQL for analytics and packaged services with Docker. I would welcome a conversation about the team."})
        else:route.fulfill(json={"edits":[],"evidenceReviewed":True})
    p.route("**/api/draft",draft)
    p.goto(base+"/"+tool)
    p.wait_for_selector("#sheet .doc",state="attached")
    if tool!="resume-builder":check_catalog(p,letter)
    if tool=="resume-builder":
        p.locator("#guide-full").click()
        p.get_by_label("Full name",exact=True).fill("Jane Doe")
        p.locator("#summary-panel > summary").click()
        p.locator("#summary > textarea").fill("Data engineer building pipelines in Python, Kafka and SQL.")
        click(p,"#tailor-draft")
    else:
        p.locator("#cv-text").fill(CV)
    p.locator("#job" if letter else "#build-job").fill(JOB)
    if letter:
        p.locator("#letter-length").evaluate("el=>{el.value='half';el.dispatchEvent(new Event('change'))}")
    else:
        p.locator("#build-ai").evaluate("el=>el.checked=false")
    style(p,letter)
    click(p,"#generate" if letter else "#build")
    expect(p.locator("#draft-status" if letter else "#build-status")).to_contain_text(
        "ready" if letter else "Saved as project",timeout=45000)
    verify(p,letter,False)
    before=p.locator("#sheet").text_content()
    if letter:
        body=p.locator("#sheet .letter-blocks").text_content()
    count=len(requests)
    style(p,letter,True)
    assert len(requests)==count
    expect(p.locator("#sheet")).to_contain_text("Jane Doe",ignore_case=True)
    assert before and not errors,errors
    if letter:assert body==p.locator("#sheet .letter-blocks").text_content()
    p.wait_for_timeout(1600)
    p.reload()
    expect(p.locator("#sheet")).to_contain_text("Jane Doe",ignore_case=True,timeout=14000)
    verify(p,letter,True)
    assert not errors,errors
    print("PASS",tool,p.viewport_size["width"],"style, build, live update, reload")

with worker() as (base,db),sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    for width in [1366,390]:
        for tool in ["enhance-cv","resume-builder","cover-letter"]:
            ctx=browser.new_context(viewport={"width":width,"height":920},is_mobile=width==390,has_touch=width==390)
            user="styles-"+tool+str(width)
            sign_in(ctx,base,db,user)
            subscribe(db,user)
            check(ctx.new_page(),base,tool)
            ctx.close()
    browser.close()
