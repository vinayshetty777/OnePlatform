// Original fictional examples. Render them in HTML so every occupation can be linked directly.
const groups=[
  ["operations","Operations, logistics and project management","Name the constraint you spotted, the change you made and who needed to know. A delay, a stock shortage or a scheduling conflict can all supply the context.",[
    ["Project manager",["Mapped launch dependencies and moved testing forward when a supplier missed a milestone.","Reviewed the risk register with team leads and assigned backup owners for critical handoffs."]],
    ["Business analyst",["Interviewed process owners and mapped approval steps to identify duplicate sign-offs.","Turned workshop notes into acceptance criteria and checked edge cases with the billing team."]],
    ["Event planner",["Matched registration totals to venue capacity and arranged overflow seating with the supplier.","Reviewed attendance by session and adjusted catering deliveries with vendors before the event."]],
    ["Operations lead",["Compared incoming orders with shift capacity and moved staff to the busiest packing station.","Tracked turnaround by process step and rescheduled pickups to clear a dispatch bottleneck."]],
    ["Supply planner",["Compared demand forecasts with inbound stock and brought forward orders at risk of running short.","Adjusted reorder points after checking seasonal sales against supplier lead times."]],
    ["Logistics planner",["Checked delivery routes against warehouse hours and reordered stops to avoid closed loading bays.","Compared planned and actual arrival times and adjusted departure slots on congested routes."]],
    ["Purchasing agent",["Compared supplier lead times and negotiated split deliveries for time-sensitive orders.","Checked promised dates against past deliveries before negotiating a revised supply schedule."]]
  ]],
  ["finance","Finance, accounting and payroll","Identify the two records you compared. If you escalated the discrepancy to someone else, keep that handoff clear.",[
    ["Accountant",["Reconciled bank statements with the ledger and flagged unposted fees before month-end close.","Matched accruals to incoming invoices and reversed entries already booked as expenses."]],
    ["Finance analyst",["Split budget variances into price and volume effects before revising the revenue forecast.","Compared forecast costs with invoices and separated one-off expenses from recurring spend."]],
    ["Bookkeeper",["Matched supplier invoices to purchase orders in QuickBooks and flagged duplicate charges.","Reconciled QuickBooks receipts with bank deposits and corrected a payment applied to the wrong bill."]],
    ["Payroll specialist",["Audited payroll entries against approved timesheets and flagged missing overtime before payment.","Compared pay changes with effective dates and corrected a duplicate allowance in the payroll run."]]
  ]],
  ["service","Customer service, sales and retail","Pick a customer problem and describe the decision you were allowed to make. Leave out names and account details.",[
    ["Sales analyst",["Compared regional sales in Excel pivot tables and flagged returns missing from the weekly report.","Used Excel lookups to spot deals listed twice before publishing the sales forecast."]],
    ["Store manager",["Compared shelf counts with stock records and traced a discrepancy to unlogged returns.","Reviewed inventory adjustments and ordered a recount before writing off missing stock."]],
    ["Customer support",["Reviewed Zendesk queues by wait time and reassigned urgent tickets before the shift ended.","Compared first replies across Zendesk tags and revised routing for delayed refund requests."]],
    ["Sales rep",["Reviewed renewal dates in the CRM and prioritized accounts with unresolved contract questions.","Compared signed terms with CRM quotes and corrected a pricing mismatch before the renewal call."]],
    ["Account manager",["Reviewed service issues before renewal meetings and agreed on a recovery plan with the client.","Compared usage with contract limits during account reviews and recommended a better-fit plan."]],
    ["Shift manager",["Matched the weekly rota to peak demand and reassigned breaks to keep tills staffed.","Reviewed shift swaps against training records and confirmed a qualified closer for each evening."]],
    ["Retail assistant",["Checked till receipts against shelf labels and reported a pricing error raised by a shopper.","Reviewed return reasons in the point-of-sale system and flagged repeated sizing complaints."]],
    ["Customer success",["Reviewed onboarding progress before renewals and scheduled training for teams stuck at setup.","Compared adoption patterns across accounts and added a guided import to the onboarding checklist."]],
    ["Restaurant lead",["Mapped ticket times by shift and staggered team starts to cover the dinner rush.","Compared reservations with staffing levels and assigned a dedicated runner for peak service."]],
    ["Community lead",["Reviewed unanswered threads and paired recurring member questions with weekly discussion topics.","Audited moderation reports and clarified posting rules where members repeatedly asked for guidance."]]
  ]],
  ["recruitment","Recruitment, education and administration","Say who needed help and what successful completion looked like. A useful example can come from a volunteer shift or a class project.",[
    ["Recruiter",["Built Boolean searches for adjacent job titles and checked candidate skills against the role brief.","Reviewed sourcing results with hiring managers and removed filters that hid relevant profiles."]],
    ["Office assistant",["Checked room availability in Outlook and moved a workshop before sending revised invitations.","Audited recurring Outlook meetings for time zone conflicts after the clocks changed."]],
    ["HR specialist",["Mapped onboarding tasks by role and added a practice session for steps new hires often missed.","Checked training records against the onboarding plan and arranged catch-up sessions for new staff."]],
    ["Team assistant",["Checked calendars across time zones and rescheduled a review so all decision makers could attend.","Matched agenda items to presenters and reserved extra time for decisions needing a vote."]],
    ["Teacher",["Reviewed exit tickets and revised the next lesson to address a common fraction error.","Compared practice work with lesson goals and planned a small-group exercise on reading graphs."]],
    ["HR coordinator",["Cross-checked interview calendars and resolved panel conflicts before sending invitations.","Reviewed time zones on interview bookings and added buffer time between remote sessions."]],
    ["Paralegal",["Checked cited decisions against a legal research database and flagged cases later overturned.","Cross-referenced filing dates with court records and corrected gaps in the case chronology."]],
    ["Training lead",["Checked course completion by module and split a long workshop into shorter practice sessions.","Reviewed quiz errors and added a live demonstration before the final workshop exercise."]]
  ]],
  ["software","Software engineering and IT support","Name a specific failure or requirement. Explain the test, fix or check that made the work useful to the next person.",[
    ["IT support",["Grouped ServiceNow tickets by error message and traced repeated login failures to a service outage.","Checked a printer fix with the reporting team before closing the ServiceNow ticket."]],
    ["Web developer",["Profiled JavaScript in browser tools and deferred scripts that delayed the first page render.","Measured page load times on a slow connection and removed a duplicate JavaScript bundle."]],
    ["QA engineer",["Ran regression tests on checkout and caught a bug that cleared discounts after an address change.","Replayed a failed order in staging and added a regression test for duplicate confirmations."]],
    ["Cloud engineer",["Compared uptime alerts with deployment logs and rolled back a change linked to failed health checks.","Tested monitoring alerts during a planned failover and corrected a gap in regional coverage."]],
    ["Software engineer",["Caught a missing retry limit in code review and added a test before merging the fix.","Reviewed a database change against earlier releases and added a migration for older records."]],
    ["Security analyst",["Correlated sign-in alerts with approved maintenance windows and escalated unexplained activity.","Triaged endpoint alerts by asset criticality and verified remediation before closing incidents."]],
    ["Frontend engineer",["Tested checkout with a keyboard and fixed a focus trap in the address dialog.","Audited tab order after a menu redesign and restored focus to the trigger when the menu closed."]],
    ["DevOps engineer",["Reviewed CI job timings and ran independent tests in parallel after checking shared dependencies.","Added a smoke test to the deployment pipeline to halt releases when the health check failed."]],
    ["Systems analyst",["Aligned outage logs with change records and traced recurring downtime to a scheduled restart.","Compared failed imports with successful runs and isolated a date formatting change."]]
  ]],
  ["analysis","Data, research and quality control","Identify the decision behind the analysis. Say what you checked before someone relied on the output.",[
    ["Data analyst",["Reconciled dashboard totals with SQL queries and found a join that counted refunds twice.","Compared daily sales by time zone in SQL and corrected the dashboard cutoff for late orders."]],
    ["Data engineer",["Wrote Python checks to stop the nightly import when required columns went missing.","Replayed failed batches in Python and checked for duplicate rows before resuming the pipeline."]],
    ["BI analyst",["Used Power BI Performance Analyzer to identify a slow visual and simplify its calculation.","Replaced a manual sales report with a Power BI dashboard and validated totals against invoices."]],
    ["Data scientist",["Evaluated forecasts on unseen weeks and found a pattern of underestimating weekend demand.","Compared model errors by product category and kept the simpler model where accuracy was equal."]],
    ["Lab technician",["Cross-checked instrument logs against the quality register and flagged incomplete calibration dates.","Audited equipment records and corrected mismatched serial numbers before the inventory review."]],
    ["Research analyst",["Cleaned survey exports and flagged duplicate submissions before calculating response rates.","Checked survey skip logic and separated unanswered questions from those respondents never saw."]]
  ]],
  ["design","Design, product and user research","Describe the point where a user got stuck and how your work influenced the next version.",[
    ["UX designer",["Tested checkout labels in Figma and rewrote the button shoppers mistook for a final purchase.","Mapped wrong turns in usability tests and moved the search filters above the results in Figma."]],
    ["Product designer",["Built a Figma prototype and added a review step after testers submitted orders by mistake.","Compared mobile layouts in Figma and moved the save action within reach of one thumb."]],
    ["Product manager",["Interviewed users who skipped setup and prioritized a sample project for the next release.","Compared feature use with interview notes and moved a hidden export option into the main menu."]],
    ["Graphic designer",["Checked Illustrator artwork against brand guidelines and corrected logo spacing before print.","Built shared color swatches in Illustrator and proofed packaging in print and digital formats."]],
    ["UX researcher",["Piloted an interview guide and replaced leading questions with prompts about recent purchases.","Coded interview notes by task and checked recurring navigation issues against usability recordings."]]
  ]],
  ["writing","Marketing, content and communications","Show the audience and the change you made in response to what you learned. Check your evidence before claiming an increase in sales or engagement.",[
    ["Marketing lead",["Ran an A/B test on landing page offers and chose the one with more verified signups per visit.","Compared campaign results by channel and paused a headline test when traffic split unevenly."]],
    ["Content writer",["Reviewed search queries and rewrote an article opening to answer the most common reader question.","Compared article exits with search intent and moved the worked example above the background section."]],
    ["Video editor",["Reviewed audience drop-off and moved the product demo into the opening shot in Premiere Pro.","Trimmed a slow introduction in Premiere Pro and checked caption timing on a phone."]],
    ["Social media lead",["Compared saves per viewer across video topics and planned a follow-up on the most saved tutorial.","Tracked profile visits by post format and shifted the content calendar toward product demos."]],
    ["Brand manager",["Compared unaided brand recall across survey groups and revised messaging for unfamiliar audiences.","Tested packaging concepts with shoppers and selected the design they recognized most often."]],
    ["Copywriter",["Tested email subject lines and chose the version that drove more clicks per delivered message.","Compared headline variants against completed signups and dropped a high-click, low-signup version."]],
    ["SEO specialist",["Reviewed Search Console queries and updated page titles where impressions rarely led to clicks.","Grouped keywords by search intent and merged competing guides that answered the same question."]]
  ]]
];
export const slugFor=role=>role.toLowerCase().replace(/[^a-z0-9]+/g,"-");
const rows=items=>items.map(([role,examples])=>`
  <div class="role-examples" id="${slugFor(role)}"><h3><a href="#${slugFor(role)}">${role}</a></h3>
  <ul>${examples.map(line=>"<li>"+line+"</li>").join("")}</ul></div>`).join("");
export const bullets={
 path:"/guides/resume-bullet-examples",
 title:"112 Resume Bullet Examples for 56 Jobs | One Platform",
 description:"Find two sample resume bullets for each of 56 jobs in finance, retail, operations, software and more. Turn your own experience into a clear example.",
 modified:"2026-12-19",
 topic:"Résumé bullet examples",
 heading:"112 résumé bullet examples for 56 jobs",
 teaser:"Find your role, compare two sample lines and adapt the one that best describes your work.",
 lead:"A useful résumé bullet names the action you took, the task or problem, and what happened next. Try “Checked invoices against delivery notes and flagged missing items before payment.” A specific decision can show the value of your work even when you have no figure to quote.",
 primary:["/ats-checker","Check my résumé free"],
 secondary:["/guides/tailor-resume","Match a bullet to a job"],
 sections:[
  ["start","How to adapt an example",`
   <p>These are fictional examples. Choose a job family from the contents or find a role on this page. Each role has two different examples. Open a role heading to get a link you can share with a colleague or adviser.</p>
   <figure><figcaption>From a duty to a decision</figcaption><dl>
    <dt>Duty</dt><dd>Helped with stock control.</dd>
    <dt>What did you actually do?</dt><dd>I compared the shelf count with the stock list. If the numbers differed, I asked a supervisor to check before ordering.</dd>
    <dt>Résumé bullet</dt><dd>Compared shelf counts with stock records and flagged discrepancies for review before reordering.</dd>
   </dl></figure>
   <p>Keep only actions you performed. Replace the tool and outcome with ones you can explain. If you lack paid experience, label the source as coursework, a project or volunteer work. See the <a href="/guides/first-resume">first résumé guide</a>.</p>`],
  ...groups.map(([id,title,tip,items])=>[id,title,"<p>"+tip+"</p>"+rows(items)]),
  ["review","Check the finished line",`
   <p>Read your new bullet next to the requirement in the posting. Could a teammate confirm what you wrote? Could you describe one specific occasion when you did it? Remove any detail you cannot support.</p>
   <p>Use the <a href="/tools/ats-checker">free ATS checker</a> to spot missing terms. You can also <a href="/guides/ats-score-example">repeat a four-version test with a sample résumé</a> to see why a clearer sentence sometimes earns the same score.</p>`]
 ]
};
