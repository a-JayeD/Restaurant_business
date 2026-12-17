# User Workflows & State Lifecycles — RasoiOS

## 1. Universal Authentication & Routing Workflow
```mermaid
sequenceDiagram
  actor U as Authenticated User
  participant UI as Universal Login Screen
  participant API as Auth Service
  participant DB as Database

  U->>UI: Enter Phone (+880...) & Password
  UI->>API: POST /api/auth/login (normalized phone, password)
  API->>DB: Verify user_profiles (active + scrypt hash)
  alt Platform Admin
    API-->>UI: Session + is_platform_admin = true
    UI-->>U: Redirect -> Platform Admin Dashboard
  else Restaurant Staff / Owner
    API->>DB: Fetch active restaurant_memberships (active restaurants only)
    alt 1 Active Membership
      API-->>UI: Session + active membership (owner | waiter | chef)
      UI-->>U: Redirect -> Role Dashboard
    else Multiple Active Memberships
      API-->>UI: Session + memberships[]
      UI-->>U: Show Workspace Selector -> Redirect to Role Dashboard
    else 0 Active Memberships
      API-->>UI: 403 Account or Restaurant Deactivated
    end
  end
```

## 2. Table Session Lifecycle
```mermaid
stateDiagram-v2
  [*] --> Available: Table Created / Enabled
  Available --> Occupied: First Order Confirmed (Opens table_session)
  Occupied --> Occupied: Additional Orders (Same or Different Waiter)
  Occupied --> Occupied: Partial/Full Bill Generated & Payment/Due Recorded
  Occupied --> Available: "টেবিল খালি / TABLE IS EMPTY NOW"\n(Requires 0 unbilled active orders)
```

## 3. Order & Kitchen Notification Lifecycle
```mermaid
stateDiagram-v2
  [*] --> new: Waiter Confirms Order\n(Realtime -> Chef)
  new --> preparing: Chef taps "রান্না শুরু / Start Preparing"\n(Realtime -> Waiters)
  preparing --> ready: Chef taps "তৈরি হয়েছে / Ready"\n(Realtime Alert + Sound -> All Waiters)
  ready --> picked_up: Any Waiter taps "নিয়ে গেছি / Picked Up"\n(Records picked_up_by & picked_up_at)
```

## 4. Billing, Audited Item Adjustment & Payment Lifecycle
```mermaid
flowchart TD
  SelectOrders["Waiter selects unbilled order(s) in active table session"] --> ReviewItems["Review items & quantities"]
  ReviewItems -->|Adjustment needed?| Adjust["Change qty / remove item + Mandatory Reason"]
  Adjust --> AuditLog["Save order_item_adjustments\n(old_qty, new_qty, reason, user, timestamp)"]
  AuditLog -->|Order in preparing/ready?| NotifyChef["Send Realtime Modification Alert to Kitchen"]
  AuditLog -->|Order already picked_up?| WarnServed["Show Explicit Served Warning + Require Supervisor Note"]
  ReviewItems -->|No adjustment| CreateBill["Generate Immutable Bill Snapshot"]
  NotifyChef --> CreateBill
  WarnServed --> CreateBill
  CreateBill --> PayChoice{"Payment Outcome"}
  PayChoice -->|Full Payment| Paid["status = paid, due = 0"]
  PayChoice -->|Partial Payment| Partial["status = partial, due > 0 + Mandatory Due Reason"]
  PayChoice -->|Unpaid / Credit| Due["status = unpaid, due = total + Mandatory Due Reason"]
  Paid & Partial & Due --> Receipt["Display Receipt + Attribute Payment to Collector"]
  Receipt --> ClearTable["Waiter taps 'টেবিল খালি / TABLE IS EMPTY NOW'"]
```
