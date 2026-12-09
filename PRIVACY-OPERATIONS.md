# Privacy operations for a Berlin-based service

## Production account and payment retention

The customer database holds the active workspace. A separately managed EU database, `one-platform-statutory-archive`, holds paid order evidence, original Stripe invoice PDFs, their SHA-256 digests, payment adjustments and contract withdrawal correspondence. No customer-facing route reads the archive. Restrict its Cloudflare administration and exports to staff responsible for billing and privacy. Do not copy entire Stripe events, card data, résumés or support conversations into it.

Prepaid access expires without auto-renewal. After 30 days, a scheduled review reconciles abandoned orders before purging them. Paid order details also leave the workspace after the access period and a 30-day support window. Refunds and disputes are recorded independently of account deletion. An open dispute or pending payment may need operator reconciliation. Check `invoice_archive_retry`, `unmatched_payment_dispute`, `checkout_cleanup_retry` and `erasure_billing_retry` alerts in the monitored support mailbox. Confirm invoices, tax values and adjustments against Stripe. The seller must retain original credit notes and other separately issued tax documents if applicable.

Invoices and ordinary booking evidence have an eight-year default from the end of the relevant calendar year. Contract withdrawal correspondence normally has six years. Set a documented hold or extend the retention deadline for an applicable longer tax period, audit or proceeding, then release it when the reason ends. In particular, review VAT special-scheme rules before using OSS. Review `withdrawal_evidence.needs_review` for declarations whose delivery failed. Archive accounting exports separately with restricted access and test readability against the stored digests.

Unconfirmed, never-used email registrations qualify for daily cleanup seven days after both creation and the latest confirmation request. The Supabase job is defined in `scripts/supabase-unverified-retention.sql`. Customer accounts without a sign-in for 24 months receive a 30-day notice before erasure. A subsequent sign-in cancels the notice. Active prepaid access is excluded. Failed notice submissions are retried.

Before any database restore, close public traffic and pause scheduled jobs. Restore the workspace independently of the current financial archive. Apply the current schema, set `WRANGLER_CLI` to the Wrangler entry point, and run `node scripts/check-restored-accounts.mjs`, then with `--apply`. Complete pending erasures and repeat the check until it reports zero. The archive retains pseudonymous markers for 45 days. For older offline backups, require a separate, reconciled erasure journal before restoration. An auth-only restoration also requires matching restored Supabase UUIDs against the independent markers before enabling auth. Never roll the erasure journal back along with customer data.

For external processors, maintain actual agreements, subprocessor lists, log and backup windows, access controls and transfer arrangements in the restricted operations register. Account deletion cannot withdraw delivered mail or user downloads. Route provider erasure or restriction requests to the responsible service, record its response, and apply erasures again after restoration. Review ordinary closed support mail at 90 days after case closure. Keep open rights requests, applicable commercial correspondence and documented holds under their own schedules.

### Closing a support case

When an ordinary support case is resolved, apply `One Platform Support - Closed` to the whole Gmail conversation. Use `One Platform Support - Preserve` for holds and exceptions. Keep billing, withdrawals, privacy requests and legal correspondence out of ordinary support cleanup.

The daily **One Platform closed support retention** task in Codex Scheduled on the connected device checks only the approved mailbox. It records the first observed closure date on each message. After at least 90 full days it checks the complete conversation again and moves eligible messages to recoverable Gmail Trash. An unlabeled reply reopens the case. If the device or Gmail connection is offline, the next successful run resumes review. Check missed runs in Scheduled. Emptying Trash is outside the task.

## International release

The account country sets job search and prices. It is not proof of residence, an applicable privacy law or a tax jurisdiction. The Berlin establishment’s GDPR controls apply across the service. Customers in every account market can use the same export, correction, erasure, consent withdrawal and privacy contact routes. The English and German notices include regional complaint contacts. Search results and regulator links are separate from approval to sell in a region.

Before opening paid acquisition in a new jurisdiction, record who reviewed the release, when, the countries covered, the applicable notices and languages, and any remaining conditions. Keep this evidence with the processing inventory. No country-specific legal clearance is recorded by the software.

| Area | Evidence to record before a public launch |
| --- | --- |
| International data transfers | Identify actual subprocessors, processing locations, retention and deletion at each provider. Verify executed agreements, the transfer mechanism and any required supplementary measures for the deployed configuration. |
| Requests and incidents | Confirm support receives privacy requests. Record the date, jurisdiction, applicable deadline, identity check, outcome, and appeal or complaint route. Apply local incident reporting deadlines alongside the GDPR response procedure. |
| Local requirements | Check applicability, including state or provincial requirements, sensitive data, age limits, local representatives, required translations, notice and consent rules, and any localization requirements. Review India against the commencement dates of its DPDP Act provisions. |
| Billing | Confirm where the seller may supply the service, Stripe restrictions, tax registrations, customer location evidence, invoicing and statutory accounting retention. Test payment and refund routing separately from legal eligibility. |

Primary sources include [the GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/), [European supervisory authorities](https://www.edpb.europa.eu/about-edpb/our-members_en), [India’s commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) and [Stripe’s restrictions](https://stripe.com/legal/restricted-businesses).

The controller is Vinay Chayapathi. The public German and English notices are served at /privacy and /privacy?lang=en. Test changes with synthetic accounts. Keep identity documents, keys, incident details and individual rights requests outside Git.

## Requests and recipients

Monitor the published privacy mailbox. Record receipt date, right invoked, systems and recipients affected, owner, due date, decision and date answered in a restricted register. Verify identity proportionately using the existing authenticated account or confirmed contact. Avoid requesting a passport as a default. Respond within one calendar month. Where complexity or volume justifies an extension, explain it within that first month. Give reasons and complaint rights when refusing.

Self-service covers profile corrections, JSON download and deletion of application records. Include operator-held support correspondence and applicable provider data for a full access request. For restriction, stop relevant use and disclosure while assessing the request, including exports to AI vendors. Handle objections according to the stated legal basis. Notify recipients of correction, erasure or restriction when Article 19 requires it. Record any statutory retention exception and limit access to the retained records. Provide machine-readable portability where Article 20 applies. Check remaining devices, client downloads, logs, providers and backups as applicable.

## Production prerequisites

- Identify each enabled processor and any independent controller, including payment providers. Record purpose, data categories, legal basis, recipients, subprocessors, retention, access and regions in the processing register. Review Article 28 agreements, transfer mechanisms and supplementary measures against the actual accounts. Publish verified transfer and retention details in both notices.
- Provide the hosted Supabase admin credential via a Worker secret named SUPABASE_ADMIN_KEY. Keep SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY configured for the same project. Test deletion and subsequent registration with a disposable hosted identity. No administrator credential belongs in browser code.
- Confirm the controller's postal address and privacy mailbox. Assess DPO requirements under Article 37 and section 38 BDSG, and the need for a DPIA under Article 35, especially before profiling at scale or introducing employer decisions. Keep the assessment and any resulting appointments.
- Verify the actual production archive, provider backup and log settings, invoice retrieval, authority-specific retention and any legal holds. Rehearse restoration with the independent deletion journal before restoring customer access.
- Review each browser cookie, local storage key and third-party script when adding features. Under section 25 TDDDG, require prior consent unless an exception applies. Document why each exempt use is strictly necessary for the requested service. Make optional storage rejectable and withdrawal as easy as acceptance before enabling analytics, advertising or optional cross-session tracking.
- Record explicit consent and its version for any special-category use. Review historical voluntary answers and remove data lacking a lawful basis. Keep marketing consent separate from service messages.
- Deploy the configured daily cleanup for expired sessions and registration tokens. Verify execution on Cloudflare. Test migrations, export, erasure and backup restoration in staging before launch.
- For a suspected breach, contain it, assess the risk, document facts and times, and notify the competent authority without undue delay and where feasible within 72 hours after awareness if Article 33 applies. Notify affected people without undue delay where Article 34 applies.

Sources: [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj), [European Commission on handling requests](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/dealing-requests-individuals_en), [TDDDG section 25](https://www.gesetze-im-internet.de/tdddg/__25.html), [BDSG section 38](https://www.gesetze-im-internet.de/bdsg_2018/__38.html), [Berlin authority](https://www.datenschutz-berlin.de/).

## Accountability evidence before launch in Germany

| Obligation | Evidence in this project | Operator evidence or decision still required |
| --- | --- | --- |
| Principles, lawful basis and accountability (GDPR Arts. 5, 6, 24, 25) | Purpose descriptions, account-scoped export, limited event data and expiry jobs | Maintain a versioned processing register by purpose, document necessity and legitimate-interest balancing, test deletion after backup restore. |
| Consent and sensitive data (Arts. 7, 9) | Explicit voluntary-profile choice, grant/withdraw times, withdrawal notifications | Approve the consent wording and version history, review legacy answers and special-category data users add in free text. |
| Transparency and individual rights (Arts. 12–22) | Public DE/EN notices, JSON export, corrections, erasure and verified-address summary | Monitor the privacy contact, verify identity proportionately, record decisions and deadlines for restriction, objection, indirect collection and portability. Restriction, recipient notifications and complaints require human handling. |
| Roles, vendors and transfers (Arts. 26–30, 44–49) | Named service categories and configured integrations | Verify contracts and roles, processor agreements, subprocessor list, processing regions and current transfer basis; assess onward transfers. Maintain a record of processing activities. |
| Security, incidents and accountability (Arts. 30, 32–34) | Scoped audit events, session controls, minimised email data, retry tests and risk procedures above | Review provider/admin access logs, set restricted operator access and incident alerts, exercise the breach process and recovery tests. Application events alone do not prove who accessed a cloud backup or provider console. |
| DPIA, consultation and DPO (Arts. 35–39 and BDSG section 38) | Documented assessment items | Record applicability decisions, appoint a DPO or consult the authority when applicable, repeat the assessment on high-risk feature changes. |
| Terminal storage and communications (TDDDG section 25, marketing rules including UWG section 7) | First-party service notices and transactional privacy emails | Inventory actual storage and third-party requests in production. Verify each necessary-storage exception; gate optional use by consent. Review marketing independently before enabling it. |
| Billing, retention and deletion | Sandbox billing and account deletion tested | Determine statutory record classes and periods before live billing; preserve legally required records separately with a documented exception and restricted access. |

### Operating the privacy event and email system

The 0016 migration starts prospective auditing. Profile exports include account activity and email submission statuses. Record the responsible operator and review date separately when assessing this evidence. The “accepted” status records that Resend accepted the message. Use Resend delivery events for delivery evidence. The Worker sends through the verified company domain using `RESEND_API_KEY`. Start the local preview with `--cv --mail-sink` to capture transactions locally even when a sending key is configured. Use a disposable verified address to exercise receipt, bounce and suppression handling before launch.

Run migrations before deploying the Worker, enable the 15-minute trigger, and monitor queued mail nearing 24 hours and expired jobs. Retries reuse one provider idempotency key. A failed or unconfigured delivery expires after one day; do not silently infer that the user received a legal notice. Investigate delivery failures and use an appropriate verified channel for time-sensitive requests. The operator should document the necessity of the selected 90-day activity and seven-day notification-status retention periods. These are product defaults, not statutory periods. Erasure removes account-linked history; an unlinked delivery job temporarily retains the address for the deletion confirmation. Provider-side email and access logs have separate controls.
