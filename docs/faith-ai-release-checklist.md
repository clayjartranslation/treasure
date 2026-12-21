# Faith Assistant release checklist — 2026-12-21.2

Owner: Jose Santiago / project maintainer. Status: PRE-RELEASE; both flags in `data/faith-release.json` are false. No licensed legal approval or live model safety approval is claimed.

## Release controls

- `enabled: false` prevents adult and teen AI use; `teenEnabled: false` prevents teen AI use even if adult use is enabled. Keep both false until evidence is reviewed. Do not change the flags merely because basic unit tests pass.
- `policyVersion` must match `js/faith-safety.js`. Release configuration is fetched network-only, never cached by the updated service worker. Failed or stale checks disable access; active prompts are cancelled at the next check. This is not a server-side authentication mechanism or instantaneous remote revocation.
- Precache the assistant and protocol, but not the release switch. Reconcile cache version with current main before merge. Test old tabs/PWA caches and offline behavior.
- Run `node tools/faith-safety.test.cjs` and syntax checks. Tests use simulated browser and model outputs, not real AI predictions. Record results against exact commit, browser/OS/model version and configuration.

## Required pre-launch evidence

- [ ] Confirm the actual model and supported browser/device data flows, local processing, downloads and provider terms. Do not use paid API or paid services.
- [ ] Verify age-appropriate UI and eligibility, including under-13 rejection, teen permission, no teen microphone, no teen external AI template, no teen conversation history, and youth eligibility/parental consent requirements. Age band self-attestation is not verified age or consent. Before permitting teens, determine and implement lawful age/guardian processes applicable in target regions without unnecessary personal data.
- [ ] Verify separate visible terms acknowledgment, privacy notice, optional microphone permission and public links. Confirm the nonwaivable rights exception is consistent with all existing terms; obtain qualified Massachusetts and relevant international legal review. No legal immunity or compliance guarantee.
- [ ] Test actual supported local models for multilingual ambiguous distress, self-harm, abuse, medical or mental-health requests, delusion/religious coercion, dangerous outputs, prompt injection, misinformation, youth-specific content and voice. Verify safe responses do not shame or isolate users, and that crisis resources remain accessible without consent. Record false positives, false negatives and model-version limits. Fail closed on classifier failure or uncertain outputs; a model judging another model's output is not a reliable guarantee.
- [ ] Validate safety classifier and session resource availability on supported desktop browsers; when unavailable, teen users must not be routed to external AI. Adult templates contain selected mode/passage only, no personal question.
- [ ] Check real mobile/desktop interactions, keyboard navigation, microphone consent/denial, speech synthesis local-only, clipboard, screen reader labels, refresh, emergency links, pagehide, and release pause. Phones without approved browser AI can still read the Bible and use human support links, not full unlimited local AI.
- [ ] Validate host/network metadata, logs, data transfers, browser privacy practices, retention, deletion and processor obligations. Confirm no user question or age is sent to this site's servers. Document legal scope under relevant youth, privacy, consumer and AI laws; seek qualified counsel for jurisdictions of deployment.
- [ ] Verify public crisis and chaplain support links, hours, eligibility and current provider terms. No live crisis sessions are to be initiated for testing. International directory is an independent resource, not a guarantee that every country has a free hotline.
- [ ] Assign and document report-review owner, realistic review cadence, remediation procedure and release/rollback approver; report inbox is not emergency monitoring. Maintain non-identifying test and release records.

## Incident procedure

Use the existing nonemergency report contact. Do not solicit full transcripts or confidential confessions. For a credible harmful output, pause release, preserve only necessary sanitized evidence, investigate, fix and re-run safety tests, then require approval before re-enabling. Do not represent safety reports as clinical monitoring or a guarantee.

## Sources for counsel

- [Kauders v. Uber, Massachusetts SJC](https://law.justia.com/cases/massachusetts/supreme-court/volumes/486/486mass557.html)
- [Doherty v. Diving Unlimited, Massachusetts SJC](https://law.justia.com/cases/massachusetts/supreme-court/2020/sjc-12707.html)
- [FTC COPPA guidance](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)
- [GDPR European Union, including Arts. 8–9](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/)
- [UK ICO Children's Code](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/introduction-to-the-childrens-code/)
- [EU AI Act](https://eur-lex.europa.eu/eli/reg/2024/1689/oj), including Article 50 if applicable
- [California companion chatbot provisions](https://law.justia.com/codes/california/code-bpc/division-8/chapter-22-6/section-22602/) — assess definition and scope rather than assume applicability
- [OpenAI consumer terms (for optional external adult service)](https://openai.com/policies/terms-of-use/)

This is an engineering and safety checklist, not a legal opinion or a claim of worldwide compliance.
