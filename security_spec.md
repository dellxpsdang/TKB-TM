# Security notes and verification status

> **Status:** This file is a review checklist, not a security test report. The project does not include automated Firestore Rules tests. Statements below describe the checked-in `firestore.rules`; they do not certify the deployed Firebase project uses those rules.

## Current Firestore rules

- Unauthenticated access to the matched database and user documents is denied.
- A signed-in user can create a database document only when `ownerId` equals their UID and `id` and `data` are strings.
- A user can update or delete an existing database document only when they own it. Updates must retain their UID as `ownerId` and keep `data` a string.
- A user can write their own `/users/{uid}` profile document. The rules do not restrict which `role` value the user writes.
- Database reads require sign-in and ownership for existing documents. The `resource == null` condition also permits reads of nonexistent document paths to signed-in users; that exposes no stored document content.

## Not enforced by the checked-in rules

- Database document path ID matching the payload `id` or a character allowlist for that ID.
- Field length limits, a 1 MB payload check, or validation of the full database JSON schema.
- Role assignment by a trusted administrator. A user can write their own profile, including its role field.
- Server-side authorization for the app's local `userRole`; it is client-side state.

## Local Admin and View/Print accounts

The app now offers Admin and View/Print roles for each Google UID. On first login, both are initialized with password `123456`; users can change each password. Password hashes use PBKDF2-SHA-256 with per-record random salts and are stored in that UID's Firestore user profile. Admin-only actions are hidden in the UI and storage mutators reject writes when the in-memory role is not Admin. JSON backup files omit these credentials.

These checks are a UI convenience boundary, not strong authorization. A person who can control the browser can alter client code or the selected role. Firebase Rules authorize the database document by Google UID ownership, but do not enforce the Admin/View-Print roles. Strong role authorization requires trusted server-side enforcement, such as callable backend functions or custom claims.

Firestore itself imposes document size limits, but this ruleset does not implement the size assertion described in earlier drafts. A create also does not validate all fields listed in `firebase-blueprint.json`.

## Verification still needed

Use the Firebase Emulator Suite or an equivalent isolated rules test setup to cover unauthenticated access, owner and non-owner reads/writes/deletes, profile role changes, malformed IDs, missing fields, and oversized payloads. Review and deploy rules independently; do not treat this checklist as evidence that production rules were tested.
