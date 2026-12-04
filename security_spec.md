# AgentsAdda Firestore Security Specification

## 1. Data Invariants
1. Every `/users/{userId}` document belongs exclusively to the authenticated user whose `request.auth.uid == userId` (or an authenticated verified admin).
2. No non-admin user may self-assign `role: "admin"` on create or mutate `role`, `uid`, or `createdAt` on update.
3. Every `/users/{userId}/saved_listings/{listingId}` document requires the parent `/users/{userId}` document to exist (Master Gate) and `userId == request.auth.uid`.
4. All writes enforce verified email (`request.auth.token.email_verified == true`), strict field allowlists (`hasAll` + `hasOnly`), string length bounds, ID regex validation (`^[a-zA-Z0-9_\-]+$`), and server timestamp equality (`request.time`).
5. `/admins/{adminUid}` is readable/writable strictly by verified administrators (bootstrapped admin `rectangleproperties@gmail.com` or existing `/admins/{uid}` document).

## 2. Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read of `/users/u1`**: No auth token.
2. **Cross-user read of `/users/u2` by `u1`**: Violates PII isolation.
3. **Self-assigned admin role on `/users/u1` create**: `{ uid: "u1", role: "admin", ... }`.
4. **Shadow field injection on `/users/u1` create**: Adding unexpected field `isVerified: true`.
5. **Privilege escalation update on `/users/u1`**: Attempting to modify `role` field.
6. **Immutable field tampering on `/users/u1`**: Attempting to modify `createdAt` or `uid`.
7. **ID poisoning**: Document ID exceeding 128 chars or containing invalid symbols (`../evil`).
8. **Oversized string DoS**: `displayName` exceeding 120 characters.
9. **Spoofed timestamp**: Passing a client-forged timestamp instead of `request.time`.
10. **Orphaned subcollection write**: Creating `/users/u1/saved_listings/l1` when parent `/users/u1` does not exist.
11. **Cross-user bookmark write**: User `u1` creating `/users/u2/saved_listings/l1`.
12. **Unverified email admin spoof**: `email == "rectangleproperties@gmail.com"` with `email_verified == false`.
