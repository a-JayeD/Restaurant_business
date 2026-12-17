# System Architecture — RasoiOS

## 1. High-Level Architecture
RasoiOS follows a **server-authoritative, multi-tenant full-stack PWA architecture** designed to run identically on:
1. **Integrated Full-Stack Node/Express + SQLite + WebSocket Runtime** (self-contained zero-cost deployment & instant local/container operation).
2. **Supabase PostgreSQL + Supabase Auth/Edge Functions + Realtime + Cloudflare Pages** (free-tier distributed cloud deployment, with full SQL migrations and Edge Functions provided under `/supabase`).

```mermaid
flowchart TB
  subgraph Clients["Client Devices (Installable React + Vite PWA)"]
    AdminUI["Platform Admin UI"]
    OwnerUI["Restaurant Owner UI"]
    WaiterUI["Waiter Mobile UI"]
    ChefUI["Chef / Kitchen Display UI"]
    PublicMenu["Customer QR Menu (/menu/:slug)"]
  end

  subgraph EdgeAndAPI["Trusted Backend Layer (Express API / Supabase Edge Functions)"]
    AuthSvc["Phone + Password Auth & Session Guard"]
    TenantGuard["RBAC & Tenant Isolation Middleware"]
    FinTx["ACID Financial Transaction Engine"]
    RealtimeHub["WebSocket / Realtime Broadcast Hub"]
  end

  subgraph DataLayer["Normalized Relational Database (SQLite / PostgreSQL + RLS)"]
    CoreDB[("20 Normalized Tables\nrestaurants, orders, bills,\npayments, audit_logs...")]
  end

  AdminUI & OwnerUI & WaiterUI & ChefUI -->|HTTPS + Bearer / HttpOnly Cookie| AuthSvc
  AuthSvc --> TenantGuard
  TenantGuard --> FinTx
  FinTx --> CoreDB
  FinTx --> RealtimeHub
  RealtimeHub ==>|Room-isolated Live Events| WaiterUI & ChefUI & OwnerUI
  PublicMenu -->|Read-Only Sanitized Public Endpoint| CoreDB
```

## 2. Repository Folder Structure
```text
/
├── docs/                                # 11 Architecture, ERD, UX & Security specs
├── public/                              # PWA icons (192, 512, maskable, apple-touch, SVG)
├── supabase/
│   ├── migrations/
│   │   └── 0001_initial_schema_and_rls.sql  # Complete PostgreSQL DDL, indexes, triggers & RLS
│   ├── functions/
│   │   ├── manage-restaurant/index.ts       # Privileged Admin restaurant & owner provisioning
│   │   └── manage-staff/index.ts            # Privileged Owner employee provisioning & resets
│   └── seed.sql                             # Structural development seed template
├── src/
│   ├── server/
│   │   ├── db.ts                        # Relational schema initialization & transaction helpers
│   │   ├── auth.ts                      # E.164 normalization, scrypt hashing, session tokens
│   │   ├── realtime.ts                  # Room-isolated WebSocket hub per restaurant_id
│   │   └── routes.ts                    # Tenant-isolated REST API & ACID financial workflows
│   ├── lib/
│   │   ├── api.ts                       # Typed API client with idempotency & memory Bearer token
│   │   ├── i18n.ts                      # Bangla / English / Mixed dictionary & voice helper
│   │   └── format.ts                    # BDT currency (paisa -> ৳), Asia/Dhaka time, phone utils
│   ├── hooks/
│   │   ├── usePWAInstall.ts             # Install prompt & iOS Safari instructions hook
│   │   ├── useOnlineStatus.ts           # Live network & WebSocket connectivity hook
│   │   └── useRealtime.ts               # Auto-reconnecting restaurant room WebSocket hook
│   ├── components/
│   │   ├── common/                      # TopBar, PWAInstallButton, ConfirmModal, DishArtwork
│   │   ├── auth/                        # UniversalLogin, FirstRunSetup, WorkspaceSelector
│   │   ├── admin/                       # AdminDashboard (restaurants, subscriptions, resets)
│   │   ├── owner/                       # OwnerDashboard (KPIs, Staff, Menu, Tables, Sales, QR)
│   │   ├── waiter/                      # WaiterDashboard (Tables, Ordering, Billing, Pickup)
│   │   ├── chef/                        # ChefDashboard (High-contrast Kitchen Ticket Board)
│   │   └── menu/                        # PublicMenu & 5 Distinct Menu Templates
│   ├── types.ts                         # Shared domain & API contracts
│   ├── App.tsx                          # Client router & session state coordinator
│   └── index.css                        # Tailwind v4 tokens, Liquid Glass surfaces, print styles
├── server.ts                            # Express + Vite middleware + WebSocket HTTP server (Port 3000)
└── vite.config.ts                       # Vite + Tailwind + VitePWA Workbox configuration
```
