import {page} from "./search-guides.mjs";
import {listing} from "./search-visibility.mjs";

// Public reading pages only. Sign-in and plan checks happen at the tool routes.
function explainer(path, name, headline, intro, action, next, cta, body) {
  const [title,description] = listing(path);
  return page({title,description}, `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">${name}</span></nav>
    <header class="hero"><h1>${headline}</h1><p class="lead">${intro}</p>
      <div class="next"><a class="pill" href="${next==="/ats-checker"?next:"/register?next="+encodeURIComponent(next)}">${cta} <span aria-hidden="true">↗</span></a>
        <a href="/login?next=${encodeURIComponent(next)}">Sign in</a></div>
    </header>
    <div class="grid"><p class="kicker">${action}</p><article aria-label="${name}">${body}</article></div>
  `,path==="/tools/ats-checker"?"/ats-checker":undefined);
}

export const explainers = {
  "/tools/ats-checker":explainer("/tools/ats-checker","ATS Checker",
    "Free ATS résumé checker <em>with a job description.</em>",
    "Get unlimited free ATS checks without signing up. Compare your résumé with a job link or pasted description to find missing keywords and formatting issues.",
    "Before you apply","/ats-checker","Start a free check",`
    <section><h2>How do I check my CV against a job posting?</h2>
      <ol><li>Upload a PDF with selectable text, a DOCX or a TXT file up to 5 MB.</li>
      <li>Paste the job description or choose <strong>Use a job link</strong> and fetch a public posting. If the site requires a login or blocks access, paste the text instead.</li>
      <li>Review the imported text and select <strong>Check my ATS score</strong>. Try another posting with the same CV to compare matches.</li></ol>
      <p>Without a posting, the checker still reviews readability and layout. <a href="/guides/ats-resume">See what makes a résumé readable by an ATS</a>.</p></section>
    <section><h2>Do I need an account to see my score?</h2>
      <p>No. Guest checks run in your browser. Only a job link you choose to fetch goes to our server for import. To keep your latest result, register in the same browser within an hour. ATS checks stay free and unlimited after signup. You get one tailored résumé preview per account. PDF and Word downloads require Pro.</p></section>
    <section><h2>What does an ATS score mean?</h2>
      <p>Try a <a href="/guides/ats-score-example#sample">sample résumé and job description</a> before using your own. See why one edit raised the score from 69 to 79 and another left it unchanged.</p>
      <p>An applicant tracking system (ATS) helps employers manage applications. Our score estimates how closely your résumé matches one posting. It considers the job title, keywords, headings, contact details, layout, length and evidence of achievements. Each employer uses its own screening process.</p>
      <p>Use the score to decide what to review. It can’t predict your chances of an interview.</p></section>
    <section><h2>Which missing keywords should you add?</h2>
      <p>Start with a task you can explain. Compare <a href="/guides/resume-bullet-examples#analysis">sample bullets for data and research roles</a> or choose another occupation from the guide.</p>
      <p>Suppose a posting asks for SQL and data validation. Your résumé says you checked for duplicate orders with SQL before sending a daily report.</p>
      <figure><figcaption>One way to describe the same work</figcaption><p>Ran daily SQL data validation checks to flag duplicate orders before reporting.</p></figure>
      <p>The keyword describes work you actually did. If the posting also asks for a tool you’ve never used, leave it out.</p></section>
    <section><h2>What should you check next?</h2>
      <p>Copy a few lines from the exported file to check the reading order. Make sure dates stay with the right role. Then <a href="/guides/ats-resume">read the score breakdown</a> or <a href="/enhance-cv">tailor your CV</a> for this posting.</p></section>`),
  "/tools/interview-prep":explainer("/tools/interview-prep","Interview Prep",
    "Practise answering <em>interview questions.</em>",
    "Use your résumé and a job description to practise role-specific questions with Interview Prep, included with Pro. Shape your answers around examples you can explain in your own words.",
    "A worked example","/jobs/prep","Get started",`
    <section><h2>How do you answer a behavioural question?</h2>
      <p>The STAR method gives your answer four parts. Describe the situation, the task you were given, the action you took and the result. Spend most of your time on what you did.</p></section>
    <section><h2>Tell me about a time you caught an error before a deadline.</h2>
      <p><strong>Situation.</strong> The day before our monthly review, two reports showed different customer totals.</p>
      <p><strong>Task.</strong> I needed to find the difference before the sales team used the figures.</p>
      <p><strong>Action.</strong> I compared the customer IDs and found that one report counted repeat orders as new customers. I asked the analyst to confirm the definition and corrected the query.</p>
      <p><strong>Result.</strong> The totals agreed in time for the review. We added a duplicate check to the monthly process.</p></section>
    <section><h2>How can you practise with your own résumé?</h2>
      <p>Pick one requirement and find a time you demonstrated it. Say the answer out loud, then practise a follow-up about a trade-off or a decision. If the result was qualitative, describe what changed.</p>
      <p><a href="/guides/star-interview-answers">Turn a résumé bullet into a STAR answer</a> or <a href="/jobs">find a job to practise for</a>.</p></section>`)
};
