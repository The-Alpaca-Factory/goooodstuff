import { describe, expect, it } from 'vitest';
import {
  createFreeBooking,
  createPaidBooking,
} from '../../src/services/bookingsService';
import { addHostWalkInGuest } from '../../src/services/hostGuestsService';
import { recordingClient } from './fakes/recordingClient';

function rpcArgs(calls: ReturnType<typeof recordingClient>['calls']) {
  const rpc = calls.filter((c) => c.target.startsWith('rpc:'));
  expect(rpc).toHaveLength(1);
  return rpc[0].ops.find(([op]) => op === 'args')?.[1][0];
}

const NOTES = [
  { label: 'a blank note', input: '   ', sent: null },
  { label: 'no note', input: undefined, sent: null },
  {
    label: 'a real note',
    input: '  Vegetarian please  ',
    sent: 'Vegetarian please',
  },
];

describe('p_guest_note rpc argument', () => {
  it.each(NOTES)('createFreeBooking sends $sent for $label', async (n) => {
    const { client, calls } = recordingClient(() => undefined);
    await createFreeBooking(
      {
        sessionId: 's1',
        adults: 1,
        youths: 0,
        guestName: 'A',
        guestContact: '081',
        guestNote: n.input,
      },
      client,
    );
    expect(rpcArgs(calls)).toStrictEqual({
      p_session_id: 's1',
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'A',
      p_guest_contact: '081',
      p_guest_note: n.sent,
    });
  });

  it.each(NOTES)('createPaidBooking sends $sent for $label', async (n) => {
    const { client, calls } = recordingClient(() => undefined);
    await createPaidBooking(
      {
        sessionId: 's1',
        adults: 1,
        youths: 0,
        guestName: 'A',
        guestContact: '081',
        transferSlipPath: 'p',
        guestNote: n.input,
      },
      { client, notifier: null },
    );
    expect(rpcArgs(calls)).toStrictEqual({
      p_session_id: 's1',
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'A',
      p_guest_contact: '081',
      p_transfer_slip_path: 'p',
      p_guest_note: n.sent,
    });
  });

  it.each(NOTES)('addHostWalkInGuest sends $sent for $label', async (n) => {
    const { client, calls } = recordingClient(() => undefined);
    await addHostWalkInGuest(
      {
        sessionId: 's1',
        guestName: 'A',
        adults: 1,
        youths: 0,
        guestNote: n.input,
      },
      client,
    );
    expect(rpcArgs(calls)).toStrictEqual({
      p_session_id: 's1',
      p_guest_name: 'A',
      p_guest_contact: '',
      p_adults: 1,
      p_youths: 0,
      p_guest_note: n.sent,
      p_check_in_now: false,
    });
  });
});
