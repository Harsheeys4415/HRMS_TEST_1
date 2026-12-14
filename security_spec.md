# WorkPulse HRMS Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Identity & Privilege Invariant**: No user may self-assign `ADMIN` or `HR` role once `integration_settings/bootstrap` exists (except the designated bootstrap admin email with `email_verified == true`).
2. **PII Isolation Invariant**: Regular `EMPLOYEE` users can only read their own `users/{uid}` and `employees/{employeeId}` documents; they can never read or list another employee's PII.
3. **Balance Integrity Invariant**: Regular `EMPLOYEE` users can never write to `leave_balances` or `leave_transactions`. Only `ADMIN` or `HR` may mutate balances or record ledger transactions.
4. **Leave Approval State Invariant**: A `leave_applications` record created by an employee must start with `status == 'Pending'` and `applicantUid == request.auth.uid`. Once an application reaches `Approved`, `Rejected`, or `Cancelled`, employees cannot mutate it.
5. **Audit Immutability Invariant**: `audit_logs` and `leave_transactions` are append-only (`update` and `delete` strictly denied for all users).
6. **Temporal Integrity Invariant**: All `createdAt`, `updatedAt`, `appliedAt`, and `timestamp` fields must equal `request.time`.
7. **Path & Resource Exhaustion Invariant**: Document IDs must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and all strings enforce explicit `.size()` bounds.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Self-Privilege Escalation**: Non-admin user tries to create `users/{uid}` with `role: "ADMIN"` after `bootstrap` exists.
2. **Unverified Email Spoofing**: User with `email_verified: false` tries to create/update any document.
3. **Shadow Field Injection**: User includes an undocumented `isSuperAdmin: true` ghost field in `employees/{id}` or `users/{uid}`.
4. **Employee Balance Tampering**: `EMPLOYEE` tries to update `leave_balances/{empId}` to increase `earnedAvailable: 99`.
5. **Cross-Employee PII Read**: `EMPLOYEE` tries to `get` or `list` `/employees/EMP999` belonging to another user.
6. **Self-Approved Leave Creation**: `EMPLOYEE` creates `/leave_applications/app1` with `status: "Approved"` directly.
7. **Terminal Leave Re-Opening**: `EMPLOYEE` updates an `Approved` or `Rejected` leave application back to `Pending`.
8. **Audit Log Deletion / Tampering**: Even `ADMIN` attempts to `update` or `delete` `/audit_logs/log1`.
9. **Transaction Ledger Tampering**: User attempts to `update` or `delete` `/leave_transactions/tx1`.
10. **ID Poisoning Attack**: User attempts to create `/employees/{1500_char_id}` exceeding 128 chars or containing invalid characters.
11. **Backdated Timestamp Spoofing**: User submits `createdAt` in the past instead of `request.time`.
12. **Blanket Query Scraping**: `EMPLOYEE` executes `list` on `/attendance` without scoping `ownerUid == request.auth.uid`.
