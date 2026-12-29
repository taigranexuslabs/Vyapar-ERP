# Vyapar ERP — Architecture, Requirements & System Design
Product: **Vyapar ERP** by Taigra Nexus Labs (SME ERP / business management software). First deployment: OM Digital Media, Janakpur; built to sell to other businesses.
Prepared 26 Dec 2026 at Hari's request. Status: SPEC ONLY — no code built yet. UI will be designed by Hari via ChatGPT (Prompt 1), then software built following those UI screenshots (Prompt 2).
**Theme: LIGHT MODE ONLY.** No dark mode in v1.

## 0. Context & problem
OM Digital Media Pvt. Ltd., Pirdi Chowk, Janakpurdham — print/tech shop (flex printing, 3D boards, machine sales/service/spare parts, 12 services). Current "software" is a Claude-made single HTML file by their 2D/3D designer: Claude artifact DB, localStorage fallback per browser, no backup/export, permanent deletes, shared PIN screen-lock. CEO is disappointed and asked Hari to build proper PC software. This spec replaces that tracker with a real, production-ready company management system.

## 1. Product scope
One system for the whole company: orders/jobs with ready + delivered/self-pickup tracking, order entry, billing & bill printing, advance payment, udharo (credit) tracking, purchases & sales totals, inventory, expenses, vendor & partner hisab, customers/CRM, staff & attendance, reports, import/export, backup, audit, user login with roles, offline + online database with sync, auto WhatsApp messages.
Out of scope v1: public customer website (separate), e-commerce, payroll tax filing, machine control. Phase 2 candidates in §17.

## 2. Users, roles & permissions matrix
| Capability | CEO/Owner | Manager/Accountant | Counter Staff | Designer/Operator | Delivery Staff |
|---|---|---|---|---|---|
| Dashboard totals, profit | ✅ | ✅ | own day only | ❌ | ❌ |
| Create/edit orders | ✅ | ✅ | ✅ | status only | ❌ |
| Mark ready / delivered / self-pickup done | ✅ | ✅ | ✅ | ready only | delivered only |
| Payments, advance, udharo receive | ✅ | ✅ | ✅ | ❌ | collect+record |
| Discount / price override | ✅ | ✅ (limit) | ❌ | ❌ | ❌ |
| Purchases, expenses, vendor pay | ✅ | ✅ | ❌ | ❌ | ❌ |
| Inventory adjust | ✅ | ✅ | view | view | ❌ |
| Partner investment/profit split | ✅ | ❌ (CEO only) | ❌ | ❌ | ❌ |
| Staff, attendance approve, salary view | ✅ | ✅ | own attendance | own attendance | own attendance |
| Users & roles admin | ✅ | ❌ | ❌ | ❌ | ❌ |
| Import/export, backup/restore | ✅ | export only | ❌ | ❌ | ❌ |
| Void entries (with reason) | ✅ | ✅ | request only | ❌ | ❌ |
| Audit log view | ✅ | ✅ | ❌ | ❌ | ❌ |
| WhatsApp templates/settings | ✅ | ✅ | send manual | ❌ | ❌ |
Rules: every action stamped with user + device + time; permission checks enforced in Rust backend, never only hidden in UI.

## 3. Feature requirements (functional)
### 3.1 Orders / jobs
- Order entry: customer (existing/new, phone required), service/product items (flex, board, print, machine, spare part, service job), size/qty/rate, design file reference, priority/emergency flag, due date/time, notes.
- Fulfilment type per order: **Self-pickup from store** OR **Delivery** (address, delivery charge, assigned delivery staff).
- Status lifecycle: `New → Design → Printing/Production → Ready → (Picked up | Out for delivery → Delivered)`, plus `On hold`, `Cancelled (void with reason)`. "Ready or not" must be visible at a glance: Ready badge + ready-since time + waiting list.
- Order board (kanban/list) filter by status, fulfilment, due today/overdue, staff; search by order no/customer/phone.
- Partial delivery/pickup per item; remaining qty tracked.
- Auto WhatsApp on Ready and on Delivered/Picked-up (§11).
### 3.2 Billing & bill printing
- Invoice from order (or direct sale): sequential invoice number (never reused), PAN/VAT fields per company registration, line items, discount, VAT if applicable, advance adjusted, balance due.
- Print: A4 invoice + thermal receipt (58/80mm) templates, company name/address/PAN, customer copy; reprint marked "Reprint".
- Estimates/quotations convertible to order/invoice.
### 3.3 Payments, advance & udharo
- Advance payment at order entry; partial payments; payment methods cash/bank/eSewa/Khalti/cheque with reference no; received-by user.
- Udharo ledger per customer: credit given, payments, running balance, aging (0-7/8-30/30+ days), credit limit + warning, udharo list for collection, WhatsApp reminder.
- Daily cash closing: expected vs counted, difference note, closed by user.
### 3.4 Purchases & sales (company buy/sell totals)
- Purchases: vendor, items, qty/rate, bill/reference no, paid/udharo to vendor.
- Sales: from invoices + direct sales; daily/monthly buy total, sell total, gross margin view (CEO/Manager).
- Expenses: category, amount, paid by/from account, receipt photo optional.
### 3.5 Inventory/stock
- Materials & products: opening stock, in (purchase), out (job usage/sale), wastage/damage entry, low-stock alert, stock valuation; size-based flex/media tracking optional phase 2.
### 3.6 Vendor & partner hisab
- Vendor ledger lina parne/tirna parne, payment history.
- Partner investment, withdrawal, profit-share % (CEO only).
### 3.7 Customers/CRM
- Customer profile, order/payment history, total business, baki, notes, WhatsApp opt-in flag.
### 3.8 Staff & attendance
- Staff profile, role, shift timing; attendance check-in/out (PIN or login), late/absent/leave, monthly attendance report, overtime note; salary advance record (full payroll phase 2).
### 3.9 Reports & dashboard
- Today: sales, collection, new orders, ready waiting, overdue, udharo due, attendance present.
- Monthly: income/expense, buy vs sell, top services/customers, staff performance (orders handled), VAT/PAN summary for auditor.
- Export every report Excel/CSV/PDF.
### 3.10 Import / export
- Import: customers, products/services, opening stock, opening udharo/vendor balances, old tracker data (CSV/Excel template with validation + error report, preview before commit).
- Export: full data Excel/CSV, PDF reports, database backup file; scheduled export optional.
### 3.11 Notifications
- In-app: order due, ready waiting >1 day, low stock, udharo overdue, sync failed.
- WhatsApp auto messages §11; manual wa.me fallback.
### 3.12 Settings
- Company profile, PAN/VAT, invoice prefix, tax rates, payment accounts, WhatsApp templates, printer setup, backup schedule, language (English/Nepali labels), date display AD with BS conversion shown where useful.

## 4. Screen-by-screen layout spec (EVERY screen)
Global layout (light mode): left sidebar nav (Dashboard, Orders, New Order, Billing, Payments/Udharo, Customers, Purchases, Sales, Inventory, Expenses, Vendors, Partners, Staff/Attendance, Reports, Import/Export, Settings, Audit Log), top bar (company name, global search, sync status pill Online/Offline/Syncing + pending count, notifications bell, user menu with role + switch user), content area max-width fluid, tables with sticky header, status pills with color+text (never color alone).
Each screen below: purpose / zones / fields / actions / states. All screens need empty, loading (skeleton), error (retry), and no-permission states.

1. **Login** — centered card on light background, logo, username, password, show/hide, login button, device name shown; error state wrong credentials; after login role-based landing.
2. **PIN quick-switch** — staff avatar grid + numeric PIN pad for counter; lock after inactivity (configurable 5-15 min).
3. **Dashboard** — KPI cards row (Today Sales, Collection, New Orders, Ready Waiting, Udharo Due, Present Staff), order status strip, due-today list, low-stock list, 7-day sales mini chart, sync/backup health card. CEO sees profit card; others don't.
4. **Orders list/board** — filter bar (status, pickup/delivery, date, staff, search), toggle List/Kanban, rows: order no, customer, item summary, due, fulfilment icon, status pill, advance/baki, actions (view, mark ready, print). Overdue row highlight.
5. **New Order / Order Entry** — two-column: left customer picker + items table (service, size, qty, rate, amount, add item), right summary card (subtotal, discount, VAT, total, advance input, baki auto), fulfilment toggle Self-pickup/Delivery (+address/charge if delivery), due date/time, priority, notes, Save / Save+Print / Save+WhatsApp.
6. **Order detail** — header order no + status stepper, customer card, items, payment history, timeline (every status change who/when), actions: advance status, receive payment, print bill, send WhatsApp, void (reason modal).
7. **Ready & Pickup/Delivery queue** — two tabs Ready for Pickup / Out for Delivery; big ready list with waiting time, collect payment + mark picked-up/delivered in one flow, signature/name of receiver field.
8. **Billing / Invoices list** — invoice no, customer, total, paid, due, print/reprint, void state.
9. **Invoice create/print preview** — A4 and thermal preview toggle, PAN/VAT block, advance adjusted, balance, print button, WhatsApp send bill (PDF) if API allows.
10. **Payments** — receive payment form (customer/order, amount, method, reference), today collection list by method/user.
11. **Udharo (Credit) ledger** — customer balances table with aging buckets, drill into customer ledger, record payment, credit limit edit (Manager+), reminder WhatsApp button.
12. **Customers list + profile** — search, add customer, profile tabs Orders/Payments/Udharo/Notes, total business, opt-in toggle.
13. **Purchases** — purchase entry (vendor, items, bill no, paid/udharo), purchase list, buy totals by month.
14. **Sales** — direct sale entry + invoice sales list, sell totals, buy-vs-sell comparison card.
15. **Inventory** — stock table (item, unit, qty, value, low-stock badge), stock in/out/adjust modal with reason, movement history.
16. **Expenses** — expense entry + list by category/month, receipt attachment.
17. **Vendors** — vendor list with tirna/lina balance, vendor ledger detail, pay vendor.
18. **Partners (CEO only)** — investment/withdrawal entries, share %, profit summary; hidden from other roles.
19. **Staff list + profile** — staff CRUD, role, shift, salary advance record.
20. **Attendance** — today board (present/late/absent), check-in/out, leave entry, monthly grid report + export.
21. **Reports** — report picker, date range (AD + BS display), preview table/chart, export Excel/CSV/PDF buttons.
22. **Import** — upload CSV/Excel, template download, column mapping, validation preview with errors, confirm import, import history/undo batch.
23. **Export & Backup** — export options, backup now, backup history, restore (CEO, confirm modal + typed confirmation), last backup status.
24. **WhatsApp centre** — template list (order ready, delivered, payment reminder, bill), message log (queued/sent/failed), opt-in list, manual send, API connection status.
25. **Settings** — company, tax/PAN-VAT, invoice, printers, payment accounts, sync server, language/date, security (session timeout).
26. **Users & roles** — user list, create/deactivate, role assign, PIN reset (CEO).
27. **Audit log** — filter by user/entity/date, before/after values, void records.
28. **Sync status/detail** — last sync, pending queue count, conflicts list needing decision, device list.
29. **Daily closing** — expected cash by method, counted input, difference, close day lock.

## 5. Data model (core tables)
All tables: `id UUID`, `created_at`, `updated_at`, `created_by`, `device_id`, `version` (int, for sync), `deleted_at` (tombstone, void-not-delete), `void_reason` where applicable. Money: integer paisa (NPR), never float.
- `users(id, name, username, password_hash, pin_hash, role, phone, active, last_login_at)`
- `customers(id, name, phone, address, pan, credit_limit_paisa, whatsapp_opt_in, notes)`
- `services_products(id, name, category, unit, default_rate_paisa, taxable, stock_tracked)`
- `orders(id, order_no, customer_id, status, fulfilment[pickup|delivery], delivery_address, delivery_charge_paisa, assigned_to, priority, due_at, ready_at, completed_at, receiver_name, subtotal/discount/vat/total_paisa, notes)`
- `order_items(id, order_id, service_id, description, size, qty, rate_paisa, amount_paisa, delivered_qty)`
- `order_status_history(id, order_id, from_status, to_status, user_id, at, note)`
- `invoices(id, invoice_no, order_id?, customer_id, issued_at, subtotal/discount/vat/total_paisa, advance_adjusted_paisa, status[issued|void], reprint_count)`
- `invoice_items(id, invoice_id, description, qty, rate_paisa, amount_paisa)`
- `payments(id, customer_id, order_id?, invoice_id?, amount_paisa, method, reference_no, received_by, received_at, type[advance|partial|full|refund])`
- `udharo_entries` = derived from invoices/orders minus payments; plus `credit_notes(id, customer_id, amount, reason)` — ledger always computed, never hand-edited balance.
- `vendors(id, name, phone, address, pan)`, `purchases(id, vendor_id, bill_no, purchased_at, total/paid_paisa)`, `purchase_items(...)`
- `sales` = invoices + `direct_sales(id, customer_id?, total_paisa, method, sold_at)`
- `inventory_items(id, name, unit, qty_on_hand, reorder_level, avg_cost_paisa)`, `stock_movements(id, item_id, type[in|out|adjust|wastage], qty, ref_type, ref_id, reason, user_id)`
- `expenses(id, category, amount_paisa, paid_from, paid_by, expense_at, receipt_path, note)`
- `partner_entries(id, partner_name, type[invest|withdraw|profit], amount_paisa, at, note)`
- `staff(id, user_id?, name, role_title, shift_start/end, joined_at, active)`, `attendance(id, staff_id, date, check_in, check_out, status[present|late|absent|leave|half], note)`, `salary_advances(id, staff_id, amount_paisa, at)`
- `accounts(id, name[cash|bank|esewa|khalti], opening_balance_paisa)` + daily closing `day_closings(id, date, expected/counted/difference_paisa, closed_by)`
- `whatsapp_messages(id, customer_id, template, payload_json, status[queued|sent|delivered|failed], provider_id, queued_at, sent_at, error)`
- `audit_log(id, user_id, device_id, entity, entity_id, action, before_json, after_json, at)`
- `sync_outbox(id, entity, entity_id, operation, payload_json, version, queued_at, attempts, last_error)`, `devices(id, name, last_sync_at)`, `settings(key, value_json)`
Relations: customer 1-N orders/invoices/payments; order 1-N items/status history; vendor 1-N purchases; staff 1-N attendance. Foreign keys enforced; invoice/order numbers unique per company, generated server-side when online, device-prefixed provisional number offline reconciled on sync (display number never changes after print — see §8).

## 6. Architecture — React + Rust
**Chosen: Tauri desktop app (React+TypeScript UI, Rust core) on shop PCs + Rust Axum sync server + PostgreSQL online, SQLite offline on each PC.**
- Frontend: React 18 + TypeScript + Vite, Tailwind CSS (light theme tokens), TanStack Query/Table, React Hook Form + Zod validation, i18n (en/ne labels).
- Desktop shell: Tauri 2 (Rust) — small installer, native printing/file access, auto-update; runs on Windows shop PCs. Same React build can run in browser on LAN as fallback.
- Rust core (shared crate): business rules, money math, invoice numbering, sync engine, SQLite via sqlx/rusqlite, Argon2 password/PIN hashing, audit writing. UI never computes totals alone — Rust validates.
- Sync server: Rust Axum REST API + PostgreSQL, hosted on shop server PC on LAN and/or small cloud VPS; HTTPS, JWT/device tokens. Shop keeps working fully offline; server is for sync/backup/WhatsApp sending.
- Why not Electron: heavier, more RAM on old shop PCs. Why not web-only: offline + printing + file backup are first-class here. Alternative if CEO wants browser-only: same React + Axum + Postgres on LAN server, SQLite replaced by IndexedDB — weaker offline, not recommended.
- Repo layout: `apps/desktop` (Tauri+React), `crates/core`, `crates/sync-server`, `packages/ui`, migrations, seed, docs. CI builds Windows installer.

## 7. Offline + online database & sync design
- Local SQLite is source of truth on each PC; every write goes to DB + `sync_outbox` in one transaction.
- Sync push: outbox batches to Axum `/sync/push`; pull: `/sync/pull?since=cursor` with server change feed. UUIDs prevent ID collisions; `version` + `updated_at` + device_id on every row.
- Conflict rules per entity: payments/attendance/stock movements = append-only, never conflict; order status = latest timestamp wins but status history keeps both; editable fields (customer phone, notes) = last-writer-wins with audit; money fields on issued invoice = immutable, correction via credit note/void only; stock qty = sum of movements, never overwritten.
- Tombstones sync deletes/voids; no hard delete of business records.
- Retry with backoff, queue survives restart, sync pill shows Online/Offline/Syncing/Pending N/Conflict; conflicts needing human decision listed in Sync screen (CEO/Manager resolves).
- Clock skew: server time authoritative on sync; offline timestamps kept as device time + flagged if skew >5 min.
- Provisional offline invoice numbers: `deviceprefix-serial`, server assigns final sequential number on sync; printed bill shows provisional only if offline, final number stored and shown on reprint — CEO must approve this flow or require online for invoice issue.

## 8. Auth & security
Per-user login (username+password, Argon2), PIN quick-switch for counter (PIN only unlocks that user's session, rate-limited), role permissions enforced in Rust, session timeout + lock, device registration/revoke, TLS for sync, encrypted backup files, secrets in env/credential store never in code, audit log for login/void/export/restore, automatic lock on attendance/admin screens. WhatsApp/API tokens server-side only.

## 9. Printing
A4 invoice PDF generated in Rust/React print view; thermal ESC/POS via Tauri printer access or browser print fallback; printer selection in Settings; test print; reprint watermark + count; bill format must match OM's current bill + PAN/VAT rules — confirm with CEO/auditor.

## 10. Backup, restore, deployment, updates
- Backup: nightly SQLite/Postgres dump + attachments to external drive and encrypted cloud copy; retention 30 daily + 12 monthly; restore drill monthly; backup status on dashboard (red if >48h old).
- Deployment: installer on counter/design PCs, sync server on shop server PC (Docker) + optional cloud VPS; UPS recommended; LAN first, internet optional.
- Updates: signed Tauri updater, staged (one PC first), DB migrations backward-compatible, rollback plan + pre-update backup.
- Data rescue: import old Claude tracker data via CSV/Excel or manual opening balances; verify totals with CEO; parallel run 2 weeks before cut-over.

## 11. Auto WhatsApp messages
- Use **official WhatsApp Business Cloud API** (Meta) with approved template messages: order confirmed, order ready for pickup, out for delivery, delivered/picked up, payment received, udharo reminder. Customer opt-in recorded; messages queue offline and send when online; log status per message.
- Fallback: manual `wa.me` click-to-send from customer/order screen (staff presses send).
- **Warning:** unofficial WhatsApp automation (scraping/bulk sender tools) risks permanent number ban — do not use for OM's business number.
- Needs: WhatsApp Business number, Meta app + template approval, per-message cost budget — CEO decision.

## 12. Nepal context
Currency NPR (रु), paisa-integer math, PAN/VAT as per registration (confirm), Nepali + English UI labels (e.g. Udharo/उधारो, Baki/बाँकी, Ready/तयार), AD dates stored, BS date shown alongside in reports/invoice if CEO wants, phone validation Nepali mobile, eSewa/Khalti/bank payment methods, fiscal year Shrawan–Ashadh report option.

## 13. Non-functional requirements
Start <3s on old i5/6GB PC; order entry <1 min; search <300ms local; works 100% offline for orders/billing/payments/attendance; 5+ years data; Windows 10/11; light mode only, readable at counter distance, keyboard shortcuts for order entry/payment; accessibility: contrast AA, focus states, status never color-only.

## 14. Testing & verification plan
- Unit (Rust): money/VAT/udharo balance/invoice numbering/status transitions.
- Integration: order→invoice→payment→udharo flow; import validation; print templates A4+thermal.
- Sync tests: two devices offline edit same order, append-only payments merge, tombstone propagation, provisional invoice numbering, queue retry after kill/restart, clock skew.
- Offline acceptance: pull network cable, full day workflow, reconnect, verify server totals match.
- UAT checklist with CEO/staff: every screen in §4 walked through, real bill printed, WhatsApp template received, backup restored on spare PC, attendance day closed, daily closing matched cash.
- Production readiness: signed installer, backup+restore proven, roles tested per matrix §2, audit log checked, training done, support contact + update process agreed.

## 15. Phased roadmap
- **MVP (phase 1):** login/roles, orders+ready/pickup/delivery, order entry, billing+print, advance/udharo/payments, customers, purchases/sales totals, inventory basic, expenses, vendor, staff+attendance, dashboard/reports, import/export, backup, audit, offline SQLite + LAN sync, manual WhatsApp.
- **Phase 2:** official WhatsApp API automation, partner profit automation, payroll, BS calendar reports, customer order-tracking link, multi-branch, advanced stock (size-wise media), analytics.

## 16. Risks & assumptions
Old data may be unexportable from Claude artifact (manual opening balances fallback); WhatsApp API approval/cost; printer model unknown; shop PC/server hardware + UPS budget; staff training/change resistance; invoice numbering offline flow needs CEO approval; PAN/VAT status unconfirmed.

## 17. Open questions for CEO
1. How many PCs/staff daily? 2. Migrate old data or opening balances? 3. PAN only or VAT? Auditor? 4. Printer A4/thermal, current bill format? 5. Who sees partner/profit? 6. WhatsApp Business number + API budget? 7. Delivery area/charge rules? 8. Staff shifts/leave/salary rules for attendance? 9. Credit/udharo limit policy? 10. Server PC + UPS + backup drive budget?
