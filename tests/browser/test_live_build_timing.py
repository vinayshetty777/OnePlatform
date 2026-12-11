"""Opt-in live editor checks for accepted edits, overlap and rebuild caching."""
import json
import math
import os
import re
import sqlite3
from contextlib import closing
from ats_fixture import GERMAN_ANALYST, worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

if os.getenv("TEST_LIVE_BUILD_TIMING") != "1":
    print("Set TEST_LIVE_BUILD_TIMING=1 to run six live résumé builds.")
    raise SystemExit(0)

EN = (
    "Reporting analyst working with SQL and Tableau to support monthly finance reporting.",
    "Built weekly SQL reports for the finance team on a recurring basis.",
    "Used Tableau to make dashboards for the internal finance team and its monthly meetings.",
    "Performed reconciliation of payment records against the monthly ledger in Excel.",
    "Documented the process used to review reporting discrepancies with finance colleagues.",
    "Tested data quality in SQL before sharing the weekly reports with stakeholders.",
    "Reviewed incomplete invoice records with finance colleagues before closing the ledger.",
    "Wrote Excel instructions to help new analysts complete the reconciliation checks.",
    "Compared monthly invoice extracts in SQL before sending the results to the team.",
    "Maintained Tableau dashboards so colleagues could track open payment discrepancies.",
    "Kept a written record of payment adjustments for the finance team during closing.",
)
FR = (
    "Analyste de données spécialisé dans les rapports financiers réalisés en SQL et Tableau.",
    "Création de rapports en SQL chaque semaine pour les équipes financières.",
    "Utilisation de Tableau pour la réalisation de tableaux de bord pour les réunions de l’équipe financière.",
    "Rapprochement des paiements avec le grand livre mensuel à l’aide du logiciel Excel.",
    "Rédaction de la procédure utilisée pour examiner les écarts avec les collègues de la finance.",
    "Vérification de la qualité des données en SQL avant la diffusion des rapports hebdomadaires.",
    "Examen des factures incomplètes avec les collègues de la finance avant la clôture des comptes.",
    "Rédaction de consignes dans Excel pour les nouveaux analystes chargés des rapprochements.",
    "Comparaison mensuelle des fichiers de factures en SQL avant la transmission des résultats à l’équipe.",
    "Mise à jour des tableaux de bord Tableau pour le suivi des écarts de paiement ouverts.",
    "Tenue du registre des corrections de paiements pour l’équipe financière pendant la clôture.",
)
NL = (
    "Data-analist met ervaring in het opstellen van financiële rapporten met SQL en Tableau.",
    "Wekelijkse rapporten opgesteld met SQL voor de collega’s van het financiële team.",
    "Tableau gebruikt om dashboards te maken voor de maandelijkse vergaderingen van het financiële team.",
    "Betalingsgegevens in Excel gecontroleerd aan de hand van de gegevens in het maandelijkse grootboek.",
    "Het proces voor het onderzoeken van afwijkingen samen met de collega’s van financiën gedocumenteerd.",
    "De kwaliteit van gegevens in SQL gecontroleerd voordat de wekelijkse rapporten werden gedeeld.",
    "Onvolledige facturen samen met de collega’s van financiën vóór de afsluiting gecontroleerd.",
    "Excel-instructies geschreven om nieuwe analisten bij de reconciliatie te ondersteunen.",
    "De maandelijkse factuurbestanden in SQL vergeleken en de resultaten daarna gedeeld met het team.",
    "Dashboards in Tableau bijgewerkt zodat collega’s afwijkingen in betalingen konden opvolgen.",
    "Tijdens de afsluiting een overzicht van betalingscorrecties bijgehouden voor het financiële team.",
)
FIXTURES = [
    ("us", "Data Analyst", "Summary", "Experience", "Jun 2021 – Dec 2024", EN),
    ("gb", "Data Analyst", "Personal Statement", "Work Experience", "Jun 2021 – Dec 2024", EN),
    ("au", "Data Analyst", "Summary", "Experience", "Jun 2021 – Dec 2024", EN),
    ("germany", "Datenanalyst", "Kurzprofil", "Berufserfahrung", "Juni 2021 – Dez. 2024", GERMAN_ANALYST),
    ("fr", "Analyste de données", "Profil", "Expérience professionnelle", "juin 2021 – déc. 2024", FR),
    ("nl", "Data-analist", "Profiel", "Werkervaring", "juni 2021 – dec. 2024", NL),
]
JOB_TERMS = {
    "us": "The finance team needs weekly reporting, payment reconciliation, data validation, and procedure documentation. Work with SQL reports and Tableau dashboards for monthly finance meetings.",
    "gb": "The finance team needs weekly reporting, payment reconciliation, data validation, and procedure documentation. Work with SQL reports and Tableau dashboards for monthly finance meetings.",
    "au": "The finance team needs weekly reporting, payment reconciliation, data validation, and procedure documentation. Work with SQL reports and Tableau dashboards for monthly finance meetings.",
    "germany": "Das Finanzteam sucht Erfahrung mit Finanzberichterstattung, Zahlungsabstimmung, Datenvalidierung und Prozessdokumentation. Erwartet werden SQL-Berichte und Tableau-Dashboards für die monatliche Finanzbesprechung.",
    "fr": "L’équipe finance recherche une expérience en rapports financiers, en rapprochement des paiements, en validation des données et en documentation des procédures. Le poste demande des rapports SQL et des tableaux de bord Tableau pour les réunions mensuelles.",
    "nl": "Het financiële team zoekt ervaring met financiële rapportage, betalingsafstemming, gegevensvalidatie en procesdocumentatie. Voor de maandelijkse overleggen maakt het team gebruik van SQL-rapporten en Tableau-dashboards.",
}
SUMMARY_VOICE = {
    "us": ("Reporting analyst working with SQL and Tableau, and I like to optimize spend.", r"\b(?:i|my|me)\b",r"interest|enjoy|affinity|keen|passion|preference"),
    "germany": ("Ich arbeite gerne mit SQL und Tableau an Finanzberichten.", r"\b(?:ich|mein|arbeite)\b",r"gern|freude|interesse|begeisterung"),
    "fr": ("Je suis responsable des tableaux de bord et j'aime travailler avec les équipes métier.", r"\b(?:je|mon|ma)\b|\bj['’]",r"appréci|goût|intérêt|passion|préférence|plaisir|attrait"),
    "nl": ("Ik stel financiële rapporten op met SQL en mijn specialiteit is gegevenscontrole.", r"\b(?:ik|mijn)\b",r"specialiteit|specialisatie|gespecialiseerd|specialisme"),
}
SUMMARY_VOICE["gb"] = SUMMARY_VOICE["au"] = SUMMARY_VOICE["us"]
check_section_acceptance = os.getenv("TEST_LIVE_SECTION_ACCEPTANCE") == "1"
check_voice = os.getenv("TEST_LIVE_SUMMARY_STYLE") == "1" or check_section_acceptance


def word_set(text):
    return set(re.findall(r"[^\W_]+", text.casefold()))


def new_fixture(browser, base, db, fixture, run=1):
    country, role, summary, work, dates, lines = fixture
    context = browser.new_context()
    user = f"timing-{country}-{run}"
    sign_in(context, base, db, user, country)
    subscribe(db, user)
    page = context.new_page()
    calls = []

    def observe(request):
        if request.url.endswith("/api/draft") and request.method == "POST":
            body = request.post_data_json
            calls.append(body if body.get("kind") == "build_timing" else {"kind": body.get("kind"),
                         "units":len(body.get("units",[]))})

    page.on("request", observe)
    def draft_result(response):
        if not response.url.endswith("/api/draft"):
            return
        kind=response.request.post_data_json.get("kind")
        if kind=="section" and response.ok:
            data=response.json()
            units=response.request.post_data_json["units"]
            benefits={row["id"]:row for row in data.get("benefits",[])}
            edits=[{"source":units[row["id"]]["source"],"text":row["text"],"section":response.request.post_data_json["type"],
                    "local":row["id"] in data.get("localIds",[]),**benefits.get(row["id"],{})}
                   for row in data.get("edits",[])]
            calls.append({"kind":"section_result","reason":data.get("reason"),
                          "edits":len(edits),"edit_pairs":edits,
                          "rejected":[row["reason"] for row in data.get("rejected",[])]})
    page.on("response",draft_result)
    page.goto(base + "/enhance-cv")
    summary_text = SUMMARY_VOICE[country][0] if check_voice else lines[0]
    bullets = lines[1:]
    if check_voice and country == "germany":
        bullets = ("Erstellung wöchentlicher Berichte für das Finanzteam mit Unterstützung von SQL.", *bullets[1:])
    cv = "\n".join(("Alex Morgan", "alex@example.com", role, summary, summary_text, work,
                    role + " | " + dates, "Northbridge Finance", *("• " + line for line in bullets)))
    job = "\n".join((role, "Company: Oxbridge", *lines[1:]))
    if os.getenv("TEST_LIVE_EDIT_RELEVANCE")=="1" or check_section_acceptance:
        job="\n".join((role,"Company: Oxbridge",JOB_TERMS[country]))
    page.locator("#cv-text").fill(cv)
    page.locator("#build-job").fill(job)
    page.locator("#build").click()
    return country, context, page, calls


def result(country, page, calls, db, *, repeat=False, run=1):
    status = page.locator("#build-status")
    expect(status).to_contain_text(re.compile("Saved as project|Updated project"), timeout=90000)
    assert not any(call["kind"]=="cover_letter" for call in calls), "Résumé builds must not start a cover letter."
    page.locator("#build").wait_for()
    events = {entry["phase"]: entry for entry in calls if entry["kind"] == "build_timing"}
    status_text=status.inner_text()
    import_result=next((message for message in ("Source sections mapped.", "Local section detection was used.")
                        if message in status_text), "Reused import" if repeat else "Missing import status")
    details = {"country": country, "run":run, "repeat": repeat, "ms": {phase: row["elapsedMs"] for phase, row in events.items()},
               "tailoring_ms": events["tailoring"]["stageMs"], "failed_sections": events["tailoring"]["failed"],
               "accepted": int(re.search(r"applied (\d+) evidence-checked", status.inner_text())[1]),
               "imports": sum(c["kind"] == "resume_import" for c in calls),
               "import_result":import_result,
               "section_warnings":[call["reason"] for call in calls if call["kind"]=="section_result" and call["reason"]],
               "rejections":[reason for call in calls if call["kind"]=="section_result" for reason in call["rejected"]],
               "units_per_section_request":[call["units"] for call in calls if call["kind"]=="section"],
               "edits_per_section_response":[call["edits"] for call in calls if call["kind"]=="section_result"],
               "unavailable": "AI was unavailable" in status.inner_text()}
    if os.getenv("AI_TEST_MODEL_METRICS") == "1":
        build_id=events["build"]["buildId"]
        with closing(sqlite3.connect(db)) as conn:
            attempts=conn.execute("SELECT tier,model,failed,cost_usd,fallback FROM ai_model_attempts WHERE build_id=?",(build_id,)).fetchall()
        details["model_calls"]={tier:sum(attempt[0]==tier for attempt in attempts) for tier in ("FAST","STANDARD","PREMIUM")}
        details["cost_usd"]=round(sum(attempt[3] or 0 for attempt in attempts),7)
        details["fallbacks"]=sum(attempt[4] and not attempt[2] for attempt in attempts)
        assert attempts and all(row[2] or row[3] is not None for row in attempts), attempts
    if os.getenv("TEST_LIVE_EDIT_RELEVANCE")=="1" or check_section_acceptance:
        pairs=[row for call in calls if call["kind"]=="section_result" for row in call["edit_pairs"]]
        details["edit_quality"]={kind:sum(row.get("kind")==kind for row in pairs)
                                 for kind in ("posting_term","clearer_outcome","grammar")}
        details["cosmetic_reorders"]=sum(word_set(row["source"])==word_set(row["text"]) and row.get("kind")!="grammar" for row in pairs)
        details["reviewed_pairs"]=len(pairs)
        details["outside_summary"]=sum(row["section"]!="summary" for row in pairs)
        if os.getenv("TEST_LIVE_SHOW_EDITS")=="1":
            details["edit_pairs"]=pairs
    if check_voice:
        summary_text,styles,tenses = page.locator("#project-name").evaluate("""async input=>{
          const {germanExperienceStyle,experienceTense}=await import('/cv-assets/section-agent.js');
          const {document:doc}=await (await fetch('/api/resume-projects?name='+encodeURIComponent(input.value))).json();
          const roles=doc.sections.filter(section=>section.type==='experience').flatMap(section=>section.items);
          const bullets=roles.map(item=>item.bullets.split(/\\r?\\n/).filter(Boolean));
          return [doc.summary,bullets.flat().map(germanExperienceStyle),
            bullets.map(lines=>lines.map(line=>experienceTense(line,doc.language || doc.sourceLanguage)).filter(Boolean))];
        }""")
        details["summary"] = summary_text
        details["role_tenses"] = tenses
        details["first_person_remaining"] = bool(re.search(SUMMARY_VOICE[country][1], summary_text, re.I))
        if check_section_acceptance:
            # Each supplied fixture has one first-person summary unit. Count persisted changes,
            # including fallback edits applied locally after a server timeout.
            details["outside_summary"] = details["accepted"] - int(bool(summary_text) and not details["first_person_remaining"])

        if country == "germany":
            details["experience_styles"] = styles
    print(json.dumps(details), flush=True)
    return details


chosen = os.getenv("TEST_LIVE_BUILD_COUNTRY")
fixtures = [fixture for fixture in FIXTURES if (not chosen or fixture[0] == chosen) and
            (not check_voice or check_section_acceptance or fixture[0] not in {"au","gb"})]
assert fixtures
with worker(live_openai=True) as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        rows = []
        repeat = None
        runs=int(os.getenv("TEST_LIVE_RUNS_PER_MARKET","3" if check_section_acceptance else "1"))
        for run in range(1,runs+1):
            for start in range(0, len(fixtures), 2):
                batch = [new_fixture(browser, base, db, fixture, run) for fixture in fixtures[start:start + 2]]
                for country, context, page, calls in batch:
                    first = result(country, page, calls, db,run=run)
                    rows.append(first)
                    if country == "us" and not check_voice:
                        calls.clear()
                        page.locator("#build").click()
                        repeat = result(country, page, calls, db, repeat=True,run=run)
                    context.close()
        timings = sorted(row["tailoring_ms"] for row in rows)
        p95 = timings[math.ceil(0.95 * len(timings)) - 1]
        checks = []
        print(f"Tailoring p95 on {len(rows)} cold builds: {p95} ms.", flush=True)
        if os.getenv("AI_TEST_MODEL_METRICS") == "1":
            totals={tier:sum(row["model_calls"][tier] for row in rows) for tier in ("FAST","STANDARD","PREMIUM")}
            print(json.dumps({"calls":totals,"cost_usd":sum(row["cost_usd"] for row in rows),
                             "build_p95_ms":max(row["ms"]["build"] for row in rows),
                             "builds_with_fallback":sum(row["fallbacks"]>0 for row in rows)}),flush=True)
        failures = [] if check_voice else [row for row in rows if row["failed_sections"] or row["unavailable"] or
                    (os.getenv("TEST_LIVE_EDIT_RELEVANCE")!="1" and row["country"] in {"us", "fr", "nl"} and row["accepted"] < 3)]
        if repeat and (repeat["imports"] or repeat["ms"]["build"] >= 45000):
            failures.append(repeat)
        if os.getenv("TEST_LIVE_ROUTER_ACCEPTANCE") == "1":
            minimum={"us":6,"gb":5,"au":4,"germany":9,"fr":6,"nl":5}
            failures.extend(row for row in rows if row["accepted"]<minimum[row["country"]] or
                            row["import_result"]!="Source sections mapped.")
            if os.getenv("TEST_LIVE_PREMIUM_429")=="1":
                if not all(row["fallbacks"]>0 for row in rows):
                    checks.append("Some simulated 429 builds did not exercise a fallback.")
            elif os.getenv("AI_TEST_ALL_PREMIUM")!="1":
                if totals["FAST"]+totals["STANDARD"] < .6*sum(totals.values()):
                    checks.append(f"FAST and STANDARD accounted for fewer than 60% of attempts: {totals}.")
            if max(row["ms"]["build"] for row in rows)>=25000:
                checks.append("CV build p95 reached 25 seconds.")
        if os.getenv("TEST_LIVE_EDIT_RELEVANCE")=="1":
            audited=sum(row["reviewed_pairs"] for row in rows)
            useful=sum(row["edit_quality"]["posting_term"]+row["edit_quality"]["clearer_outcome"] for row in rows)
            reorderings=sum(row["cosmetic_reorders"] for row in rows)
            print(json.dumps({"audited":audited,"supported_term_or_clearer_outcome":useful,"cosmetic_reorders":reorderings}),flush=True)
            if not audited or useful*2<audited or reorderings:
                checks.append("The section edit quality threshold was missed.")
        if check_voice:
            for row in rows:
                assert row["summary"].strip() and not row["first_person_remaining"], row
                assert re.search(SUMMARY_VOICE[row["country"]][2],row["summary"],re.I), row
                if row["country"] == "germany":
                    assert len(row["experience_styles"]) == len(GERMAN_ANALYST)-1 and set(row["experience_styles"]) == {"participle"}, row
        if check_section_acceptance:
            shortfalls = [(row["country"],row["run"],row["accepted"],row["outside_summary"]) for row in rows
                          if row["accepted"]<4 or row["outside_summary"]<3 or row["cosmetic_reorders"] or
                          any("imperative" in role or len(set(role))>1 for role in row["role_tenses"])]
            complete_timings=sorted(row["ms"]["build"] for row in rows)
            complete=complete_timings[math.ceil(0.95*len(rows))-1]
            markets={country:{"minimum":min(row["accepted"] for row in rows if row["country"]==country),
                "minimum_outside_summary":min(row["outside_summary"] for row in rows if row["country"]==country)}
                for country,*_ in fixtures}
            assert all(not re.search(r"enjoyment of|a preference for",row["summary"],re.I) for row in rows), rows
            print(json.dumps({"markets":markets,"shortfalls":shortfalls,"runs":len(rows),"build_p95_ms":complete}),flush=True)
            assert not shortfalls and complete<25000,(shortfalls,complete)
        elif not check_voice:
            assert not failures and not checks and p95 < 25000, (failures, checks, p95)
