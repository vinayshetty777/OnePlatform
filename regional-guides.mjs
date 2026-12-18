// Public campaign pages. Examples are illustrative, independent of the job feeds.
function examples(rows) {
  return '<div class="phrases">'+rows.map(([label,question,answer],i)=>
    '<details'+(i ? '' : ' open')+'><summary><span>'+label+'</span><b>'+question+'</b></summary><p>'+answer+'</p></details>'
  ).join("")+'</div>';
}

function campaign({slug, title, description, region, heading, teaser, lead, invite, secondary, sections, cv="resume"}) {
  return {
    path:"/guides/"+slug, title:title+" | One Platform", description,
    topic:region, heading, teaser, lead, invite, secondary,
    primary:["/ats-checker","Check my "+cv+" free"],
    sections:[...sections,["check","Compare your "+cv+" with the posting",
      '<p>Choose one real opening. Upload your '+cv+' and paste the full job description or fetch a public job link. Run unlimited free checks with or without an account. Register for a free tailored preview. The score estimates how closely the documents match. It cannot predict an interview.</p><p>Already have an account? <a href="/login?next=%2Fats-checker">Sign in to ATS Check</a>.</p>']]
  };
}

export const regionalGuides=[
  campaign({
    slug:"english-speaking-jobs-europe", region:"Europe", cv:"CV",
    title:"Finding English-speaking jobs across Europe",
    description:"Search in English and the local language across Europe. Try city and job title combinations, check team languages and clarify where remote staff can work.",
    heading:"How to find English-speaking jobs across Europe",
    teaser:"Try local job titles, check which language clients use and ask what a remote location means for you.",
    lead:"To find English-speaking jobs in Europe, search the same city twice using the English and local job titles. Compare the language required for daily tasks, then confirm where you can work. In Madrid, try Data Analyst and Analista de datos.",
    invite:"Explore regional searches",
    secondary:["/guides/english-speaking-jobs-germany","Student jobs in Germany"],
    sections:[
      ["regions","Try a second search for the same work",`
        <p>Start with your preferred country and all cities in <a href="/jobs">AI Job Search</a>. Run the English title first. Then try the wording of a local posting or a task you know well. These are sample searches, not live vacancies.</p>
        ${examples([
          ["UK and Ireland","London or Dublin · Graduate analyst","Compare “graduate analyst” with “junior reporting analyst”. Read the start date and any graduation requirements before treating them as interchangeable."],
          ["Western Europe","Paris, Brussels or Luxembourg · Data analyst","Try “data analyst” and <span lang='fr'>“analyste de données”</span>. For Amsterdam or Antwerp, add <span lang='nl'>“data-analist”</span>. In multilingual teams, check the language of client reports."],
          ["Central Europe","Vienna, Berlin or Zürich · Software tester","Search for “software tester” and <span lang='de'>“Softwaretester”</span>. In Switzerland, take the language of the local office into account. For Warsaw try <span lang='pl'>“tester oprogramowania”</span>."],
          ["Nordics and Baltics","Stockholm, Copenhagen or Helsinki · Data analyst","Compare “data analyst” with <span lang='sv'>“dataanalytiker”</span> in Stockholm or <span lang='fi'>“data-analyytikko”</span> in Helsinki. For Oslo, Reykjavík, Tallinn, Riga or Vilnius, try a separate search for a core task such as SQL reporting."],
          ["Southern Europe","Madrid, Lisbon or Milan · Data analyst","Try <span lang='es'>“analista de datos”</span> in Spain, <span lang='pt'>“analista de dados”</span> in Portugal and <span lang='it'>“analista dati”</span> in Italy. Check whether meetings, training and support calls use the same language."],
          ["Eastern and south-eastern Europe","Prague, Bucharest, Zagreb or Athens · QA engineer","Compare “QA engineer” with “software tester”. For a search in another city, find a local listing that describes the same work and try its title. Check whether the opening involves software testing or manufacturing quality control."]
        ])}`],
      ["remote","Does remote mean you can work from your city?",`
        <p>Read the location line, office schedule and travel expectations together. “Remote in France” and “Paris office twice a week” describe different arrangements. If a listing just says “Europe”, ask about your city before preparing a full application.</p>
        <figure><figcaption>A question for the hiring team</figcaption><p>I’m based in Porto. Can I do this role from here, and which language does the team use for customer calls?</p></figure>`],
      ["worksheet","Can I apply if the job ad is in another language?",`
        <p>Check the stated requirements first. An advert written in Spanish can describe an English-speaking team. A role advertised in English can still require Spanish for customer calls.</p>
        <figure><figcaption>Two fictional Madrid listings</figcaption><dl>
        <dt>Data Analyst · English reporting, Spanish client calls required</dt><dd>Can you conduct the calls in Spanish? If the advert is unclear, ask the team before applying.</dd>
        <dt>Analista de datos · English reporting, Spanish helpful</dt><dd>Check the other requirements. If you meet them, show an example of a report you wrote in English.</dd></dl></figure>
        <p>For each opening, copy four details into your notes. Record the required languages, who uses each one, the permitted work location and one example from your CV. Use those notes to <a href="/guides/tailor-resume">tailor your CV to the posting</a>.</p>`],
      ["cv","Show how you used a language at work",`
        <p>Keep your official job title. If the posting asks for English reporting, give a concrete example you can explain in an interview.</p>
        <figure><figcaption>Example · Reporting analyst</figcaption><dl><dt>First draft</dt><dd>Worked in an international environment.</dd><dt>More specific</dt><dd>Wrote the weekly sales report in English and presented regional trends to colleagues in Madrid and Dublin.</dd></dl></figure>
        <p>Use your actual working languages and responsibilities. For a country outside these examples, repeat the same two searches and check the original posting for the employer’s instructions.</p>`]
    ]
  }),
  campaign({
    slug:"career-change-resume-us", region:"United States",
    title:"How to write a US career change resume",
    description:"Move from retail to operations with an example US career change resume bullet. Learn how to keep your real title and show the skills a job posting asks for.",
    heading:"How to write a career change resume for a US job",
    teaser:"Show how a retail shift prepared you for an operations job, even if your title has never included the word analyst.",
    lead:"For a US career change resume, keep your official title, name the target role in your summary and show a task the two roles share. A retail shift lead applying for operations work can start with the spreadsheet they checked every Friday.",
    invite:"See three examples",
    secondary:["/guides/us-resume","US resume formatting"],
    sections:[
      ["examples","Which part of your old job fits the new one?",`
        <p>Imagine the job lists inventory reconciliation, exception reporting and staff training. Open a requirement to see how a shift lead could describe relevant experience. Use only tasks you actually performed.</p>
        ${examples([
          ["Inventory reconciliation","Did you compare two records?","Compared Friday shelf counts with the inventory export in Excel and flagged differences for the store manager."],
          ["Exception reporting","What happened when the totals disagreed?","Logged missing deliveries in a weekly report so the receiving team could follow up with suppliers."],
          ["Staff training","Who used your process?","Walked new shift leads through the closing checklist and showed them how to record a stock discrepancy."]
        ])}`],
      ["worksheet","How do I show transferable skills without changing my title?",`
        <p>Choose one job requirement and identify a decision you made, the evidence you checked and who received the result. Keep the scope of your work accurate.</p>
        <figure><figcaption>Practice exercise · Inventory reconciliation</figcaption><dl><dt>What you know</dt><dd>You compared shelf counts with a spreadsheet and reported differences. Your manager approved corrections.</dd>
        <dt>Which claim can you defend?</dt><dd>“Flagged inventory discrepancies for manager review” describes your work. “Owned inventory corrections” assigns you the manager’s decision.</dd></dl></figure>
        <p>Repeat this exercise for the next requirement. Use the <a href="/guides/ats-resume">ATS score guide</a> to interpret any remaining gaps.</p>`],
      ["title","Keep the title your employer gave you",`
        <p>Put the role you want in a short summary. Keep your actual title and dates in Experience. This lets a reader see both your direction and the work you’ve already done.</p>
        <figure><figcaption>Example · Retail to operations</figcaption><dl><dt>Summary</dt><dd>Retail shift lead moving into operations, with experience in inventory reconciliation and weekly Excel reporting.</dd><dt>Experience</dt><dd>Shift Lead · North Street Market · Chicago, IL</dd></dl></figure>`],
      ["search","Look for the same task under different titles",`
        <p>Try “inventory coordinator”, “operations associate” and “inventory analyst” in <a href="/jobs">AI Job Search</a>. Read the first three responsibilities of each opening. If an analyst job requires SQL you haven’t used, prioritize the roles that match your Excel work.</p>
        <p>Before applying, ask yourself what you compared, how you spotted a problem and who used your findings. If you can explain those steps, you already have the outline of an <a href="/guides/star-interview-answers">interview answer</a>.</p>`]
    ]
  }),
  campaign({
    slug:"off-campus-fresher-resume-india", region:"India",
    title:"Off-campus fresher resume examples for India",
    description:"Use your final-year project on a fresher resume for off-campus jobs in India. Compare QA, developer and data analyst examples.",
    heading:"How to use a final-year project in an off-campus fresher resume",
    teaser:"Choose the right part of one college project for a QA, developer or analyst opening in India.",
    lead:"For an off-campus fresher resume in India, name the project, explain your own contribution and show how you checked the result. Choose the example closest to the advertised role. Here is how three classmates can describe the same placement portal.",
    invite:"Choose a job role",
    secondary:["/guides/india-resume","Resume tips for India"],
    sections:[
      ["roles","One placement portal, three possible job applications",`
        <p>Suppose your team built a portal where students could register and apply to companies. Pick a role to see which contribution you could explain in an interview.</p>
        ${examples([
          ["QA trainee","You tested the registration form","Tested duplicate registrations and invalid email addresses, documented the steps to reproduce each issue and retested the fixes."],
          ["Junior developer","You built the application form","Added server-side checks to reject duplicate applications and return a clear message to the student."],
          ["Graduate data analyst","You analysed the application records","Grouped applications by department in SQL and built an Excel chart to compare placement activity across branches."]
        ])}`],
      ["project","Show what you did without inventing an internship",`
        <p>Use a Projects heading and include the semester, your contribution and the tools you used. If a teammate wrote the SQL query and you made the chart, describe the chart and the comparison it helped readers make.</p>
        <figure><figcaption>Example · Final-year project</figcaption><dl><dt>First draft</dt><dd>Worked on a placement management system.</dd><dt>More specific</dt><dd>Created an Excel chart from the team’s application export so the placement coordinator could compare departments.</dd></dl></figure>`],
      ["worksheet","Can I write a project bullet without a percentage?",`
        <p>Yes. Describe the test, the behaviour you observed and how you checked it. A measured outcome is useful when you have one. A precise test case is enough to explain your work.</p>
        <figure><figcaption>Practice exercise · A second sign-up</figcaption><dl><dt>What did you try?</dt><dd>I submitted the same student email address twice and checked whether a second account appeared.</dd>
        <dt>What belongs on the resume?</dt><dd>Tested the sign-up form for duplicate student registrations by repeating a submission with the same email address.</dd></dl></figure>
        <p>Only mention a fix if you worked on it. Practise explaining what happened next with the <a href="/guides/star-interview-answers">STAR interview guide</a>.</p>`],
      ["search","Find off-campus jobs that fit your batch",`
        <p>Start with India and all cities in <a href="/jobs">AI Job Search</a>. Try “graduate engineer trainee”, “associate software engineer” or “QA trainee” depending on the project work you want to continue. Narrow the results to places you can work, such as Bengaluru, Hyderabad or Pune.</p>
        <p>Check the employer’s stated graduation year, degree requirements, joining date and work location. Save the original job description before preparing your resume so you can refer to it in the interview.</p>`]
    ]
  })
];
