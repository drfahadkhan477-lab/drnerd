# Private Pages rollout

This build uses the original origin. Access authenticates the browser. The
private Worker verifies the token and checks the owner's email first, then
checks a D1 enrollment for each guest request. Only the owner reaches the old
application and its API. The old cookie-based guest presentation in the full
shell does not determine who can fetch it. A private deployment now requires
APEX_OWNER_EMAIL, ACCESS_AUD, ACCESS_TEAM_DOMAIN and APEX_DB. Keep the
original Pages hostname and protect preview domains. Never use the public or
synthetic build as a replacement for the private deployment.

## Before upload

1. Verify that the production owner variable agrees with the sole Access owner
   and that the Access audience is the application's audience. Keep the existing
   relay bindings. Apply scripts/migration.sql to APEX_DB once. Enroll exactly
   the two invited emails in systole_learners in lowercase using bound parameters.
   Confirm two enabled rows and no other enabled rows. No learner identity goes
   in Git. Preserve the prior production deployment for owner recovery.
2. On a clean checkout with the licensed export on the owner's laptop, use
   Node 24, npm ci, and the repository Playwright browsers. Run
   node tests/controlled-update.js chromium and node tests/controlled-update.js webkit
   on supported hosts. Run npm run build, npm run pwa and npm run release.
   Follow [the upload gate](BUILD.md#before-the-upload) with the live commit
   and build ID. Stop unless CERTIFIED. Upload only that dist folder to the
   original Access-protected private Pages project.
3. Test with a prior installed Home Screen app on an iPad using synthetic data
   in an isolated test deployment before the production upload. Verify online
   refresh, explicit sign-in, a question with a figure, bookmarks, old tabs,
   suspension and offline lock. Test the owner's offline launch separately.
   Do not share an owner browser profile with a guest. Guest migration removes
   shipped shell/content/figure caches for that profile. Personal IndexedDB
   and localStorage data remain. Only legacy flags and misses are carried into
   the new UI. Scores start afresh. Keep a backup of study progress.
4. After upload, verify the owner's full app and offline relaunch. Confirm that
   guests cannot access /app.js, /content/questions.json, /api/apex/identity or
   /api/session/receipts. Test /?signin=update-v2 as a learner. Do not remove
   their Access allow policy during the migration. Keep it scoped to the two
   learners. Set its session lifetime to eight hours if desired.
5. Revoke only those two users' sessions in Zero Trust > Team & Resources >
   Users. This signs them out across the organization. Wait a minute before
   asking them to sign in. No blanket application revocation.

## Message after verification

Please connect to Wi-Fi and reopen the installed Systole app. Close extra
Systole windows, then tap Sign in again. If the prompt is missing, open the
original site with /?signin=update-v2 added to the address. Keep the app open
until you see Online · Quiz 2. Check this inside your Home Screen app too.
Please keep your site data and let me know if the update stalls.

## Verify and maintain

As the owner, visit /api/session/receipts?signin=verify on the original host.
Check both email addresses, the edition, installation IDs and Unix timestamps.
Receipts are client reports, not proof of erasure. A Safari tab and a Home
Screen app may have different storage. Follow up about each old installation.
Do not remove learners from the only origin serving their quiz. Move them to
another protected project first if production must later become owner-only.
To suspend, set enabled=0 on that learner's D1 row, remove authorization and
revoke their sessions. Previously downloaded material may remain available.
If a rollback restores the old full app, restrict production to the owner
and revoke learners first. Do not clear personal storage to fix a failed update.

## Separate question banks

The private PWA includes the optional secondary bank when content/oab/
contains its schema-1 manifest, questions and figures. The manifest must
identify the bank as oab. IDs must begin with OAB_ and cannot overlap the
primary bank. The secondary entry is excluded from public and code-only
builds. Keep the original ACCSAP export as the primary build source.
Never concatenate the two lists or apply ACCSAP corrections to OAB.

The owner can switch in Settings under the device information or open
/?bank=oab. Choose separate records on first use. The Home Screen default
remains ACCSAP 12. Both bank indexes are precached on the owner's device.
Save the figures for each bank while it is open. Guests switch from the
question bank selector above the chapter list. Scores, flags and missed
lists are separate. Items marked bad or missing required panels, answer
text or explanations are excluded from guest scoring.
