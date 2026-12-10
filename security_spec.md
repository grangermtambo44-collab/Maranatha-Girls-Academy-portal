# Security Specification & Hardened Firestore Audit

## 1. Data Invariants
1. Default-deny baseline rejects any unmatched path (`match /{document=**} { allow read, write: if false; }`).
2. Every document ID variable (`docId`, `userId`) is constrained by `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars) on single-document operations (`get`, `create`, `update`, `delete`).
3. Every write operation mandates a verified authenticated identity (`request.auth != null && request.auth.token.email_verified == true`), except reads on `/test/connection` for startup SDK validation.
4. No self-assigned privilege escalation: users cannot create or alter `/admins/{userId}` unless they already pass `isAdmin()` (via bootstrapped verified email or pre-existing admin registry record).
5. PII isolation (Split Collection): `users/{userId}` holds only `ownerId`, `displayName`, `createdAt`, `updatedAt`. Sensitive `email` lives strictly in `users/{userId}/private/info`, gated by the parent `/users/{userId}` master document (`get(...)`) and owner/admin checks.
6. All timestamps (`createdAt`, `updatedAt`) are strictly bound to `request.time`; `ownerId` and `createdAt` are immutable across updates.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read on user profile**: `GET /users/user123` with `auth = null`.
2. **Unverified email spoofing bootstrapped admin**: `GET /admins/spoof` with `auth = { uid: "x", token: { email: "grangermtambo44@gmail.com", email_verified: false } }`.
3. **Self-assigned admin escalation**: `CREATE /admins/user123` by non-admin user `{ ownerId: "user123", displayName: "Hacker", createdAt: REQUEST_TIME, updatedAt: REQUEST_TIME }`.
4. **Ghost/shadow field injection on UserProfile create**: `CREATE /users/user123` with `{ ownerId: "user123", displayName: "Alice", isAdmin: true, createdAt: REQUEST_TIME, updatedAt: REQUEST_TIME }`.
5. **Identity spoofing (`ownerId` mismatch)**: `CREATE /users/user123` by `uid: "attacker"` setting `ownerId: "user123"`.
6. **Non-owner PII read on PrivateUserInfo**: `GET /users/victim/private/info` by `uid: "otherUser"`.
7. **Orphaned PII write without parent `/users/{userId}`**: `CREATE /users/user123/private/info` before `/users/user123` exists.
8. **ID poisoning (oversized or invalid path ID)**: `CREATE /users/invalid!id$` or 200-char ID.
9. **Value poisoning (`displayName` > 120 chars)**: `UPDATE /users/user123` setting `displayName` to 200 characters.
10. **Immutable `createdAt` or `ownerId` tampering on update**: `UPDATE /users/user123` altering `ownerId` or `createdAt`.
11. **Fake client timestamp on create/update**: `CREATE /users/user123` setting `createdAt` to `"2020-01-01T00:00:00Z"` instead of `request.time`.
12. **Blanket list scraping on `/users` or `/admins`**: `LIST /users` by regular user where query is not constrained to `resource.data.ownerId == request.auth.uid`.

## 3. Red Team Audit Summary
- **Shadow Update Test**: Blocked by `keys().hasAll(...) && keys().hasOnly(...)` on create and `diff(existing()).affectedKeys().hasOnly(...)` + `isValid[Entity](incoming())` on update.
- **Email Spoofing Test**: Blocked by `request.auth.token.email_verified == true` inside `isVerifiedUser()` and `isBootstrappedAdmin()`.
- **PII Blanket Test**: Blocked by strict `isOwner(userId) || isAdmin()` on both `users/{userId}` and `users/{userId}/private/{docId}` — no blanket `isSignedIn()` read exists.
- **Query Trust Test**: Blocked by explicit `resource.data.ownerId == request.auth.uid || isAdmin()` in `allow list`.
