/**
 * Firestore Security Rules Test Specification (Dirty Dozen Verification)
 * Verifies all 12 adversarial payloads against the Eight Pillars in firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read of user profile',
    path: '/users/user_alpha',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'PII isolation blocks unauthenticated access.',
  },
  {
    id: 2,
    name: 'Cross-user profile read',
    path: '/users/user_beta',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'Owner check enforces request.auth.uid == userId.',
  },
  {
    id: 3,
    name: 'Self-assigned admin role on creation',
    path: '/users/user_alpha',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Validation blueprint restricts role strictly to ["client", "realtor"].',
  },
  {
    id: 4,
    name: 'Shadow field injection on profile create',
    path: '/users/user_alpha',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'hasOnly() rejects undeclared fields like isVerified.',
  },
  {
    id: 5,
    name: 'Privilege escalation role mutation on update',
    path: '/users/user_alpha',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'affectedKeys().hasOnly() + role immutability blocks role edits.',
  },
  {
    id: 6,
    name: 'Immutable createdAt tampering on update',
    path: '/users/user_alpha',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Immortal field check requires incoming().createdAt == existing().createdAt.',
  },
  {
    id: 7,
    name: 'ID poisoning with invalid characters',
    path: '/users/bad$id..',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId() enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars.',
  },
  {
    id: 8,
    name: 'Oversized displayName DoS payload',
    path: '/users/user_alpha',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Mandatory string size check limits displayName to <= 120 chars.',
  },
  {
    id: 9,
    name: 'Spoofed client timestamp on create',
    path: '/users/user_alpha',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Temporal integrity requires createdAt == request.time.',
  },
  {
    id: 10,
    name: 'Orphaned saved listing without parent profile',
    path: '/users/orphan_user/saved_listings/lst_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Master Gate checks exists(/databases/$(database)/documents/users/$(userId)).',
  },
  {
    id: 11,
    name: 'Cross-user saved listing creation',
    path: '/users/user_beta/saved_listings/lst_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isOwner(userId) prevents writing to another user subcollection.',
  },
  {
    id: 12,
    name: 'Unverified email admin spoof attempt',
    path: '/admins/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isBootstrappedAdmin() mandates request.auth.token.email_verified == true.',
  },
];
