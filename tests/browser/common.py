"""Shared setup for the browser tests: Playwright on the path, the preview URL, sample data and an output folder.

Playwright is loaded from PLAYWRIGHT_PACKAGES, or from ../.venv/job-agent-packages next to the project, or from the
normal Python path. The tests expect the preview at http://127.0.0.1:8766 (run_all.py starts it when needed).
"""
import os, sys, pathlib

HERE = pathlib.Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
for candidate in [os.environ.get("PLAYWRIGHT_PACKAGES"), str(PROJECT.parent / ".venv" / "job-agent-packages")]:
    if candidate and pathlib.Path(candidate).exists() and candidate not in sys.path:
        sys.path.insert(0, candidate)
sys.path.insert(0, str(HERE))

BASE = os.environ.get("PREVIEW_URL", "http://127.0.0.1:8766")
OUT = HERE / "output"
OUT.mkdir(exist_ok=True)

# A short sample CV and posting used by most tests. Made-up person and company.
CV = """Jane Doe
jane@example.com
SUMMARY
Data engineer building batch and streaming pipelines.
EXPERIENCE
Data Engineer Jan 2022 – Present
Acme, Berlin
• Built Kafka and Spark Structured Streaming pipelines into Delta Lake for 2M events per day
• Responsible for dashboards in Power BI
• Modelled data in dbt with tests and documentation
• Migrated jobs to Azure Data Factory, cutting runtime by 30%
• Containerised batch jobs with Docker for repeatable deployments
EDUCATION
M.Sc. Computer Science, TU Berlin 2019 – 2021
SKILLS
Python, SQL, Kafka, Delta Lake, dbt, Power BI, Azure Data Factory, Docker"""

JOB = """Senior Data Engineer (m/f/d)
We are looking for a Data Engineer to build pipelines with Python, SQL, Kafka and Delta Lake.
You will model data in dbt, run orchestration in Airflow, and work with Azure Data Factory and Docker.
Experience with Kubernetes and Terraform is a plus. Delta Lake and Kafka experience required."""

# A LinkedIn-style posting: no title line, the title is in the first sentence.
LINKEDIN_JOB = """About the job
We are hiring a Graduate Recruitment Analyst, known to us as a Graduate Talent Scientist, to help our business make the best decisions when selecting talent. This is an entry level role in our People team.

Location: EMEA (fully remote)

About Our Team
We have created an objective, scientifically rigorous and efficient process to select exceptional new colleagues. You will apply your analysis skills, SQL and Python to our hiring data and present insights to stakeholders."""


def jobs_in_country(url, jobs):
    """Fake search results placed in the country the page searched (the server only returns jobs in that country)."""
    from urllib.parse import urlparse, parse_qs
    country = parse_qs(urlparse(url).query).get("country", ["germany"])[0]
    place = {"germany": "Berlin, Germany", "us": "New York, NY, United States", "india": "Bengaluru, Karnataka, India"}.get(country, "Berlin, Germany")
    return [{**job, "location": place} for job in jobs]
