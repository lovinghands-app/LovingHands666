# Creating the initial Owner without Render Shell

The Phase 1 database schema now promotes the first successfully verified signup to `owner` when no Owner account exists. No Render Shell or password in source control is needed. The schema is applied automatically when the web service starts.

## Setup

1. Deploy the `phase-1-core-money` branch and wait for `/api/health` to return `{"ok":true}`.
2. Open the live app's signup form and create your account. Complete email verification using an email address you control. Use your own name, email, international-format phone number, a unique password of at least 12 characters, and a four-digit recovery PIN.
3. The account created by that first verified signup is the Owner and should sign in automatically. Check the account role in the app.

If an Owner already exists, new signups remain customers. If you have already signed up but no Owner exists, the next verified signup is promoted. The promotion is serialized in PostgreSQL so concurrent registrations cannot both become Owner.

## Important security warning

This bootstrap intentionally gives Owner privileges to the first signup while no Owner exists. Anyone who can reach the public signup page and verify their own email could claim the Owner account before you. Use the live link only when you are ready to create the account, and avoid sharing it publicly until you have confirmed Owner access. This is a testing bootstrap, not suitable as a permanent public-registration policy.

Never send your password, recovery PIN, or email verification code in chat or commit them to the repository. Use a unique password and enable stronger account protection before any real launch.
