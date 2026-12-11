import {markets,offersForMarket,marketForCountry} from "./prepaid.mjs";
import {countryNames} from "./countries.mjs";
import {priceCard} from "./pricing-card.mjs";

// Example copy belongs to the public preview. The editor loads the user's documents separately.
const tools={
  "/enhance-cv":{
    name:"Enhance CV",tone:"sage",headline:"Show the experience that fits.",
    description:"Bring your résumé and a job posting. Compare the language, refine your bullets, and choose which projects earn a place on the page.",
    example:"Experience excerpt",views:["Original","Tailored"],initial:1,
    samples:[
      '<small>Operations analyst</small><strong>Monthly reporting</strong><p>Prepared monthly reports in SQL and checked totals with Finance.</p>',
      '<small>Applying for a reporting role</small><strong>Monthly reporting</strong><p>Built <mark>monthly SQL reports</mark> and worked with Finance to <mark>validate totals</mark> before publication.</p>'
    ]
  },
  "/cover-letter":{
    name:"Cover Letter",tone:"clay",headline:"Make the case in your own words.",
    description:"Turn your résumé and a job description into a letter for one employer. Choose the language, length and template, then edit the draft before downloading it.",
    example:"Sample letter",views:["Opening","Closing"],initial:0,
    samples:[
      '<small>Application for a support role</small><strong>Dear hiring team,</strong><p>In my last support role, I wrote guides for the questions customers asked most often. Your focus on helping people get started caught my attention.</p>',
      '<small>Application for a support role</small><p>I’d welcome the chance to show you one of those guides and discuss how I could help your customers.</p><strong class="guide-signature">Kind regards,<br>Alex Morgan</strong>'
    ]
  },
  "/resume-builder":{
    name:"Fresh Resume Builder",tone:"blue",headline:"Build your résumé from a blank page.",
    description:"Start with a template and add your experience, education and skills. Rearrange the sections, preview the layout, and export your finished résumé.",
    example:"Sample layout",views:["One column","Two columns"],initial:0,
    samples:["one","two"].map(layout=>'<small>Résumé layout</small><strong>Alex Morgan</strong><div class="guide-columns '+layout+'"><div><b>Experience</b><p>Project coordinator<br>Planning and delivery</p></div><div><b>Skills</b><p>Scheduling<br>Reporting</p></div></div>')
  },
  "/jobs":{
    name:"Job Search",tone:"plum",headline:"Find openings where you want to work.",
    description:"Start with a role or keyword, then narrow the listings by location and posting date. Open a job to take its requirements into your résumé or cover letter.",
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

export function renderPricing(country,{signedIn=false}={}){
  const market=country?marketForCountry(country):"INTL";
  const listing=offersForMarket(market);
  const name=countryNames[country] || markets.INTL.name;
  const selector=signedIn
    ? `<p>Pricing for <strong>${name}</strong></p>`
    : `<form method="post" class="guide-country"><label for="pricing-country">See prices for your country</label>
      <select id="pricing-country" name="country" required onchange="this.form.requestSubmit()"><option value="" disabled${country?"":" selected"}>Choose a country or territory</option>${Object.entries(countryNames).map(([id,label])=>
        `<option value="${id}"${country===id?" selected":""}>${label}</option>`).join("")}</select>
      <noscript><button type="submit">Show prices</button></noscript></form>`;
  let cards='<p>Pro pricing is currently unavailable for your selected country.</p>';
  if(listing.length){
    cards=`<div class="guide-prices" data-market="${market}">${listing.map(plan=>{
      return `<article class="guide-plan">${priceCard(plan,listing).details}
        <a class="guide-action" href="/plans?market=${market}&amp;months=${plan.months}" aria-label="Review ${plan.months}-month plan in ${name}">Review plan <span aria-hidden="true">↗</span></a></article>`;
    }).join("")}</div>`;
  }
  return `<section class="guide-billing" id="guide-pricing" aria-label="Pro pricing"><div class="guide-billing-head"><div><h2>One pass for all Pro tools</h2>
    <p>Enhance CV, Cover Letter, Fresh Resume Builder, Job Search and Interview Studio are included. ${listing.some(plan=>plan.months>1)?"Savings are compared with buying one-month passes for the same period.":""}</p></div>
    ${selector}</div>${cards}</section>`;
}

export function renderOverview(path,{country,signedIn}){
  const tool=tools[path];
  const preview=path!=="/enhance-cv"?"":signedIn?'<section><h2>Preview one tailored résumé</h2><form id="preview-build"><label>Upload CV <input type="file" accept=".pdf,.docx,.txt" required></label><p>Use a text PDF, including a LinkedIn export, DOCX or TXT. Scanned PDFs need text recognition first.</p><label>Job link <input type="url" name="url"></label><details><summary>Paste the job description</summary><textarea name="job"></textarea></details><button>Build preview</button></form><p id="preview-message" role="status"></p><article id="free-result"></article><a hidden id="preview-upgrade" href="/plans">Unlock PDF download with Pro</a></section><script type="module" src="/cv-assets/preview-build.js"></script>':'<a href="/register?next=%2Fenhance-cv">Create an account to preview one tailored résumé</a>';
  const hero=`<div class="guide-hero"><div class="guide-intro"><p class="guide-name">${tool.name}</p>
    <h1>${tool.headline}</h1><p>${tool.description}</p></div>
    <div class="guide-example"><div class="guide-example-head"><span>${tool.example}</span>
    ${radioGroup(tool.example+" view","sample",tool.views.map((v,i)=>[String(i),v]),String(tool.initial))}</div>
    ${tool.samples.map((s,i)=>`<div class="guide-paper" data-sample="${i}">${s}</div>`).join("")}</div></div>`;
  return `<section class="tool-guide" data-tone="${tool.tone}">${preview}${hero}${renderPricing(country,{signedIn})}</section>`;
}
