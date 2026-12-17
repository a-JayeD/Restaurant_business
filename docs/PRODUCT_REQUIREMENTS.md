# Product Requirements Document (PRD) — RasoiOS

## 1. Product Vision & Context
**RasoiOS** (`রসই ওএস`) is a commercial-grade, mobile-first Progressive Web Application (PWA) built specifically for restaurants in Bangladesh. It replaces paper chits, verbal kitchen calls, and untracked cash drawers with an intuitive, bilingual (Bangla + English), touch-first operating system that works smoothly even on budget Android phones and ordinary mobile data.

## 2. Core Design & Business Principles
1. **Single Universal Login**: One phone-number + password screen for all staff. Zero role selection during login; zero public self-registration.
2. **Closed Account Provisioning**:
   - Only **Platform Admin** creates and activates **Restaurant** workspaces and initial **Owner** accounts.
   - Only **Restaurant Owner** creates and manages **Waiter** and **Chef** employee accounts for their restaurant.
   - Customers require **no account and no app install** — scanning a QR code opens `/menu/:slug` directly.
3. **Strict Multi-Tenant Isolation**: Every operational and financial record belongs to a single `restaurant_id`. Cross-restaurant reads/writes are blocked at both the database policy layer and backend API middleware.
4. **Triple Attribution & Financial Integrity**:
   - Every order tracks `created_by` (original waiter) and `picked_up_by` (serving waiter).
   - Every payment tracks `collected_by` (cash/payment collector).
   - Sales collection reports credit money received to the **collector**, while a separate order-creation report tracks order volume by **creating waiter**.
   - Owner manual/counter sales use a dedicated **Direct Sales** workflow and never pollute waiter table metrics.
   - No finalized financial record is ever hard-deleted; item reductions on confirmed orders require a reason and write an immutable `order_item_adjustments` audit entry.
5. **Low-Literacy & Busy-Floor Usability**:
   - Minimum 48px–56px touch targets, natural Bangladeshi Bangla + simple English labels, clear status icons paired with text (never color alone), and optional Bangla/English voice readout (`speechSynthesis`).

## 3. Resolved Architectural Decisions & Sensible Defaults
| Area | Decision / Default | Rationale |
| :--- | :--- | :--- |
| **Currency & Precision** | BDT (`৳`) stored as exact integer minor units (`paisa`, where `100 paisa = ৳1`) / exact integer amounts | Eliminates IEEE-754 floating-point drift across split payments and bill adjustments. |
| **Phone Normalization** | Normalized to E.164 Bangladesh format (`+8801XXXXXXXXX`) | Accepts `017...`, `88017...`, or `+88017...` from users while guaranteeing unique identity lookup. |
| **Timezone** | `Asia/Dhaka` (UTC+06:00) default per restaurant | Ensures "Today's Sales" aligns with Bangladeshi business hours. |
| **Multi-Workspace Support** | Automatic redirect when user has 1 active membership; Workspace Selector screen when user belongs to >1 active restaurant | Supports owners or staff working across multiple branches without adding a role-picker at login. |
| **Served Item Adjustments** | Allowed during billing only with mandatory adjustment reason + explicit served-item confirmation warning + immutable audit log + kitchen notification | Balances real-world Bangladeshi dining floor corrections (e.g., unopened water bottle returned) with strict owner auditability. |
| **Table Closure Guard** | Blocked if any unbilled non-cancelled order exists in the session; permitted when billed even if a documented `due_record` remains | Prevents forgotten unbilled orders while allowing trusted regular customers' documented dues. |
