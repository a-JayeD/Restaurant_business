# RasoiOS — Multi-Restaurant Operating System & Digital QR Menu Platform

A bilingual (**Bangla + English**), mobile-first SaaS restaurant operating system and Progressive Web App (PWA) designed for restaurants across Bangladesh.

---

## Core Experiences

1. **Platform Admin Console**
   - Create, edit, activate, and deactivate/suspend restaurants without deleting historical financial data.
   - Assign restaurant owners (`+880` phone + initial password), reset owner passwords, and record monthly subscription fees (`paid`, `due`, `waived`).
   - Review system-wide audit logs across tenants.

2. **Restaurant Owner Workspace**
   - **Home Overview**: Clickable real-time KPIs (`Today's Sales`, `Total Orders`, `Occupied Tables`, `Menu Items`, `Employees`, `Active Template`) navigating directly to detailed screens.
   - **Staff Management**: Create/edit/deactivate Waiters and Chefs, reset employee passwords, and allow phone numbers to hold memberships across multiple restaurants securely.
   - **Menu & 5 Visual Templates**: Manage bilingual categories and dishes (`name_bn`, `name_en`, description, integer-paisa BDT pricing, compressed image upload or curated artwork, availability toggle, archival) and live-preview/switch between 5 distinct public menu templates (`classic`, `modern_cards`, `minimal`, `premium_dark`, `bengali_heritage`).
   - **Tables**: Manage restaurant tables and live occupancy status.
   - **Sales & Financial Accountability**: Filter by Today, Yesterday, Last 7 Days, This Month, or custom `Asia/Dhaka` date range. Separates **Payment Collector** attribution (cashier accountability) from **Order Creator** attribution, distinguishes **Owner Direct Sales** from **Table Billed Sales**, and drills down into full item/adjustment/payment receipts.
   - **Owner Direct Sales**: Dedicated form for counter/parcel/catering sales without occupying a dining table, supporting cash, bKash, Nagad, card, and partial/due tracking.
   - **QR Code Studio & Export**: Generate high-resolution PNG and print-ready Bangla+English QR table cards pointing to `/menu/:slug` (changing active templates never invalidates printed QR codes), plus full tenant JSON export.

3. **Waiter Workspace**
   - High-contrast **Available (Green)** vs **Occupied (Red)** table cards with text labels and icons (never color-only).
   - Multi-order table dining sessions (`Order #1`, `Order #2`, ...) under a single session bill.
   - Fast bilingual menu search, spice/customization chips, and kitchen notes.
   - Real-time **Order Ready** audio/visual/optional-voice alerts; **any active waiter** in the restaurant can mark a Ready order as Picked Up (`original waiter` and `picked-up waiter` are both recorded).
   - Consolidated session bill generation with audited item quantity adjustments (requiring a reason, warning on already-served items, notifying the kitchen in real time, and preserving original quantities).
   - Full, partial, and unpaid/due settlement (`cash`, `bkash`, `nagad`, `card`, `other`) with mandatory due reason when `due > 0`, printable receipt, and guarded **`টেবিল খালি / TABLE IS EMPTY NOW`** session closure.

4. **Chef Kitchen Ticket Board**
   - High-contrast, large-touch-target ticket board built for budget Android tablets and phones in hot kitchens.
   - Elapsed timer, highlighted customization notes, kitchen modification alerts when waiters adjust quantities, and two focused transitions: **`রান্না শুরু / Start Preparing`** (`new -> preparing`) and **`তৈরি হয়েছে / Mark Ready`** (`preparing -> ready`). Chefs cannot mark orders picked up or access financial data.

5. **Public Customer QR Digital Menu (`/menu/:slug`)**
   - Unauthenticated read-only digital menu with zero customer login, cart, or ordering clutter.
   - Instant `বাংলা + EN` / `বাংলা` / `EN` language toggle, category pills, dish search, availability badges, and automatic rendering in the restaurant's active visual template.

---

## Architecture & Documentation

Phase 1 architecture, security, database, and UX specifications live in [`docs/`](./docs):

- [`docs/PRODUCT_REQUIREMENTS.md`](./docs/PRODUCT_REQUIREMENTS.md)
- [`docs/SYSTEM_ARCHITECTURE.md`](./docs/SYSTEM_ARCHITECTURE.md)
- [`docs/ROLE_PERMISSION_MATRIX.md`](./docs/ROLE_PERMISSION_MATRIX.md)
- [`docs/USER_WORKFLOWS.md`](./docs/USER_WORKFLOWS.md)
- [`docs/DATABASE_DESIGN.md`](./docs/DATABASE_DESIGN.md)
- [`docs/DATABASE_ERD.md`](./docs/DATABASE_ERD.md)
- [`docs/UI_UX_DESIGN_SYSTEM.md`](./docs/UI_UX_DESIGN_SYSTEM.md)
- [`docs/SCREEN_MAP.md`](./docs/SCREEN_MAP.md)
- [`docs/SECURITY_MODEL.md`](./docs/SECURITY_MODEL.md)
- [`docs/API_AND_REALTIME_DESIGN.md`](./docs/API_AND_REALTIME_DESIGN.md)
- [`docs/IMPLEMENTATION_ROADMAP.md`](./docs/IMPLEMENTATION_ROADMAP.md)

Cloud PostgreSQL + Row Level Security (RLS) migrations and Edge Functions are included in [`supabase/`](./supabase):

- [`supabase/migrations/0001_initial_schema_and_rls.sql`](./supabase/migrations/0001_initial_schema_and_rls.sql)
- [`supabase/functions/manage-restaurant/index.ts`](./supabase/functions/manage-restaurant/index.ts)
- [`supabase/functions/manage-staff/index.ts`](./supabase/functions/manage-staff/index.ts)
- [`supabase/seed.sql`](./supabase/seed.sql)

---

## Environment Configuration

Copy `.env.example` to `.env` for local customization (never commit secrets):

```bash
cp .env.example .env
```

Key environment variables:
- `SESSION_SECRET` — Server-side HMAC secret for signing session tokens (auto-generated randomly per boot if unset in local dev; set a strong 32+ byte secret in production).
- `PLATFORM_ADMIN_PHONE` & `PLATFORM_ADMIN_PASSWORD` — Optional bootstrap credentials for the initial Platform Admin (`+8801XXXXXXXXX`). If omitted on a fresh database, the login screen presents a one-time atomic **First-Run Platform Admin Setup** form so zero hardcoded passwords ever exist in source code.
- `SQLITE_DB_PATH` — Optional path to the SQLite database file (defaults to `./data/rms.sqlite`).

---

## Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start the full-stack development server (Express API + WebSocket `/ws` + Vite UI on port 3000)**:
   ```bash
   npm run dev
   ```

3. **Type-check and build production assets**:
   ```bash
   npm run lint
   npm run build
   ```

4. **Run in production mode**:
   ```bash
   NODE_ENV=production npm start
   ```
