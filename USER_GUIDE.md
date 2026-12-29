# Vyapar ERP User Guide

This guide covers setup, sign-in, navigation, common workflows, and the current limits of this application. Some screens are connected to saved records but are not yet full accounting or operational workflows; read **Current feature status and limitations** before using them for live business decisions.

## 1. Start the application

### Requirements

- Node.js 24 or newer
- A Supabase project
- The project dependencies installed with `npm install`

### Configure the server

1. In Supabase, run [`server/schema.sql`](./server/schema.sql) in the SQL Editor. If the database was already initialized, rerun the latest script to install the transactional purchase, order, and stock functions.
2. Create a root `.env` file if one does not already exist. Set these server-only values:

   ```text
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<server-only-service-role-key>
   PORT=3001
   CORS_ORIGIN=http://localhost:3000
   JWT_SECRET=<long-random-secret>
   ADMIN_PASSWORD=<initial-admin-password>
   ```

3. Keep `.env` private. Never put the Supabase service-role key or JWT secret in a `VITE_` variable, source file, or public repository.
4. Start the development frontend and API:

   ```powershell
   npm install
   npm run dev:all
   ```

   Open `http://localhost:3000`. The frontend sends `/api` requests to the API on port `3001`.

For production, build the frontend with `npm run build`, then run `npm start`. The server hosts both the API and built application on port `3001`.

### Sign in

- Username: `admin`
- Password: the `ADMIN_PASSWORD` value present when the server first creates the admin account.

Changing `ADMIN_PASSWORD` after the admin account has been created does not change that account's password. The application uses role-based server permissions, an 8-hour JWT, and automatic sign-out after 10 minutes without activity.

## 2. Navigate the application

- Use the left sidebar to open a screen. Each screen has a direct URL, such as `/orders` or `/products`; browser Back and Forward work after navigation.
- Use the top search box to find and open an available screen. It searches screen names, not business records.
- The activity/history button opens the Audit Log when your role has access.
- On a narrow display, use the menu button to open the sidebar.
- Tabs unavailable to your role are hidden. The API also checks permissions, so hiding a tab is not the security boundary.
- Use **Log out** in the top-right user menu to end your session.

## 3. Common workflows

### Create an order

1. Open **Products** and add an active catalog product if you want to select it in an order.
2. Open **New Order**. Select an existing customer to fill their name and phone, or enter a new customer's details. Choose a delivery date and select **Mark as Udharo** only when the order should be included in the credit ledger.
3. Select a catalog product or leave **Custom item** selected. Enter the item name, quantity, and rate. Add or remove item rows as needed.
4. Under **Payment received now**, add one line for each method used (for example, Rs 500 Cash and Rs 500 eSewa). Enter a transaction or cheque reference when available. The collected amount cannot exceed the order total; the remaining amount becomes due.
5. Choose **Save** or **Save & print**. The order, invoice, and any payment receipts are saved together. Use **View order** or **View invoice** in the confirmation message to open either list; **View all orders** also opens the Orders list.

In **Orders**, use the payment action or open order details and select **Record payment** to take a later partial payment. Split it across methods if needed. The server rejects payments above the remaining due and atomically updates the order, invoice, receipt ledger, and Udharo balance. Paid amounts are no longer edited directly. Payment receipts are immutable, and orders with recorded receipts cannot be deleted. Make-to-order raw materials are deducted when the order enters **Printing**; tracked finished-product stock is deducted when it reaches **Ready**. Changing an order to **Delivered** or **Picked up** completes it, and a completed order can still receive a payment.

### Maintain products and stock

- **Inventory / Stock** stores raw materials. For roll items, set Unit to **roll** and enter length per roll and length unit (ft, in, yd, m, cm, or mm). Enter **On hand** as the number of rolls and **Value** as their combined value. Their cost per length is `Value ÷ (roll count × length per roll)`.
- In **Purchases**, record the supplier bill once: choose or enter the vendor, enter bill number/date, add existing Inventory items or create new ones on the bill, and enter each supplier purchase unit, quantity, package size in the Inventory stock unit, and cost per package. The form calculates stock received and cost per stock unit (for example, one 10-litre bucket costing Rs 3,077 adds 10 litres at Rs 307.70 per litre). The bill total is calculated from item costs minus any discount. Saving the bill creates the purchase record, increases each item's on-hand quantity and value, and updates or creates the vendor's paid/payable totals together. Vendors and Inventory are view-only; new records and stock receipts go through a bill. Use **Edit purchase bill** to atomically reverse and repost a posted bill, including its stock and vendor balances; the edit is blocked if any affected Inventory item has changed since that bill. Each edit is recorded in the audit history. Posted bills cannot be deleted.
- In **Products**, add the material recipe and enter the quantity of each Inventory item used per product. The cost price is calculated from the recipe and inventory unit costs.
- Choose **Track stock: No** for make-to-order products. The recipe is snapshotted when an order is created; when the order enters **Printing**, linked Inventory materials are checked and consumed atomically. Roll stock is reduced fractionally by the material length used, inventory value is reduced by the corresponding average cost, and stock status is recalculated from the reorder level. Custom, untracked materials affect cost only.
- Choose **Track stock: Yes** for finished goods. Increasing **Stock on hand** represents production: linked Inventory materials are checked and consumed atomically, and then the order deducts the finished-product quantity when it reaches **Ready**. For example, producing 100 ft of a banner consumes 100 ft of its roll material (one roll if that roll contains 100 ft). Decreasing finished stock does not return materials. Existing stock is preserved when other product fields are edited; it is not retroactively charged against Inventory. Products without linked Inventory materials can still be stocked manually.
- If raw material is insufficient, production cannot be recorded by increasing finished stock, and a make-to-order order cannot enter Printing; restock or adjust its Inventory record first. Orders already in the system before this workflow was installed do not contain a saved material recipe and will not consume materials retroactively.

### Close the day

1. Record order receipts in **New Order** or **Orders → Record payment**. Receipts appear automatically in **Payments**.
2. Open **Daily Closing**. It totals saved payment records by method for the current Kathmandu business date; only the Cash total is compared with the cash drawer count.
3. Enter the physical cash count and an optional difference note, then select **Close day**.
4. The saved close is read-only. New order receipts and payments are blocked for the rest of that business date after closing.

The expected cash does not yet include opening float, cash expenses, refunds, or other drawer movements.

### Find and maintain records

Most table screens provide search, date and/or amount filters, sorting, record details, and add/edit controls. Where enabled, delete asks for confirmation and removes the record from normal lists using a soft-delete marker.

Some screens have custom actions. Use the record detail view when an action is labelled **View**. Do not treat a generic “action completed” message as proof that an external service or financial transaction was completed; see the limitations below.

## 4. Screen reference

| Screen | Current use |
|---|---|
| Dashboard | Live summaries calculated from saved orders, payments, staff, attendance, and backup records. Udharo Due is derived from unpaid order balances. Change Today / Week / Month to change the date range. |
| Orders | Search saved orders by order number, customer, item, or phone; view order lines and receipt history; record one or more partial-payment methods; and edit order status or Udharo selection. Payment method totals are shown beside Paid. Receipts update invoice and due amounts immediately. Orders with receipts cannot be deleted. |
| New Order | Search saved or previously ordered customers by name or phone, select one to fill in their details, or enter a new customer. Create an order with line items and split any amount collected now across Cash, Bank Transfer, eSewa, Khalti, Card, or Cheque. Remaining amount becomes due. |
| Billing | Shows invoices created atomically with new orders, including any advance and remaining due. Invoice fields are read-only; bill status can be changed and invoices can be printed. |
| Payments | Read-only receipt ledger for order payments. Shows totals by method, cash vs digital collections, receipt/order/invoice links, references, and the staff member who recorded each payment. Record receipts from New Order or Orders, not directly in this screen. |
| Udharo | Read-only customer ledger grouped only from orders explicitly marked **Udharo: Yes** with an outstanding balance. View order-level totals, paid/due amounts, and aging; update payments or the Udharo choice from Orders. Credit limits are not configured. |
| Customers | Directory combines saved customer profiles with customers found in orders. Order counts, total business, outstanding balance, latest order, and order history are derived from orders; contact numbers and WhatsApp opt-in are maintained in saved profiles. Orders are matched to profiles by normalized phone number, or by name when a phone is unavailable. Removing a saved profile does not delete historical orders. |
| Purchases | One workspace with Purchase bills, Vendors, and Inventory sections. Saving a supplier bill updates its linked Inventory stock and vendor paid/payable totals in the same transaction. |
| Sales | Automatically lists all completed orders (Delivered or Picked up) by default, with an optional Kathmandu business-date filter and invoice, total, paid, and due amounts. Catalog product revenue, cost, and gross profit are summarized below. Collections remain in Payments. |
| Products | Maintain the catalog used by New Order and tracked stock. |
| Inventory | Within Purchases, view finished-product stock and raw-material quantities. Receive raw stock by recording a supplier bill; production and orders update linked stock automatically. |
| Expenses | Maintain expense-like records. |
| Vendors | Within Purchases, view vendor contact details and paid/payable balances, updated by purchase bills. |
| Partners | Maintain partner-like records; available to CEO only. |
| Staff | Maintain staff-like records. |
| Attendance | Maintain attendance-like records. |
| Reports | Maintain report metadata and use the generic download action. |
| Import | Maintain import-batch-like records. |
| Backup | Maintain backup-like records. |
| WhatsApp | Maintain message-like records. |
| Settings | Load and save the company profile. The displayed system preference controls are not yet configurable. |
| Users & Roles | Shows a notice that account listing, creation, and role assignment are not implemented. |
| Audit Log | Shows actual recent server audit records (up to 200). |
| Sync Status | Shows a sync control and status display; actual data synchronization is not implemented. |
| Daily Closing | Shows today&apos;s saved payment totals by method, compares counted cash with cash payments, and records one close for the Kathmandu business date. |

## 5. Current feature status and limitations

The project has working authentication, role checks, routing, generic saved-record CRUD, settings persistence, dashboard aggregation, and transactional order, finished-stock, and make-to-order material-consumption paths. The current schema stores most business areas as generic arrays of text values; a screen that can add and edit rows is not necessarily a complete accounting workflow.

The following are important limitations before using this application for live operations:

- **This is not yet a full double-entry accounting system.** Order receipts are linked to orders and invoices, but refunds/reversals, bank reconciliation, non-order receipts, and cash expenses/drawer movements are not implemented. Existing payments and order advances created before method tracking remain visible as legacy/unlinked amounts; their historical method cannot be inferred. Customer totals and balances are derived from orders. Udharo is derived from marked order due amounts and cannot be edited separately.
- **Sales** includes completed orders only; standalone/direct sales that are not created as orders are not tracked in the automatic Sales screen.
- **Orders created before invoice generation was added** are not automatically backfilled into Billing.
- **Import** has no file upload, column mapping, validation preview, or data import. Its generic status action only changes a row status.
- **Backup / Restore** does not create, download, or restore a database backup. The current backup-related action response is a placeholder.
- **Sync Status** reports that synchronization is not configured; records are not synchronized between devices.
- **WhatsApp** is not connected to WhatsApp Business or a messaging provider. A queued/status action is not a delivered message.
- **Daily Closing** calculates totals from saved payment receipts by method, but the app does not yet track opening cash float, cash expenses, refunds, or other drawer movements. Expected cash is therefore recorded Cash receipts only; it is not a complete cash reconciliation. Closing blocks new order receipts and payments until the next business day.
- **Reports** does not generate PDF/Excel reports. Its generic Download action returns a text record.
- **Users & Roles** does not administer login accounts. The server bootstraps the initial admin account, but there is no user-management API in this version.
- **Settings** persists the company profile. The listed printer, language, date, timeout, and offline-sync preferences are display-only.
- Data tables show saved records only; new installations start with empty lists.

For financial, stock, and compliance decisions, verify records independently until the corresponding workflow is fully implemented and tested. Never treat a placeholder status or success message as evidence of a real backup, import, sync, payment, or message.

## 6. Role access

The server enforces access by role. CEO has full access; Manager has most operating screens but not partner or user administration; Counter, Designer, and Delivery roles receive narrower access. The visible sidebar reflects these permissions. Restore remains CEO-only even where the Backup screen is visible to a Manager.

## 7. Data and security notes

- The application stores business records in Supabase; it does not migrate the old local SQLite data.
- The backend uses the Supabase service-role key. Keep it only in the server environment.
- Deleted entity rows are soft-deleted and omitted from normal lists. Order deletion/completion has additional server-side checks.
- Audit Log displays the latest 200 records available to the signed-in role.
- Exported/printed content may contain business or customer information; handle it as confidential data.
