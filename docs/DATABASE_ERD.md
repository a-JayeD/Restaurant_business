# Database Entity-Relationship Diagram (ERD) — RasoiOS

```mermaid
erDiagram
  RESTAURANTS ||--o{ RESTAURANT_MEMBERSHIPS : "has staff"
  USER_PROFILES ||--o{ RESTAURANT_MEMBERSHIPS : "belongs to"
  MENU_TEMPLATES ||--o{ RESTAURANTS : "styles public menu"
  RESTAURANTS ||--o{ RESTAURANT_TABLES : "owns"
  RESTAURANT_TABLES ||--o{ TABLE_SESSIONS : "hosts visits"
  RESTAURANTS ||--o{ MENU_CATEGORIES : "organizes"
  MENU_CATEGORIES ||--o{ MENU_ITEMS : "contains"
  TABLE_SESSIONS ||--o{ ORDERS : "groups"
  ORDERS ||--|{ ORDER_ITEMS : "includes"
  ORDERS ||--o{ ORDER_STATUS_EVENTS : "tracks lifecycle"
  ORDER_ITEMS ||--o{ ORDER_ITEM_ADJUSTMENTS : "audits edits"
  TABLE_SESSIONS ||--o{ BILLS : "settled via"
  BILLS ||--|{ BILL_ITEMS : "snapshots"
  BILLS ||--o{ PAYMENTS : "collects"
  BILLS ||--o{ DUE_RECORDS : "documents balance"
  RESTAURANTS ||--o{ DIRECT_SALES : "records owner sales"
  RESTAURANTS ||--o{ NOTIFICATIONS : "broadcasts"
  RESTAURANTS ||--o{ AUDIT_LOGS : "records history"

  RESTAURANTS {
    text id PK
    text slug UK
    text name
    text contact_phone
    text address
    integer monthly_fee_paisa
    text active_template_slug FK
    text status
    text created_at
  }

  USER_PROFILES {
    text id PK
    text phone UK
    text full_name
    text password_hash
    integer is_platform_admin
    integer is_active
  }

  RESTAURANT_MEMBERSHIPS {
    text id PK
    text restaurant_id FK
    text user_id FK
    text role
    text short_address
    text avatar_url
    text status
  }

  ORDERS {
    text id PK
    text restaurant_id FK
    text table_id FK
    text session_id FK
    integer order_number
    text status
    text created_by_user_id FK
    text picked_up_by_user_id FK
    text bill_id FK
    text idempotency_key
  }

  BILLS {
    text id PK
    text restaurant_id FK
    text table_id FK
    text session_id FK
    integer bill_number
    integer original_total_paisa
    integer final_total_paisa
    integer paid_amount_paisa
    integer due_amount_paisa
    text payment_status
    text created_by_user_id FK
  }

  PAYMENTS {
    text id PK
    text restaurant_id FK
    text bill_id FK
    integer amount_paisa
    text method
    text collected_by_user_id FK
    text collected_at
  }
```
