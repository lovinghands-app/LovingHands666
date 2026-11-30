# Loving Hands — secure application foundation

This replaces the browser-only prototype with a Node.js/Express app and Postgres-backed identities, sessions, balances, financial requests and audit events. The repository is public; do not commit secrets, customer information, payment evidence, or production database exports.

## Important launch boundary

This is a secure starting implementation, **not a completed or independently audited financial platform**. The first release currently implements email verification, password/recovery-PIN authentication, database sessions, referral codes (code capture only), server-side balances, deposit requests with staff decisions, withdrawal holds/refunds, role checks and an owner-readable audit log. Email OTP uses Resend; it delivers email globally, including Zimbabwe and South Africa, subject to your sender/domain verification and recipient mail provider.

Do **not** accept customer funds or advertise investments, guaranteed returns, commissions, airtime/sending-money fulfillment, paid tasks, job/CV/connect charges, adverts or paid video until those product flows are implemented, tested, legally reviewed and supported by operational controls. Referral payouts, fee disclosure, KYC/AML, privacy/retention, dispute handling and financial licensing are not implemented. User file uploads and encrypted backups are not implemented. MFA is not yet implemented. The current UI includes a minimal staff request screen; owner agent management, suspend/delete/unblock, staff MFA and complete notification policy still need implementation. Customer-facing balances should not be treated as redeemable until the ledger and reconciliation process are independently reviewed.

## Local development

Requirements: Node.js 20+, PostgreSQL 14+.

```sh
npm install
createdb lovinghands
export DATABASE_URL='postgres://localhost/lovinghands'
export SESSION_SECRET="$(node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))")"
export RESEND_API_KEY='re_...'
export MAIL_FROM='Loving Hands <verified-sender@example.com>'
export NODE_ENV=development
npm start
```

Open http://localhost:3000. OTP email requires a real Resend API key and a sender address/domain verified in Resend. Never use a real customer database for local tests.

## Render deployment

1. Push this repository to GitHub. In Render choose **New + → PostgreSQL**, create a database in a supported region, and keep it private.
2. In Render choose **New + → Web Service**, connect `lovinghands-app/LovingHands666`, select the branch, set runtime **Node**, build command `npm install`, start command `npm start`, and choose a paid Starter instance for persistent production service. Free instances can sleep and are not an appropriate starting point for money-related account services.
3. Set environment variables in the Render service dashboard (never in GitHub):
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = Render PostgreSQL **Internal Database URL** (use the dashboard's “Add from database” selector if available)
   - `SESSION_SECRET` = generate a unique random 48+ byte value; do not reuse it
   - `RESEND_API_KEY` = secret API key created in Resend
   - `MAIL_FROM` = sender using a domain verified with Resend
   - `BUSINESS_TIMEZONE` = `Africa/Harare` (change only after confirming company policy)
4. Deploy and wait for `/api/health` to return `{"ok":true}`. The app creates its initial tables at startup. Confirm HTTPS and test registration/OTP, sign-in, session persistence, deposit request, staff authorization and approval/refund using test accounts only.
5. Create the first Owner from the Render service **Shell**: run `npm run owner:create`. Enter the owner email/phone and choose a unique password of at least 16 characters and a unique four-digit recovery PIN. The script does not print passwords and refuses to create another Owner if one exists. Use a password manager; do not share credentials in chat or commit them. Create the Owner only after checking deployment access and email delivery.
6. Configure a verified sender in Resend before requesting OTPs. Resend is an email API; it works independently of Zimbabwe/South Africa SMS carrier coverage. SMS is not configured in this release.

## Security and operations before real launch

- Use a verified custom domain and enable account MFA; this starter does not yet implement MFA.
- Configure automated encrypted database backups, test restoration, alerts, and access review. Render database backup availability depends on the plan; do not treat an app-level export as an encrypted backup.
- Add file scanning/storage before accepting payment proof, adverts or video uploads. Do not store upload data URLs in Postgres.
- Require independent security review and a staged test of concurrent deposits, reversals, withdrawals, and audit/ledger reconciliation.
- Obtain legal and accounting review for financial products, investment claims, referral compensation, money transfer and customer data processing in every operating jurisdiction.
- Keep support phone numbers in controlled environment/configuration, not arbitrary client input. Do not send secrets, recovery PINs or OTPs over WhatsApp.

## Current endpoints

- `GET /api/health`, `GET /api/csrf`
- `POST /api/auth/request-otp`, `/api/auth/register`, `/api/auth/login`, `/api/auth/recover`, `/api/auth/logout`
- `GET /api/me`
- `POST /api/deposits`, `/api/withdrawals`
- Staff: `GET /api/requests`, `POST /api/requests/:id/decision`
- Owner: `GET /api/staff/audit`

All state-changing API calls require the session CSRF token returned by `/api/csrf`.
