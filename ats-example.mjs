// Fictional plain-text inputs. Keep the scores checked against the public guest code in tests.
export const job='Operations Analyst\nReview weekly order reports. Use SQL and Excel to find duplicate orders, check inventory and explain delays to warehouse managers.'
export const cv='Alex Example\nOperations Analyst\nalex@example.invalid\n\nEXPERIENCE\nOperations Analyst | Example Logistics | 2023 - Present\n- Prepared weekly order reports.\n- Explained delays to warehouse managers.\n\nSKILLS\nExcel\n\nEDUCATION\nBA Business Administration | Example University | 2023'
export const versions=['Prepared weekly order reports.','Used SQL to find duplicate orders before sending weekly order reports.','Used SQL to find duplicate orders before sending weekly order reports to three distribution teams.','Used SQL to find duplicate orders and check inventory before sending weekly order reports.']
export const scores=[69,79,79,89];
const notes=[
  "The checker flags SQL and “check inventory”. The bullet tells us what Alex prepared, but leaves out how the work was done.",
  "Naming SQL and the duplicate check makes the method visible. The inventory requirement is still missing.",
  "The reader now knows who used the report. That adds context even though it leaves the score unchanged.",
  "This edit starts from the second version. It adds inventory work and leaves out the audience. Neither of the two flagged terms remains."
];
export const exercise={
  path:"/guides/ats-score-example",
  title:"ATS Score Example With Four Resume Tests | One Platform",
  description:"Repeat a free ATS score test with a sample resume and job description. See which edits moved a 69 to 79 and 89, and why another edit left the score unchanged.",
  modified:"2026-12-19",
  topic:"ATS score experiment",
  heading:"What changes an ATS score? One résumé, four tests",
  teaser:"Use the same fictional job and résumé to reproduce four results. See why a better bullet can leave a score unchanged.",
  lead:"Adding SQL and a specific task raised this sample résumé’s score from 69 to 79 in One Platform’s free checker. Adding the audience made the work clearer and left the score at 79. You can repeat all four checks without an account or a personal résumé.",
  primary:["/ats-checker","Try the free ATS checker"],
  secondary:["/guides/ats-resume","Understand the score"],
  invite:"Compare the four edits",
  sections:[
    ["results","Which edit changed the score?",`
      <p>Alex is a fictional operations analyst. We kept the job description, file type and rest of the résumé fixed. We changed just the first work bullet. Each score is out of 100.</p>
      <figure><figcaption>One Platform ATS Check · 19 December 2026</figcaption><dl>
        ${versions.map((line,i)=>'<dt>Version '+(i+1)+' · '+scores[i]+' out of 100</dt><dd>“'+line+'”<p>'+notes[i]+'</p></dd>').join('')}
      </dl></figure>
      <p>If Alex never checked inventory, version three is the better choice. It describes the audience and keeps the claim accurate. A higher score cannot establish that someone has the skill.</p>`],
    ["sample","Get the sample résumé and job description",`
      <p><a download="operations-analyst.txt" href="data:text/plain;charset=utf-8,${encodeURIComponent(cv)}">Download the fictional résumé as a text file</a> or copy the text below into a plain text editor. Use the same file format for all four checks.</p>
      <figure><figcaption>Sample résumé · version 1</figcaption><pre class="sample-text">${cv}</pre></figure>
      <figure><figcaption>Sample job posting</figcaption><pre class="sample-text">${job}</pre></figure>`],
    ["method","How to reproduce the results",`
      <ol><li>Open the <a href="/ats-checker">free ATS checker</a> and upload the sample TXT file.</li>
      <li>Paste the two lines of the sample job posting, starting with the job title. Run the check and record the score and missing terms.</li>
      <li>Replace the first bullet in the text file with another version from the results. Keep the dash, dates, title and second bullet. Save the file, upload it again and compare.</li></ol>
      <p>This exercise uses One Platform’s guest scoring method on one fictional job. Different software, a changed posting or a different file layout may give a different result. These numbers measure the checker’s response to the text. They cannot tell you how an employer will shortlist applicants.</p>
      <p>For more detail, see <a href="/guides/ats-resume#score">how the score is calculated</a> and <a href="/guides/tailor-resume">how to choose which details to include</a>.</p>`],
    ["workshop","A five-minute exercise for career advisers",`
      <p>Give the group versions two and three before showing the scores. Ask which version they would put forward and what follow-up question they would ask Alex. Then reveal the tie.</p>
      <p>For a second round, tell the group Alex received a finished stock report from a colleague. Ask them to rewrite version four without taking credit for checking inventory. Keep the action Alex actually performed.</p>
      <p><a href="#sample">Share the sample résumé and posting</a> so participants can practise without sharing personal contact details. See <a href="/guides/resume-bullet-examples#operations">more examples in operations and logistics</a>.</p>`]
  ]
};
