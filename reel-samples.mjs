// Sample résumés shown on the homepage reel. All people are fictional.
// Each card shows one; cards passing behind the ring are refilled with the next, so the wall keeps changing.

export const SAMPLES = [
  {name: "Alex Morgan", role: "Senior Data Engineer", city: "Berlin", layout: "centred", score: 94,
    summary: "Builds streaming pipelines and reporting tools for retail teams.",
    job: "Data Engineer · Northbridge Market", bullets: ["Cut nightly load time from 6 h to 40 min with Spark", "Built Kafka feeds used by 12 product teams", "Ran data quality checks across 300 tables"],
    skills: ["Python", "SQL", "Kafka", "Spark", "dbt"]},
  {name: "Priya Raman", role: "Product Designer", city: "London", layout: "left", score: 91,
    summary: "Designs checkout and onboarding flows that people finish.",
    job: "Product Designer · Lumen Pay", bullets: ["Redesigned checkout, conversion up 18 %", "Ran 40 usability sessions a quarter", "Built the shared Figma component library"],
    skills: ["Figma", "Prototyping", "Research", "Design systems"]},
  {name: "Jonas Weber", role: "Registered Nurse", city: "Munich", layout: "sidebar", score: 89,
    summary: "Intensive care nurse focused on patient safety and calm handovers.",
    job: "ICU Nurse · St. Anna Klinikum", bullets: ["Cared for 4 ventilated patients per shift", "Trained 9 new nurses on handover checklists", "Cut medication errors on the ward by a third"],
    skills: ["Critical care", "Ventilation", "Triage", "German C2"]},
  {name: "Sofia Lindqvist", role: "Software Engineer", city: "Stockholm", layout: "centred", score: 96,
    summary: "Backend engineer who ships small, well-tested changes every day.",
    job: "Software Engineer · Kettle Systems", bullets: ["Moved billing to Go, p95 latency down 60 %", "Wrote the on-call runbook for 5 services", "Mentored 3 graduate engineers"],
    skills: ["Go", "PostgreSQL", "AWS", "Terraform"]},
  {name: "Daniel Okafor", role: "Financial Analyst", city: "Frankfurt", layout: "left", score: 90,
    summary: "Turns monthly close data into forecasts managers can act on.",
    job: "Financial Analyst · Rhein Capital", bullets: ["Built a rolling 18-month forecast model", "Closed the books two days faster", "Reconciled 2,000 invoices a month"],
    skills: ["Excel", "SQL", "Power BI", "IFRS"]},
  {name: "Lea Martin", role: "Marketing Manager", city: "Paris", layout: "sidebar", score: 88,
    summary: "Runs campaigns from brief to report, with budgets that hold.",
    job: "Marketing Manager · Atelier Nord", bullets: ["Grew organic traffic 2.4× in a year", "Managed a €1.2 M paid media budget", "Launched in 3 new markets"],
    skills: ["SEO", "Paid social", "HubSpot", "French"]},
  {name: "Ravi Menon", role: "DevOps Engineer", city: "Bengaluru", layout: "centred", score: 93,
    summary: "Keeps deploys boring: automated, observable and reversible.",
    job: "DevOps Engineer · Helix Cloud", bullets: ["Took deploys from weekly to 30 a day", "Cut cloud spend 22 % with right-sizing", "Set up tracing for 40 services"],
    skills: ["Kubernetes", "CI/CD", "Grafana", "Python"]},
  {name: "Emma Fischer", role: "Secondary Teacher", city: "Hamburg", layout: "left", score: 87,
    summary: "Maths and physics teacher who makes hard topics click.",
    job: "Teacher · Elbe Gymnasium", bullets: ["Raised exam pass rate from 71 % to 88 %", "Started the school's robotics club", "Wrote the year 9 physics curriculum"],
    skills: ["Maths", "Physics", "Classroom tech", "Mentoring"]},
  {name: "Marco Bianchi", role: "Mechanical Engineer", city: "Milan", layout: "sidebar", score: 90,
    summary: "Designs parts that are easy to make and hard to break.",
    job: "Design Engineer · Forma Motion", bullets: ["Cut part count of a gearbox by 30 %", "Led 2 products from CAD to production", "Ran FEA on 50+ load cases"],
    skills: ["SolidWorks", "FEA", "GD&T", "DFM"]},
  {name: "Hannah Becker", role: "UX Researcher", city: "Vienna", layout: "centred", score: 92,
    summary: "Finds out what users need before the team builds it.",
    job: "UX Researcher · Parcel One", bullets: ["Ran 120 interviews across 4 countries", "Set up the research repository", "Findings shaped 3 roadmap bets"],
    skills: ["Interviews", "Surveys", "Dovetail", "Synthesis"]},
  {name: "Kenji Sato", role: "Project Manager", city: "Amsterdam", layout: "left", score: 89,
    summary: "Delivers infrastructure projects on time and on budget.",
    job: "Project Manager · Canal Works", bullets: ["Delivered a €14 M build 3 weeks early", "Coordinated 6 contractors on site", "Cut change orders by 25 %"],
    skills: ["PRINCE2", "Scheduling", "Budgeting", "Risk"]},
  {name: "Chloé Dubois", role: "HR Business Partner", city: "Brussels", layout: "sidebar", score: 86,
    summary: "Helps growing teams hire well and keep their people.",
    job: "HR Business Partner · Verde Foods", bullets: ["Hired 85 people in 12 months", "Cut first-year attrition from 24 % to 13 %", "Rolled out a new review cycle"],
    skills: ["Recruiting", "Employee relations", "Workday"]},
  {name: "Omar Haddad", role: "Sales Lead", city: "Dubai", layout: "centred", score: 91,
    summary: "B2B seller who builds pipelines from cold outreach to renewal.",
    job: "Sales Lead · Orbit Logistics", bullets: ["Closed €3.1 M new business last year", "Led a team of 6 account executives", "Renewal rate of 94 %"],
    skills: ["Salesforce", "Negotiation", "Arabic", "Forecasting"]},
  {name: "Ana Costa", role: "Pharmacist", city: "Lisbon", layout: "left", score: 88,
    summary: "Community pharmacist focused on safe, clear advice.",
    job: "Pharmacist · Farmácia Central", bullets: ["Ran 1,500 medication reviews a year", "Introduced a flu vaccination clinic", "Supervised 4 pharmacy technicians"],
    skills: ["Dispensing", "Vaccination", "Counselling", "Portuguese"]},
  {name: "Tom Becker", role: "Data Analyst", city: "Zurich", layout: "sidebar", score: 95,
    summary: "Answers business questions with clean data and clear charts.",
    job: "Data Analyst · Alpine Insurance", bullets: ["Built the claims dashboard used daily by 200", "Found €400 k in duplicate payouts", "Automated 15 weekly reports"],
    skills: ["SQL", "Tableau", "Python", "Statistics"]},
  {name: "Grace Kim", role: "Content Strategist", city: "Dublin", layout: "centred", score: 87,
    summary: "Writes and organises content so people find answers fast.",
    job: "Content Strategist · Brightdesk", bullets: ["Rewrote 300 help articles", "Support tickets down 19 %", "Built the style guide for 4 teams"],
    skills: ["Writing", "Information architecture", "SEO"]},
  {name: "Lukas Novak", role: "Machine Learning Engineer", city: "Prague", layout: "left", score: 94,
    summary: "Ships ranking and forecasting models that stay accurate in production.",
    job: "ML Engineer · Vltava Retail", bullets: ["Demand forecast error down 17 %", "Built feature store for 30 models", "Set up drift monitoring"],
    skills: ["PyTorch", "MLflow", "Databricks", "SQL"]},
  {name: "Isabel Ortega", role: "Architect", city: "Madrid", layout: "sidebar", score: 86,
    summary: "Designs housing that is affordable to build and pleasant to live in.",
    job: "Project Architect · Estudio Sol", bullets: ["Led design of 120 social housing units", "Cut build cost 12 % with timber frames", "Ran planning submissions end to end"],
    skills: ["Revit", "Rhino", "Planning", "Spanish"]},
];

const esc = s => String(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);

/** Inner markup for one card's résumé face (all text comes from SAMPLES above). */
export function sampleMarkup(sample) {
  return `<div class="reel-doc reel-doc-${esc(sample.layout)}">` +
    `<header><b>${esc(sample.name)}</b><span>${esc(sample.role)}</span><small>${esc(sample.city)} · email · LinkedIn</small></header>` +
    `<h6>Summary</h6><p>${esc(sample.summary)}</p>` +
    `<h6>Experience</h6><p class="reel-job">${esc(sample.job)}</p>` +
    `<ul>${sample.bullets.map(b => `<li>${esc(b)}</li>`).join("")}</ul>` +
    `<h6>Skills</h6><p class="reel-skills">${sample.skills.map(s => `<span>${esc(s)}</span>`).join("")}</p>` +
    `<i class="reel-lines" aria-hidden="true"></i>` +
    `</div>` +
    `<footer class="reel-meta"><span>ATS <b>${Number(sample.score)}</b></span><span>Tailored for ${esc(sample.role)}</span></footer>`;
}

/** What a screen reader hears for the card. */
export function sampleLabel(sample) {
  return `Sample résumé: ${sample.name}, ${sample.role}. Start your own`;
}
