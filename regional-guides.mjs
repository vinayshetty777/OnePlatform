// Public campaign pages. Examples are illustrative, independent of the job feeds.
function examples(rows) {
  return '<div class="phrases">'+rows.map(([label,question,answer],i)=>
    '<details'+(i ? '' : ' open')+'><summary><span>'+label+'</span><b>'+question+'</b></summary><p>'+answer+'</p></details>'
  ).join("")+'</div>';
}

function checklist(name, items) {
  return '<form class="worksheet" autocomplete="off" aria-label="'+name+'">'+
    items.map(item=>'<label><input type="checkbox"><span>'+item+'</span></label>').join("")+
    '<button type="reset">Clear checklist</button></form>';
}

function campaign({slug, title, description, region, heading, teaser, lead, invite, secondary, sources, sections, cv="resume", check}) {
  const comparison = check ?? 'Upload your '+cv+' and paste the full job description or enter a public job link. Run a free ATS check without an account. The score estimates how closely the texts match. It cannot predict an interview.';
  return {
    path:"/guides/"+slug, title:title+" | One Platform", description,
    topic:region, heading, teaser, lead, invite, secondary, sources, modified:"2026-12-18",
    primary:["/ats-checker","Check my "+cv+" free"],
    sections:[...sections,["check","Compare your "+cv+" with the job description",
      '<p>'+comparison+'</p><p>Already have an account? <a href="/login?next=%2Fats-checker">Sign in to ATS Check</a>.</p>']]
  };
}

export const regionalGuides=[
  campaign({
    slug:"english-speaking-jobs-europe", region:"Europe", cv:"CV",
    title:"Finding English-speaking jobs across Europe",
    description:"Search in English and the local language across Europe. Try city and job title combinations, check team languages and clarify where remote staff can work.",
    heading:"How to find English-speaking jobs across Europe",
    teaser:"Try local job titles, check which language clients use and ask what a remote location means for you.",
    lead:"Search the same city twice, once in English and once with the local job title. Then check three details in each advert. Which language does the team use, which one do customers speak and where can you work?",
    invite:"Explore regional searches",
    secondary:["/guides/english-speaking-jobs-germany","Student jobs in Germany"],
    sources:[
      {title:"EURES guidance on searching for jobs in different languages",url:"https://eures.europa.eu/eures-services/help-and-support_en"},
      {title:"Europass guide to assessing your language skills",url:"https://europass.europa.eu/en/how-self-assess-your-language-skills"}
    ],
    sections:[
      ["regions","Try a second search for the same work",`
        <p>On EURES, the European employment portal, a vacancy’s title and description can stay in the original language even when the filters are in English. A search for “data analyst” can miss a role listed as <span lang="es">“analista de datos”</span>.</p>
        <p>Try these example searches on a job board or in <a href="/jobs">AI Job Search</a>. Keep the location and date range fixed so you can see which new matches the second title brings up.</p>
        ${examples([
          ["UK and Ireland","London or Dublin · Graduate analyst",'Compare “graduate analyst” with “junior reporting analyst”. Check the start date and any graduation requirements. For the London role, use the <a href="/guides/uk-cv">UK CV example</a> to match the essential criteria.'],
          ["Western Europe","Paris, Brussels or Luxembourg · Data analyst","Try “data analyst” and <span lang='fr'>“analyste de données”</span>. For Amsterdam or Antwerp, add <span lang='nl'>“data-analist”</span>. In multilingual teams, check the language of client reports."],
          ["Central Europe","Vienna, Berlin or Zürich · Software tester","Search for “software tester” and <span lang='de'>“Softwaretester”</span>. In Switzerland, take the language of the local office into account. For Warsaw try <span lang='pl'>“tester oprogramowania”</span>."],
          ["Nordics and Baltics","Stockholm, Helsinki or Tallinn · Data analyst","Compare “data analyst” with <span lang='sv'>“dataanalytiker”</span> in Stockholm or <span lang='fi'>“data-analyytikko”</span> in Helsinki. In Tallinn, try a separate search for a core task such as SQL reporting."],
          ["Southern Europe","Madrid, Lisbon or Milan · Data analyst","Try <span lang='es'>“analista de datos”</span> in Spain, <span lang='pt'>“analista de dados”</span> in Portugal and <span lang='it'>“analista dati”</span> in Italy. Check whether meetings, training and support calls use the same language."],
          ["Eastern and south-eastern Europe","Prague, Bucharest, Zagreb or Athens · QA engineer","Compare “QA engineer” with “software tester”. For a search in another city, find a local listing that describes the same work and try its title. Check whether the opening involves software testing or manufacturing quality control."]
        ])}`],
      ["remote","Does remote mean you can work from your city?",`
        <p>Read the location line, office schedule and travel expectations together. “Remote in France” and “Paris office twice a week” describe different arrangements. If a listing just says “Europe”, ask about your city before preparing a full application.</p>
        <figure><figcaption>A question for the hiring team</figcaption><p>I’m based in Porto. Can I do this role from here, and which language does the team use for customer calls?</p></figure>`],
      ["worksheet","Can I apply if the job ad is in another language?",`
        <p>Check the stated requirements first. An advert written in Spanish can describe an English-speaking team. A role advertised in English can still require Spanish for customer calls.</p>
        <figure><figcaption>Two fictional Madrid listings</figcaption><dl>
        <dt>Data Analyst · English reports and weekly client calls in Spanish required</dt><dd>The calls are part of the role. Could you explain a disputed figure and answer follow-up questions in Spanish?</dd>
        <dt lang="es">Analista de datos · Informes en inglés. Se valorará el conocimiento de español.</dt><dd>The reports are in English. Spanish is an advantage. Check the rest of the advert for any required level and the language requested for your application.</dd></dl></figure>
        <p>If the application language is unclear, ask “Would you like my CV in English or Spanish?” When translating, keep the original employer and qualification names. The <a href="/guides/germany-cv">German CV example</a> shows how to translate a task without changing its scope.</p>`],
      ["cv","Show how you used a language at work",`
        <p>Keep your official job title. If the posting asks for English reporting, give a concrete example you can explain in an interview.</p>
        <figure><figcaption>Example · Reporting analyst</figcaption><dl><dt>First draft</dt><dd>Worked in an international environment.</dd><dt>More specific</dt><dd>Wrote the weekly sales report in English and presented regional trends to colleagues in Madrid and Dublin.</dd></dl></figure>
        <p>If the advert asks for a Common European Framework of Reference for Languages (CEFR) level, Europass lets you assess skills separately. You might write “Spanish · B2 reading, B1 spoken interaction (self-assessed)”. If the employer asks for a certificate, check which test they accept and list only qualifications you hold.</p>`]
    ]
  }),
  campaign({
    slug:"uk-cv", region:"United Kingdom", cv:"CV",
    title:"UK CV format and personal statement example",
    description:"Match a UK CV to the essential criteria in a job advert. See a worked example, a separate personal statement and checks for an anonymised CV.",
    heading:"How to write a UK CV and a personal statement",
    teaser:"See what belongs on a CV, what to put in a separate statement and when to leave your name off the file.",
    lead:"For a UK job, use your CV to show where and when you gained the experience in the advert. If the application also asks for a personal statement, pick a specific occasion when you used that experience and explain what happened.",
    invite:"See the CV example",
    secondary:["/guides/tailor-resume","Tailor a CV to a job advert"],
    sources:[
      {title:"National Careers Service guide to writing a CV",url:"https://nationalcareers.service.gov.uk/careers-advice/cv-sections"},
      {title:"Home Office guidance on anonymised CVs",url:"https://careers.homeoffice.gov.uk/transcript/how-to-apply-how-to-write-a-cv-transcript/"},
      {title:"Home Office guidance on Civil Service personal statements",url:"https://careers.homeoffice.gov.uk/transcript/how-to-apply-personal-statements-transcript/"}
    ],
    sections:[
      ["format","What goes on a UK CV?",`
        <p>For a standard CV, start with your name, phone number and email. Add a short profile, work history and qualifications. Put your most recent role first. If you’re applying for a graduate scheme that specifies a degree, you can move Education above Work history.</p>
        <figure><figcaption>CV excerpt · Applying for a programme assistant role in Leeds</figcaption><dl>
        <dt>Profile</dt><dd>Community centre receptionist with experience organising evening classes, managing room bookings and answering enquiries from tutors.</dd>
        <dt>Work history</dt><dd>Receptionist · Hill Street Community Centre · Leeds · Sept 2023 – May 2025</dd>
        <dt>Example bullet</dt><dd>Checked the weekly timetable against room bookings and agreed changes with tutors before sending joining instructions to learners.</dd>
        </dl></figure>
        <p>Leave out your date of birth, marital status and nationality. The National Careers Service also recommends keeping referees’ contact details off your CV. Supply them separately if the employer asks.</p>`],
      ["criteria","How do I match the person specification?",`
        <p>Read the essential criteria first. In this example the employer needs someone who can organise events and communicate changes. A booking system appears under desirable skills. Use the questions below to check your own evidence.</p>
        ${examples([
          ["Essential · Organisation","What did you check before confirming a class?","If you compared room capacities with enrolment numbers, say so. That tells the reader how you decided whether a booking would work."],
          ["Essential · Communication","Who needed to hear about a change?","Name the people you contacted and what they needed to know. A tutor might need the new room capacity, while a learner needs directions."],
          ["Desirable · Booking software","Did you use the system in the advert?","If you kept the timetable in Excel, name Excel. Describe the checks you made so the reader can judge how the experience transfers."]
        ])}`],
      ["worksheet","Can I reuse the CV example in my personal statement?",`
        <p>Yes. Use the same event and explain the decision you made. A reader should be able to understand the incident from the statement alone.</p>
        <figure><figcaption>Personal statement excerpt · Managing competing bookings</figcaption>
        <p>Two tutors had booked the same room for Thursday evening. I checked the registers and saw that the smaller class would fit in the computer suite. I rang the tutor to check the layout would work, changed the booking and emailed learners a map. Both classes started on time.</p></figure>
        <p>Check the word limit and any criteria you still need to cover. If the vacancy requests a <a href="/guides/cover-letter">covering letter</a>, follow that brief and explain why you want the role. For a hospital application form, see the <a href="/guides/nhs-supporting-information">NHS supporting information example</a>.</p>`],
      ["anonymous","What if the employer asks for an anonymised CV?",`
        <p>Keep a separate copy for that application. The Home Office, for example, asks applicants to remove personal details from the CV and their name from the filename. Check the header, footer and links as well as the first page. Use a neutral filename such as <strong>Programme-Assistant-CV.pdf</strong> if the advert accepts PDFs.</p>`]
    ]
  }),
  campaign({
    slug:"nhs-supporting-information", region:"United Kingdom", cv:"CV",
    title:"NHS supporting information example for admin",
    description:"See how a library assistant answers an NHS admin person specification. Check what a 70% CV match misses and try a printable application checklist.",
    heading:"NHS supporting information example for an admin job",
    teaser:"See how a library assistant explains a records mix-up and covers two criteria on an NHS application form.",
    lead:"For NHS supporting information, start with the person specification attached to the advert. Pick an example for each essential criterion assessed on the form. A 70% CV match can help you spot a missing skill, but only the employer can tell you how it scores your application.",
    invite:"Read the sample answer",
    secondary:["/guides/uk-cv","UK CV and personal statement"],
    sources:[
      {title:"East Lancashire Hospitals NHS Trust on how managers score applications",url:"https://elht.nhs.uk/working-us/your-application-process"},
      {title:"The Shrewsbury and Telford Hospital NHS Trust guide to applying through Trac",url:"https://www.jobs.sath.nhs.uk/find-job/applicant-guidance"}
    ],
    check:'Use the <a href="/ats-checker">free ATS Checker</a> with your CV and the public job description. Paste the person specification too if it sits in a separate attachment. Pick one missing phrase you can back up with a real incident. Write the example in the requested field on the employer’s form.',
    sections:[
      ["example","What can I write without NHS experience?",`
        <p>Imagine an outpatient department needs an admin assistant. The person specification lists accurate record keeping and clear telephone communication as essential. Experience with a hospital booking system is desirable. Here’s how a library assistant could answer the first two points.</p>
        <figure><figcaption>Fictional supporting information excerpt · Outpatient administration</figcaption>
        <p>I’m applying because I enjoy helping people get the right information before they make a journey. At the library, a reader rang to ask why a book she had reserved was still unavailable. Our catalogue showed a copy on the collection shelf.</p>
        <p>I checked the barcode on the book against the reservation. The titles were identical, but the copy on the shelf was the standard edition. She had requested large print. I corrected the collection record and found a large-print copy at another branch.</p>
        <p>I explained the difference over the phone and offered to arrange a transfer. She preferred to collect it that afternoon, so I asked the other branch to set it aside and rang her back with the collection details.</p></figure>
        <p>The applicant describes their own work and the reader’s decision. If your vacancy makes NHS experience essential, check the exact wording before you apply. A library example on its own can’t establish experience in a hospital.</p>`],
      ["evidence","Which sentences answer the person specification?",`
        <p>Take the phrase “good attention to detail” out of a draft. Can someone still tell how you caught a mistake? Try the same test for each criterion.</p>
        ${examples([
          ["Record keeping","Which two records did you compare?","The barcode and reservation identified the wrong edition. The sentence about correcting the record tells the panel what the applicant did with that information."],
          ["Telephone communication","What did the caller need to decide?","The reader could wait for a transfer or go to the other branch. Giving her that choice and confirming collection shows how the applicant handled the call."],
          ["Hospital booking system","What would you leave out?","The library catalogue is the system the applicant used. They can name it and describe what they checked. They should leave out hospital software they have never used."]
        ])}`],
      ["score","Is a 70% ATS score good enough for NHS shortlisting?",`
        <p>A 70% result on a CV checker gives you no NHS pass mark. For example, <a href="#sources">East Lancashire Hospitals NHS Trust</a> describes a manager awarding zero, one or two points per criterion. A bare claim earns less than a specific example. Other employers may assess applications differently.</p>
        <p>Imagine your CV says “answered telephone enquiries”. A checker might already recognise the phrase. The panel still needs to know what you told the caller and why. That detail can improve your answer even when your <a href="/guides/ats-resume">ATS score</a> stays the same.</p>
        <p>Check the submission instructions. The Shrewsbury and Telford Hospital NHS Trust, for example, directs candidates to apply through Trac and does not accept CVs. You can still use your CV to recall examples while drafting.</p>`],
      ["worksheet","Check your supporting information before you submit",`
        <p>Tick each point here or print the list. If the application has separate questions, check each answer in its own box.</p>
        ${checklist("NHS supporting information checklist",[
          "I can point to an answer for each essential criterion the employer assesses on the form.",
          "I’ve described what I checked, what I did and the result in my own words.",
          "I’ve left out names and details that could identify patients, customers or colleagues.",
          "I’ve checked the word limit, answered the specific prompts and completed the other required fields."
        ])}`]
    ]
  }),
  campaign({
    slug:"career-change-resume-us", region:"United States",
    title:"How to write a US career change resume",
    description:"See a US career change resume summary and three retail-to-operations bullets. Show transferable skills and keep your job titles and dates accurate.",
    heading:"How to write a career change resume for a US job",
    teaser:"Turn your Friday stock check into a resume bullet for an inventory coordinator job and work out how much experience to claim.",
    lead:"For a US career change resume, keep your official title, name the target role in your summary and show a task the two roles share. A retail shift lead applying for operations work can start with the spreadsheet they checked every Friday.",
    invite:"See three examples",
    secondary:["/guides/us-resume","US resume formatting"],
    sources:[
      {title:"UC Davis Career Center on choosing a resume or CV",url:"https://careercenter.ucdavis.edu/resumes-and-materials/resumes/resume-vs-cv"},
      {title:"Wharton’s guide to writing a career change resume",url:"https://executiveeducation.wharton.upenn.edu/thought-leadership/wharton-online-insights/how-to-write-a-career-change-resume/"}
    ],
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
      ["title","Which resume format works for a career change?",`
        <p>For a US operations job, start with a resume. A longer academic CV makes sense when the employer asks for a record of research, publications or teaching. If you’re switching fields, try a combination resume. Lead with relevant skills, then show where and when you used them.</p>
        <figure><figcaption>Sample resume excerpt · Retail to operations</figcaption><dl>
        <dt>Summary</dt><dd>Retail shift lead seeking an inventory coordinator role after two years reconciling stock and preparing weekly Excel reports.</dd>
        <dt>Experience</dt><dd>Shift Lead · North Street Market · Chicago, IL · Jun 2023 – May 2025</dd>
        <dt>First bullet</dt><dd>Matched shelf counts to the receiving log each Friday and sent the store manager a list of items to recount before Monday’s order.</dd></dl></figure>
        <p>Check that the dates support the summary. If you began reconciling stock in June 2024, the job still lasted two years, but the inventory work lasted one. Change the summary to “one year of inventory reconciliation”.</p>`],
      ["search","Look for the same task under different titles",`
        <p>Try “inventory coordinator”, “operations associate” and “inventory analyst” in <a href="/jobs">AI Job Search</a>. Read the first three responsibilities of each opening. If an analyst job requires SQL you haven’t used, prioritize the roles that match your Excel work.</p>
        <p>Before applying, ask yourself what you compared, how you spotted a problem and who used your findings. If you can explain those steps, you already have the outline of an <a href="/guides/star-interview-answers">interview answer</a>.</p>`]
    ]
  }),
  campaign({
    slug:"usajobs-federal-resume", region:"United States",
    title:"Two-page federal resume example for USAJOBS",
    description:"Tailor your federal resume to a USAJOBS announcement. See how to show specialized experience, include hours per week and decide what to cut for two pages.",
    heading:"How to tailor a two-page federal resume for USAJOBS",
    teaser:"See how a grants assistant turns one line about paperwork into evidence of specialized experience and still fits two pages.",
    lead:"To tailor your resume for USAJOBS, find the specialized experience in the announcement and show where, when and how you did that work. Keep the dates and hours per week for each relevant job. Cut repeated duties first if you need room.",
    invite:"See the resume example",
    secondary:["/guides/us-resume","US resume formatting"],
    sources:[
      {title:"USAJOBS guide to writing a federal resume",url:"https://usajobshelp.opm.gov/hc/en-us/articles/52839989720851-How-do-I-write-a-resume-for-a-federal-job"},
      {title:"USAJOBS on eligibility and qualifications",url:"https://usajobshelp.opm.gov/hc/en-us/articles/52854004090643-What-is-the-difference-between-eligibility-and-qualifications"},
      {title:"USAJOBS guide to required documents and long-form resumes",url:"https://usajobshelp.opm.gov/hc/en-us/articles/52840076907923-What-documents-do-I-need-to-provide-when-I-apply"}
    ],
    check:'Upload your resume to the <a href="/ats-checker">free ATS Checker</a> and paste the public announcement, including Qualifications. If “approving payments” appears as a missing skill and you only reviewed claims, leave it out. A match score can help you spot unclear wording. The hiring agency decides whether you qualify.',
    sections:[
      ["example","How do I show specialized experience?",`
        <p>Suppose a program assistant announcement asks for experience checking reimbursement requests against grant terms and resolving discrepancies with applicants. Your current resume says “Handled paperwork for community grants.” A reviewer would have to guess which parts of the process you handled.</p>
        <figure><figcaption>Fictional federal resume excerpt · Private nonprofit experience</figcaption>
        <p><strong>Grants Assistant · North Creek Arts Fund · Dayton, OH</strong><br>May 2023 – August 2025 · 30 hours per week</p>
        <ul><li>Reviewed reimbursement requests from arts groups against each award’s spending limits and eligible purchase dates.</li>
        <li>Flagged a duplicate equipment charge across two invoices. Called the applicant, obtained a corrected invoice and sent the revised request to the grants manager for approval.</li></ul></figure>
        <p>The first bullet identifies the rules the assistant applied. The second follows one discrepancy through to a correction. The manager had final approval, so “approved grant payments” would overstate the assistant’s role.</p>`],
      ["announcement","Which parts of the announcement should I use?",`
        <p>Before you edit, read <strong>This job is open to</strong>. If the opening is restricted to current federal employees and you have only worked at the nonprofit, check for another hiring path that applies to you. You can have the skills and still fall outside the eligible group.</p>
        ${examples([
          ["Qualifications","How much experience does the agency ask for?","Look for the duration, level of responsibility and tasks. If you started reviewing claims in January 2025, add that date to the first bullet. Your May 2023 hire date covers the whole job."],
          ["Duties","Which work should come first?","For the grants opening, lead with the reimbursement checks. For an outreach job, you might lead with a workshop you ran for applicants and shorten the invoice example."],
          ["Required documents","Does the resume cover everything?","Check for separate uploads such as a transcript or certification. If the agency asks for proof of a credential, listing it on the resume alone leaves that request unanswered."]
        ])}`],
      ["length","What can I cut to fit two pages?",`
        <p><a href="#sources">USAJOBS limits resumes to two pages</a>. Check the announcement for any separate instructions about a long-form document, such as a research CV. For a standard resume, open the exported file and start with the lines that spill onto page three.</p>
        <figure><figcaption>Editing exercise · Make room for a relevant example</figcaption><dl>
        <dt>Three lines you could combine</dt><dd>Answered applicant emails. Returned telephone calls. Sent reminders about missing paperwork.</dd>
        <dt>One line to keep</dt><dd>Followed up with applicants by phone and email to collect missing receipts.</dd>
        <dt>What earns the space?</dt><dd>Keep the duplicate charge example. It shows how you resolved an error, a skill the announcement specifically asks for.</dd></dl></figure>
        <p>For a federal position in your work history, include your pay plan, series and grade. For the nonprofit role, keep your actual title and describe the scope of the work. Leave the grade comparison to the agency.</p>`],
      ["worksheet","Review the file you plan to upload",`
        <p>Print this checklist or tick the boxes as you review your resume alongside the announcement.</p>
        ${checklist("USAJOBS resume checklist",[
          "I’ve checked who can apply and found the qualifications for my target grade.",
          "Each relevant job has an employer, title, start and end month and year or “present,” and hours per week.",
          "My examples show when I performed the specialized work and which decisions I made.",
          "I’ve checked my contact details and left out my Social Security number and sensitive government information.",
          "My resume fits two pages or fewer, and I’ve gathered the separate documents the agency requests."
        ])}`]
    ]
  }),
  campaign({
    slug:"australia-resume", region:"Australia",
    title:"Australian resume and selection criteria",
    description:"Write an Australian resume and respond to selection criteria. Compare a resume bullet with a worked example for an Australian Public Service role.",
    heading:"How to write an Australian resume and address selection criteria",
    teaser:"Turn an example from a community repair service into a resume bullet and a response for an Australian Public Service job.",
    lead:"In Australia, a resume and a CV often mean the same document. If the job ad also asks you to address selection criteria, give a specific example of how you used each skill. Check whether the employer wants separate answers or a single pitch.",
    invite:"Read the example job ad",
    secondary:["/guides/star-interview-answers","Practise a STAR answer"],
    sources:[
      {title:"University of Sydney advice on resumes and referees",url:"https://www.sydney.edu.au/careers/students/applying-for-jobs/how-to-write-a-resume.html"},
      {title:"Australian Public Service Commission guide to applications, selection criteria and pitches",url:"https://www.apsc.gov.au/working-aps/joining-aps/cracking-code/3-applying-aps-job-cracking-code"}
    ],
    sections:[
      ["instructions","What does the job ad ask you to send?",`
        <p>Open the information pack before drafting. For an Australian Public Service (APS) job, the agency may ask for a resume, a written response and referee details. Record the limit for each document separately.</p>
        <figure><figcaption>Fictional APS vacancy · Service support officer · Canberra, ACT</figcaption>
        <p>Upload a resume of up to two pages. In 150 words or fewer, describe a time you explained a change to a customer. Enter two referees in the application form.</p></figure>
        <p>Here the two-page limit applies to the resume alone. The 150 words belong in the response field. The next vacancy could have different limits.</p>`],
      ["resume","What belongs in the resume?",`
        <p>Start with your contact details. List relevant roles with the most recent first, including dates, the organisation and your position. A volunteer role can show how you handle enquiries. Label it clearly and add relevant qualifications or training in their own section.</p>
        <figure><figcaption>Resume excerpt · Community experience</figcaption>
        <p><strong>Volunteer bookings assistant · Westside Repair Café · Canberra, ACT · Feb 2024 – Nov 2025</strong></p>
        <p>Organised Saturday repair bookings, confirmed time slots with volunteers and contacted residents when a repairer was unavailable.</p></figure>`],
      ["worksheet","How do I answer a selection criterion?",`
        <p>Choose one occasion that answers the question. Use the STAR method to describe the situation, your task, the action you took and the result. A short answer can cover all four in a single paragraph.</p>
        <figure><figcaption>Sample response · Explaining a change to a customer</figcaption>
        <p>On Friday afternoon our bicycle repairer cancelled. I was responsible for Saturday’s bookings. One resident had arranged to borrow a trailer to bring in two bikes. I rang her before she collected it, explained why we had to move the booking and checked when the trailer would next be available. I confirmed a new slot with the repairer and sent her the details by text. She made one trip and had both bikes repaired.</p></figure>
        <p>The trailer explains why the timing mattered. If you’re editing down to a word limit, keep the detail that explains your decision and cut repeated background.</p>`],
      ["pitch","What changes for a pitch or referee request?",`
        <p>If the agency asks for one pitch, follow its prompts. For a service role, you could open with why the service matters to you, use the booking incident to show how you communicate and add a second example if the role also calls for record keeping.</p>
        <p>Ask referees for permission before sharing their details. For the volunteer role, a coordinator who saw you manage bookings could describe that work. Send them the position description and check their preferred phone number.</p>`]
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
    sources:[
      {title:"AKIT Tanakpur Placement Cell on building a first resume",url:"https://placement.ittanakpur.ac.in/%F0%9F%8E%93-how-to-build-your-resume/"}
    ],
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
