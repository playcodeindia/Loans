# Firebase security checklist — do not skip for production

**No Firebase rules are changed or deployed by the website ZIP.** PlaycodeX and Finance share a database; blindly replacing root rules can break existing Playcode wallet/account flows.

## Critical legacy rules issue

If `".read": "auth != null"` and `".write": "auth != null"` are allowed at the database root, all logged-in users can read any customer's `userNotifications` (including 4-digit codes) and write loans, approvals, notifications, settings and booking consent records. Child-level rules **cannot revoke** these parent permissions. This must be corrected before processing real applications or issuing loans.

## What production-grade security requires

- Deny writes by default. Give customer-specific reads only to the account's actual Firebase UID and controlled admin reads separately.
- Separate authorization for **verified admins** from the editable `users/<accountNo>/role` value. Use trusted custom claims or a trusted UID allowlist provisioned through Admin SDK/Console.
- Notifications for a customer must be private to that customer. Only trusted backend actions should create verification challenges, loan approvals, amounts, fees, EMI status and corresponding notifications. Users should only be allowed to mark their own notifications as read.
- Rate-limit and expire verification attempts **on the backend**. A 4-digit code has only 10,000 combinations. The current frontend comparison and per-tab attempt limit are UX behavior, **not protection from attackers**.
- To resist offline guessing, a production challenge cannot expose a 4-digit code's unsalted or client-readable digest. Use backend-side verification and audit logging; use a longer code or stronger authentication for real credit/identity decisions.
- Customer consent must require an authenticated customer identity **and** an explicit review of the application terms. A code alone does not prove identity or legally authorize lending.
- Admin approval and loan/EMI writes must be verified server-side. Preserve immutable interest rate and fee history for existing loan records.
- Audit every write and approval, and obtain applicable regulatory/legal review before presenting the site as a licensed financial institution.

## Next steps

Keep the existing rules backed up, inventory all normal PlaycodeX database paths and rewrite the root rules into per-path permissions together. Do not try to patch admin rules under a broad root `.write` — they can always be bypassed. A serverless cloud function is a good fit for challenge issuance, attempt counting, verification, approval and notifications, but billing and deployment configuration may be required.
