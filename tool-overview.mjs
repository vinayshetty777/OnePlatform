import {launchCountry,pauseMessageFor,markets,offersForMarket,purchaseMarket,paymentsPaused} from "./prepaid.mjs";
import {countryNames} from "./countries.mjs";
import {priceCard,pricingNote,formatMarketMoney,passTerm} from "./pricing-card.mjs";
import {cvUpload} from "./cv-upload.mjs";
import {POSTING_LIMIT} from "./posting-context.mjs";
import {required as referralTarget} from "./referrals.mjs";

// Example copy belongs to the public preview. The editor loads the user's documents separately.
const tools={
  "/enhance-cv":{
    name:"Enhance CV",tone:"sage",headline:"Tailor your CV to a job description.",
    description:"Upload your CV and paste a job link or description. Preview one tailored résumé for free. With Pro, you can review each rewrite, adjust the layout and download a PDF or Word file.",
    takeaway:{
      heading:"Which job keywords belong on your CV?",
      explanation:"Choose terms you can connect to a specific task. In the example, the analyst checked report totals with Finance. If a posting calls this “data validation”, the analyst can describe exactly what they validated. The same bullet gives no evidence that they designed the reporting system.",
      links:[["/guides/tailor-resume","How to tailor a résumé"],["/ats-checker","Check your ATS match"]]
    },
    example:"Experience excerpt",views:["Original","Tailored"],initial:1,
    samples:[
      '<small>Operations analyst</small><strong>Monthly reporting</strong><p>Prepared monthly reports in SQL and checked totals with Finance.</p>',
      '<small>Applying for a reporting role</small><strong>Monthly reporting</strong><p>Prepared <mark>monthly SQL reports</mark> and <mark>validated report totals</mark> with Finance.</p>'
    ]
  },
  "/cover-letter":{
    name:"Cover Letter",tone:"clay",headline:"Write a cover letter for a specific job.",
    description:"Use your résumé and the job posting to draft a letter for one employer. Check the role and company, choose a language and length, then edit individual paragraphs before downloading.",
    takeaway:{
      heading:"How do you open a cover letter?",
      explanation:"Pick one need from the posting and show where you have met it. For a support job focused on onboarding, a guide you wrote for first-time customers gives the reader a concrete example. In the closing, offer to walk the team through that guide.",
      links:[["/guides/cover-letter","How to structure your letter"],["/enhance-cv","Tailor your CV to the same job"]]
    },
    example:"Sample letter",views:["Opening","Closing"],initial:0,
    samples:[
      '<small>Application for a support role</small><strong>Dear hiring team,</strong><p>Your team helps customers get started. In my last support role, I turned common setup questions into guides for first-time users.</p>',
      '<small>Application for a support role</small><p>I’d welcome the chance to show you one of those guides and discuss how I could help your customers.</p><strong class="guide-signature">Kind regards,<br>Alex Morgan</strong>'
    ]
  },
  "/resume-builder":{
    name:"Write a résumé from scratch",tone:"blue",headline:"Build a résumé with an editable template.",
    description:"Start with a blank résumé. Add experience, education, projects and skills, then move the strongest section up. Preview each page before exporting to PDF or Word.",
    takeaway:{
      heading:"What belongs first on your résumé?",
      explanation:"Lead with the section that best demonstrates a requirement. For a project coordinator role, a course project where you scheduled volunteer shifts can come before an unrelated part-time job. Give the project a clear label and explain your role so the reader can tell what you did.",
      links:[["/guides/first-resume","Write your first résumé"],["/guides/ats-resume","Format an ATS-friendly résumé"],["/enhance-cv","Start with an existing CV"]]
    },
    example:"Sample layout",views:["One column","Two columns"],initial:0,
    samples:["one","two"].map(layout=>'<small>Résumé layout</small><strong>Alex Morgan</strong><div class="guide-columns '+layout+'"><div><b>Experience</b><p>Project coordinator<br>Scheduled volunteer shifts</p></div><div><b>Skills</b><p>Scheduling<br>Excel</p></div></div>')
  },
  "/jobs":{
    name:"Job Search",tone:"plum",headline:"Find jobs that match your résumé.",
    description:"Search by role or add a résumé to start with your job title and skills. Filter by country, city, experience level and posting date. With a résumé, you can sort jobs by ATS match. Register for one free search with up to five results. Additional searches and more results require Pro.",
    takeaway:{
      heading:"How should you use a job match score?",
      explanation:"The score estimates how closely your résumé matches the listing. For example, a product analyst opening might mention SQL and dashboards but also require experience designing experiments. Read the requirements before you choose a job. Open the listing to bring the posting into your résumé or cover letter.",
      links:[["/guides/search-jobs-by-resume","Find jobs by skill"],["/guides/tailor-resume","Tailor your résumé"],["/cover-letter","Draft a cover letter"]]
    },
    example:"Sample search",views:["All cities","Berlin"],initial:0,
    samples:[
      '<small>Product analyst · Germany</small><strong>Product Analyst</strong><p>Berlin · Hybrid</p><hr><strong>Junior Product Analyst</strong><p>Hamburg · On-site</p>',
      '<small>Product analyst · Berlin</small><strong>Product Analyst</strong><p>Berlin · Hybrid</p>'
    ]
  }
};

export function overviewTool(path,countryPage){
  const key=countryPage?"/jobs":path;
  return Object.hasOwn(tools,key)?key:null;
}

export function overviewTitle(path){return tools[path].name;}

function radioGroup(label,id,values,selected){
  return `<fieldset class="guide-switch"><legend>${label}</legend>${values.map(([value,text])=>
    `<label><input id="guide-${id}-${value}" name="guide-${id}" type="radio" value="${value}"${value===selected?" checked":""}><span>${text}</span></label>`
  ).join("")}</fieldset>`;
}

export function pricingReferral(signedIn=false){
  const destination="/profile#referrals";
  const href=signedIn?destination:"/register?next="+encodeURIComponent(destination);
  return `<aside class="pricing-referral" aria-label="Referral reward">
    <span class="referral-gift" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C12 5 10 2.5 8 2.5a2.75 2.75 0 0 0 0 5.5h8a2.75 2.75 0 0 0 0-5.5C14 2.5 12 5 12 8Z"/></svg></span>
    <div><strong>Earn one free month of Pro</strong>
      <p>Share your referral link or code from your profile. When ${referralTarget} new friends sign up with it and verify their email addresses, we’ll automatically add a free month. Once per account.</p></div>
    <a href="${href}">${signedIn?"View my referrals":"Sign up to get my code"} <span aria-hidden="true">→</span></a>
  </aside>`;
}

function marketOffers(country,{indiaPaused,scope,paidScope,euroSchedule}){
  const policy={LAUNCH_COUNTRIES:scope,PAID_COUNTRIES:paidScope,INDIA_PAYMENTS_PAUSED:indiaPaused?"1":"0"};
  const market=country?purchaseMarket(country,policy):"INTL";
  const paused=paymentsPaused(policy,market);
  const listing=paused?[]:offersForMarket(market,euroSchedule);
  return {market,paused,listing};
}

export function renderPricing(country,options={}){
  const {signedIn=false,locale,design,scope}=options;
  const {market,paused,listing}=marketOffers(country,options);
  const name=countryNames[country] || markets.INTL.name;
  const selector=signedIn
    ? `<p>Pricing for <strong>${name}</strong></p>`
    : `<form method="post" class="guide-country"><label for="pricing-country">See prices for your country</label>
      <select id="pricing-country" name="country" required onchange="this.form.requestSubmit()"><option value="" disabled${country?"":" selected"}>Choose a country or territory</option>${Object.entries(countryNames).filter(([id])=>launchCountry(id,scope)).map(([id,label])=>
        `<option value="${id}"${country===id?" selected":""}>${label}</option>`).join("")}</select>
      <noscript><button type="submit">Show prices</button></noscript></form>`;
  let cards=paused?`<p role="status">${pauseMessageFor(market)}</p>`:'<p>Pro pricing is currently unavailable for your selected country.</p>';
  if(listing.length){
    cards=`<div class="guide-prices" data-market="${market}">${listing.map(plan=>{
      return `<article class="guide-plan">${priceCard(plan,listing,false,locale).details}
        <a class="guide-action" href="/plans?market=${market}&amp;${plan.days?"days="+plan.days:"months="+plan.months}${design?"&amp;template="+encodeURIComponent(design.id):""}" aria-label="Review ${plan.days?"1-week":plan.months+"-month"} plan in ${name}">Review plan <span aria-hidden="true">↗</span></a></article>`;
    }).join("")}</div>`;
  }
  return `<section class="guide-billing" id="guide-pricing" aria-label="Pro pricing"><div class="guide-billing-head"><div><h2>One pass for all Pro tools</h2>
    <p>Get AI Job Search, Enhance CV, Résumé Builder, Cover Letter, Interview Prep and document downloads. Pay once, with no automatic renewal. ${pricingNote(listing)}</p></div>
    ${selector}</div>${pricingReferral(signedIn)}${cards}</section>`;
}

export function renderOverview(path,{country,signedIn,locale,design,indiaPaused,scope,paidScope,euroSchedule}){
  const tool=tools[path];
  const freePreview=path==="/enhance-cv" && signedIn;
  // Use the same country, prepaid term and total as the plan cards below.
  const entry=freePreview && country && marketOffers(country,{indiaPaused,scope,paidScope,euroSchedule})
    .listing.sort((a,b)=>a.amount-b.amount)[0];
  const downloadOffer=entry?`<div class="preview-pass">
    <div><strong>Download as PDF or Word</strong>
      <span>Pro from ${formatMarketMoney(entry.market,entry.currency,entry.amount,locale)} for ${passTerm(entry)}${entry.market==="US"?" plus applicable sales tax":""}. Pay once, no automatic renewal.</span>
    </div>
    <a id="preview-upgrade" href="/plans">View Pro passes →</a>
  </div>`:'<div class="preview-pass"><span>Downloads require Pro. New purchases are unavailable for your billing country. You can still review your preview here.</span></div>';
  const preview=freePreview?`<section class="free-preview-form"><h1>Preview one tailored résumé</h1>
    <aside id="preview-limit" hidden>
      <strong>You’ve used your one free résumé preview.</strong>
      <span>You can still review it and change the template.</span>
      ${entry?'<a href="/plans">Upgrade to Pro to build another résumé</a>':""}
    </aside>
    <form id="preview-build" hidden>
      <fieldset><legend>1. Upload CV</legend>${cvUpload("preview-file",{required:true})}
        <p class="guide-hint">Use a text PDF, including a LinkedIn export. Scanned PDFs need text recognition first.</p></fieldset>
      <fieldset><legend>2. Job link or description</legend>
        <label for="preview-url">Job link</label>
        <div class="preview-import">
          <input id="preview-url" type="url" name="url" placeholder="https://…" maxlength="3000" aria-describedby="preview-import-status">
          <button type="button" id="preview-fetch">Fetch description</button>
        </div>
        <p id="preview-import-status" class="guide-hint" role="status"></p>
        <label for="preview-job">Job description</label>
        <textarea id="preview-job" name="job" rows="5" maxlength="${POSTING_LIMIT}" placeholder="Paste the description here or fetch it from the link above."></textarea></fieldset>
      <fieldset><legend>3. Choose a template</legend>
        <select id="preview-template" aria-label="Résumé template"><option value="auto">Choose automatically</option></select>
        <button type="submit">Build preview</button></fieldset>
    </form><p id="preview-message" role="status">Checking for a saved preview…</p>
    <button hidden id="preview-retry" type="button">Retry PDF preview</button>
    <article hidden id="free-result" aria-label="Résumé PDF preview">
      <label for="preview-change-template">Change template</label>
      <select id="preview-change-template"></select>
      <div class="preview-tools">
        <div class="preview-pages">
          <button type="button" id="preview-prev" aria-label="Previous page">‹</button>
          <span id="preview-count" aria-live="polite"></span>
          <button type="button" id="preview-next" aria-label="Next page">›</button>
        </div>
        <select id="preview-zoom" aria-label="Preview zoom"><option value="100">Fit width</option>
          <option value="125">125%</option><option value="150">150%</option>
          <option value="200">200%</option><option value="250">250%</option></select>
        ${downloadOffer}
      </div>
      <div id="preview-viewport" tabindex="0" role="region" aria-label="PDF page"></div>
    </article></section>
    <script type="module" src="/cv-assets/preview-build.js"></script>`:
    path==="/jobs" && !signedIn?'<a class="guide-preview-link" href="/register?next=%2Fjobs">Try AI Job Search free</a>':
    path==="/enhance-cv"?'<a class="guide-preview-link" href="/register?next=%2Fenhance-cv">Create an account to preview one tailored résumé</a>':"";
  const heroHeading=freePreview?"h2":"h1";
  const hero=`<div class="guide-hero"><div class="guide-intro"><p class="guide-name">${tool.name}</p>
    <${heroHeading}>${tool.headline}</${heroHeading}><p class="guide-description">${tool.description}</p>
    ${design?`<p class="guide-selection">You chose <strong>${design.name}</strong>. You can change templates in the builder.</p>`:""}${freePreview?"":preview}</div>
    <div class="guide-example"><div class="guide-example-head"><span>${tool.example}</span>
    ${radioGroup(tool.example+" view","sample",tool.views.map((v,i)=>[String(i),v]),String(tool.initial))}</div>
    ${tool.samples.map((s,i)=>`<div class="guide-paper" data-sample="${i}">${s}</div>`).join("")}</div></div>`;
  const {heading,explanation,links}=tool.takeaway;
  const takeaway=`<section class="guide-takeaway" aria-labelledby="guide-question">
    <h2 id="guide-question">${heading}</h2>
    <div><p>${explanation}</p>
      <ul>${links.map(([href,label])=>`<li><a href="${href}">${label}<span aria-hidden="true"> →</span></a></li>`).join("")}</ul>
    </div></section>`;
  return `<section class="tool-guide" data-tone="${tool.tone}">${freePreview?`<div class="free-preview-layout">${preview}${hero}</div>`:hero}${renderPricing(country,{signedIn,locale,design,indiaPaused,scope,paidScope,euroSchedule})}${takeaway}</section>`;
}
