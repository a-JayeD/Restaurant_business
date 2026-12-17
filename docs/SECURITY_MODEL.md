# Security Model & Financial Safeguards — RasoiOS

## 1. Authentication & Credential Hygiene
- **Password Hashing**: Passwords are never stored or logged in plaintext. All credentials use `crypto.scrypt` with unique 16-byte cryptographic salts and constant-time `timingSafeEqual` verification.
- **Zero Hardcoded Secrets**: Admin bootstrap reads server-side `process.env.PLATFORM_ADMIN_PHONE` and `process.env.PLATFORM_ADMIN_PASSWORD`. When unconfigured on first boot, a one-time atomic `/api/auth/bootstrap` claim route hashes the administrator's chosen password and permanently locks bootstrap.
- **Session Transport**: Server-verified HMAC-signed session tokens held in React memory (`Authorization: Bearer`) paired with `HttpOnly; Secure; SameSite=None; Partitioned` cookies for reload persistence and `X-Requested-With` CSRF verification on state-changing routes.
- **Instant Deactivation Enforcement**: Deactivating an employee membership, user profile, or restaurant immediately revokes API access on every subsequent request.

## 2. Multi-Tenant Isolation & RBAC
- Every tenant route resolves `restaurant_id` against the caller's verified active `restaurant_memberships` record on the server.
- Frontend role state is purely presentational; every endpoint enforces strict role allowlists:
  - `chef` cannot mark orders `picked_up`, generate bills, or view financial reports.
  - `waiter` cannot manage employees, alter menu prices, or delete finalized bills.
  - `owner` cannot create new restaurants or access another tenant's records.
- Public `/api/public/menu/:slug` exposes strictly active restaurant branding, categories, and non-archived menu items — zero staff names, phone numbers, owner records, or sales figures.

## 3. Financial Integrity & Audit Trail
1. **ACID Transactions**: Order creation, item adjustment, bill generation, payment recording, direct sales, and table closure run inside atomic database transactions (`BEGIN IMMEDIATE ... COMMIT`).
2. **Idempotency Protection**: Client-generated UUID `idempotency_key` values prevent duplicate order tickets or double payment postings during flaky mobile network retries.
3. **Immutable Adjustment Log**: Reducing or zeroing an order item during billing preserves `original_quantity`, writes an immutable `order_item_adjustments` row (`previous_qty`, `new_qty`, `reason`, `adjusted_by_user_id`, `was_already_served`), writes an `audit_logs` record, and pushes a realtime alert to the kitchen if preparation had started.
