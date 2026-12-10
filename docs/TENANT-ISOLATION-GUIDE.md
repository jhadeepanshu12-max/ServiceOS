# ServiceOS Tenant Isolation Toolkit

## What this package provides

- `tenantWhere(context, filters)` adds the authenticated tenant ID to Prisma `where` filters.
- `tenantCreateData(context, data)` injects the authenticated tenant ID into create data.
- `tenantRecordWhere(context, id, filters)` scopes a record lookup by both record ID and tenant ID.

Caller-supplied `tenantId` values are overwritten by the authenticated tenant ID.

## Important security rule

These helpers do not automatically secure existing API routes. Every tenant-owned read, update, delete, count, aggregate, and relation lookup must be scoped to the authenticated tenant. Review each route and service before considering tenant isolation complete.

Do not use a tenant ID from a request body, query string, or unvalidated header as the authority. Obtain `AuthContext` through `requireAuthContext` or `requirePermission` first.

## Usage examples

### Read a tenant-owned customer

```ts
const auth = await requirePermission(
  request.headers.get("x-tenant-id"),
  "customers:read",
);

if (!auth.ok) {
  return NextResponse.json(
    { error: auth.message, code: auth.code },
    { status: auth.status },
  );
}

const customer = await prisma.customer.findFirst({
  where: tenantRecordWhere(auth.context, customerId),
});
```

### List tenant-owned records

```ts
const customers = await prisma.customer.findMany({
  where: tenantWhere(auth.context, { isArchived: false }),
});
```

### Create a tenant-owned record

```ts
const customer = await prisma.customer.create({
  data: tenantCreateData(auth.context, {
    name: input.name,
    email: input.email,
  }),
});
```

Adapt examples to the actual fields in the Prisma schema. Do not copy illustrative fields such as `isArchived` unless they exist in your schema.

## Update and delete pattern

Use a tenant-scoped unique lookup before mutation, or use `updateMany` / `deleteMany` with a tenant-scoped filter and verify the affected row count.

```ts
const result = await prisma.customer.updateMany({
  where: tenantRecordWhere(auth.context, customerId),
  data: { name: input.name },
});

if (result.count === 0) {
  return NextResponse.json(
    { error: "Customer not found." },
    { status: 404 },
  );
}
```

This avoids updating a record belonging to another tenant. Adapt the data fields to the actual schema.

## Route audit checklist

For every tenant-owned model and endpoint, verify:

- [ ] List queries include `tenantId`.
- [ ] Single-record reads include both record ID and `tenantId`.
- [ ] Updates and deletes include both record ID and `tenantId`.
- [ ] Create operations derive `tenantId` from `auth.context`.
- [ ] Nested relation IDs are checked under the same tenant.
- [ ] Counts, aggregates, exports, and search queries are tenant-scoped.
- [ ] Request-body tenant IDs are ignored or rejected.
- [ ] Cross-tenant access returns a safe 404 or 403 response.
- [ ] Tests cover Tenant A attempting to access Tenant B records.

## Tests

Run:

```powershell
npm run test -- tests/tenant-scope.test.ts
npm run typecheck
npm run lint
```

These are helper unit tests. They do not replace database integration tests proving that actual API routes cannot cross tenant boundaries.
