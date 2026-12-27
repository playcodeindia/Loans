# PlaycodeX Finance — ATLAS v4.3

## Deploy

1. Export a backup of your existing Firebase Realtime Database and retain the previous deployed `index.html`.
2. Replace your website's `index.html` with this package's root `index.html`.
3. Deploy to your usual static host (for example, GitHub Pages).
4. Sign in with a real test account and verify that fee, interest-rate matrix, and old loans load correctly.
5. Check Firebase Realtime Database security rules and lending eligibility workflow before accepting production applications.

**This patch does not migrate, reset, overwrite or automatically change the Firebase Realtime Database.** It keeps the existing Firebase configuration and database paths, including `adminSettings/processingFee`, `adminSettings/interestMatrix`, `users/` and `loans/`.

## Fixes

- **Guardian form is now visible** when the declared applicant age is 16–17. Removed the old permanent CSS `display:none` that prevented display, moved the guardian section below Age and Mobile fields, and made it responsive on phones and PCs.
- **Conflicting age validation resolved.** Ages 18–99 use normal personal details. Ages 16–17 require guardian name/email/mobile to continue to the **review** flow. Ages below 16 do not pass form validation. Guardian details don't establish eligibility, authorization or an approved loan.
- **Cleaner errors.** One error toast per submission and inline messages for missing/invalid fields; no longer four overlapping error notifications. Errors clear when fields are edited.
- **Major EMI visual upgrade.** A large blue estimated monthly EMI card shows amount, interest rate, tenure, fee mode, and calculation guidance. Updates automatically with principal, tenure and fee method.
- **Fee and interest settings preserved.** No changes to the Firebase listener paths, saved interest-rate values, processing-fee settings, or historical loan records. Processing-fee logic remains as in v4.0.
- **Final submit validation.** The client checks guardian contact details again before attempting to submit a minor-age request for review.

## Important security & compliance note

Client-side validation can always be bypassed and is not an adequate financial authorization or eligibility control. The actual server-side process and Firebase rules must independently verify account ownership, eligibility, guardian authority/consent where required by law, loan terms, loan records and administrative permissions. This release was tested locally with mock Firebase state, not against your live database.

## Contents

- `index.html` — ready-to-deploy revised webpage.
- `backup/index_v4.0_original.html` — original website file from the supplied v4.0 package for easy rollback.
- `previews/` — local-browser screenshots with fictional demo input data.
- `TEST_REPORT.md` — testing details and limitations.
