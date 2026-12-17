# API & Realtime Communication Design — RasoiOS

## 1. REST API Endpoints

### Public & Auth
- `GET /api/auth/status` — Checks whether first-run platform admin claim is required and lists optional demo phone directory (no secrets).
- `POST /api/auth/bootstrap` — One-time atomic Platform Admin claim (+ optional demo restaurant provisioning).
- `POST /api/auth/login` — Authenticates normalized `+880` phone + password, returns user profile & active restaurant memberships.
- `POST /api/auth/logout` — Revokes current session cookie & token.
- `GET /api/auth/me` — Restores active session on reload.
- `POST /api/auth/change-password` — Authenticated self-service password update.
- `GET /api/public/menu/:slug` — Sanitized public digital menu payload for QR customers.

### Platform Admin (`/api/admin/*`)
- `GET /api/admin/overview` — Platform metrics, restaurants list, monthly fees, recent audit logs.
- `POST /api/admin/restaurants` — Creates restaurant, normalizes/links owner phone identity, assigns `owner` membership, seeds initial tables if requested.
- `PATCH /api/admin/restaurants/:id` — Updates restaurant details, monthly fee, or status (`active`, `inactive`, `suspended`).
- `POST /api/admin/restaurants/:id/subscriptions` — Records monthly subscription payment entry.
- `POST /api/admin/restaurants/:id/reset-owner-password` — Resets owner password & writes audit log.

### Tenant Operations (`/api/restaurants/:restaurantId/*`)
- `GET /bootstrap` — Initial state snapshot for active restaurant (tables, categories, items, orders, bills, notifications, staff).
- `POST /employees`, `PATCH /employees/:membershipId`, `POST /employees/:membershipId/reset-password` — Owner employee CRUD.
- `POST /categories`, `PATCH /categories/:id` — Menu category CRUD.
- `POST /menu-items`, `PATCH /menu-items/:id` — Bilingual menu item CRUD & archive/availability toggles.
- `PATCH /settings` — Active menu template selection & restaurant contact info update.
- `POST /tables`, `PATCH /tables/:id` — Table CRUD & enable/disable.
- `POST /orders` — Waiter creates idempotent order in active/new `table_session` -> broadcasts `order:created`.
- `POST /orders/:orderId/status` — Chef transitions `new -> preparing -> ready`; Waiter transitions `ready -> picked_up` -> broadcasts `order:updated` & `notification:created`.
- `POST /orders/:orderId/items/:itemId/adjust` — Audited item quantity adjustment with mandatory reason -> broadcasts `order:adjusted`.
- `POST /bills` — Generates consolidated bill from selected unbilled session orders + optional initial payment.
- `POST /bills/:billId/payments` — Records full/partial/subsequent payment with collector attribution & due note.
- `POST /tables/:tableId/close-session` — Validates 0 unbilled active orders, closes `table_session`, marks table Available -> broadcasts `table:updated`.
- `POST /direct-sales` — Owner-only direct counter sale recording.
- `GET /reports` — Filtered financial report, employee payment collection breakdown, employee order creation breakdown, and full bill details drill-down.
- `GET /export` — Owner full JSON data export for backup/migration.

## 2. Realtime Notification Workflow (WebSocket / Supabase Realtime)
```mermaid
sequenceDiagram
  participant W1 as Waiter 1 (Creator)
  participant W2 as Waiter 2 (Floor)
  participant S as Server & WebSocket Hub
  participant K as Chef Kitchen Screen

  W1->>S: POST /orders (Table 04, idempotency_key)
  S-->>K: WS Event "order:created" (Order #101, Table 04)
  S-->>W2: WS Event "table:updated" (Table 04 -> Occupied)
  K->>S: POST /orders/101/status (preparing)
  S-->>W1: WS Event "order:updated" (#101 -> preparing)
  K->>S: POST /orders/101/status (ready)
  S-->>W1: WS Event "notification:created" (Order #101 Ready! + Audio Chime)
  S-->>W2: WS Event "notification:created" (Order #101 Ready! + Audio Chime)
  W2->>S: POST /orders/101/status (picked_up)
  S-->>W1: WS Event "order:updated" (picked_up_by = Waiter 2)
  S-->>K: WS Event "order:updated" (Remove from pending pickup)
```
