# Monetary Metals Documenso v2 cutover

**Staging is running v2.23.1 on ECS revision 22 with AI off.** It was deployed directly while the branch awaits review. See the [latest validation](#field-rules-and-contents-on-staging) and [original v1 upgrade](#staging-rehearsal-on-18-december-2026). Do not redeploy the old staging branch against the migrated database. Production has not been changed.

The rehearsal started at `868423b9f` (v1.12.7 plus MM changes). The target was [v2.23.1](https://github.com/documenso/documenso/releases/tag/v2.23.1), commit `24f584173`. Keep the upstream migrations intact. The first two new migrations move template metadata and rebuild documents and templates as envelopes. They drop the old tables. **Plan a write freeze and a database restore path before merging.**

## Field rules and Contents on staging

### Revision 21 checks on 18 December 2026

- Deployed signed application commit `0bfdcf74f` directly to staging with digest `sha256:31c8a1ed6d5e3afe825507b44bca160506cd320a6267412e78b293a66afe4040`. The ECS task configuration matched revision 20 apart from the image and AWS revision metadata. The temporary build stack and source archive were removed.
- Verified encrypted RDS snapshot `documenso-staging-before-canvas-20261218` at 100% with snapshot time 23:14:14 UTC. This is a v2 recovery point. The isolated task verified the certificate, SES and S3 settings, disabled AI, 174 completed migrations and zero unresolved failures. No migrations were pending.
- Requested deployment at 23:23:52 UTC. Public health returned HTTP 503 on probes started at 23:25:07, 23:25:10 and 23:25:13 UTC. The previous and next successful samples started at 23:25:04 and 23:25:16. The precise duration is unknown. Both ECS polling checks bracketing the failures were green. For production, allow for a brief interruption and probe the public route every few seconds. Inspect the audit trail before retrying a write.
- Local tests passed for conditional signing from a document and a direct template. One field Shift-selection assertion after paste timed out in the 21-test run and passed on all three isolated reruns.

### Revision 22 checks on 18 December 2026

- On revision 21, the first drag after a Contents shortcut sometimes placed a default-length line before the canvas was ready. Reproduced once in four rapid draws. Signed commit `bdff72aff` activates drawing as soon as the tool is selected. Four local reruns verified the first line and rectangle dimensions.
- Started the rollout of `sha256:6fcef5d87e60fe92a62fdc8d3727a34459abf8b623a00767ba0220b655f6fce0` at 23:38:28 UTC. Only the image changed. The same encrypted snapshot was available. Certificate, SES, S3 and AI checks passed again with all 174 migrations complete. Removed the temporary build resources and source archive.
- Of 76 public health probes, one returned HTTP 503 at 23:39:56 UTC. The probes at 23:39:53 and 23:39:59 succeeded. ECS reached steady state at 23:42:20 UTC with one healthy task and no failures. Health, certificate status and sign-in returned HTTP 200.
- Verified Shift-selection after paste, square drawing, Delete and Undo on revision 21. Reopened the same unsent synthetic draft on revision 22. The visibility rule and both shapes persisted. The five tool keys matched their labels. Eight immediate Shift-line draws produced the expected length. Deleted the trial lines and verified the original shape count after reload.

### Production compatibility

No database migration is required for rule and layout metadata. Older readers may ignore rules, show hidden answers or misplace freeform marks. Keep authoring, signing and PDF processing on matching versions. Before enabling new templates, verify the active revision, preview both branches, sign a disposable document and inspect the sealed PDF. For rollback, pause sends, signing and PDF processing for affected envelopes until a compatible version is serving them. The pre-deployment snapshot predates subsequent edits and is not a routine application rollback.

## What the local rehearsal proved on 18 December 2026

- On disposable PostgreSQL 16.14, applied the 137 v1 migrations and seeded the v1 examples. Applied the 36 new Prisma migrations directly. All 173 finished and a second deploy had no pending work.
- Compared the v1 records to v2. All 10 documents and 4 templates matched by legacy ID, team, title, status and original file reference. All 14 PDF data pairs matched by checksum. All 14 recipient tokens, 2 fields and 2 direct template links retained their associations. The two ID counters started at 10 and 4.
- The v1 seed has prefilled name fields. After checking the migration, changed one field on each of two synthetic pending documents to a signature field. Opened their existing recipient URLs in Chromium, checked the MM disclosure and signed both. Both reached COMPLETED and SIGNED. Poppler pdfsig confirmed a valid signature covering the whole first PDF. The local test issuer is untrusted. Mailpit captured two messages with the MM completion subject on the second run.
- Clean npm install, React Router type generation, TypeScript and focused Biome checks passed. An existing v1 account signed in and displayed its migrated document. An intentionally unreachable local database prevented the container entrypoint from starting the server. All 33 selected Playwright API v1 cases passed, covering access boundaries, templates, recipients, fields, sending, resending and completion email settings.
- The local fixture used a test certificate and local email capture. The staging exercise below also tested S3 and SES. Confirm the production certificate, webhook receivers, data volume and restore procedure separately.

## MM release changes

ECS revision 18 started with 173 migrations. The MM branch adds `20261218120000_add_ses_email_transport`, which extends the PostgreSQL enum with `SES`. Revision 19 applied this migration on staging. A production upgrade from 137 applies 37. Existing transport selections remain unchanged. Finish rolling out the new tasks before creating SES rows. Before reverting to revision 18, clear SES assignments and remove the new SES transports through the newer admin UI so older clients never read an unknown enum value.

Local PostgreSQL accepted the migration on top of 173 and a repeat deploy found no work. All 11 admin email transport browser tests passed on rerun after a timeout selecting Resend. The SES test checks create, validation, edit and the decrypted settings. A loopback HTTP receiver checked the system and admin SESv2 requests using fake credentials. The staging system mailer check is recorded below.

Staging revision 18 and production revision 14 both configured a task role and SES in `us-west-2` with no static SES keys in their task definitions. The MM update removes the system mailer's credential override. It leaves Documenso's separate domain verification feature intact. Keep the default From address and name in the deployment settings. Verify a system email as well as an admin transport test after rollout.

[MM setup instructions](MM_DEV_README.md#mm-email-and-ai-settings) cover both SES and optional AI detection. AI requires an explicit opt-in as well as the project ID and key. Review data handling and test access with a synthetic document before enabling it for business use.

## Template email sender on staging

The default in **Settings → Notifications → Email Sender** was labelled Documenso even when MM supplied the From name and address. The v2 editor also skipped the organisation address query when the page supplied no list. The menu now displays the configured default and offers addresses on active organisation domains. The underlying default selection stays unset, so a later transport assignment changes the default automatically.

For production, check the From name and address on an existing template after a fresh load. Test the intended transport against the SES simulator before assigning it. Creating an admin transport alone leaves the default unchanged. Check for spelling differences between the deployment sender and the transport, including hyphens. Use an organisation with email domains enabled to check the dropdown.

Locally, a Playwright regression test reproduced the old label. After the fix, it checked the system sender, an assigned SES transport and selecting an address on an active domain. Remix typechecking passed. The Playwright workspace retained its 72 existing diagnostics.

### Revision 20 checks on 18 December 2026

- Deployed signed commit `462db2e84` directly with image `sha256:156a46569d45d4964dbc11ef25b7fa5a7b08b5e5531235fd027d816f69d3a673`. The ECS settings matched revision 19 apart from the image and revision metadata. The temporary build stack and S3 source were removed.
- Verified encrypted RDS snapshot `documenso-staging-before-sender-20261218` at 100% with snapshot time 19:08:09 UTC. This recovery point already contains v2 and the SES enum. The isolated preflight task checked the certificate, SES, S3 and disabled AI. It found 174 completed migrations and zero unresolved failures. Startup reported no pending migrations.
- Requested rollout at 19:16:59 UTC. Public health returned Service Unavailable at 19:18:14 and HTTP 503 at 19:18:18. The next probe succeeded at 19:18:22. These samples cannot establish the exact downtime. ECS reached steady state by 19:20:40 with the expected digest, one healthy task and zero failed tasks. Both revisions 19 and 20 had public errors during replacement despite the 100% minimum healthy setting. Allow for interruption and monitor the public endpoint independently of ECS during production cutover.
- The synthetic account lacked the email domains feature. Ended its sessions and removed its local credentials, leaving the account and team in staging. In a separate signed-in browser tab, opened an existing staging template and expanded the menu. Its single selected option was `Monetary Metals <sign.noreply@monetary-dev.com>`. The unassigned SES transport has `sign.no-reply@monetary-dev.com` with a hyphen. Staging had no custom organisation addresses. No template edits, feature changes or routing changes were made. The assigned transport case was exercised locally only.

## Staging redeploy with AI off

On 18 December 2026, MM deployed signed application commit `61d76e3f2` directly to staging as ECS revision 19. The image digest is `sha256:4a32447098c55d5056f961c0911dd30a796f6079ee2fd461e1f17bd1f4ee03cb`. The temporary CodeBuild stack and source object were removed. The GitHub Actions and SST deployment path still needs review.

### Rollout

- Verified encrypted RDS snapshot `documenso-staging-before-ai-opt-in-20261218` was available at 100% with snapshot time 18:33:46 UTC. This snapshot contains the v2 schema at migration 173. Use the earlier pre-v2 recovery point for the original v1 data. The test account and document below were created after this newer snapshot.
- A one-off task checked the signing certificate, SES, S3, AI settings and pending migrations without starting the app. Only `20261218120000_add_ses_email_transport` was pending. The running service applied it successfully. The database now has 174 finished migrations, zero unresolved failures and the SES enum value. Counts before and after were identical at 673 envelopes, 673 items, 1,053 recipients, 7,096 fields and zero admin transports.
- Requested a rolling update at 18:44:36 UTC. The new task started at 18:46:24 UTC. ECS reported completion by 18:48:29 UTC, with one healthy task and no failed tasks. **One public health sample returned Service Unavailable** between healthy samples at 18:47:03 and 18:47:54 UTC. The exact outage duration is unknown. Monitor the public endpoint through task replacement and retry safe reads. Check document and audit state before replaying writes. Allow for a service interruption in production even on a rolling update.

### AI and signing checks

- Revision 18 reported the public flag as false but still displayed recipient and field detection controls. Opening the same synthetic draft with `?ai=true` on revision 19 showed no prompt, sparkle control, field detection button or AI preference. The browser made zero detection requests. Both direct API tests returned 401 for the signed-in test team with AI disabled. The task had `NEXT_PRIVATE_AI_FEATURES_ENABLED=false` and neither Vertex variable.
- Locally, a team with AI already enabled received 400 from both detection endpoints when the deployment switch was absent, even with placeholder credentials. Embeds requesting AI could not override the switch. Both opt-in browser checks passed with placeholder credentials. The combined default-off run passed all 13 AI and email transport tests. The app typecheck passed. A separate check of the full Playwright workspace reported 72 diagnostics identical to the previous commit. The UI tests use the standard Origin header to reach the application checks and handle the active detection modal and inherited preference badge.
- Created synthetic v2 document 1727 before rollout. After rollout, sent to the SES simulator, verified the MM disclosure and signed through the embedded page. The v1 field button selector timed out on v2. Verify the draft is still unsigned, then target the field centre on the signing canvas using the v2 signing fixture. Poppler verified the original text and a valid signature over the whole file. The self-signed issuer is untrusted. Exactly one document completion and three email events were recorded. The seal and mail jobs completed without retries.
- The temporary token returned 401 after revocation. The synthetic team had zero API tokens and the user had zero sessions. Deleted local test credentials. The synthetic account, team and completed document remain as rehearsal records. This test exercised the system SES sender. Test a new admin transport against the simulator before assigning it. No Google inference or real inbox delivery was tested.

## Problems found

| Observation | Action |
| --- | --- |
| Local v1 seed printed success after an organisation error | Regenerate the v1 Prisma client first. Check the log for seed errors and verify row counts. Never seed a shared database. |
| The release requires Node 24 and npm 11.17 or later | The deploy workflow uses Node 24 and npm 11.19.1. Retain SST 3.17.4 and the MM runner's Pulumi cleanup. |
| Nodemailer 10 rejected the old SES transport shape | Use SESv2Client and SendEmailCommand. Local initialization passed. Check the task role, sender identity and region for real delivery. |
| The completion email moved to a background job | Both default subjects now use MM wording. Check custom subjects separately. The embedded completion page and signing dialogs also retain MM copy. |
| The original entrypoint continued after a failed migration and ECS accepted every health check | Startup exits on failure. ECS probes /api/health. Also examine the JSON because a certificate warning can still return HTTP 200. |
| Direct Playwright invocation failed to load import.meta, and resend failed without SMTP | Run the workspace script with tsx and provide an isolated SMTP sink. |

To repeat the API checks, point both database URLs and the web app URL at a disposable environment with the app running. The tests create and delete fixtures.

```sh
CI=true npm run test:dev -w @documenso/app-tests -- \
  e2e/api/v1/test-unauthorized-api-access.spec.ts e2e/api/v1/document-sending.spec.ts \
  --grep 'unauthorized|respect sendCompletionEmails' --project=api --workers=1 --retries=0
```

## Production email cutover

### Before changing production

1. Record the existing production From name, exact address, Reply-To, region, verified SES domain, role permissions and template overrides. Use the production values. Staging uses a development domain and has two spellings of its sender address.
2. In the production GitHub environment check `NEXT_PRIVATE_SMTP_TRANSPORT=ses`, `NEXT_PRIVATE_SMTP_FROM_NAME` and `NEXT_PRIVATE_SMTP_FROM_ADDRESS`. SST sets `NEXT_PRIVATE_SES_REGION` from the deployment region and scopes the ECS task role to the From domain. Check the rendered task settings and SES identity in that account and region. Keep these settings for system mail even if using an admin transport.
3. Preserve the encryption keys used for saved transports. The system and admin SES mailers use the AWS SDK credential chain with the ECS task role. Check for unexpected static credential overrides. The separate email-domain verification feature still uses `NEXT_PRIVATE_SES_ACCESS_KEY_ID` and `NEXT_PRIVATE_SES_SECRET_ACCESS_KEY`. Inventory any verification dependency before removing those secrets.

### Before reopening traffic

1. Check that migration `20261218120000_add_ses_email_transport` completed and all serving tasks and workers understand the SES enum before saving any SES transport. Keep system delivery as the default unless a separate route is required.
2. Verify a system message to `success@simulator.amazonses.com`. If using a separate transport, open **Admin → Email Transports**, choose **Amazon SES**, enter its label, From name, From address and region, and use **Send test** against the simulator. Verify SES acceptance before assigning it to the intended organisation or subscription. Review the affected organisations before a shared subscription change.
3. Open an existing template in a fresh session. When email domains are enabled, check **Settings → Notifications → Email Sender**. The default displays the assigned transport or system sender. Creating a transport alone adds no option. Extra addresses require active organisation domains and use the system mailer. Check inherited team preferences and explicit sender and Reply-To overrides separately.
4. Use a test recipient to exercise an invitation and completion. Check the sender, Reply-To, MM subject, attachment, SES message IDs and background jobs. Look for resolution failures in the logs because an unreadable transport falls back to the system mailer. Simulator acceptance alone cannot verify inbox headers or delivery. Use an approved test inbox for that check. Record the results before resuming queued mail.

### If delivery fails

Pause affected sends and reconcile SES acceptances with job status before replaying anything. Restore the prior assignment or clear the new assignment to use the tested system sender. If reverting to a v2 image without SES enum support, first remove new SES assignments and transport rows through the compatible admin UI after recording their settings. A v1 rollback requires the [database recovery procedure](#recovery).

## Before the maintenance window

1. Complete the [production email preflight](#before-changing-production). Rehearse on a restore of the target database with outbound jobs and email isolated. Record migration time, locks, free storage and restore time. Staging runs PostgreSQL 16.13 while SST specifies 16.8. Review the infrastructure diff for engine changes, replacement or deletion before proceeding.
2. Check the environment, stage, exact task revision and image digest. Record how to point a recovery task at a restored database. Preserve both database URLs, encryption keys, auth secret, signing certificate and passphrase, S3 bucket and permissions. Confirm object recovery is available separately from RDS.
3. Run these queries read-only. Investigate unfinished migrations, invalid ownership, reused files, nonempty legacy metadata passwords and email collisions. The upgrade removes the metadata password columns, lowercases recipient addresses and leaves duplicate user addresses for manual reconciliation. Check custom consumers for direct queries against the old tables.

```sql
SELECT count(*) FILTER (WHERE finished_at IS NOT NULL) AS applied,
       count(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS failed
FROM _prisma_migrations;
SELECT (SELECT count(*) FROM "Document") AS documents,
       (SELECT count(*) FROM "Template") AS templates,
       (SELECT count(*) FROM "DocumentData") AS files,
       (SELECT count(*) FROM "Recipient") AS recipients,
       (SELECT count(*) FROM "Field") AS fields,
       (SELECT count(*) FROM "DocumentAuditLog") AS audits,
       (SELECT count(*) FROM "TemplateDirectLink") AS direct_links;
SELECT count(*) FROM "Recipient" WHERE ("documentId" IS NULL) = ("templateId" IS NULL);
SELECT count(*) FROM "Field" WHERE ("documentId" IS NULL) = ("templateId" IS NULL);
SELECT count(*) FROM (
  SELECT lower(email) FROM "User" GROUP BY lower(email) HAVING count(*) > 1
) collisions;
SELECT count(*) FROM (
  SELECT "documentDataId" FROM (
    SELECT "documentDataId" FROM "Document"
    UNION ALL SELECT "templateDocumentDataId" FROM "Template"
  ) refs GROUP BY "documentDataId" HAVING count(*) > 1
) reused;
SELECT (SELECT count(*) FROM "DocumentMeta" WHERE password IS NOT NULL) AS documents,
       (SELECT count(*) FROM "TemplateMeta" WHERE password IS NOT NULL) AS templates;
```

## Cutover and checks

1. Merging into `mm/staging` deploys staging. Merging into `mm/main` deploys production. Keep production separate. Pause inbound writes, integrations and job producers, drain work and prevent v1 tasks from serving requests during schema changes. Record final counts and a UTC recovery point. Create a fresh encrypted RDS snapshot and verify its source and available status. Refresh an older rehearsal snapshot if there were writes.
2. Coordinate ECS scaling and autoscaling. Normal rolling deployment overlaps old and new tasks. Start one v2 task first and watch Prisma through completion before scaling out. Multiple simultaneous starts can contend for the migration lock. Check CloudWatch and ECS events, including any rollback. Stop if any migration fails.
3. Require 174 finished migrations for this branch and zero unresolved failures. Compare these counts with the frozen baseline. The number of items immediately after conversion should equal the sum of documents and templates. DocumentData can include historical versions. Audit rows can grow when traffic resumes.

```sql
SELECT type, count(*) FROM "Envelope" GROUP BY type;
SELECT (SELECT count(*) FROM "EnvelopeItem") AS items,
       (SELECT count(*) FROM "DocumentData") AS files,
       (SELECT count(*) FROM "Recipient") AS recipients,
       (SELECT count(*) FROM "Field") AS fields,
       (SELECT count(*) FROM "DocumentAuditLog") AS audits,
       (SELECT count(*) FROM "TemplateDirectLink") AS direct_links;
SELECT count(*) FROM "Envelope" e
LEFT JOIN "EnvelopeItem" i ON i."envelopeId" = e.id
WHERE i.id IS NULL OR e."secondaryId" !~ '^(document|template)_[0-9]+$';
SELECT count(*) FROM "Field" f JOIN "EnvelopeItem" i ON i.id = f."envelopeItemId"
WHERE f."envelopeId" <> i."envelopeId";
SELECT * FROM "Counter";
```

4. Run the [production email checks](#before-reopening-traffic). Confirm the deployed digest, stable healthy tasks and database and certificate statuses of ok at `/api/health`. Check `/api/certificate-status` for isAvailable. Sign in with an existing account, open an existing pending link, retrieve a prior signed PDF from S3, and use the existing integration to create a document from a template. Use only designated test recipients. Check embed completion, a valid PDF seal, email subject and attachment, webhook payload and duplicate delivery. Verify the intended signup setting. Restore traffic gradually and monitor failures, rate limits, job backlog and database load.

## Recovery

If the schema has not changed, keep the old task revision and investigate. Once conversion starts, stop traffic and all writers. Preserve the failed database and logs. ECS automatic rollback only changes containers. Do not reconnect v1 to a converted or partially converted database.

Restore the verified snapshot or point in time to a separate RDS instance in the correct private network. Verify its schema and counts, restore access and wire **both** database URLs to the restored endpoint. Use the recorded v1 image and original keys and bucket. Validate login, file retrieval and signing before reopening. Reconcile any writes, S3 changes and notifications after the recovery point before replaying jobs. Update SST state and configuration deliberately so a later deploy cannot switch back to the failed database.

## Staging rehearsal on 18 December 2026

The original revision 18 image was built from signed commit `8010dcc04` while [PR #25](https://github.com/monetarymetals/documenso/pull/25) awaits review. This direct deployment created temporary drift between the running staging service and the protected branch. **Do not run a deploy from the old branch over a v2 database.** Reviewers should check that the next SST deployment keeps the existing database, bucket, secrets and service settings. Check that it deploys this release or a compatible successor.

### Preflight

- Staging ran one Fargate task on Linux x86_64, revision 16, using PostgreSQL 16.13. The v1 database and certificate checks both reported ok. The old health check simply exited successfully.
- Verified the encrypted manual snapshot `documenso-staging-pre-v2231-20261218` reached available at 100%. Its snapshot timestamp was 17:21:43 UTC. Snapshot availability does not prove restore time. Keep it through acceptance and arrange retention review afterward.
- Read-only preflight found 137 finished migrations, zero unresolved failures, no shared file references, no orphaned audit records, no invalid field or recipient ownership, no case-insensitive user collisions and no non-null metadata passwords.
- The staging environment explicitly enabled signup. Preserve the intended environment setting independently for production.
- The Mac lacked room for an x86_64 Docker build. A temporary AWS CodeBuild project built the signed Git archive with the repository Dockerfile. The direct ECS path reuses the live environment, roles and network. It does not exercise the GitHub Actions runner or SST infrastructure update.
- All 666 S3 references attached to v1 documents and templates passed HeadObject checks with positive lengths. The SES account reported sending enabled. No mail was sent during preflight.
- AWS reported DELETE_COMPLETE for the temporary build stack. The temporary source archive was removed.

### Certificate blocker found before cutover

**The old green health check missed an expired signing certificate.** Two isolated v2 tasks ran without the normal migration command. The built application, wget, SES and S3 settings and v1 counts were correct. The staging PKCS#12 opened successfully but its validity ended on 28 August 2026 at 01:58:01 UTC. v1 accepted a populated environment variable. v2 parses the PKCS#12 and checks the validity window. A warning still returns HTTP 200.

Before scheduling production, run the exact v2 image as a one-off task with the normal application command overridden. Use the existing production secret references and approved production access. Do not print, download or pass secrets on the command line. Run this JavaScript as an ES module in that task to check the configured local certificate without external chain requests or schema changes. Require enough time left for the release and rollback window. Confirm the trust chain and signing policy independently. Use the production issuer's renewal process if needed. Never reuse the staging certificate.

```js
const { P12Signer } = await import('@libpdf/core')
const { X509Certificate } = await import('node:crypto')
const signer = await P12Signer.create(
  Buffer.from(process.env.NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS, 'base64'),
  process.env.NEXT_PRIVATE_SIGNING_PASSPHRASE || '',
  { buildChain: false }
)
const cert = new X509Certificate(Buffer.from(signer.certificate))
console.log(cert.validFrom, cert.validTo)
if (!(Date.parse(cert.validFrom) <= Date.now() && Date.now() <= Date.parse(cert.validTo))) {
  process.exitCode = 1
}
```

### Certificate rotation and image checks

- OpenSSL 3 rejected the old bundle with an unsupported RC2-40-CBC error. For a known legacy PKCS#12, use the legacy provider only while reading it. Do not enable legacy algorithms globally or use them for the replacement. The staging replacement used OpenSSL 3 defaults, a fresh RSA key, the existing staging passphrase and the repository's staging subject. No production certificate or existing signed PDF was changed.
- The staging-only self-signed certificate for `sign.monetary-dev.com` is valid from 18 December 2026 at 17:52:45 UTC through **7 December 2028 at 17:52:45 UTC**. Monitor expiry separately from ECS health. Both the SST `SigningCertificate` value for stage `staging` and the ECS configuration were updated and compared in memory. Changing SST alone does not replace a running task.
- Revision 17 contained the expired certificate. It was used only for isolated checks. The AWS CLI rejected piped task JSON on this machine. The ECS SDK registered the task in memory without writing secret-bearing JSON to disk. Revision 18 passed the isolated image, certificate and v1 database checks before it served any traffic.

### Cutover observed in staging

One Linux x86_64 Fargate task ran image `sha256:70463ee8914da17aaa01615a7e487f7b2ed9cb49157664076a4c6e618e7a0530`. The staging service reached steady state on revision 18 with zero failed tasks. The v1 fallback was revision 16, image `sha256:34389822e5e33244e7d4ba2edf89da62a69c183252f744fc29e415fad513b033`. Revision 16 also contains the expired certificate. A recovery task needs both the restored v1 database and a valid signing configuration.

| UTC on 18 December | Observation |
| --- | --- |
| 17:55:07 | Requested zero staging tasks. The prior encrypted snapshot was available and the preflight counts matched. |
| 17:55:15–17:55:16 | Confirmed zero running v1 tasks, then requested one revision 18 task. |
| 17:55:25 | First public health sample returned HTTP 500. |
| 17:55:51–17:56:30 | ECS pulled the image in about 39 seconds. |
| 17:56:31–17:56:37 | Startup ran Prisma. The 36 migrations applied between 17:56:35 and 17:56:37. |
| 17:56:41 | Public health returned HTTP 503. |
| 17:56:45 | First successful public probe. Database and certificate reported ok, certificate status was available and sign-in returned HTTP 200. |

Allow for scheduling, pulling the image and starting the app. The **98 seconds** from the scale-down request to the first healthy response include those steps. The first failed sample came 80 seconds before recovery. Neither figure is a production downtime guarantee. The snapshot preceded scale-down by about 33 minutes. Row counts matched, but counts cannot exclude same-row edits. In production, enforce a write freeze, verify the final recovery point and rehearse a restore before accepting that risk.

### Data reconciliation before test traffic

| Measure | v1 | v2 |
| --- | ---: | ---: |
| Finished migrations | 137 | 173 |
| Unresolved migration failures | 0 | 0 |
| Documents | 646 | 646 |
| Templates | 21 | 21 |
| File data rows, including historical versions | 5,189 | 5,189 |
| Recipients | 1,046 | 1,046 |
| Fields | 7,074 | 7,074 |
| Audit entries | 9,918 | 9,918 |
| Direct template links | 0 | 0 |
| Users | 9 | 9 |
| Linked S3 objects with positive length | 666 | 666 |

All 667 envelopes had items and valid legacy ID formats. No field referenced another envelope's item. The S3 check used HeadObject, so it covers existence and nonzero length. Only the local fixture had checksums compared.

### End-to-end results

1. Created a synthetic account and personal team on the public staging site. The [SES mailbox simulator](https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html) accepted the test addresses. The simulator has no inbox. Following the repo's signup test pattern, the staging task submitted only the new test account's confirmation token to the app verification endpoint. Password sign-in and session validation passed.
2. Created a temporary one-hour API token. The v1 integration API created document 1724, returned a presigned S3 upload and accepted a signature field. The embedded page rendered the PDF, displayed the MM disclosure and accepted a typed signature. **Complete** went straight to the MM completion page. Waiting for a second **Sign** button timed out even though signing had succeeded. Check the API and audit trail before retrying. Reloading the link retained the correct completion copy. The standard link also showed completion.
3. Created private template 39, uploaded a synthetic PDF and generated draft 1725 via the v1 generate-document endpoint. Added the signer and signature field, distributed by link with request and completion mail disabled and signed via the standard page. This path used the additional **Sign** confirmation.
4. Both documents reached COMPLETED with SIGNED recipients, inserted fields and exactly one completion event each. Downloaded both via the authenticated API and S3. The original test text remained present. Poppler pdfsig verified a valid signature over each entire PDF. Certificate extraction confirmed the new validity dates and self-signed staging identity. The unknown issuer warning is expected for this test certificate. Verify the production trust chain separately.
5. The first document recorded three email events and the second recorded zero. The signup and document completion email jobs completed without retries. The test exercised SES submission to the simulator. It did not inspect a real inbox, mail formatting, delivery to an external recipient, an external webhook receiver or the parent application's integration.
6. A download request missing the Authorization header returned HTTP 400 because header validation ran first. The revoked API token returned HTTP 401. Neither returned a download URL. Confirmed zero API tokens for the test team and no failed background jobs since cutover at the final check. Ended the synthetic user's sessions and removed local test credentials. The isolated test account, private template and two completed documents remain in staging as rehearsal records. Exclude these additions when comparing the pre-test baseline.
