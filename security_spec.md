# PawOps Firestore Security Specification

## 1. Data Invariants
1. Every operational document (`employees`, `checkins`, `suites`, `inventory`, `roster`, `handovers`, `activity`, `chatMessages`, `meta`) lives strictly inside `/users/{userId}/...` where `userId == request.auth.uid` (verified email required) or the caller is the bootstrapped verified admin (`neeladrisanphui1234@gmail.com`).
2. `ownerId` and `createdAt` are immortal after document creation (`incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`).
3. Server timestamps (`request.time`) are enforced on `createdAt` (create) and `updatedAt` (create & update).
4. Document IDs are strictly validated via `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) on every single-document operation (`get`, `create`, `update`, `delete`).
5. Private PII (`email` in `/users/{userId}`) is strictly isolated to `isOwner(userId) || isAdmin()`.
6. Every string and list has explicit `.size()` bounds; shadow/ghost fields are blocked via `hasOnly()`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/u1/suites/S-01`.
2. **Cross-tenant read** where `uid=u2` tries `get` on `/users/u1/employees/EMP-01`.
3. **Unverified email admin spoof** where `email=neeladrisanphui1234@gmail.com` but `email_verified=false`.
4. **Shadow field injection** adding `isAdmin: true` to `/users/u1/employees/EMP-01`.
5. **Owner spoofing on create** setting `ownerId: "victim"` inside `/users/u1/suites/S-09`.
6. **Immutable field tampering** mutating `createdAt` or `ownerId` during `update` on `/users/u1/inventory/SKU-101`.
7. **Forged client timestamp** submitting a client-constructed timestamp instead of `request.time`.
8. **ID poisoning** creating `/users/u1/suites/` with a 200-char ID or invalid characters (`../evil`).
9. **Oversized payload / DoW** submitting a 300KB string in `Employee.name` or `Suite.careInstructions`.
10. **Invalid enum state** setting `Employee.status` to `"CEO_OVERRIDE"` or `ShiftCheckIn.status` to `"Bypassed"`.
11. **Terminal lock bypass** trying to modify an already `Clocked Out` shift check-in without admin override.
12. **Unscoped list query** where `uid=u2` attempts `list` on `/users/u1/roster` without ownership match.
