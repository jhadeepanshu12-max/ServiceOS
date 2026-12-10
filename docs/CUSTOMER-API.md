# ServiceOS Customer API

This package adds tenant-scoped Customer CRUD endpoints without changing the existing authentication routes or Prisma schema.

## Routes

- `GET /api/customers` — list customers with `page`, `limit`, `search`, and `isActive` filters. Requires `customers:read`.
- `POST /api/customers` — create a customer. Requires `customers:create`.
- `GET /api/customers/:customerId` — retrieve one customer within the active tenant. Requires `customers:read`.
- `PATCH /api/customers/:customerId` — update an allow-listed set of fields. Requires `customers:update`.
- `DELETE /api/customers/:customerId` — **soft archive** by setting `isActive=false`; it does not physically delete related data. Requires `customers:delete`.

Tenant identity is resolved from the authenticated membership via `x-tenant-id`; caller-supplied `tenantId` is never used to scope queries or create records. Create requests with unknown properties (including `tenantId`) are rejected by strict validation.

## Install

Extract the ZIP at the ServiceOS project root. It adds only these new paths:

- `app/api/customers/route.ts`
- `app/api/customers/[customerId]/route.ts`
- `lib/customers/schema.ts`
- `lib/customers/http.ts`
- `tests/customer-api.test.ts`
- `docs/CUSTOMER-API.md`

No existing files are intentionally replaced.

## Verify

```powershell
npm run test -- tests/customer-api.test.ts
npm run typecheck
npm run lint
```

The included Vitest tests mock the database and authorization layer. They verify query scoping and route behavior, but are not a substitute for real PostgreSQL cross-tenant integration tests.

## Notes

- Customer codes are generated server-side using a random UUID fragment. The database's tenant-scoped unique constraint remains the final collision guard.
- List responses are paginated; the maximum page size is 100.
- The `DELETE` method archives customers to avoid cascading data loss. Reactivation can be performed through `PATCH` with `{ "isActive": true }` by a role that has `customers:update`.
- The `CustomerType` enum is imported from the generated Prisma client; run `npx prisma generate` if the generated client is stale.
