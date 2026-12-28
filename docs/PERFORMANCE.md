# Performance changes

- Generated 59 WebP assets: 43,891,333 bytes of source images became 13,852,712 bytes (68% smaller). Original photographs remain in public/images for recovery and existing links. These are asset sizes, not a measured page-speed score.
- Local and Cloudinary menu images now use responsive Next.js image optimization. Other existing image hosts retain their original fallback behavior.
- The welcome screen retains sign-in, signup and guest access. The artificial 1.8-second delay is removed; page content can render behind the welcome overlay while the session is checked. The timeout now clears the page visibility marker.
- The cart and meal editor load when requested. The cart stays mounted after first opening so closing it to edit an item preserves editor state.
- Homepage gallery/preview data is selected on the server instead of importing the complete menu catalogue into those client components.
- Public settings retain one database subscription across public-page navigation.
- Checkout reads unique menu records in one batch and sends both email notifications concurrently. Server price and availability validation, separate order lines, and email failure status are retained.

## Local commands

Use Node.js 22 or newer (required by the existing Firebase Admin dependency), then run:

```sh
npm ci
npm run lint
npx tsc --noEmit
node scripts/verify-orders.mjs
npm run build
```

The checkout verification uses mocks and never submits real orders or sends real emails. It checks database pricing, repeated meal lines, unavailable meals, malformed items and email failures.

`node scripts/optimize-images.mjs` generates web versions of new large images and updates matching source references. It preserves originals and pre-existing WebP files. The generated asset mapping is recorded in image-optimization-results.json.

The production build needs the restaurant's Firebase, Cloudinary and email environment configuration. No credentials are included in this folder. Live account, guest checkout and admin flows still need verification against the configured project before deployment.

## Verification result

- TypeScript: passed with Node 24 and the exact package-lock dependencies.
- Checkout regression checks: passed.
- Image validation: all 59 generated WebP files decoded successfully, and all originals remain present. Representative food/hero images were visually compared.
- Repeat image generation: preserved the same 59 mappings and byte totals.
- Production build: compilation and TypeScript passed; page-data collection stopped because FIREBASE_ADMIN_PROJECT_ID is absent. Live performance and complete checkout/admin flows have not been measured or verified against production.

## Faster menu editing

- Menu saves close after Firestore confirms the write; old Cloudinary image cleanup runs independently.
- New menu photos larger than 200 KB are resized to at most 1600 px and converted to WebP before upload. Compression overlaps the upload-authorization request. Unsupported conversion or a larger result falls back to the original file.
- The menu manager requests 80 px thumbnails. The editor uses a responsive optimized preview for local and Cloudinary images, while preserving local file previews and other image hosts.
- Regression verification: `node scripts/verify-menu-edits.mjs` covers text-only edits, deferred cleanup, rejected writes, resize/compression and conversion fallback. Tests use mocks; live timing still requires the configured Firebase project.

## Follow-up performance and SEO audit (December 2026)

- The entry chooser is no longer a loading screen and does not hide the public page while Firebase initializes. Sign In, Create Account and Continue as Guest remain available once session checking finishes.
- Both brand fonts use variable-weight files via Next Font. Only the main route hero preloads; the navigation logo loads eagerly without a competing preload.
- Menu catalogue browsing and search are available immediately while live menu data loads. Prices and ordering remain disabled until a server snapshot is confirmed; a cached snapshot alone is not sufficient. Today's Menu waits for actual current availability. Missing database menu records cannot be ordered from seed data.
- Sitemap includes Today's Menu and Gallery. Homepage avoids a duplicate brand title, Today's Menu has dedicated sharing metadata, and restaurant JSON-LD links to the menu.
- Existing optimized images remain in use; all local image references resolve.

## One-time approved order cleanup

An owner-only action in Admin → Orders & Requests removes only the 13 individually approved historical test references and their matching admin notifications, in one Firestore transaction. The exact retained Kelvin order must exist and match his name before deletion is allowed. No customer accounts, catering requests, other orders, or analytics events are deleted. Repeat execution is safe (zero matching orders). It requires explicit confirmation and does not run automatically on deployment. The regression test uses mock database records and does not write to production.

The local environment lacks production Firebase credentials. The live owner must execute the cleanup from the deployed admin dashboard. GA4 historical test events are not Firestore order records and are not removed by this action.

## Firebase free-tier read budget (December 28, 2026)

- Interactive menu pages share one live catalogue subscription per browser session. Configuration requests read only the settings document; connected pages use the live revision signal with a 30-minute reconciliation fallback. Actual revisions still refresh immediately. Hidden tabs do not actively poll.
- Menu configuration saves always authorize and check the current version. Reordering and ordinary price/availability changes do not rescan the food catalogue; new names/size labels and structural changes still validate against current server records. An identical settings save does not write or increment the revision. Bulk availability uses paginated transactional reads, not an initial full scan followed by a second read of every item. Only changed records are written.
- The admin bell keeps its three-minute visible-tab freshness check, but normally reads only one or two private, role-scoped revision markers and the current authorization document. On a new revision, initial load, opening a reasonably stale list, or a 30-minute reconciliation, it fetches the current latest 50 notifications. Revision markers are created/updated atomically with real notification events/read receipts or explicitly approved cleanup, not by a deployment or a migration. The existing deny-by-default rules protect those documents. Read receipts remain per user.
- For illustration, an eight-hour owner tab with 50 notifications and no new events previously used about 8,160 reads (160 × 51). With two marker documents and 30-minute full reconciliation, roughly 1,280 reads (160 × 3 + 16 × 50) are expected, before user-triggered refreshes or other features. These are modeled read counts, not measured production usage. Transaction retries and rule-dependent Firestore reads can add cost.
- Keep checkout's authoritative price, availability and permission checks. Never use cached prices to approve orders, weaken access rules, or overwrite manually saved menu data to reduce reads.
- Monitor the [project Firestore Usage](https://console.firebase.google.com/project/african-restaurant-estonia/firestore/usage) daily after a rollout. Investigate at 35,000–40,000 reads/day (70–80% of Spark's 50,000 free daily document reads); traffic, admin tabs and listener reconnects all matter. Free usage is finite, so no implementation guarantees uninterrupted service under unlimited traffic. Do not activate billing without the owner's decision.
- Regression commands: `node scripts/verify-menu-quota.mjs`, `node scripts/verify-notification-efficiency.mjs` and `node scripts/verify-restaurant-operations.mjs`. They use mocked data, including read/write counters; no orders, customer data, real notifications or production changes are generated.
