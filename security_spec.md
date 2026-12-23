# Security Specification — StockLedger Multi-Shop Inventory

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document in `shops`, `products`, `inventory`, `stockMovements`, `transfers`, `sales`, `sales/{saleId}/items`, and `suppliers` MUST have an immutable `ownerId` strictly equal to the authenticated user's UID (or verified admin).
2. **PII Isolation**: User email and phone are stored in `/users/{userId}/private/{docId}` and `/users/{userId}` reads are restricted strictly to `isOwner(userId) || isAdmin()`.
3. **Referential Integrity**: Every `inventory`, `stockMovements`, `transfers`, and `sales` document MUST verify that the referenced `shopId` (`fromShopId`/`toShopId`) and `productId` exist and belong to the same owner on `create`.
4. **Immutable Ledger**: `stockMovements` and `sales` headers/items cannot be arbitrarily modified by clients once created (append-only audit history, admin escape hatch only).
5. **Terminal State Locking**: Once a `transfer` reaches `completed` or `cancelled`, non-admin clients cannot reopen or mutate it.
6. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on create; all `updatedAt` fields must equal `request.time` on create and update.
7. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B lists `/shops` or `/inventory` owned by User A → `PERMISSION_DENIED`.
2. **Owner Spoofing on Create**: User A creates `/shops/s1` with `ownerId: "userB"` → `PERMISSION_DENIED`.
3. **Shadow Field Injection**: User A creates `/products/p1` with extra field `isAdmin: true` → `PERMISSION_DENIED`.
4. **Unverified Email Spoof**: Request has `email: "sizubd1990@gmail.com"` with `email_verified: false` → `PERMISSION_DENIED`.
5. **ID Poisoning**: Creating `/shops/` with a 500-char ID or invalid characters (`../bad`) → `PERMISSION_DENIED`.
6. **Orphan Inventory Create**: Creating `/inventory/x` referencing nonexistent `shopId` or another user's `productId` → `PERMISSION_DENIED`.
7. **Negative Stock Manipulation**: Updating `/inventory/x` with `quantity: -50` → `PERMISSION_DENIED`.
8. **Immutable Field Tampering**: Updating `/shops/s1` to change `ownerId` or `createdAt` → `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating `/sales/inv1` with `createdAt` set to a past client date → `PERMISSION_DENIED`.
10. **Terminal Transfer Mutation**: Updating `/transfers/t1` when existing `status == "completed"` → `PERMISSION_DENIED`.
11. **PII Leak Attempt**: User B reads `/users/userA/private/info` → `PERMISSION_DENIED`.
12. **Blanket List Query**: Listing `/products` without scoping `where('ownerId', '==', uid)` → `PERMISSION_DENIED`.

## 3. Verification Matrix
All 12 adversarial payloads are blocked by the Eight Pillars implemented in `DRAFT_firestore.rules` and verified via `@firebase/eslint-plugin-security-rules`.
