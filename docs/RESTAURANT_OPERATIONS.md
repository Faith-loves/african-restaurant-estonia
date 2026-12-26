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
