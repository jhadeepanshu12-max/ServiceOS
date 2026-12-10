# ServiceOS Operations Modules Bundle

This is an additive API bundle for the Prisma schema supplied for ServiceOS. It adds API routes for:
- Assets
- Service Requests
- Jobs and job status history
- Quotations and quote line items
- Invoices and invoice line items
- Payments and invoice balance/status updates
- Shared tenant-aware route helpers and audit logging

## Install
Extract the ZIP into `D:\Desktop\ServiceOS` so `app` and `lib` merge into the existing folders.

## Requirements
- Existing `lib/db.ts`, `lib/auth/session.ts`, `lib/auth/authorization.ts`, `lib/auth/tenant-scope.ts`
- Existing permission strings as defined in `lib/auth/permissions.ts`
- Prisma client generated from the supplied schema
- Zod installed

Run:
```powershell
npx prisma generate
npm run typecheck
npm run lint
npm run test
```

## API endpoints
- `GET/POST /api/assets`
- `GET/PATCH/DELETE /api/assets/:assetId` (DELETE retires the asset)
- `GET/POST /api/service-requests`
- `GET/PATCH /api/service-requests/:requestId`
- `GET/POST /api/jobs`
- `GET/PATCH /api/jobs/:jobId`
- `GET/POST /api/quotations`
- `GET/POST /api/invoices`
- `GET/POST /api/payments`

All routes resolve the tenant from the authenticated membership via `x-tenant-id`; body-supplied tenant IDs are not accepted by schemas. Every record lookup/update is tenant scoped. Related customer, asset, request and invoice references are checked against the same tenant.

## Important production notes
1. This bundle is an initial operations API layer, not a declaration that the whole application is production-ready.
2. It intentionally does not include quotation/invoice edit or delete routes, payment reversal/refund, job assignment endpoints, or address endpoints.
3. Payment creation is transactional with invoice amount/status update. Before production, add concurrency-safe payment aggregation/locking and explicit refund/reversal flows.
4. Review role permissions in `lib/auth/permissions.ts`; this bundle uses the permission names already defined in the project.
5. Add PostgreSQL integration tests for cross-tenant access, related-record spoofing, invoice/payment totals, and status transitions. Existing unit tests do not prove database isolation.
6. API handlers currently let unexpected infrastructure errors propagate to Next.js error handling. Add a centralized production error boundary/observability layer before deployment.
7. Audit log writes happen after the primary mutation; for strict audit guarantees, move them into the same database transaction.
8. Currency calculations use JavaScript number for input calculations. For financial production use, move arithmetic to integer minor units or a decimal arithmetic library and reconcile with PostgreSQL Decimal.
9. `crypto.randomUUID()` is provided by Node runtime. Ensure these route handlers run in Node.js runtime.
