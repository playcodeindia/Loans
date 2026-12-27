# PlaycodeX Finance ATLAS v4.7 — Wallet Credit on Loan Approval

- Original Finance UI and other flows preserved from the uploaded v4.6 ZIP.
- Admin loan approval now calls `financeApproveAndCredit` rather than directly writing Approved status.
- Approved loan amount goes into linked customer's PlaycodeX `users/<account>/balance` **when deployed backend succeeds**.
- Detailed `transactions/TXLOAN_<loanId>` is visible in normal Workspace Activity; customer gets a PlaycodeX notification.
- The backend prevents accidental replay of the same loan wallet credit using an atomic account-balance + marker transaction.
- Decline calls `financeDeclineLoan` and does not credit wallet.
- Existing saved interest rates, processing fee and existing loan application fields unchanged.
- This ZIP includes `backend/` solely for shared deployment convenience. Deploy the shared Functions ONCE from this ZIP or Workspace ZIP, not both.

**Set up `backend/DEPLOYMENT_AND_SECURITY.md` before any real-money use.** Until the backend is deployed, Approve shows an error and does not falsely claim a customer received funds. Neither ZIP has been connected to your real Firebase Console.
