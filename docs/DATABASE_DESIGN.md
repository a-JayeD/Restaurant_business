# Database Design Specification — RasoiOS

## 1. Core Data Engineering Rules
1. **Monetary Precision**: Every monetary column is stored as an exact integer in minor units (`*_paisa BIGINT/INTEGER`, where `100 paisa = ৳1.00`), preventing floating-point rounding bugs.
2. **Price & Name Snapshots**: `order_items` and `bill_items` snapshot `item_name_bn`, `item_name_en`, and `unit_price_paisa` at transaction time. Editing or archiving a `menu_items` record never alters historical orders or bills.
3. **Soft Deactivation Only**: Financial entities (`orders`, `bills`, `payments`, `due_records`, `direct_sales`) cannot be deleted. Restaurants, employees, tables, and menu items use status/archive flags (`is_active`, `status`, `is_archived`).
4. **Idempotency Keys**: `orders.idempotency_key` and `payments.idempotency_key` enforce unique constraints per restaurant so double-taps on slow mobile connections never create duplicate charges.
5. **Triple Staff Attribution**:
   - `orders.created_by_user_id` — Waiter who took the order.
   - `orders.picked_up_by_user_id` — Waiter who picked up the ready dish from kitchen.
   - `payments.collected_by_user_id` — Employee who collected the cash/mobile payment.

## 2. Complete 20-Table Normalized Schema Summary

| # | Table Name | Purpose | Key Constraints & Indexes |
| :- | :--- | :--- | :--- |
| 1 | `system_settings` | Platform configuration & bootstrap lock | `key PRIMARY KEY` |
| 2 | `menu_templates` | Catalog of the 5 digital menu visual templates | `slug UNIQUE` (`classic`, `modern_cards`, `minimal`, `premium_dark`, `bengali_heritage`) |
| 3 | `restaurants` | Tenant master record, slug, fee, active template | `slug UNIQUE`, `status IN ('active','inactive','suspended')` |
| 4 | `user_profiles` | Universal phone identity & `scrypt` password hash | `phone UNIQUE` (normalized `+880...`) |
| 5 | `restaurant_memberships` | Maps user to restaurant with role & employment status | `UNIQUE(restaurant_id, user_id)`, `role IN ('owner','waiter','chef')` |
| 6 | `restaurant_tables` | Physical dining tables & current active session pointer | `UNIQUE(restaurant_id, table_number)` |
| 7 | `table_sessions` | Discrete customer dining visit from seating to empty | `status IN ('open','closed')`, FK `closed_by_user_id` |
| 8 | `menu_categories` | Bilingual menu sections & sort order | `idx_categories_restaurant_sort` |
| 9 | `menu_items` | Bilingual food/drink catalog, prices, images, availability | `price_paisa >= 0`, `is_available`, `is_archived` |
| 10 | `orders` | Individual waiter order ticket within a `table_session` | `UNIQUE(restaurant_id, idempotency_key)`, `status IN ('new','preparing','ready','picked_up','cancelled')` |
| 11 | `order_items` | Line items with price/name snapshots & customizations | `original_quantity`, `current_quantity >= 0` |
| 12 | `order_status_events` | Timestamped kitchen & pickup state transition log | FK `order_id`, `actor_user_id` |
| 13 | `order_item_adjustments` | Immutable audit log of quantity reductions during billing | `previous_qty`, `new_qty`, `reason NOT NULL`, `was_already_served` |
| 14 | `bills` | Consolidated invoice covering 1+ orders in a session | `bill_number`, `payment_status IN ('paid','partial','unpaid')` |
| 15 | `bill_items` | Finalized line-item snapshot attached to a bill | FK `bill_id`, `order_item_id` |
| 16 | `payments` | Individual payment receipts with collector attribution | `method IN ('cash','bkash','nagad','card','other')`, `idempotency_key` |
| 17 | `due_records` | Documented unpaid balances with mandatory reason | `due_amount_paisa > 0`, `reason NOT NULL` |
| 18 | `direct_sales` | Owner-recorded counter/takeaway sales outside waiter flow | `created_by_user_id` (Owner), `items_json`, `due_reason` |
| 19 | `notifications` | Realtime kitchen ready & ticket-adjustment alerts | `idx_notifications_restaurant_created` |
| 20 | `audit_logs` | Immutable security & financial audit trail | `action`, `entity_type`, `entity_id`, `metadata_json` |
