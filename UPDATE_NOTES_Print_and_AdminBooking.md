# PlaycodeX Finance — Age / Admin Booking / Print Update

## Changes
- Admin-assisted booking no longer blocks applicants aged 16–17 solely because of age. The existing admin/customer code confirmation and other loan-form validation are retained.
- The application still supports the original age range, 16–99. For ages 16–17, the guardian details section and guardian field checks remain required.
- Removed the old age-field helper paragraph and the adult-only admin-booking validation messages.
- A **Minor** badge now appears beside the Age field when age is 16–17, and disappears for adult applicants.
- The admin registry, Minor filter and contract dossier use the applicant's stored numeric age for the minor badge, also handling older records where `isMinor` is missing or inconsistent.
- Fixed blank print preview caused by a CSS selector hiding the dashboard root (and its nested modal). The Print button now prints a separate read-only copy of the open contract details.
- Added a colour-preserving A4 landscape print layout for the contract dossier, including identity, guardian fields, financial figures, repayment progress, and audit trail.
- Cache query strings bumped for changed CSS/JS so browsers are less likely to load old assets.

## Deployment
Upload the contents of the `Loans/` folder to the existing GitHub Pages publishing directory, replacing the matching files. Keep Firebase rules and existing Firebase data unchanged unless you separately intend to update them. Hard-refresh the website after deployment (Ctrl+Shift+R) and test with a sample contract.

To preserve printed background colours in browser print/PDF preview, turn on **Background graphics** in the print settings. In Print, choose **Landscape** and preferably A4. The layout is designed for A4 landscape. Browser printer settings can still override page scale, margins, and colour output.

## Important
This is a frontend ZIP update. It does not change Firebase security rules or create legal permission to lend to a minor. Any applicable lender, guardian-consent and age-eligibility requirements still need to be reviewed and enforced independently on the trusted backend/Firebase rules. The legacy finance/payment security caveats in README_NO_CLOUD.md continue to apply.
