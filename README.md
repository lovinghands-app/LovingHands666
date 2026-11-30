# Loving Hands — secure application foundation

Node.js/Express with Postgres-backed identities, database sessions, server-side wallet balances and an append-only ledger/audit trail. The original HTML was shared as a design reference; the visual redesign and remaining product sections are separate later phases. Never commit secrets, customer information, payment evidence, or production database exports.

## Phase 1 — Core Money (review branch)

The `phase-1-core-money` branch adds:

- Postgres-backed deposit requests ($5 minimum) and manual staff approval/rejection. Provider transaction references are unique per provider to reduce duplicate-credit risk.
- Server-side withdrawal eligibility (Monday-Friday, 10:00-16:00, `Africa/Harare` by default), $2.50 minimum, 10% fee, and a required previously-approved deposit.
- Atomic withdrawal holds; staff rejection releases the hold through a refund ledger entry; approval records settlement without debiting twice.
- An append-only ledger trigger that maintains the cached account balance from ledger entries and blocks entries that would make the balance negative.
- Append-only audit records for customer requests and every successful staff decision. Staff decisions do not send customer notifications.
- Wallet activity and transaction status display from the server. No balance calculation or approval is trusted to the browser.

This is a Phase 1 review build, **not an authorization to accept real money**. The design-reference page sections, proof-file upload/storage, referral earnings, send-money, airtime, tasks, ads, videos, jobs, investments, full owner/agent management, MFA, encrypted backups and independent audit are not yet implemented. Use test users and payment references only until all required features, legal review and reconciliation are complete. Manual review currently receives a transaction reference; it does not accept or store an uploaded receipt.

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

1. In Render choose **New + → PostgreSQL**, create a private database in a supported region.
2. Choose **New + → Web Service**, connect `lovinghands-app/LovingHands666`, select `phase-1-core-money` for review (do not deploy `main` for this phase), runtime **Node**, build command `npm install`, start command `npm start`.
3. Set in the service Environment panel: `NODE_ENV=production`, `DATABASE_URL` to the Render database **Internal Database URL**, `SESSION_SECRET` to a unique random 48+ byte value, `RESEND_API_KEY` to a Resend API key, `MAIL_FROM` to a verified sender, and `BUSINESS_TIMEZONE=Africa/Harare`.
4. Deploy and wait for `/api/health` to return `{"ok":true}`. Database schema updates run at startup. Verify with test accounts only.
5. Create the first Owner from the Render Web Service **Shell** using `npm run owner:create`. Use a unique password of at least 16 characters, a distinct recovery PIN and a password manager. Credentials are not stored in code. Enable MFA before any production financial use; MFA is not included in this phase.

## Core money routes

- `GET /api/wallet` — current server-recorded balance, recent ledger and request statuses.
- `POST /api/deposits` — amount, method and unique transaction reference.
- `POST /api/withdrawals` — amount and payout method; server checks eligibility and holds funds.
- Staff: `GET /api/requests`, `POST /api/requests/:id/decision` (`approve` / `reject`).
- Owner: `GET /api/staff/audit`.

All state-changing calls require the session CSRF token from `GET /api/csrf`. All monetary values are validated to at most two decimal places. The application does not execute payments or send payout funds.

## Before real launch

Confirm database backup/restore and ledger reconciliation; configure MFA, monitoring, rate limits and upload scanning/storage; complete the remaining requested features; and obtain independent security, legal, accounting and jurisdiction-specific financial-product review. Keep customer funds and production payment data out of this review deployment.
