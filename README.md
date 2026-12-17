# ServiceOS Procurement Workflow API Tests

Adds API-level regression coverage for purchase-order state transitions and goods-receipt posting.

## Apply
Copy `tests/procurement-workflows-api.test.ts` into the project's `tests` folder.

## Run
```powershell
npm test -- procurement-workflows-api.test.ts
```
Then run the complete suite:
```powershell
npm test
```

No schema, migration, environment, or production source changes are included.
