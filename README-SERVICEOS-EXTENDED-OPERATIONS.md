# ServiceOS Extended Operations Bundle

This is an **additive** bundle for the existing ServiceOS Next.js App Router + Prisma project. It does not replace existing routes, Prisma schema, authentication, or permission files.

## Included endpoints

### Customer addresses
- `GET /api/customers/:customerId/addresses?page=1&pageSize=20`
- `POST /api/customers/:customerId/addresses`
- `GET /api/customers/:customerId/addresses/:addressId`
- `PATCH /api/customers/:customerId/addresses/:addressId`
- `DELETE /api/customers/:customerId/addresses/:addressId`

### Job assignments
- `GET /api/jobs/:jobId/assignments?page=1&pageSize=20`
- `POST /api/jobs/:jobId/assignments` — body: `{ "membershipId": "<active technician membership id>", "notes": "..." }`
- `DELETE /api/jobs/:jobId/assignments/:assignmentId`

### Technician workflow
- `GET /api/technician/jobs?page=1&pageSize=20` — technician's assigned jobs only
- `PATCH /api/technician/jobs/:jobId/status` — body: `{ "status": "EN_ROUTE|IN_PROGRESS|ON_HOLD|COMPLETED", "note": "..." }`

### Audit and dashboard
- `GET /api/audit-logs?entityType=ServiceJob&entityId=...&action=...&from=ISO&to=ISO`
- `GET /api/dashboard/analytics`

## Security model
- Every endpoint authenticates using the existing HTTP-only session and `x-tenant-id` selection via `authorize`.
- All database reads/writes include the authenticated tenant id.
- Technician job listing and status changes are constrained to the current technician membership's assignments.
- Mutations write audit records in the same Prisma transaction as the business mutation.
- The bundle uses the existing permissions: `customers:read`, `customers:update`, `jobs:read`, `jobs:assign`, `jobs:complete_assigned`, `audit:read`, and `reports:read`.

## Install (PowerShell)

From `D:\Desktop\ServiceOS`:

```powershell
Expand-Archive -Path "$env:USERPROFILE\Downloads\ServiceOS-Extended-Operations-Bundle.zip" -DestinationPath "." -Force
npm run db:generate
npm run typecheck
npm run lint
npm run test
npm run build
```

The ZIP contains only new paths. `-Force` is shown for extraction convenience, but if any of these new paths already exist, back them up before extraction.

## Important notes
- No Prisma schema change or migration is required; the uploaded schema already contains `CustomerAddress`, `JobAssignment`, `JobStatusHistory`, and `AuditLog`.
- This bundle is designed against the ServiceOS schema and auth helper contracts previously supplied. Run the local verification commands before committing.
- The dashboard's payment totals are returned as decimal strings to avoid floating-point conversion.
- The address `isPrimary` update is tenant/customer scoped and performed transactionally.
- Audit reads are tenant scoped and require `audit:read`.
- Job assignment is restricted to active technician memberships in the same tenant.
- This bundle does not yet include quotation/invoice edit flows, payment refunds, notifications, background jobs, or UI screens.
