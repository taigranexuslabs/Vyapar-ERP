# Prompt 2 — Build Software From UI Screenshots (copy-paste)
Hari: attach the ChatGPT UI screenshots + `OM-Software-Architecture-and-Requirements.md`, then copy everything inside the code block.

```text
You are a senior full-stack engineer. Build "Vyapar ERP", production-ready desktop SME ERP / business-management software by Taigra Nexus Labs, first deployed at "OM Digital Media", a printing/tech shop in Janakpur, Nepal. I am attaching: (1) UI design screenshots for every screen — follow them exactly for layout, colors, components and labels; (2) the architecture & requirements document — follow it for features, data model, sync and verification. If screenshots and document conflict on visuals, screenshots win; on behavior/data, the document wins. Ask me only if something is truly ambiguous; otherwise build.

ATTACH HERE BEFORE SENDING:
[ ] UI screenshots (all screens, light mode)
[ ] OM-Software-Architecture-and-Requirements.md

TECH STACK (fixed)
- Frontend: React 18 + TypeScript + Vite + Tailwind CSS, LIGHT MODE ONLY (no dark mode, no theme toggle).
- Desktop: Tauri 2 (Rust core) for Windows shop PCs; same React build must also run in browser on LAN.
- Backend: Rust — shared core crate for business rules/money/validation, Axum sync server API.
- Database: SQLite offline on each PC (source of truth locally) + PostgreSQL online on sync server.
- Sync: outbox queue, UUIDs, version + updated_at + device_id per row, tombstones for void/delete, append-only payments/attendance/stock movements, last-writer-wins only where the architecture doc allows, retry with backoff, sync status UI (Online/Offline/Syncing/Pending/Conflict). App must work 100% offline for orders, billing, payments, attendance.
- Auth: per-user login, Argon2 password/PIN hashing, roles CEO/Manager/Counter/Designer/Delivery enforced in Rust backend (not just hidden UI), PIN quick-switch, session lock.
- Money: integer paisa, never float. Currency NPR. English + Nepali labels (Udharo/उधारो, Baki/बाँकी, Ready/तयार). PAN/VAT fields configurable.

FEATURES TO BUILD (all of them, no placeholder screens)
Orders with status lifecycle New→Design→Printing→Ready→Picked up (self-pickup from store) or Out for delivery→Delivered, ready queue, order entry with items/size/qty/rate, fulfilment type, due date, priority; billing with sequential invoice numbers, A4 + thermal (58/80mm) bill printing and reprint marking; advance payment, partial payments, udharo credit ledger with aging and credit limit; purchases and sales with buy/sell totals; inventory with low-stock alerts and stock movements; expenses; vendor ledger; partner investment (CEO only); customers/CRM; staff management and attendance (check-in/out, late/absent/leave, monthly report); dashboard and reports with Excel/CSV/PDF export; data import (Excel/CSV with validation preview and error report) and export; backup/restore with schedule and status; audit log with void-not-delete (reason required, before/after values); daily cash closing; settings (company, PAN/VAT, printers, payment accounts, sync, language); users & roles admin; sync status/conflict screen.
WhatsApp: official WhatsApp Business Cloud API only, template messages for order ready / delivered / payment received / udharo reminder, customer opt-in, offline queue, message log with sent/failed status, manual wa.me fallback. Never use unofficial WhatsApp automation.

QUALITY RULES
- No fake/demo data in production paths; seed only clearly-marked dev data behind a flag.
- Every screen: empty, loading, error and no-permission states; form validation with clear messages; confirm modals for void/restore.
- Totals, balances and invoice numbers computed/validated in Rust core, not only in React.
- Migrations for SQLite and PostgreSQL; backward-compatible updates; signed installer + auto-update plan.
- Secrets in environment/credential store, never in code. TLS for sync. Encrypted backups.

VERIFICATION (do all, report results)
1. Unit tests: money/VAT/udharo balance/invoice numbering/status transitions.
2. Integration: order→ready→pickup/delivery→invoice→advance/udharo→payment flow; import validation; print A4 + thermal.
3. Sync tests: two devices offline, conflicting edits, append-only payments merge, tombstones, kill/restart with pending queue, reconnect and verify totals match server.
4. Offline test: full workflow with network disabled, then sync.
5. Role tests: each role can/cannot do exactly what the permissions matrix allows.
6. Backup + restore on a clean machine, verify data.
7. Build Windows installer and list exact run/build commands.

DELIVERABLES
Working repo with README (setup, run, build, deploy sync server, backup/restore, update), database migrations, seed for first CEO user (forced password change), test report against the verification list above, and a short list of anything you could not complete with reasons. Build in phases but do not stop at a demo: MVP must cover login, orders, billing/print, payments/udharo, customers, purchases/sales, inventory, expenses, vendor, staff/attendance, reports, import/export, backup, audit, offline+sync.
```
