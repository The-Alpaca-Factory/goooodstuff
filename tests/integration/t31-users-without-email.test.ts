import { afterAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
} from './helpers/supabaseTestClients';
import { createListing, createSession, storeSlip } from './helpers/fixtures';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import {
  createFreeBooking,
  createPaidBooking,
} from '../../src/services/bookingsService';
import {
  approveStudio,
  rejectStudio,
  submitHostApplication,
  submitStudioVerification,
} from '../../src/services/studioService';
import { sendLifecycleEmail } from '../../worker/routes/bookingLifecycle';

describe('#752: Users with no email', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const studioIds: string[] = [];

  afterAll(async () => {
    // bookings.session_id uses ON DELETE RESTRICT, so bookings go first
    for (const studioId of studioIds) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }
    await registry.cleanupAll();
  });

  it('onboards and verifies a Host, then takes a free and a paid Booking from a Guest', async () => {
    const host = await registry.createUserWithoutEmail('t31-host');
    const guest = await registry.createUserWithoutEmail('t31-guest');
    const admin = await registry.createUser({
      label: 't31-admin',
      isAdmin: true,
    });
    const mail = createMockEmailTransport();
    const asHost = { client: host.client, emailTransport: mail.transport };
    const asAdmin = { client: admin.client, emailTransport: mail.transport };

    const application = await submitHostApplication(
      host.id,
      {
        name: 'Phone Only Studio',
        primaryNeighborhood: 'Ari',
        teachingCategories: ['Craft'],
      },
      asHost,
    );
    expect(application.error).toBeNull();
    const studioId = application.studio!.id;
    studioIds.push(studioId);

    const request = { verificationLink: 'https://instagram.com/phoneonly' };
    const submitted = await submitStudioVerification(host.id, request, asHost);
    expect(submitted.error).toBeNull();
    expect(submitted.notification.sent).toBe(true);

    const rejected = await rejectStudio(studioId, 'Add photos', asAdmin);
    expect(rejected.error).toBeNull();
    expect(rejected.notification).toEqual({ sent: false, mode: 'skipped' });

    await submitStudioVerification(host.id, request, asHost);
    const approved = await approveStudio(studioId, asAdmin);
    expect(approved.error).toBeNull();
    expect(approved.notification).toEqual({ sent: false, mode: 'skipped' });

    // Only the two "Host applied" emails to the Platform Admin
    expect(mail.sentMessages).toHaveLength(2);
    const notices = await host.client
      .from('notifications')
      .select('event')
      .eq('studio_id', studioId);
    expect(notices.data?.map((row) => row.event).sort()).toEqual([
      'host_approved',
      'host_rejected',
    ]);

    const freeListing = await createListing(host.client, studioId);
    const freeSessionId = await createSession(host.client, freeListing.id);
    const free = await createFreeBooking(
      {
        sessionId: freeSessionId,
        adults: 1,
        youths: 0,
        guestName: '',
        guestContact: '081-555-0199',
      },
      guest.client,
      null,
    );
    expect(free.error).toBeNull();
    expect(free.booking).toMatchObject({
      status: 'confirmed',
      guest_name: 'Guest',
    });

    const paidListing = await createListing(host.client, studioId, {
      price: 500,
    });
    const paidSessionId = await createSession(host.client, paidListing.id);
    const paid = await createPaidBooking(
      {
        sessionId: paidSessionId,
        adults: 1,
        youths: 0,
        guestName: '',
        guestContact: '081-555-0199',
        transferSlipPath: await storeSlip(guest),
      },
      { client: guest.client, notifier: null },
    );
    expect(paid.error).toBeNull();
    expect(paid.booking?.status).toBe('pending_verification');

    // The Worker's send step on the stored rows, for a Host and then a Guest recipient
    for (const event of ['slip_uploaded', 'booking_approved'] as const) {
      const result = await sendLifecycleEmail(
        event,
        {
          booking: { ...paid.booking!, overdue_reminder_sent_at: null },
          studio: { name: 'Phone Only Studio', owner_id: host.id },
          listing: null,
          session: null,
        },
        adminClient,
        { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' },
        () => Promise.reject(new Error('unexpected fetch')),
      );
      expect(result).toEqual({ ok: true, provider: 'skipped', id: null });
    }
  });
});
