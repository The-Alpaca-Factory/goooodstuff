import { describe, expect, it } from 'vitest';
import { canTrigger, type TriggerEvent } from '../../../worker/triggerAuth';

type Role = 'guest' | 'owner' | 'admin';
const ROLES: Role[] = ['guest', 'owner', 'admin'];

// Each row lists the single roles that may send the event today
const TABLE: Array<[TriggerEvent, Role[]]> = [
  ['slip_uploaded', ['guest']],
  ['guest_cancelled', ['guest']],
  ['free_booking_confirmed', ['guest']],
  ['booking_approved', ['owner', 'admin']],
  ['booking_rejected', ['owner', 'admin']],
  ['session_cancelled', ['owner', 'admin']],
  ['booking_refunded', ['owner', 'admin']],
  ['slip_overdue', []],
  ['host_applied', ['owner']],
  ['host_approved', ['admin']],
  ['host_rejected', ['admin']],
];

const roles = (...held: Role[]) => ({
  isGuest: held.includes('guest'),
  isOwner: held.includes('owner'),
  isAdmin: held.includes('admin'),
});

describe('canTrigger', () => {
  describe.each(TABLE)('%s', (event, allowed) => {
    it.each(ROLES)('role %s alone', (role) => {
      expect(canTrigger(event, roles(role))).toBe(allowed.includes(role));
    });

    it('denies a caller with no role', () => {
      expect(canTrigger(event, roles())).toBe(false);
    });

    it('allows a caller holding any permitted role among several', () => {
      expect(canTrigger(event, roles(...ROLES))).toBe(allowed.length > 0);
    });
  });
});
