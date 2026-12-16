"""Verify first-page packing in real browser typography across the résumé catalogue."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    sign_in(context, base, db, "page-flow")
    subscribe(db, "page-flow")
    page = context.new_page()
    page.goto(base + "/enhance-cv")
    results = page.evaluate("""async () => {
      const {fitToPages,CONTENT_PX}=await import('/cv-assets/studio-ui.js');
      const {RESUME_TEMPLATES,emptyResume,renderResumeHtml}=await import('/cv-assets/studio-core.js');
      const {paginate,capturePdfPage}=await import('/cv-assets/cv-pages.js');
      const sheet=document.createElement('article'),frame=document.createElement('iframe');
      document.body.append(sheet,frame);
      const results=[];
      for(const {id} of RESUME_TEMPLATES)for(const paper of ['a4','letter']){
        const doc=emptyResume(),scale=paper==='a4'?0.42:1;
        doc.template=id;
        doc.settings={...doc.settings,paper,pages:2,size:10,leading:1.3};
        doc.personal.name="Casey Lee";
        const block=(n)=>Array.from({length:n},(_,i)=>'Built report '+i+' for a service team.').join('\\n');
        const type=paper==='a4'?'projects':'experience';
        const items=Array.from({length:5},(_,i)=>({name:'Study '+i,title:'Role '+i,company:'Co',bullets:block(4)}));
        doc.sections=[
          {id:"a",visible:true,type:"custom",title:"Background",text:block(19)},
          {id:"b",visible:true,type,title:"Portfolio",items},
          {id:"c",visible:true,type:"custom",title:"Other skills",text:block(5)}
        ];
        doc.pageBreakBefore='b';
        sheet.className='sheet length-measure'+(paper==='letter'?' letter':'');
        sheet.style.transform='scale('+scale+')';
        const render=options=>renderResumeHtml(doc,options);
        const snapshot=JSON.stringify(doc);
        const fit=fitToPages({sheet,settings:doc.settings,paper,target:2,render});
        const [first,second]=sheet.querySelectorAll('.doc');
        const selector='.fproj,.entry,.fent';
        const moved=first.querySelectorAll(selector).length;
        const remaining=second.querySelectorAll(selector).length;
        const ids=[...sheet.querySelectorAll(selector)].map(e=>e.textContent.match(/(?:Study|Role) (\\d)/)?.[1]).join('');
        const ratio=first.getBoundingClientRect().height/scale/CONTENT_PX[paper];
        if(!moved || !remaining || ids!=='01234' || !fit.fits || ratio>1.001 ||
          sheet.querySelectorAll("h2").length!==3 || JSON.stringify(doc)!==snapshot)
          throw Error(JSON.stringify({id,paper,moved,remaining,ids,ratio,fit}));
        if(['centred','modern','sidebar'].includes(id)){
          const {pages}=await paginate(frame,sheet.innerHTML,paper,'Check');
          const rendered=[...frame.contentDocument.querySelectorAll('.pagedjs_page_content')];
          if(pages!==2 || rendered.some(el=>!el.textContent.trim()) || !rendered[0].textContent.includes('Portfolio'))
            throw Error(id+' '+paper+' incorrect print flow '+pages);
        }
        results.push([id,paper,moved]);
      }
      const text='<div class="doc resume resume-continuation"><section><p>First line</p></section></div>';
      const outcome=await paginate(frame,'<div class="doc resume"></div>'+text,'a4','Saved');
      if(outcome.pages!==1 || !frame.contentDocument.querySelector('.pagedjs_page_content').textContent.includes('First line'))
        throw Error('Blank first print page');
      const blank=document.createElement('div');
      blank.style.cssText='width:100px;height:120px;background:white';
      document.body.append(blank);
      let rejected=false;
      try{await capturePdfPage(blank);}catch{rejected=true;}
      if(!rejected)throw Error('Empty image accepted');
      return results;
    }""")
    assert len(results) >= 26
    browser.close()
