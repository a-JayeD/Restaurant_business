# Role & Permission Matrix — RasoiOS

## 1. Role Hierarchy
```mermaid
flowchart TD
  PA["Platform Admin (Global Scope)"]
  RO["Restaurant Owner (Tenant Scope)"]
  WT["Waiter (Tenant Floor & Billing Scope)"]
  CH["Chef (Tenant Kitchen Ticket Scope)"]
  CU["Customer (Unauthenticated Public Menu Scope)"]

  PA -->|Creates & Manages Restaurants + Resets Owner| RO
  RO -->|Creates & Manages Staff, Menu, Tables, Direct Sales, Reports| WT
  RO -->|Creates & Manages Staff| CH
  RO -->|Publishes Menu & QR Code| CU
```

## 2. Detailed Capability Matrix

| Capability / Action | Platform Admin | Restaurant Owner | Waiter | Chef | Public Customer |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Create / Edit / Activate / Deactivate Restaurant | **YES** | No | No | No | No |
| Record Subscription / Monthly Fee | **YES** | Read Own | No | No | No |
| Reset Restaurant Owner Password | **YES** | Change Own | No | No | No |
| Create / Edit / Deactivate Waiters & Chefs | No | **YES** | No | No | No |
| Reset Employee Password | No | **YES** | Change Own | Change Own | No |
| Manage Menu Categories, Items & Templates | No | **YES** | Read Active | Read Active | Read Available |
| Generate & Download Restaurant Menu QR | No | **YES** | No | No | Scan & View |
| Add / Edit / Deactivate Tables | No | **YES** | Read Status | No | No |
| Open Table Session & Create Table Orders | No | View Active | **YES** | No | No |
| View All Active Restaurant Orders | No | **YES** | **YES** | **YES** | No |
| Start Preparing / Mark Order Ready | No | No | No | **YES** | No |
| Mark Ready Order as Picked Up | No | No | **YES (Any Waiter)** | **NO** | No |
| Adjust Order Items During Billing (Audited) | No | **YES** | **YES (With Reason)** | Notified | No |
| Generate Bill & Record Payment / Due | No | View / Audit | **YES** | No | No |
| Close Empty Table Session | No | **YES** | **YES (If All Billed)** | No | No |
| Record Owner Direct Sale | No | **YES** | No | No | No |
| View Financial Reports & Employee Drill-Down | Platform Summary | **YES (Full)** | Own Shift Activity | No | No |
