# PlaycodeX Finance — ATLAS v4.6 | 30-Second Resend Timer + In-App Notifications

## Deployment (GitHub Pages)

1. Back up your current GitHub Pages site and Firebase Realtime Database JSON first.
2. Upload **index.html and the complete assets/ folder** to the same website directory. Do not upload only index.html.
3. Keep your existing Firebase project, customers, userNotifications, loans, adminSettings/interestMatrix and adminSettings/processingFee. No data migration or reset is required by this ZIP.
4. Visit the site over HTTPS. The booking challenge digest uses Web Crypto (`crypto.subtle`), which requires a secure context.
5. Test with a **non-production** admin and customer account first. The customer account must already have a linked Firebase UID (`users/<accountNo>/googleUid`).
6. Check `SECURITY_NOTES.md` before using this with real money or real loan accounts.

## New customer flow

- Admin signs in with a linked Firebase identity and the PlaycodeX `role: "admin"` account.
- Admin selects **Book loan for a customer**, enters account number, fetches the customer, and selects **Send code**.
- A 4-digit code is written under the existing **`userNotifications/<accountNo>/<notificationId>`** structure, with the same schema as normal PlaycodeX notifications (`audience`, `createdAt`, `iconType`, `id`, `message`, `read`, `senderLabel`, `targetAccNo`, `title`).
- The customer opens **normal PlaycodeX → Notifications** and copies their code, then opens **Finance → My Loans**, reviews the request, types the code, and explicitly authorizes (or declines) it using their own linked Firebase login.
- The in-app code expires after **10 minutes**. A **30-second countdown** starts when a code is sent, with a disabled Resend button that unlocks at 00:00. Customers can resend from their verification modal; admins can resend from the loan form. Resending refreshes the code on the same request, sends another customer notification, invalidates the previous code, and renews the 10-minute code window. Only after confirmation does the admin's next step enable. A verification request is not loan approval.
- The submitted loan remains in `loans/<loanId>` with the customer's `accNo` and `uid`; it appears in their **My Loans** with **Pending** status.

## Automatic event notifications

| Event | Notification recipient | Details |
|---|---|---|
| Admin sends code | Customer | 4-digit code, loan type, 10-minute expiration |
| Customer accepts/declines admin request | Admin | Request status and customer account |
| Loan application submitted | Customer | Pending approval, loan ID, amount, **estimated** EMI, term, interest rate, processing fee |
| Admin approves | Customer | Approved status, amount, monthly EMI, term, interest rate, fee, next due date |
| Admin rejects | Customer | Application declined, loan ID and loan details |
| Admin posts an EMI | Customer | EMI recorded, payment progress, remaining instalments, next due date |
| Admin records foreclosure | Customer | Contract completion notification |

Notifications are written **at the same time** as the corresponding loan database update where possible. They are **in-app Realtime Database notifications**, not SMS, emails, or background push messages. Time-triggered reminders on future dates while nobody uses the app need a trusted server/scheduled Firebase function; GitHub Pages alone cannot guarantee them.

## Data paths that are not migrated

- `users`, `loans`, `userNotifications`, `adminSettings`, `loanBookingRequests`, `loanBookingConsents` keep their existing names.
- Interest rate matrix, processing fee, preexisting loans, existing app notifications, Playcode accounts and wallet data are not cleared or modified by deployment.
- New request records add `codeNonce`, `codeDigest`, `verificationMethod`, `adminAccNo`; new consent records add `codeVerified`, `codeDigestVerified` in place of email-verification fields.

## Source-code packaging

The entry **index.html** has been reduced to a short loader. UI markup, CSS and JavaScript are loaded from `assets/`. This keeps full implementation out of the index.html source view but **does not hide client-side code**: it remains inspectable in browser DevTools and can be downloaded. Keep all authorization and financial invariants on trusted Firebase rules/server code, never in hidden JS alone.

## Deployment warning

If your Firebase rules are simply `.read: "auth != null"`, `.write: "auth != null"`, every signed-in user can access and modify sensitive data. In that state, a 4-digit in-app code is NOT safe identity proof, and loans can be altered directly. See `SECURITY_NOTES.md`. The bundled demo/browser tests do not prove your production Firebase security rules.

## v4.6 — Resend behavior

- **Both admin and customer:** Resend unlocks 30 seconds after the latest successful send; countdown refreshes every second and uses the stored `codeSentAt` value after page reload.
- **Same request:** A resend updates `loanBookingRequests/<account>/<request>` (code digest, nonce, sent time, expiry), rather than creating another pending booking request.
- **Customer notifications:** A fresh 4-digit code appears in a new `userNotifications/<account>/<notificationId>` entry; previous notifications remain as history, but their codes no longer match the updated request.
- **Already answered or expired:** Resend is rejected. Admin must start a new request after expiry or a decline.
- **Deployment:** Replace both `index.html` **and all the `assets/` files** together. Do not replace the Firebase database or alter existing customer/loan settings.

**Security limitation:** The 30-second timer is a client-side convenience, not a tamper-proof rate limit. Under permissive `auth != null` Firebase rules, a 4-digit code remains unsafe for real loan authorization. Server-side rate limits and per-account security rules remain required.
