# Security Specifications

## 1. Data Invariants
- A `SchoolDatabase` document can only be written by authenticated users where `request.auth.uid == incoming().ownerId`.
- An unauthenticated user cannot read, create, update, or delete any school database or profile documents.
- User profiles can only be written by the authenticated user whose `uid == request.auth.uid`.
- Document IDs must match standard valid ID format (alphanumeric, underscore, hyphen) with max length <= 128 chars.
- String fields must strictly respect length constraints to prevent Denial of Wallet attacks.

## 2. The Dirty Dozen Payloads (Designed to break laws of Identity, Integrity, and State)
1. **Unauthenticated Read on /databases/{databaseId}**: Accessing without `request.auth` -> Denied.
2. **Unauthenticated Write on /databases/{databaseId}**: Writing database doc without auth -> Denied.
3. **Identity Spoofing on /databases/{databaseId}**: Authenticated user Alice attempts to set `ownerId: "bob_uid"` -> Denied.
4. **ID Poisoning Attack**: Document ID with special characters (`/databases/$$$DROP_TABLE$$$`) -> Denied.
5. **Oversized Payload Attack**: `data` field exceeding 1MB maximum boundary limit -> Denied.
6. **Cross-Tenant Modification**: User Bob attempts to update Alice's database document -> Denied.
7. **Cross-Tenant Deletion**: User Bob attempts to delete Alice's database document -> Denied.
8. **Unauthenticated Profile Read**: Reading `/users/{userId}` without login -> Denied.
9. **Profile Identity Spoofing**: User Alice attempts to create `/users/bob_uid` -> Denied.
10. **Role Tampering Attack**: Normal user attempting to write role directly without schema match -> Denied.
11. **Catch-all Default Deny Test**: Attempting to read or write `/secret_admin_notes/test` -> Denied by default fallback.
12. **Missing Required Fields Attack**: Creating a database document without `data` or `updatedAt` -> Denied.
