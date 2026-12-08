# Cloud Storage Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unspecified paths under `/databases/{database}/documents` are denied for both reads and writes.
2. **Verified Identity**: Every authenticated read/write requires `request.auth != null` and `request.auth.token.email_verified == true`.
3. **10GB Global Hard Ceiling**: `/storage_stats/global` MUST keep `totalCapacityBytes == 10737418240` and `0 <= usedBytes <= 10737418240`.
4. **Atomic Metadata & Quota Sync**: Creating a document in `/cloud_files/{fileId}` MUST atomically synchronize `/storage_stats/global` via `existsAfter()` / `getAfter()` ensuring `usedBytes <= 10737418240`.
5. **Identity Integrity & Immutability**: `uploadedByUid` MUST equal `request.auth.uid` on create, `createdAt` MUST equal `request.time` on create, and `fileId`, `sizeBytes`, `storagePath`, `uploadedByUid`, and `createdAt` are immutable.
6. **Admin & Owner Isolation**: Only verified admins (`hai077014@gmail.com` with `email_verified == true` or registered in `/admins/{uid}`) or the uploading owner (`resource.data.uploadedByUid == request.auth.uid`) can access/manage private file metadata.
7. **Zero Shadow Fields & Bounded Strings**: Every document enforces `keys().hasAll(...) && keys().hasOnly(...)` and explicit `.size()` bounds on every string field.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read `/cloud_files/file_1` with `auth == null`.
2. **Unverified Admin Email Spoof**: Write `/cloud_files/file_1` with `email: "hai077014@gmail.com"` and `email_verified: false`.
3. **Self-Assigned Admin Privilege Escalation**: Non-admin user attempts `create` on `/admins/{theirUid}` with `{ role: "admin" }`.
4. **Shadow Ghost Field Injection**: Admin attempts `create` on `/cloud_files/file_1` with extra field `isBypassed: true`.
5. **10GB Storage Limit Bypass**: Admin attempts `update` on `/storage_stats/global` with `usedBytes: 10737418241` (1 byte over 10GB).
6. **Capacity Tampering**: Admin attempts `update` on `/storage_stats/global` changing `totalCapacityBytes` to `999999999999`.
7. **Negative Storage Manipulation**: Admin attempts `update` on `/storage_stats/global` with `usedBytes: -500`.
8. **Orphaned File Without Atomic Stats Sync**: Creating `/cloud_files/file_2` without updating `/storage_stats/global` in the same batch.
9. **Identity Spoofing on Upload**: User A attempts `create` on `/cloud_files/file_3` with `uploadedByUid: "victim_uid"`.
10. **Path Variable / ID Poisoning**: Creating `/cloud_files/` with a 200-char ID or invalid characters (`../evil`).
11. **Backdated Timestamp Spoofing**: Creating `/cloud_files/file_4` with client-forged `createdAt != request.time`.
12. **Immutable Size Tampering on Update**: Updating `/cloud_files/file_1` to change `sizeBytes` from `5000000` to `1` to bypass quota tracking.
