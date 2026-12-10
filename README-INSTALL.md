# ServiceOS — Tenant Context & RBAC overlay

This is an additive overlay for the existing `D:\Desktop\ServiceOS` project. It does not replace your Prisma schema, `.env`, package files, existing login/registration routes, or migrations.

## 1. Install

Extract this ZIP into `D:\Desktop\ServiceOS` and allow the folders to merge. The archive only adds these files:

- `lib/auth/permissions.ts` — centralized role/permission matrix
- `lib/auth/session.ts` — cookie + JWT + database-backed active user/membership/tenant resolution
- `lib/auth/authorization.ts` — reusable permission guards
- `app/api/auth/me/route.ts` — authenticated current-session endpoint
- `tests/permissions.test.ts` — RBAC unit tests

No database migration is required. It uses the existing `User`, `Tenant`, `Membership`, `UserRole`, and `MembershipStatus` schema described in the existing ServiceOS project.

## 2. Tenant selection and isolation rules

- Access token contains only the user identity; tenant and role are loaded from PostgreSQL on each request.
- The active tenant may be supplied in the `x-tenant-id` request header.
- The header is only a selector, never proof of access. The server checks for an ACTIVE membership under an ACTIVE tenant for the authenticated user.
- If a user has exactly one active membership, it is selected automatically.
- If the user has multiple active memberships and sends no tenant header, the API returns `409 TENANT_SELECTION_REQUIRED`.
- Do not accept tenantId from request JSON as an authorization decision.
- Every tenant-owned database query must include `tenantId: auth.context.tenant.id` in its `where` clause. Composite foreign keys in the schema provide an additional integrity boundary but do not replace scoped queries.

## 3. Example: protect an API route

```ts
import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/authorization";
import { prisma } from "@/lib/db";

export async function GET(request: NextRequest) {
  const auth = await requirePermission(
    request.headers.get("x-tenant-id"),
    "customers:read",
  );

  if (!auth.ok) {
    return NextResponse.json(
      { success: false, error: { code: auth.code, message: auth.message } },
      { status: auth.status },
    );
  }

  const customers = await prisma.customer.findMany({
    where: { tenantId: auth.context.tenant.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ success: true, data: customers });
}
```

For create/update/delete routes, derive `tenantId` from `auth.context.tenant.id`; never from the submitted body. For record-by-id operations, query with both `id` and `tenantId`.

## 4. Current session endpoint

`GET /api/auth/me`

- No cookie: `401 UNAUTHENTICATED`
- No active membership: `403 TENANT_ACCESS_DENIED`
- Multiple active memberships without `x-tenant-id`: `409 TENANT_SELECTION_REQUIRED`
- Unknown/inactive/suspended tenant selection: `403 TENANT_ACCESS_DENIED`
- Success: returns user, active tenant, membership role, and permissions.

Example request header:

`x-tenant-id: <tenant-id-from-the-authenticated-user's-memberships>`

## 5. Role matrix

- OWNER: all declared permissions.
- ADMIN: all declared permissions except `tenant:update`.
- COORDINATOR: customer, asset, request, job coordination, quotations, invoice read, reports.
- TECHNICIAN: tenant/customer/asset/request/job read and assigned-job completion permission only. The actual job query must additionally filter assignments by the technician's membership ID.
- ACCOUNTANT: quotations read, invoice management, payment recording, reports; no job assignment or membership administration.

This is a starter policy matrix. Review and approve business rules before exposing features to customers. Add finer-grained permissions as the product requirements mature.

## 6. Verify

From PowerShell:

```powershell
cd D:\Desktop\ServiceOS
npm run typecheck
npm run lint
npm run test -- tests/permissions.test.ts
```

Then run the full suite:

```powershell
npm run test
```

If `getRolePermissions("OWNER")` test reports a different count after you add/remove permissions, update the expected count intentionally.

## 7. Important security boundary

This overlay provides database-backed identity/tenant context and reusable RBAC checks. It does not automatically retrofit every existing or future business API. A route is protected only after it calls `requirePermission` (or `requireAuthContext`) and scopes all database reads/writes with the resolved tenant ID. Do not consider tenant isolation complete until every tenant-owned route is migrated and cross-tenant integration tests are added.
