# Restaurant operations

## Menu management

- Traditional Soups is a separate standard category. The prior taxonomy is projected into this category without changing saved prices, images, availability or order history. Pepper soups remain Starters.
- All four menu views use the shared category configuration. Custom category IDs are stable; their labels and order can be changed. Reassign foods before deleting an empty custom category.
- Bulk availability changes existing active foods only. Archived, retired, add-on-only and unpriced foods are protected; today's selection is intentionally independent.
- The menu maintenance tools remain collapsed and are not required for the new menu view. A new category or add-on is saved to the server-managed settings document by a permission-checked API. No direct browser write or separate database migration is required for the API.
- Existing dish-specific add-on amounts are preserved until a global price is saved for that item. If they differ, the admin sees that prices vary. A pure availability change preserves the old price(s); deleting an add-on stores a tombstone so legacy records cannot republish it. New orders and checkout use the same canonical configuration. The existing dietary rules, per-portion extra quantities and independent sizes are retained.

## Payment tracking

- Payment, method, payment date, delivery charge, VAT amount and individual dated refunds can be recorded in food order and request details. Catering and gift requests additionally need an agreed service amount before being marked paid. Payment and operational status remain separate.
- These controls record actual payments/refunds; they do not process or transfer money. Existing records are not assumed paid. A food order's saved subtotal is authoritative; its updated delivery charge appears in the customer order history.
- Financial corrections are version-checked against the previously saved financial value and are recorded in the order's private financeHistory subcollection.
- VAT is the actual receipt amount entered by staff, not an assumed rate. The sales summary reports gross recorded receipt VAT, before refund adjustments; it is not a statutory VAT return.
- Sales, delivery charges and receipt VAT are grouped by payment date; refunds by each refund date. Counts are grouped by creation date. Dates use Europe/Tallinn, weeks start Monday, and unrecorded payment/VAT records are identified.
- The daily/weekly/monthly/custom range filters the overview. To filter the order list by the same dates, tick the checkbox; payment, method, status and text search also filter the list.
- No existing customer orders, payments, menu prices or live data were modified by the implementation itself.

## Deployment

The server API uses the existing Firebase Admin environment variables. Deploy the application with the existing project configuration. The updated Firestore rules explicitly disallow direct browser access to the menu operations settings document; publish those rules as a separate Firebase rules deployment. All new sensitive mutations use permission-checked server endpoints; no new client write permissions are needed.

### Admin/customer synchronization and opening hours (December 2026)

- The live catalogue is derived from saved menu records plus versioned global overrides. No migration, imports, pricing resets or food-record rewrites are required on deployment.
- A name-only or availability-only change preserves per-food prices (including differing legacy prices). Newly discovered extras without a single confirmed price remain pending until the administrator sets a global price.
- Existing separately named portions remain independent. Matching saved product sizes and new administrator-defined sizes are available with independent prices and quantities. Drink volume rows can be toggled together or separately.
- The same catalogue resolver runs in customer menu, Today's Menu ordering, cart editing and server checkout. A stale cart cannot order deleted/disabled extras or silently confirm a changed price.
- Food and add-on ordering is stored in the versioned settings document, not individual menu records. Drag handles support mouse, touch and keyboard. Reordering while search is active is disabled to avoid unintentionally changing hidden rows.
- Opening hours are saved as a separate nested property of the existing public settings document, preserving contact info and other settings. Default is 09:00–23:00, Monday through Sunday, in Europe/Tallinn. Holiday dates and breaks have selectable display locations. These are display notices, not automatic order cutoff rules.
- Bulk availability enables all saved, non-archived foods with at least one positive portion price. Other portions remain unorderable until priced; unpriced foods are explicitly reported and protected. Today's Menu selection is unchanged.
- Cancelled/declined unpaid orders show Cancelled / No Payment. Recorded payments and refunds are not erased when an order is cancelled.
- Run `node scripts/verify-admin-sync.mjs` together with the existing verification scripts. The new suite covers global extras, aliases, independent variants, order, opening hours and pointer gestures.
