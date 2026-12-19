// Public, server-rendered guidance. All content is editorial and independent of account data.
import { regionalGuides } from "./regional-guides.mjs";
import {exercise} from "./ats-example.mjs";
import {bullets} from "./resume-bullets.mjs";
import { editions, guidesFor } from "./weekly-examples.mjs";
const styles = `
@font-face{font-family:Inter;src:url('/cv-assets/inter.woff2') format('woff2');font-weight:100 900;font-display:swap}
@font-face{font-family:Instrument;src:url('/cv-assets/instrument.woff2') format('woff2');font-style:italic;font-weight:400;font-display:swap}
:root{--ink:#131313;--muted:#555;--rule:#dbdbdb;--paper:#f6f6f4;color:var(--ink);font:16px/1.65 Inter,Arial,sans-serif}
*{box-sizing:border-box}
body,h1,h2,h3,p,figure,dl,dd{margin:0}
body{overflow-wrap:anywhere}
a{color:inherit;text-underline-offset:.2em;text-decoration-thickness:1px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid #2259ad;outline-offset:4px}
.skip{position:absolute;left:1rem;top:-10rem;background:white;padding:.7rem;z-index:2}
.skip:focus{top:1rem}
.wrap{width:min(1120px,100% - clamp(36px,10vw,144px));margin:auto}
.top,.brand,nav,.bottom,.pill{display:flex;align-items:center}
.top,.bottom{justify-content:space-between;gap:18px;flex-wrap:wrap}
.top{padding:20px 0;border-bottom:1px solid var(--rule)}
.brand{gap:6px;color:#111;line-height:1;font-size:22px;font-weight:680;letter-spacing:-.05em;text-decoration:none}
.brand svg{height:36px;width:32px}
.brand small{display:block;color:var(--muted);font-size:10px;font-weight:520;letter-spacing:.015em;margin-top:3px}
nav{flex-wrap:wrap;gap:12px clamp(16px,3vw,34px);font-size:.875rem;font-weight:550}
nav a,.pill{text-decoration:none}
nav a:hover,nav [aria-current=page]{text-decoration:underline}
.pill{display:inline-flex;justify-content:center;min-height:44px;padding:10px 19px;gap:14px;background:#141414;color:white;border-radius:32px;font-size:.92rem;font-weight:600;line-height:1.45}
.pill:hover{background:#383838}
.crumbs{padding-top:26px;font-size:.85rem;color:var(--muted)}
.hero{padding-block:clamp(36px,6.5vw,84px) clamp(36px,5vw,64px)}
.kicker,figcaption,.stamp{font-size:.75rem;line-height:1.4;letter-spacing:.1em;text-transform:uppercase;font-weight:650;color:var(--muted)}
h1,h2,h3{font-weight:580;line-height:1.15;text-wrap:balance;letter-spacing:-.045em}
h1{font-size:clamp(2.4rem,5.9vw,4.9rem);line-height:1.04;letter-spacing:-.06em;max-width:22ch;margin-block:16px 22px}
h1 em{font:italic 1.14em/.89 Instrument,Georgia,serif;letter-spacing:-.035em}
.lead{max-width:65ch;color:#424242;font-size:clamp(1.05rem,1.55vw,1.28rem);line-height:1.55}
h2{font-size:clamp(1.55rem,2.4vw,2rem)}
h3{font-size:1.15rem;margin-top:1.25rem}
.grid{display:grid;grid-template-columns:minmax(0,245px) minmax(0,690px);gap:clamp(36px,7vw,100px);border-top:1px solid var(--rule);padding-top:36px;align-items:start}
.contents{display:block;position:sticky;top:24px}
.contents ol{margin:12px 0 0;padding-left:1.5rem;list-style-type:decimal-leading-zero}
.contents li{padding:6px 0 6px 4px;line-height:1.45}
.contents li::marker{font:12px ui-monospace,monospace;color:#666}
article{min-width:0;font-size:1.05rem;line-height:1.72}
article section{scroll-margin-top:26px}
article section+section{padding-top:36px;margin-top:36px;border-top:1px solid var(--rule)}
article p,article ul,article ol{margin-top:14px}
article li+li{margin-top:10px}
article ul,article ol{padding-left:1.3rem}
article li{padding-left:5px}
strong,dt{font-weight:650}
figure{background:var(--paper);border:1px solid #e8e8e5;border-radius:18px;padding:clamp(18px,3vw,30px);margin-top:22px}
figure p{margin-top:12px}
.sample-text{margin-top:14px;white-space:pre-wrap;overflow-wrap:anywhere;font:1rem/1.6 ui-monospace,monospace}
.role-examples{scroll-margin-top:6rem;margin-top:1.75rem;padding-top:1.25rem;border-top:1px solid var(--rule);break-inside:avoid}
.role-examples:target{border-top:3px solid currentColor}
.role-examples h3{line-height:1.45;font-size:1.13rem}
.role-examples h3 a{text-decoration-color:#9c9b95;text-underline-offset:4px}
dl{margin-top:18px}
dt{font-size:.92rem}
dd+dt{margin-top:16px;padding-top:16px;border-top:1px solid var(--rule)}
dd{margin-top:4px}
mark{color:inherit;background:#e3e3da;border-radius:3px;padding:0 2px}
.letter{font:1.1rem/1.6 Georgia,serif}
.letter figcaption{font-family:Inter,Arial,sans-serif}
.next{display:flex;flex-flow:row wrap;gap:18px;align-items:center;margin-top:30px;font-size:.92rem}
.reviewed{margin-top:16px;font-size:.86rem;color:var(--muted)}
.worksheet{margin-block:20px;padding:clamp(16px,3vw,26px);border:1px solid var(--rule);border-radius:18px;background:var(--paper)}
.worksheet label{display:flex;align-items:baseline;gap:12px;padding:13px 0;cursor:pointer;line-height:1.55}
.worksheet label+label{border-top:1px solid var(--rule)}
.worksheet input{flex:none;align-self:start;margin:4px 0 0;width:20px;height:20px;accent-color:var(--ink)}
.worksheet button{display:block;cursor:pointer;background:none;border:0;text-decoration:underline;text-underline-offset:.2em;color:inherit;font:inherit;font-size:.92rem;padding:10px 0}
@media print{
  .top,.bottom,.crumbs,.contents,.next,.more,.check-invite,.skip,.worksheet button{display:none}
  .grid,.wrap{display:block;width:auto}
  .hero{padding-block:0 12pt} h1{font-size:26pt} h2{font-size:17pt} article,.lead{font-size:11pt}
  article section+section{padding-top:12pt;margin-top:12pt}
  h2,h3,dt{break-after:avoid}
  figure,.worksheet label{break-inside:avoid}
  article section.print-sheet{break-before:page;border:0;padding:0;margin:0}
}
.check-invite{margin-top:22px;display:flex;align-items:center;gap:10px 18px;flex-wrap:wrap}
.check-invite small{font-size:.875rem;color:var(--muted)}
.phrases{margin-top:22px;border:1px solid var(--rule);border-radius:18px;background:var(--paper)}
.phrases details+details{border-top:1px solid var(--rule)}
.phrases summary{cursor:pointer;padding:18px 22px;line-height:1.55;font-weight:600}
.phrases details[open] summary{padding-bottom:0}
.phrases details p{padding:0 22px 20px;margin-top:10px}
.phrases summary span{display:block;color:var(--muted);font-size:.78rem;letter-spacing:.08em;text-transform:uppercase;margin-bottom:6px}
.phrases summary span:first-child{display:inline}
.phrases summary b{display:block;margin-top:5px;font-weight:550}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,285px),1fr));gap:18px}
.card{display:flex;flex-direction:column;align-items:start;padding:clamp(20px,3vw,30px);border-radius:18px;border:1px solid var(--rule);text-decoration:none}
.card:hover{background:var(--paper);border-color:#888}
.card strong{margin-top:26px;font-size:1.45rem;font-weight:590;letter-spacing:-.04em;line-height:1.24}
.card .detail{padding-block:14px 26px;color:var(--muted);font-size:.97rem}
.card .action{margin-top:auto;font-size:.92rem;font-weight:600;text-decoration:underline;text-underline-offset:.22em}
.more{margin-top:clamp(45px,7vw,80px);padding-top:32px;border-top:1px solid var(--rule)}
.more h2{margin-bottom:20px}
.bottom{margin-top:clamp(56px,8vw,100px);border-top:1px solid var(--rule);padding-block:26px 40px;color:var(--muted);font-size:.875rem}
@media(max-width:780px){.grid{grid-template-columns:minmax(0,1fr);gap:30px;padding-top:24px}.contents{position:static}.contents li{padding-block:9px}.top .extra{display:none}.top{padding:16px 0;gap:8px}.brand{font-size:19px;gap:4px}.brand svg{width:26px}.brand small{font-size:9px}.top .pill{font-size:.8rem;padding-inline:14px}.top .pill span{display:none}}
@media print{.top nav,.crumbs,.contents,.next,.more,.bottom,.skip{display:none}.grid{display:block}.wrap{width:auto}article{font-size:11pt}h1{font-size:27pt}.hero{padding-block:22px}figure,li{break-inside:avoid}h2,h3{break-after:avoid}}
`;

const logo = `<svg class="op-symbol" xmlns="http://www.w3.org/2000/svg" width="38" height="42" viewBox="1 1 32 36" fill="none" aria-hidden="true" focusable="false">
  <style>
    @media screen and (prefers-reduced-motion:no-preference) {
      .op-symbol path { transition:transform 240ms cubic-bezier(.2,.8,.2,1), opacity 240ms ease; }
      .op-symbol { --lift:0px; --slide:0px; --trail:0px; }
      .op-symbol .numeral { transform:translateY(var(--lift)); }
      .op-symbol .sheet-front { transform:translateX(var(--slide)); }
      .op-symbol .sheet-back { transform:translateX(var(--trail)); }
      a:focus-visible > .op-symbol, a:active > .op-symbol { --lift:-2px; --slide:2px; --trail:-3px; }
      @media (hover:hover) {
        a:hover > .op-symbol { --lift:-2px; --slide:2px; --trail:-3px; }
      }
    }
  </style>
  <path class="numeral" d="M7.5 13.5 20.7 5.3Q22 4.5 22 6V21" stroke="currentColor" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="sheet-front" fill="currentColor" d="M6 25.8H30Q32.5 25.8 31 27.8L29.6 29.5Q28.9 30.3 27.6 30.3H3Q.7 30.3 2.2 28.5L3.5 27Q4.5 25.8 6 25.8Z"/>
  <path class="sheet-back" fill="currentColor" opacity=".65" d="M9 32H25.8Q28 32 26.6 33.6L25.4 35Q24.6 36 23 36H6.5Q4.5 36 5.8 34.5L7 33Q7.8 32 9 32Z"/>
</svg>`;

const articles = [
  {
    path: "/guides/ats-resume",
    title: "What Is an ATS Score? Is 70 Good? | One Platform",
    description: "Learn what a 70% resume match means. Check a PDF’s reading order, review missing keywords and use a printable checklist before you apply.",
    modified: "2026-12-19",
    topic: "ATS checks",
    heading: "What is an ATS score and is 70 a good result?",
    teaser: "See why a good rewrite can leave your score unchanged and how to spot a file that hides your best work.",
    lead: "An ATS score estimates how closely a résumé matches a job description. A 70% match on One Platform can be a useful starting point. Employers use different screening criteria, so there’s no universal pass mark or interview probability attached to that number.",
    primary: ["/tools/ats-checker", "Check my résumé"],
    secondary: ["/enhance-cv", "Open Enhance CV"],
    sections: [
      ["meaning", "What should I do with a score of 70%?", `
        <p>Start with the employer’s essential requirements. An applicant tracking system (ATS) helps an employer organise applications. A résumé checker can compare words and structure, but it can’t see the employer’s screening questions.</p>
        <figure><figcaption>Two applicants with the same score</figcaption><dl>
          <dt>The evidence is there, but hard to find</dt><dd>A vacancy requires SQL. Alex mentions “monthly reporting” and used SQL for the reports. Writing “Queried sales records in SQL to prepare monthly reports for store managers” gives a reviewer something specific to assess.</dd>
          <dt>A required qualification is missing</dt><dd>The posting requires a licence. Robin has completed a course but hasn’t obtained the licence. Keep the course under Education and check with the employer whether a trainee can apply. A higher keyword score would leave the licence requirement unresolved.</dd>
        </dl></figure>
        <p><a href="#worksheet">Use the printable five-point checklist</a> to decide which changes will help a reader. Applying through an NHS form? See <a href="/guides/nhs-supporting-information#score">how a 70% CV match differs from an NHS shortlisting score</a>.</p>`],
      ["readability", "Check the file first", `
        <p>Open the exact PDF you plan to send. Try to select your name, the dates of your last role and a phrase from the middle of a bullet. Paste them into a plain text editor. Then copy the whole page and read it from top to bottom.</p>
        <ul>
          <li><strong>No text appears.</strong> Check whether you have a scanned image. Use the original editable file or run text recognition, then proofread the names, dates and numbers it recovered.</li>
          <li><strong>Dates and roles appear out of order.</strong> Try a single-column layout. Put each role, employer and date range together before its bullets.</li>
          <li><strong>A link disappears.</strong> Give it a visible label or a short address. Follow the employer’s instructions if they ask for a different file format.</li>
        </ul>
        <p>This quick check can reveal extraction problems. Each employer’s software may read the file differently.</p>`],
      ["score", "Read the score breakdown", `
        <p>In our <a href="/guides/ats-score-example">four-version ATS test</a>, adding the tool and task raised one sample score from 69 to 79. Naming the three teams that used the report left the result at 79. Try it with the same fictional résumé and posting.</p>
        <p>Run <a href="/tools/ats-checker">ATS Check</a> with the complete job posting, including the requirements. Without a posting you can check the document itself, but you lose the title and keyword comparison.</p>
        <figure>
          <figcaption>One Platform’s résumé editor</figcaption>
          <dl>
            <dt>40 points for job keywords</dt><dd>Which identifiable requirements appear in the résumé?</dd>
            <dt>10 points for the job title</dt><dd>How closely does the résumé describe the target role?</dd>
            <dt>15 points for sections and 15 for contact and layout</dt><dd>Can the reader find the main sections, contact details and work dates?</dd>
            <dt>12 points for achievement bullets</dt><dd>Do the bullets describe actions and include specific results where available?</dd>
            <dt>8 points for length</dt><dd>Does the résumé fit your chosen page count?</dd>
          </dl>
        </figure>
        <p>These are the maximum weights when all six categories apply. The editor calculates a percentage from the available categories. If it can’t identify job keywords, it leaves that category out. Check the breakdown before comparing two scores.</p>`],
      ["keywords", "Decide which keywords belong", `
        <p>Suppose a QA posting asks for regression testing, Jenkins and Selenium. You reran checkout tests after every release and recorded failures from Jenkins. You never used Selenium. Here’s one way to review the gaps.</p>
        <figure>
          <figcaption>Example · Software testing</figcaption>
          <dl>
            <dt>Original bullet</dt><dd>Tested checkout after releases and logged failures.</dd>
            <dt>Revised bullet</dt><dd>Ran <mark>regression tests</mark> on checkout after each release and logged failures from <mark>Jenkins</mark> builds.</dd>
          </dl>
        </figure>
        <p>The revision names the kind of testing and the tool used. Leave Selenium out. A missing term can be an actual difference between the role and your experience.</p>`],
      ["recheck", "Compare the same posting", `
        <p>In the editor’s <strong>ATS &amp; Review</strong> tab, compare the measured score with your target. Open <strong>Where keywords appear</strong> to check which phrases the editor found. Keep the same posting and page settings while you compare versions.</p>
        <p>Changing “Ran regression tests” to “Performed regression tests” can leave the match unchanged because the same skill was already counted. Spend the next edit on a missing detail that helps a reviewer understand your work. If the résumé is clear and accurate, you can stop below your target.</p>`],
      ["worksheet","Résumé checklist for one job posting",`
        <p>Use a fresh checklist for each role. Tick the boxes here or print this page and take it to a careers appointment. Your ticks stay in this browser.</p>
        <form class="worksheet" autocomplete="off" aria-label="Résumé review checklist">
          <label><input type="checkbox"><span><strong>Essential requirements.</strong> I can point to evidence for each essential skill I claim, or I know which requirement I need to clarify.</span></label>
          <label><input type="checkbox"><span><strong>Keywords.</strong> I used the employer’s name for each tool I actually used and checked the spelling of qualifications.</span></label>
          <label><input type="checkbox"><span><strong>Evidence.</strong> My first relevant bullet identifies what I did, who used it and what changed. I can explain every number.</span></label>
          <label><input type="checkbox"><span><strong>Reading order.</strong> I copied text from the exported file. Employers, dates and job titles stayed together.</span></label>
          <label><input type="checkbox"><span><strong>Final file.</strong> I opened the version I will send, checked the links and followed the employer’s instructions for format and naming.</span></label>
          <button type="reset">Clear checklist</button>
        </form>
        <p>Choose your next step with the <a href="/guides/tailor-resume">résumé tailoring example</a> or the <a href="/guides#regions">country guides</a>.</p>`]
    ]
  },
  {
    path: "/guides/tailor-resume",
    title: "Tailor Your Resume to a Job Description | One Platform",
    modified: "2026-12-19",
    description: "Turn a job posting into a short list of résumé edits. See a before-and-after example and decide which skills belong in Experience, Projects or Skills.",
    topic: "Résumé writing",
    heading: "How to tailor your résumé to a job description",
    teaser: "Turn a long job description into a handful of edits you can explain in an interview.",
    lead: "Pick the two or three responsibilities that matter most in the posting. For each, find one example of work you actually did. Rewrite those lines first and move the strongest example close to the top of the relevant role.",
    primary: ["/enhance-cv", "Tailor my résumé"],
    secondary: ["/resume-builder", "Start a new résumé"],
    sections: [
      ["evidence", "Separate the task from the tool", `
        <p>Imagine a data analyst posting that asks you to “build monthly renewal dashboards in Tableau and explain changes to account managers.” That sentence gives you three things to check.</p>
        <dl>
          <dt>The task</dt><dd>Can you name a recurring report you built or maintained? Look for an example in Experience.</dd>
          <dt>The tool</dt><dd>Which dashboard software did you use? A Tableau course project belongs in Projects if your paid role used Excel.</dd>
          <dt>The audience</dt><dd>Who used the report, and what decision did it support? Include this detail in the bullet about the report.</dd>
        </dl>
        <p>For a quick comparison, <a href="/ats-checker">check your résumé against the posting for free</a>. Use the <a href="/guides/ats-resume#worksheet">five-point checklist</a> to review the gaps before editing.</p>
        <p>For US federal jobs, see <a href="/guides/usajobs-federal-resume">how to tailor a two-page résumé for USAJOBS</a> and show when you gained the experience the agency requests.</p>`],
      ["bullet", "Rewrite one bullet in context", `
        <p>Working in a different field? Choose your role in the <a href="/guides/resume-bullet-examples">library of 112 résumé bullet examples</a> and pick a task you can explain from experience.</p>
        <p>Suppose you updated an existing Excel dashboard each month and flagged accounts that needed a follow-up call. Keep the distinction between maintaining the dashboard and building it.</p>
        <figure>
          <figcaption>Example · Reporting analyst</figcaption>
          <dl>
            <dt>Before</dt><dd>Responsible for reporting and supporting the sales team.</dd>
            <dt>After</dt><dd>Updated the <mark>monthly renewal dashboard</mark> in Excel and flagged overdue accounts for account managers to follow up.</dd>
          </dl>
        </figure>
        <p>Now a reviewer can see the frequency, audience, tool and purpose. If you have reliable figures, add one that helps explain scale. A useful decision can be more informative than a percentage you cannot verify.</p>`],
      ["placement", "Choose where the skill appears", `
        <ol>
          <li>In <a href="/enhance-cv">Enhance CV</a>, add the original résumé and the posting. Build your résumé and check the imported employer names and dates.</li>
          <li>Open <strong>ATS &amp; Review</strong>. In <strong>Missing keywords</strong>, select only phrases that describe something you have done.</li>
          <li>Use automatic placement or open <strong>Placement</strong> to pick the relevant section for each term. Choose <strong>Draft selected rewrites</strong>.</li>
          <li>Read the proposed sentences alongside your original. Apply the rewrites you want to keep, then check the updated résumé and its measured match.</li>
        </ol>`],
      ["final-pass", "Check the details that travel between jobs", `
        <p>Read the headline separately from the work history. The headline can describe the role you want. Each employment entry should keep the title you held. Search for the last company you applied to, especially in the header and summary.</p>
        <p>In <strong>What changed</strong>, look for useful work that disappeared to meet a page limit. Restore a relevant entry if it tells a stronger story than something you kept. Use <strong>Preview pages</strong> to make sure the role heading and its first example stay together.</p>`]
    ]
  },
  {
    path: "/guides/cover-letter",
    title: "How to write a tailored cover letter | One Platform",
    description: "Write a short cover letter from a résumé and a job posting. Follow a complete example and learn how to choose an opening, evidence and a closing.",
    topic: "Cover letters",
    heading: "How to write a tailored cover letter",
    teaser: "See a complete letter built around one example of solving a problem at work.",
    lead: "Choose one problem the employer needs help with. Open with the role and your reason for applying, show how you handled a similar problem, then close with what you would like to discuss.",
    primary: ["/cover-letter", "Write my cover letter"],
    secondary: ["/tools/interview-prep", "Practise an interview"],
    sections: [
      ["prepare", "Pick a story from your résumé", `
        <p>Imagine a logistics coordinator opening at a fictional company, Northline Foods. The posting mentions missed delivery windows and the afternoon shift handover. Your résumé says you maintained a dispatch log.</p>
        <p>Ask what was hard about that work. Who needed the log? What changed because you updated it? If you remember catching a delayed shipment just before handover, that one incident can make the letter specific.</p>`],
      ["example", "Read a complete example", `
        <figure class="letter">
          <figcaption>Sample letter · Logistics coordinator</figcaption>
          <p>Dear Hiring Manager,</p>
          <p>I’m applying for the Logistics Coordinator position at Northline Foods. Your focus on the handover between dispatch shifts caught my attention because I handled that transition every afternoon at a regional food distributor.</p>
          <p>One afternoon, a driver called to report a delay just as the day team was leaving. I checked the remaining delivery windows, called the receiving team and recorded a revised slot in our dispatch log. The evening coordinator could see the new slot and the name of the person who had confirmed it.</p>
          <p>I’d welcome the chance to discuss how your teams flag changes during a shift and how I could help keep those handovers clear.</p>
          <p>Kind regards,<br>Sam Rivera</p>
        </figure>
        <p>The opening connects a specific line in the posting to a responsibility. The middle shows the sequence of decisions. The closing gives the hiring manager a useful topic for an interview.</p>`],
      ["draft", "Generate your own version", `
        <p>Open <a href="/cover-letter">Cover Letter</a>, add your résumé and the job description, and check <strong>Role and company</strong>. Choose a language and a length. A half page gives you room for one focused story. A longer version can include a second example if the employer asks for one.</p>
        <p>Choose <strong>Generate letter</strong> to replace the sample with a draft based on your inputs. Read each paragraph aloud. Replace a vague claim such as “I communicate effectively” with the actual conversation, decision or handover.</p>`],
      ["send", "Review the version you’ll send", `
        <ul>
          <li>Compare the employer and role in the subject and opening with the current posting.</li>
          <li>Check every number and every statement about your responsibilities against your experience.</li>
          <li>Make sure the greeting, closing and signature each appear once. Open the downloaded file to check where the signature lands.</li>
        </ul>
        <p>Keep a copy of the exact letter you submitted. Practise explaining the same example in your own words before an interview.</p>`]
    ]
  },
  {
    path: "/guides/germany-cv",
    title: "Writing a CV for jobs in Germany | One Platform",
    description: "Match a German job posting to your CV with a bilingual example. Check translated job titles, month names, language levels and your exported Lebenslauf.",
    topic: "Germany",
    heading: "How to adapt a CV for jobs in Germany",
    teaser: "Work through a German job posting and translate a CV bullet without changing the level of responsibility.",
    lead: "Check which language the employer requests. If the posting asks for a German Lebenslauf, translate the parts of your CV that explain the work. Keep employer names, credentials and product names recognisable.",
    primary: ["/enhance-cv", "Prepare my CV"],
    secondary: ["/jobs", "Find jobs in Germany"],
    sections: [
      ["posting", "Read the requirements in context", `
        <p>A Berlin posting for a <span lang="de">Datenanalyst (m/w/d)</span> asks for <span lang="de">Datenqualität</span> and <span lang="de">monatliche Berichte</span>. Look for work involving data quality checks and monthly reports. The parenthetical tag is part of the advert. Leave it out of your professional headline.</p>
        <p>If you held a working student role, keep <span lang="de">Werkstudent</span> or <span lang="de">Werkstudentin</span> in that entry. You can apply for an analyst job while clearly describing how you gained the experience.</p>`],
      ["example", "Translate the work precisely", `
        <figure>
          <figcaption>Example · Reporting for a Berlin team</figcaption>
          <dl>
            <dt>Source CV</dt><dd>Checked sales records for duplicate entries before the monthly report and sent discrepancies to the sales team.</dd>
            <dt>German CV</dt><dd lang="de">Vor dem Monatsbericht die Vertriebsdaten auf doppelte Einträge geprüft und Abweichungen an das Vertriebsteam gemeldet.</dd>
          </dl>
        </figure>
        <p>Both versions describe the check and the handoff. Neither claims that the applicant owned the company’s data quality programme. Use a consistent style for the other bullets in that role.</p>`],
      ["language", "Review language levels and dates", `
        <p>For a German-language CV, check headings such as <span lang="de">Berufserfahrung</span>, <span lang="de">Ausbildung</span> and <span lang="de">Sprachkenntnisse</span>. Confirm that a date like March 2024 appears as <span lang="de">März 2024</span> if you use written months. Keep the date next to the correct job.</p>
        <p>List each language with its own level. For example, <span lang="de">Deutsch – B2</span> and <span lang="de">Englisch – C1</span> are two separate entries. Only use levels you can support. Add the certificate name if you hold it.</p>`],
      ["export", "Check the final PDF", `
        <p>In <a href="/enhance-cv">Enhance CV</a>, select German as the document language if required, and preview the page at A4 size. Check long compound words, umlauts and contact links. If your CV uses two columns, copy a few lines from the PDF into plain text to verify their order.</p>`]
    ]
  },
  {
    path: "/guides/us-resume",
    title: "Writing a resume for US jobs | One Platform",
    description: "Prepare a US resume with a product analyst example, a practical metric check and a final review of dates, phone numbers and US Letter page breaks.",
    topic: "United States",
    heading: "How to prepare a resume for US jobs",
    teaser: "Explain the impact of your work while keeping your role in a team project clear.",
    lead: "Start with the posting’s most important responsibility and show a result you can explain. Give each employment entry a title, employer and date range. Check the finished file at the page size requested by the employer.",
    primary: ["/resume-builder", "Build my resume"],
    secondary: ["/tools/ats-checker", "Check an existing resume"],
    sections: [
      ["target", "Choose a headline you can defend", `
        <p>Consider a product analyst applying to a Senior Product Analyst, Growth opening in Austin. A headline such as “Product Analyst | Growth Experiments” can describe the person’s focus. Keep “Product Analyst” in the employment record if that was the official title.</p>
        <p>Make room for a recent experiment or decision in the first few lines. A clear summary can give the reader a reason to look at the supporting detail below.</p>`],
      ["metrics", "Explain the metric", `
        <p>Suppose the applicant analyzed an onboarding experiment. Seven-day activation was 36% in the control group and 42% in the test group. The team decided to expand the test.</p>
        <figure>
          <figcaption>Example · Product analytics</figcaption>
          <dl>
            <dt>Vague</dt><dd>Worked on onboarding improvements with the growth team.</dd>
            <dt>Specific</dt><dd>Analyzed an onboarding experiment that showed a difference of <mark>6 percentage points</mark> in seven-day activation (42% vs. 36%). The growth team used the findings to expand the test.</dd>
          </dl>
        </figure>
        <p>Subtracting 36 from 42 gives six percentage points. Saying “increased activation by 6%” changes the meaning. The revised bullet also separates the applicant’s analysis from the team’s decision.</p>`],
      ["format", "Review the contact line and dates", `
        <p>Put your name, email and reachable phone number in selectable text. For an address like Austin, TX, the city and state can be enough when the application collects a full address separately. Keep the international dialing code if you use a number outside the US.</p>
        <p>Use a consistent date style, such as Jun 2021 – Sep 2024. Review the current role separately so a completed experiment stays in the past tense even if you still work there.</p>
        <p>Applying for a federal job? The <a href="/guides/usajobs-federal-resume">USAJOBS resume example</a> shows where to include hours per week and how to explain specialized experience.</p>`],
      ["pages", "Inspect US Letter page breaks", `
        <p>If you choose US Letter, preview the resume at 8.5 × 11 inches. A last bullet that fit on A4 may move onto the next page. Shorten a repeated description before reducing the type size. Keep a second page when it adds relevant experience.</p>
        <p>If an application form fills itself from the upload, compare its parsed titles, dates and phone number with your resume before submitting.</p>`]
    ]
  },
  {
    path: "/guides/india-resume",
    title: "Writing a resume for jobs in India | One Platform",
    description: "Show experience, project work and tools clearly on an Indian job application with a Bengaluru software testing example and a practical resume checklist.",
    topic: "India",
    heading: "How to prepare a resume for jobs in India",
    teaser: "Separate client work, training and personal projects so a recruiter can see what you actually used.",
    lead: "Match the posting’s requirements to specific roles or projects. Distinguish your total working time from the time you spent using a particular tool, especially if several client assignments ran at once.",
    primary: ["/jobs", "Search jobs in India"],
    secondary: ["/enhance-cv", "Tailor my resume"],
    sections: [
      ["time", "Calculate relevant experience", `
        <p>Consider a Bengaluru QA opening asking for two years of experience with test automation. You worked in QA from Jan 2022 through Dec 2025 and began automating tests in Jan 2024. Two client projects used the same automation framework during 2025.</p>
        <figure>
          <figcaption>Example · Overlapping assignments</figcaption>
          <dl>
            <dt>QA experience</dt><dd>Four years across manual and automated testing.</dd>
            <dt>Automation experience</dt><dd>Two years, including both client projects in 2025. Count each month once.</dd>
            <dt>Possible summary</dt><dd>QA engineer with four years in software testing, including two years automating web regression tests.</dd>
          </dl>
        </figure>`],
      ["projects", "Show where you used each skill", `
        <p>The role also mentions Selenium, Jenkins and API testing. Suppose you maintained Selenium tests at work, reviewed Jenkins failures and built an API test collection during a course. Give each skill its own context.</p>
        <ul>
          <li><strong>Experience</strong> — Maintained Selenium regression tests for checkout and reviewed failed Jenkins builds with developers.</li>
          <li><strong>Course project</strong> — Built a Postman collection to test product search and error responses on a sample API.</li>
          <li><strong>Skills</strong> — Group the tools under testing and automation so a reader can find them quickly.</li>
        </ul>
        <p>If you are applying for your first job, lead with the project. Mention what you tested, what failed and how someone could reproduce it. Keep client names and confidential data out of public portfolio examples.</p>`],
      ["location", "Separate location from search preferences", `
        <p>If you live in Pune and want to work in Bengaluru, keep your current city accurate. Add a relocation preference only if it reflects your plans. In <a href="/jobs">AI Job Search</a>, select India and start with all cities, then narrow the area to compare roles.</p>
        <p>Review the suggested title after adding your resume. If your current title is broad, try a more specific role such as “QA Automation Engineer” when that matches your work.</p>`],
      ["check", "Check the version you upload", `
        <p>Verify the +91 phone number, email, project links and dates in the exported file. Check whether the employer asks for a PDF or Word document. If an application asks for your notice period, provide the current value there so an older resume won’t carry a stale availability date.</p>`]
    ]
  }
];

const practice = [
  exercise,
  bullets,
  {
    path: "/guides/search-jobs-by-resume",
    title: "How to find jobs that match your resume | One Platform",
    description: "Turn a broad job title into a focused search. Compare two example roles, choose location filters and check what a high resume match can miss.",
    topic: "Job search",
    heading: "How to find jobs that match your résumé",
    teaser: "Use tasks from your last role to choose a search title and compare two similar openings.",
    lead: "Start with a task you want to do again. Find a line on your résumé that describes it, look for the job titles employers use for that work and compare the requirements of two openings.",
    primary: ["/jobs", "Find matching jobs"],
    secondary: ["/guides/tailor-resume", "Tailor a résumé to a posting"],
    sections: [
      ["titles","Turn a task into a job title", `
        <p>Suppose your official title is “Operations Associate”. Every Friday you clean order records, refresh a dashboard and explain late deliveries to warehouse managers. The title alone could lead you to dispatch or customer service roles.</p>
        <p>Try <strong>Operations Analyst</strong> for jobs that investigate delays. Try <strong>Reporting Analyst</strong> if you want to spend more time building dashboards. Keep the official title on your employment record.</p>`],
      ["filters","Change one filter at a time", `
        <p>In <a href="/jobs">AI Job Search</a>, add a résumé or type a role. Check the suggested title and experience level. Select the country where you can work and start with all cities. Narrow the location once you know how employers describe the role.</p>
        <p>If a city has few recent postings, try a wider date range before changing your title. For remote roles, check where the employer can hire and which hours the team works.</p>`],
      ["compare","Compare the work behind the score", `
        <p>Two listings mention dashboards and order data. One asks you to explain delivery delays. The other requires ownership of a production data warehouse. The first fits the example above more closely, even if the second repeats more words from the résumé.</p>
        <p>Open the posting and find one example for each essential task. Check the location, language and working arrangements with the employer before you apply. You can then use the selected posting in <a href="/enhance-cv">Enhance CV</a> or <a href="/cover-letter">Cover Letter</a>.</p>`]
    ]
  },
  {
    path: "/guides/first-resume",
    title: "Write a first resume with no experience | One Platform",
    description: "Build a first resume from coursework, volunteering or a personal project. See how to write an honest project bullet and choose a section order.",
    topic: "First résumé",
    heading: "How to write a first résumé without work experience",
    teaser: "Turn a class project into a specific example of what you did and how you checked it.",
    lead: "Choose one requirement from the job description and show how you practised it in a course, volunteer role or personal project. Give the work an accurate label so an employer can see where you learned the skill.",
    primary: ["/resume-builder", "Build my first résumé"],
    secondary: ["/guides/ats-resume", "Check the finished file"],
    sections: [
      ["order","Choose the first section", `
        <p>After your name and contact details, put the clearest qualification first. If a trainee role requires a particular degree, start with Education and your expected graduation date. If a vacancy asks for a portfolio, a relevant project and a working link may deserve the first few lines.</p>
        <p>Leave out empty sections. A short page with readable type is easier to review than a page padded with skills you cannot demonstrate.</p>`],
      ["example","Describe your contribution to a group project", `
        <p>Imagine a class that organised a charity book sale. The team collected donations and staffed the event. You tracked stock and checked the final count.</p>
        <p><strong>First draft</strong> · Worked on a team project using spreadsheets.</p>
        <p><strong>More specific</strong> · Built a spreadsheet to track donated books, then checked the closing stock against the sales log.</p>
        <p>Put the second line under “Class project · Charity book sale” with its date. If you have the original records, you might add the number of books tracked. The method is useful even without a number.</p>`],
      ["review","Read the exported page", `
        <p>Use the <a href="/resume-builder">résumé builder</a> to preview the order of your sections. Check that the project name, date and first bullet stay together. Test each public portfolio link in a signed-out browser and remove any private class files.</p>`]
    ]
  },
  {
    path: "/guides/star-interview-answers",
    title: "How to answer STAR interview questions | One Platform",
    description: "Turn a resume bullet into a STAR interview answer. Follow a worked example, separate your actions from team results and practise follow-up questions.",
    topic: "Interviews",
    heading: "How to turn a résumé bullet into a STAR answer",
    teaser: "Practise explaining a decision you made, the result and what you would do differently.",
    lead: "STAR stands for situation, task, action and result. Use it to tell a short story about a decision you made. Start with one line from your résumé and fill in the part a hiring manager cannot see on the page.",
    primary: ["/tools/interview-prep", "Practise an interview"],
    secondary: ["/guides/cover-letter", "Use an example in a letter"],
    sections: [
      ["pick","Pick a question and a real example", `
        <p>For “Tell me about a time you handled competing priorities”, a résumé line like “Coordinated customer support shifts” gives you a starting point. Recall a specific shift when two requests needed attention at once. Who was waiting, and what decision was yours?</p>`],
      ["answer","A worked STAR answer", `
        <p><strong>Situation.</strong> During a release, customers started reporting sign-in failures while my colleague was preparing a scheduled training session.</p>
        <p><strong>Task.</strong> I was responsible for the support queue and needed to decide whether to interrupt the training.</p>
        <p><strong>Action.</strong> I checked the reports against our incident checklist, reproduced the error and sent the steps to the on-call engineer. I asked my colleague to keep the session running and posted a status update for affected customers.</p>
        <p><strong>Result.</strong> The engineer restored sign-in while the session went ahead. We used my reproduction steps in the next release checklist.</p>`],
      ["follow-up","Test the answer with a follow-up", `
        <p>Try “What would have made you cancel the training?” A useful answer explains your decision rule. In this example, the session could continue because the training accounts still worked. If those accounts had failed too, the team would have needed another plan.</p>
        <p>In <a href="/tools/interview-prep">Interview Prep</a>, use your own posting and résumé. Check who did each action and keep only outcomes you can explain. Practise speaking from brief notes so you can respond to a different question about the same event.</p>`]
    ]
  }
];
const englishJobs={
  path:"/guides/english-speaking-jobs-germany",
  title:"English-speaking jobs in Germany for students | One Platform",
  description:"Read German language requirements in a job ad, find working student roles in English and match a university project to your first application.",
  topic:"Working in Germany",
  invite:"Read the three phrases",
  heading:"How to find English-speaking jobs in Germany as a student",
  teaser:"Learn which German phrases signal a requirement, what to ask the recruiter and how a course project can fit the job.",
  lead:"A Berlin job ad says “German is a plus”. Should you apply if you work in English? If you meet the other requirements, it’s worth a closer look. Start with the tasks you’ll do each day.",
  primary:["/ats-checker","Check my CV free"],
  secondary:["/guides/germany-cv","Prepare a CV for Germany"],
  sections:[
    ["language","Is German required or preferred?",`
      <p>These three example lines can appear in otherwise similar job ads. Open each one for a translation and a suggested next step.</p>
      <div class="phrases">
        <details open><summary><span>Preferred</span><b lang="de">Deutschkenntnisse sind von Vorteil.</b></summary>
          <p>“Knowledge of German is an advantage.” This sentence describes a preference. Check the rest of the posting for tasks such as taking calls from German-speaking customers.</p></details>
        <details><summary><span>Required</span><b lang="de">Deutschkenntnisse auf B2-Niveau erforderlich.</b></summary>
          <p>“German at B2 level is required.” Treat B2 as a requirement. State your actual level on your CV. If you have a test booked, keep the test date separate from any qualification you already hold.</p></details>
        <details><summary><span>Ask the team</span><b lang="de">Unsere Teamsprache ist Englisch.</b></summary>
          <p>“Our team language is English.” That covers internal communication. If the role includes client meetings, ask which language the clients use.</p></details>
      </div>`],
    ["search","Search for the role in both languages",`
      <p>For a part-time data job, try <strong>Working Student Data Analyst</strong> and <strong lang="de">Werkstudent Datenanalyse</strong>. For a marketing role, compare <strong>Working Student Marketing</strong> with <strong lang="de">Werkstudent Online-Marketing</strong>.</p>
      <p>Start with Germany and all cities in <a href="/jobs">AI Job Search</a>. Then narrow the location to a commute you can manage. Read the original posting for on-site days, hours, enrolment requirements and the requested application language.</p>
      <figure><figcaption>A short question for the recruiter</figcaption><p>Hi, I’m interested in the working student role in data analysis. I saw that the team works in English. Would I also be presenting the weekly reports in German?</p></figure>`],
    ["example","Match one university project to the posting",`
      <p>Imagine the employer asks for Excel reporting and data quality checks. In a class project, you checked a survey for duplicate responses and built a pivot table. Name those steps so the person reading your CV can see the connection.</p>
      <figure><figcaption>Example · University survey project</figcaption>
        <dl><dt>First draft</dt><dd>Helped with a group project using Excel.</dd>
        <dt>More specific</dt><dd>Checked survey responses for duplicates in Excel and built a pivot table to compare results across departments.</dd></dl>
      </figure>
      <p>Keep this under Projects and describe your own contribution. If a teammate built the pivot table, leave that part out.</p>`],
    ["check","Check your CV against one real job",`
      <p>Have the full posting and your CV ready. Upload the CV and paste the posting or use a job link. Run unlimited free checks with or without an account. Sign up for a free tailored preview. The score estimates how closely the texts match. It cannot tell you whether the employer will accept your language level or invite you to interview.</p>
      <p>Already registered? <a href="/login?next=%2Fats-checker">Sign in to ATS Check</a>.</p>`]
  ]
};
const topics = articles.slice(0, 3);
const markets = [englishJobs,...articles.slice(3)];
const groups=[topics,practice,regionalGuides,markets];
const indexOfGuides=items=>items.map(({path,heading,sources,modified,sections})=>({
  path,heading,sources,modified,parts:sections.map(([id,title])=>({id,title}))
}));
const baseIndex=indexOfGuides(groups.flat());
const directory = {
  title: "Resume, job search and interview guides | One Platform",
  description: "Compare CV and resume examples for Europe, the UK, the US, Australia and India. Check your ATS score, tailor an application and practise interviews."
};

export function page({title, description}, content, atsLink="/tools/ats-checker") {
  return {
    title,
    description,
    html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${description}">
<style>${styles}</style></head>
<body><a class="skip" href="#main">Skip to content</a>
<div class="wrap">
  <header class="top">
    <a class="brand" href="/">${logo}<span>One Platform<small>For job applications</small></span></a>
    <nav aria-label="Main"><a class="extra" href="/guides">Guides</a><a class="extra" href="/jobs">AI Job Search</a><a class="extra" href="/enhance-cv">Enhance CV</a>
      <a class="pill" href="${atsLink}">ATS Check <span aria-hidden="true">↗</span></a></nav>
  </header>
  <main id="main">${content}</main>
  <footer class="bottom">
    <a href="/">One Platform</a>
    <nav aria-label="Legal"><a href="/impressum">Impressum</a><a href="/privacy?lang=en">Privacy</a><a href="/terms?lang=en">Terms</a></nav>
  </footer>
</div></body></html>`
  };
}

function cards(items) {
  return `<div class="cards">${items.map(item => `<a href="${item.path}" class="card">
    <span class="stamp">${item.topic}</span>
    <strong>${item.heading}</strong>
    <span class="detail">${item.teaser}</span>
    <span class="action">Read guide <span aria-hidden="true">→</span></span>
  </a>`).join("")}</div>`;
}

function guidePage(item, others = groups.find(group=>group.includes(item))) {
  return page(item, `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a href="/guides">Guides</a><span aria-hidden="true">/</span><span aria-current="page">${item.topic}</span></nav>
    <header class="hero"><h1>${item.heading}</h1><p class="lead">${item.lead}</p>
      ${item.modified?`<p class="reviewed">Updated <time datetime="${item.modified}">${new Date(item.modified).toLocaleDateString("en-GB",{dateStyle:"long",timeZone:"UTC"})}</time> · One Platform</p>`:""}
      ${item.invite?`<div class="check-invite"><a class="pill" href="#${item.sections[0][0]}">${item.invite} ↓</a><a href="${item.primary[0]}">${item.primary[1]}</a><small>Unlimited free ATS checks · No sign-up needed</small></div>`:""}
    </header>
    <div class="grid">
      <nav class="contents" aria-label="On this page">
        <p class="kicker">On this page</p>
        <ol>${item.sections.map(([id, title])=>`<li><a href="#${id}">${title}</a></li>`).join("")}</ol>
      </nav>
      <article aria-label="${item.topic}">
        ${item.sections.map(([id, title, body])=>`<section id="${id}"${body.includes('class="worksheet"')?' class="print-sheet"':""}><h2>${title}</h2>${body}</section>`).join("")}
        ${item.sources?.length?`<section id="sources"><h2>Local career resources</h2><ul>${item.sources.map(({title,url})=>`<li><a href="${url}">${title}</a></li>`).join("")}</ul></section>`:""}
        <div class="next"><a class="pill" href="${item.primary[0]}">${item.primary[1]} <span aria-hidden="true">↗</span></a>
          <a href="${item.secondary[0]}">${item.secondary[1]}</a></div>
      </article>
    </div>
    <section class="more"><h2>More application guides</h2>${cards(others.filter(other=>other!==item))}</section>
  `);
}

function directoryPage(examples) {
  return page(directory, `
    <header class="hero"><p class="kicker">One Platform guides</p><h1>Write a stronger <em>job application.</em></h1>
      <p class="lead">Start with a job posting and a recent example of your work. See how to check your résumé, explain your contribution and write a letter that gives a hiring manager something specific to ask about.</p>
    </header>
    <section aria-label="Application guides">${cards(topics)}</section>
    <section class="more"><h2>From your first résumé to the interview</h2>${cards(practice)}</section>
    <section class="more" id="regions"><h2>Applying in Europe, the UK, the US, Australia or India?</h2>${cards(regionalGuides)}</section>
    <section class="more"><h2>Local CV and résumé advice</h2>${cards(markets)}</section>
    ${examples.length ? `<section class="more" id="worked-examples"><h2>Worked examples by region</h2>${cards(examples)}</section>` : ""}
  `);
}

// Only the server clock determines publication. No preview query or visitor timezone.
const releases=[...new Set(editions.map(item=>item.date))].sort();
const calendar=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"});
export function releaseAt(now) {
  const local=calendar.format(now);
  return releases.findLast(date=>local>=date+" 09") || "";
}
const permanent=Object.fromEntries(groups.flat().map(item=>[item.path,guidePage(item)]));
let last;
export function guideCatalog(now=Date.now()) {
  const slot=releaseAt(now);
  if (last?.slot===slot) return last;
  const examples=slot?guidesFor(slot):[];
  const pages={...permanent,"/guides":directoryPage(examples)};
  for (const item of examples) pages[item.path]=guidePage(item,examples);
  return last={slot,pages,index:baseIndex.concat(indexOfGuides(examples))};
}
// Static snapshots for CLI consumers. Long-lived Workers use guideCatalog per request.
export const {pages:guides,index:guideIndex}=guideCatalog();
