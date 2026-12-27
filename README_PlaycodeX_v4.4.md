# PlaycodeX Finance ATLAS v4.4 — Admin Booking & Customer Email Consent

## Changes — original v4.3 visual layout preserved
- **Admin-only:** added a compact "Book loan for a customer" checkbox to the existing Personal Details step. The admin workspace also has a "Book customer loan" shortcut.
- **Fetch by account:** validates the 10-digit account number, reads the existing `users/<accNo>` record, and fills the customer's name and linked Google/Firebase email. Neither field can be edited in this mode.
- **Verification popup:** explains that customer identity and consent must be confirmed. "Request verification" creates a new Firebase node at `loanBookingRequests/<accNo>/<requestId>`; it does not send an email on behalf of an absent user.
- **Customer-side consent:** a request appears in **My Loans** when the customer signs into the linked PlaycodeX/Firebase identity. The customer can decline, or approve after confirming their Firebase email ownership. If Firebase Auth does not yet show `emailVerified`, **Firebase sends its standard email verification link to that customer** via `user.sendEmailVerification()`. Google users are usually already email-verified, but must still explicitly approve the loan booking request.
- **Unlock:** admin observes `loanBookingConsents/<accNo>/<requestId>` in real time. Continue to Security stays disabled until verified consent arrives. An existing pending request is restored when the admin re-fetches the customer after a reload.
- **Existing security step:** uses the **administrator's own** existing PlaycodeX security credential; never asks for a customer's PIN.
- **Loan ownership:** on submission, the existing `loans/<loanId>` record uses the **customer's** `accNo` and Firebase UID. The loan appears under that customer's **My Loans** and has status `Pending`, not auto-approved.
- **Financial settings:** the original interest-matrix, processing-fee, EMI and historical loan fields have not been reset or migrated. Admin booking rechecks the live rates and fee before saving.
- **Adult applicant guard:** the new admin-assisted booking path requires an applicant age of 18 or over. Legacy guardian-assisted customer flow remains as it was.

## Important: security rules must be reviewed before production
**Frontend checks are not a security boundary.** This ZIP does not modify your live Firebase database or your existing Realtime Database Rules.

1. Back up your production Realtime Database and existing Rules.
2. Review and merge `FIREBASE_BOOKING_RULES_FRAGMENT.json` **inside** the existing top-level `rules` object. It is a fragment, **not** a complete Rules file and **must not replace** your existing rules. Keep existing user/loan paths.
3. In the Firebase Console, manually seed `adminAuthUids/<real Firebase Auth administrator UID> = true` using a privileged console/Admin SDK action. `users/<accNo>/role: 'admin'` is a frontend check; it is **not** sufficient for server-side authorization.
4. Your existing `loans/$loanId` security rule **also needs a server-enforced conditional** for `bookedByAdmin === true`: verify the writer is in `adminAuthUids`, the loan `uid` and `accNo` match the request target, the matching consent `confirmed === true`, its `customerUid` matches, and the request has not previously been completed. Integrate this into your existing self-application and administrator-update rule without blocking historical records. Otherwise a malicious client may bypass the form and create a fake loan.
5. Check that a permissive ancestor rule such as `.write: true` or `.write: auth != null` does **not** bypass the new child rules. RTDB's parent grants take precedence and lower-level denies do not revoke them.
6. Test with two Firebase Auth accounts in the [Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite): registered admin and account owner; verify unknown users and other customers cannot read, consent, or submit.
7. Your current PlaycodeX code also stores/verifies its legacy PIN in a user record; for real lending, migrate credentials to a safe server-side design. No credential migration was done here to avoid changing existing accounts.

**Do not present the UI simulation as proof of secure production Firebase rules.** The screenshots and tests are from a local mocked Firebase environment; no live database was changed.

## Deploy
Upload the updated `index.html` from this ZIP to your existing GitHub Pages repository. It uses the same Firebase config and original existing data paths. **Keep the old version as backup** until the new rules and end-to-end flow have been tested in your actual project.

## Files
- `index.html`: complete updated site (v4.4)
- `index_v4.3_before_booking.html`: untouched v4.3 backup
- `FIREBASE_BOOKING_RULES_FRAGMENT.json`: suggested rules fragment to be merged/reviewed (not auto deployed)
- `TEST_REPORT_v4.4.md`: local browser test details
- `PlaycodeX_v4.4_AdminBooking_390.png` and `PlaycodeX_v4.4_AdminBooking_1440.png`: actual render screenshots using mock accounts
