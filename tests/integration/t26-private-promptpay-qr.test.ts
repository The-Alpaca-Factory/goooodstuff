import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { copyPromptPayQrs } from '../../scripts/copy-promptpay-qrs';
import { createQrLink } from '../../src/services/paymentQrService';
import {
  createListing,
  createSession,
  createStudio,
  uniqueSuffix,
  storeSlip,
} from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';
import {
  createAdminClient,
  createAnonClient,
  SUPABASE_URL,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

const PRIVATE = 'promptpay-qrs-private';
const PUBLIC = 'promptpay-qrs';
const LIMIT = 20;
const PHONE = '0812345678';
const NATIONAL_ID = '1234567890123';
const IMAGE = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], {
  type: 'image/png',
});

const reference = (path: string, bucket = PRIVATE) =>
  `${SUPABASE_URL}/storage/v1/object/${bucket === PRIVATE ? 'authenticated' : 'public'}/${bucket}/${path}`;

const qrColumns = (url: string, type = 'phone', target = PHONE) => ({
  price: 500,
  promptpay_qr_url: url,
  promptpay_account_name: 'Clay Studio',
  promptpay_id: target,
  promptpay_target_type: type,
  promptpay_target: target,
});

describe('T26 (#512): private Static PromptPay QRs', () => {
  const admin = createAdminClient();
  const users = new TestUserRegistry(admin);
  const objects: Array<[string, string]> = [];
  let host: TestUserContext;
  let otherHost: TestUserContext;
  let platformAdmin: TestUserContext;
  let studioId = '';
  let path = '';

  async function upload(owner: TestUserContext, bucket = PRIVATE) {
    const objectPath = `${owner.id}/qr-${uniqueSuffix()}.png`;
    // The old public bucket takes no more uploads: the service role plants what was there
    const { error } = await (bucket === PUBLIC ? admin : owner.client).storage
      .from(bucket)
      .upload(objectPath, IMAGE, { contentType: 'image/png' });
    expect(error).toBeNull();
    objects.push([bucket, objectPath]);
    return objectPath;
  }

  const listing = (overrides: Record<string, unknown> = {}) =>
    createListing(host.client, studioId, {
      ...qrColumns(reference(path)),
      ...overrides,
    });

  const details = (user: TestUserContext, listingId: string) =>
    user.client.rpc('get_payment_details', { p_listing_id: listingId });

  const canSign = async (user: TestUserContext, objectPath = path) => {
    const { data } = await user.client.storage
      .from(PRIVATE)
      .createSignedUrl(objectPath, 600);
    return Boolean(data?.signedUrl);
  };

  beforeAll(async () => {
    host = await users.createUser({ label: 't26-host' });
    otherHost = await users.createUser({ label: 't26-other' });
    platformAdmin = await users.createUser({
      label: 't26-admin',
      isAdmin: true,
    });
    studioId = await createStudio(host, { approvedBy: platformAdmin });
    await createStudio(otherHost, { approvedBy: platformAdmin });
    path = await upload(host);
  });

  afterAll(async () => {
    for (const [bucket, objectPath] of objects) {
      await admin.storage.from(bucket).remove([objectPath]);
    }
    await users.cleanupAll();
  });

  it('gives anon nothing', async () => {
    const { id } = await listing();
    const anon = createAnonClient();
    const read = await anon.rpc('get_payment_details', { p_listing_id: id });
    const own = await anon.rpc('get_host_payment_details', {
      p_listing_ids: [id],
    });
    expect(read.error).not.toBeNull();
    expect(own.error).not.toBeNull();
    const bucket = anon.storage.from(PRIVATE);
    expect((await bucket.createSignedUrl(path, 600)).error).not.toBeNull();
    expect((await bucket.download(path)).error).not.toBeNull();
    expect((await bucket.list(host.id)).data ?? []).toEqual([]);
    const open = await fetch(
      `${SUPABASE_URL}/storage/v1/object/public/${PRIVATE}/${path}`,
    );
    expect(open.ok).toBe(false);
  });

  it('gives another Host no Target and no image', async () => {
    const { id } = await listing();
    const own = await otherHost.client.rpc('get_host_payment_details', {
      p_listing_ids: [id],
    });
    expect(own.data).toEqual([]);
    expect(await canSign(otherHost)).toBe(false);
    const overwrite = await otherHost.client.storage
      .from(PRIVATE)
      .upload(`${host.id}/x-${uniqueSuffix()}.png`, IMAGE);
    expect(overwrite.error).not.toBeNull();
  });

  it('gives the owner, an Admin and the service role everything', async () => {
    const { id } = await listing(
      qrColumns(reference(path), 'national_id', NATIONAL_ID),
    );
    for (const user of [host, platformAdmin]) {
      const { data, error } = await user.client.rpc(
        'get_host_payment_details',
        { p_listing_ids: [id] },
      );
      expect(error).toBeNull();
      expect(data[0].destination.target).toBe(NATIONAL_ID);
      expect(data[0].own.promptpay_target).toBe(NATIONAL_ID);
      expect(await canSign(user)).toBe(true);
    }
    const row = await admin
      .from('listings')
      .select('promptpay_target')
      .eq('id', id)
      .single();
    expect(row.data?.promptpay_target).toBe(NATIONAL_ID);
    expect((await admin.storage.from(PRIVATE).download(path)).error).toBeNull();
  });

  it('gives a signed-in Guest the details and a link for 10 minutes', async () => {
    const guest = await users.createUser({ label: 't26-guest' });
    const { id } = await listing();
    expect(await canSign(guest)).toBe(false);

    const { data, error } = await details(guest, id);
    expect(error).toBeNull();
    expect(data).toMatchObject({
      qr_url: reference(path),
      account_name: 'Clay Studio',
      promptpay_id: PHONE,
      promptpay_id_masked: false,
      target_type: 'phone',
    });
    expect(data.qr_id).toEqual(expect.any(String));
    expect(data).not.toHaveProperty('target');

    const link = await createQrLink(guest.client, data.qr_url);
    const token = new URL(link!).searchParams.get('token')!;
    const claims = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString(),
    );
    expect(claims.exp - claims.iat).toBe(600);
    const image = await fetch(link!);
    expect(image.ok).toBe(true);
    expect((await image.arrayBuffer()).byteLength).toBe(IMAGE.size);
  });

  it('masks a national ID, also one typed as the PromptPay ID', async () => {
    const guest = await users.createUser({ label: 't26-mask' });
    const decoded = await listing(
      qrColumns(reference(path), 'national_id', NATIONAL_ID),
    );
    const typed = await listing({
      promptpay_id: '1-2345-67890-12-3',
      promptpay_target_type: null,
      promptpay_target: null,
    });
    for (const { id } of [decoded, typed]) {
      const { data } = await details(guest, id);
      expect(data.promptpay_id).toBe('x-xxxx-xxxxx-12-3');
      expect(data.promptpay_id_masked).toBe(true);
      expect(JSON.stringify(data)).not.toContain(NATIONAL_ID);
    }
  });

  it('does not mask a 13-digit phone number', async () => {
    const guest = await users.createUser({ label: 't26-phone' });
    const { id } = await listing({
      promptpay_id: '0066812345678',
      promptpay_target_type: 'phone',
      promptpay_target: '0812345678',
    });
    const { data } = await details(guest, id);
    expect(data.promptpay_id).toBe('0066812345678');
    expect(data.promptpay_id_masked).toBe(false);
  });

  it.each([
    ['biller', '010555612345601'],
    ['phone', PHONE],
  ])(
    'never shows the Studio’s ID beside a %s QR of the Listing',
    async (type, target) => {
      const guest = await users.createUser({ label: `t26-default-${type}` });
      const { studioId, listingId, objectPath } = await separateStudio(
        `t26-host-${type}`,
      );
      const studio = await admin
        .from('studios')
        .update({ default_promptpay_id: NATIONAL_ID })
        .eq('id', studioId);
      expect(studio.error).toBeNull();
      const own = await admin
        .from('listings')
        .update({
          ...qrColumns(reference(objectPath), type, target),
          promptpay_id: null,
        })
        .eq('id', listingId);
      expect(own.error).toBeNull();

      const { data } = await details(guest, listingId);
      expect(data.promptpay_id).toBeNull();
      expect(data.promptpay_id_masked).toBe(false);
      expect(JSON.stringify(data)).not.toContain(NATIONAL_ID);
    },
  );

  it.each([
    ['a national ID with extra digits', '1-2345-67890-12-3 / 2', null, null],
    ['a national ID in Thai digits', '๑๒๓๔๕๖๗๘๙๐๑๒๓', null, null],
    ['a national ID beside a phone Target', NATIONAL_ID, 'phone', PHONE],
    [
      'a national ID with extra digits beside an e-wallet Target',
      `${NATIONAL_ID}45`,
      'ewallet',
      '004999000000001',
    ],
  ])('masks %s', async (_name, typed, type, target) => {
    const guest = await users.createUser({ label: 't26-typed' });
    const { id } = await listing({
      promptpay_id: typed,
      promptpay_target_type: type,
      promptpay_target: target,
    });
    const { data } = await details(guest, id);
    expect(data.promptpay_id_masked).toBe(true);
    expect(data.promptpay_id).toMatch(/^x-xxxx-xxxxx-/);
  });

  it.each([
    ['full-width digits', '１２３４５６７８９０１２３'],
    ['Persian digits', '۱۲۳۴۵۶۷۸۹۰۱۲۳'],
    ['Arabic-Indic digits', '١٢٣٤٥٦٧٨٩٠١٢٣'],
    ['digits from mixed scripts', '1２۳٤๕६７8९0１۲٣'],
    ['full-width digits with dashes', '１-２３４５-６７８９０-１２-３'],
    ['Persian digits with spaces', '۱ ۲۳۴۵ ۶۷۸۹۰ ۱۲ ۳'],
    // Outside the Basic Multilingual Plane
    ['mathematical digits', '𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗𝟎𝟏𝟐𝟑'],
  ])('masks a national ID typed in %s', async (_name, typed) => {
    const guest = await users.createUser({ label: 't26-script' });
    const { id } = await listing({
      promptpay_id: typed,
      promptpay_target_type: null,
      promptpay_target: null,
    });
    const { data } = await details(guest, id);
    expect(data.promptpay_id).toBe('x-xxxx-xxxxx-12-3');
    expect(data.promptpay_id_masked).toBe(true);
  });

  it.each([PHONE, '081-234-5678', '۰۸۱ ۲۳۴ ۵۶۷۸', '０８１２３４５６７８'])(
    'keeps the phone number %s and the account name as typed',
    async (typed) => {
      const guest = await users.createUser({ label: 't26-short' });
      const { id } = await listing({
        promptpay_id: typed,
        promptpay_account_name: 'คุณ Clay ๒ Studio',
        promptpay_target_type: null,
        promptpay_target: null,
      });
      const { data } = await details(guest, id);
      expect(data.promptpay_id).toBe(typed);
      expect(data.promptpay_id_masked).toBe(false);
      expect(data.account_name).toBe('คุณ Clay ๒ Studio');
    },
  );

  it('keeps a 15-digit e-wallet ID in full', async () => {
    const guest = await users.createUser({ label: 't26-ewallet' });
    const { id } = await listing(
      qrColumns(reference(path), 'ewallet', '004999000000001'),
    );
    const { data } = await details(guest, id);
    expect(data.promptpay_id).toBe('004999000000001');
    expect(data.promptpay_id_masked).toBe(false);
  });

  it('gives nothing for a Draft or a Free Listing', async () => {
    const guest = await users.createUser({ label: 't26-none' });
    for (const overrides of [{ status: 'paused' }, { price: 0 }]) {
      const { id } = await listing(overrides);
      const { data, error } = await details(guest, id);
      expect(error).toBeNull();
      expect(data).toBeNull();
    }
    expect(await canSign(guest)).toBe(false);
  });

  const setVerification = async (id: string, status: string) => {
    const { error } = await platformAdmin.client
      .from('studios')
      .update({ verification_status: status })
      .eq('id', id);
    expect(error).toBeNull();
  };

  // A Host of their own, so a change of approval touches no other test
  async function separateStudio(label: string) {
    const owner = await users.createUser({ label });
    const id = await createStudio(owner, { approvedBy: platformAdmin });
    const objectPath = await upload(owner);
    const { id: listingId } = await createListing(
      owner.client,
      id,
      qrColumns(reference(objectPath)),
    );
    return { owner, studioId: id, listingId, objectPath };
  }

  async function bookWithSlip(guest: TestUserContext, sessionId: string) {
    const { error } = await guest.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '0891234567',
      p_transfer_slip_path: await storeSlip(guest),
    });
    expect(error).toBeNull();
  }

  it.each(['unverified', 'pending', 'rejected'])(
    'gives nothing while the Studio is %s',
    async (status) => {
      const guest = await users.createUser({ label: `t26-${status}` });
      const s = await separateStudio(`t26-host-${status}`);
      await setVerification(s.studioId, status);
      // The Listing stays published: approval is the only thing that differs
      const row = await admin
        .from('listings')
        .select('status')
        .eq('id', s.listingId)
        .single();
      expect(row.data?.status).toBe('published');
      const { data, error } = await details(guest, s.listingId);
      expect(error).toBeNull();
      expect(data).toBeNull();
      expect(await canSign(guest, s.objectPath)).toBe(false);
      const counted = await admin
        .from('payment_detail_reads')
        .select('listing_id')
        .eq('user_id', guest.id);
      expect(counted.data).toEqual([]);
      for (const user of [s.owner, platformAdmin]) {
        expect((await details(user, s.listingId)).data?.qr_url).toBe(
          reference(s.objectPath),
        );
        expect(await canSign(user, s.objectPath)).toBe(true);
      }
    },
  );

  it('closes an earlier grant when approval is revoked, except for a slip to replace', async () => {
    const reader = await users.createUser({ label: 't26-reader' });
    const booker = await users.createUser({ label: 't26-booker' });
    const s = await separateStudio('t26-host-revoked');
    const sessionId = await createSession(s.owner.client, s.listingId);
    await bookWithSlip(booker, sessionId);
    for (const guest of [reader, booker]) {
      expect((await details(guest, s.listingId)).data).not.toBeNull();
      expect(await canSign(guest, s.objectPath)).toBe(true);
    }

    await setVerification(s.studioId, 'rejected');

    expect((await details(reader, s.listingId)).data).toBeNull();
    expect(await canSign(reader, s.objectPath)).toBe(false);
    expect((await details(booker, s.listingId)).data?.qr_url).toBe(
      reference(s.objectPath),
    );
    expect(await canSign(booker, s.objectPath)).toBe(true);
    for (const user of [s.owner, platformAdmin]) {
      expect(await canSign(user, s.objectPath)).toBe(true);
    }
  });

  it('closes an earlier grant when the Listing is no longer paid or published', async () => {
    const guest = await users.createUser({ label: 't26-closed' });
    const own = await upload(host);
    for (const change of [{ price: 0 }, { status: 'paused' }]) {
      const { id } = await listing(qrColumns(reference(own)));
      await details(guest, id);
      expect(await canSign(guest, own)).toBe(true);
      // The service role: a Host cannot take a Published Listing back to Draft
      const { error } = await admin
        .from('listings')
        .update(change)
        .eq('id', id);
      expect(error).toBeNull();
      expect(await canSign(guest, own)).toBe(false);
    }
  });

  it('stops at 20 Listings an hour, also for parallel reads', async () => {
    const guest = await users.createUser({ label: 't26-limit' });
    const own = await upload(host);
    const ids: string[] = [];
    for (let i = 0; i < LIMIT + 5; i += 1) {
      ids.push((await listing(qrColumns(reference(path)))).id);
    }
    const results = await Promise.all(ids.map((id) => details(guest, id)));
    const refused = ids.filter((_, i) => results[i].error);
    expect(refused).toHaveLength(5);
    for (const result of results.filter((r) => r.error)) {
      expect(result.error?.message).toBe('payment_details_rate_limited');
      expect(result.data).toBeNull();
    }

    // A Listing already read stays open
    const read = ids.find((id) => !refused.includes(id))!;
    expect((await details(guest, read)).error).toBeNull();

    // A Guest with a slip awaiting review always gets that Listing's QR
    const { id: pendingId } = await listing(qrColumns(reference(own)));
    const sessionId = await createSession(host.client, pendingId);
    expect((await details(guest, pendingId)).error).not.toBeNull();
    expect(await canSign(guest, own)).toBe(false);
    const booking = await guest.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '0891234567',
      p_transfer_slip_path: await storeSlip(guest),
    });
    expect(booking.error).toBeNull();
    const pending = await details(guest, pendingId);
    expect(pending.error).toBeNull();
    expect(pending.data.qr_url).toBe(reference(own));
    expect(await canSign(guest, own)).toBe(true);
    const counted = await admin
      .from('payment_detail_reads')
      .select('listing_id')
      .eq('user_id', guest.id);
    expect(counted.data).toHaveLength(LIMIT);

    // An hour later the count starts again
    const clock = await openTransaction(
      `update public.payment_detail_reads set read_at = now() - interval '61 minutes' where user_id = '${guest.id}'`,
    );
    await clock.commit();
    expect((await details(guest, refused[0])).error).toBeNull();
  });

  it('keeps no write access to the read record', async () => {
    const guest = await users.createUser({ label: 't26-record' });
    const { id } = await listing();
    const insert = await guest.client
      .from('payment_detail_reads')
      .insert({ user_id: guest.id, listing_id: id });
    expect(insert.error).not.toBeNull();
    expect(await canSign(guest)).toBe(false);
  });

  it('keeps a previous QR readable for a payer', async () => {
    const guest = await users.createUser({ label: 't26-previous' });
    const old = await upload(host);
    const next = await upload(host);
    const { id } = await listing(qrColumns(reference(old)));
    await host.client
      .from('listings')
      .update(qrColumns(reference(next)))
      .eq('id', id);
    await details(guest, id);
    expect(await canSign(guest, old)).toBe(true);
    expect(await canSign(guest, next)).toBe(true);
  });

  it('opens nothing for a Listing that names another Host’s image', async () => {
    const guest = await users.createUser({ label: 't26-foreign' });
    const secret = await upload(host);
    const theirs = await otherHost.client
      .from('studios')
      .select('id')
      .eq('owner_id', otherHost.id)
      .single();
    const { id } = await createListing(
      otherHost.client,
      theirs.data!.id,
      qrColumns(reference(secret)),
    );
    expect((await details(guest, id)).error).toBeNull();
    expect(await canSign(guest, secret)).toBe(false);
  });

  it('counts, then shows, an image that only the old bucket held', async () => {
    const guest = await users.createUser({ label: 't26-copy' });
    const old = await upload(host, PUBLIC);
    objects.push([PRIVATE, old]);
    const url = reference(old, PUBLIC);
    const { id } = await listing(qrColumns(url));
    await details(guest, id);

    expect((await admin.rpc('payment_qrs_not_copied')).data).toBe(1);
    expect(await createQrLink(guest.client, url)).toBeNull();

    const dry = await copyPromptPayQrs(admin, { apply: false });
    expect(dry.copied).toBeGreaterThan(0);
    const [folder, name] = old.split('/');
    const { data: listed } = await admin.storage.from(PUBLIC).list(folder);
    const oldId = listed!.find((entry) => entry.name === name)!.id;
    // Other test files upload and remove QRs in parallel: judge only this test's object
    for (let run = 0; run < 2; run += 1) {
      const { failed, present } = await copyPromptPayQrs(admin, {
        apply: true,
      });
      expect(failed.filter((entry) => entry.id === oldId)).toEqual([]);
      if (run === 1) expect(present).toBeGreaterThan(0);
    }

    expect((await admin.rpc('payment_qrs_not_copied')).data).toBe(0);
    const after = await createQrLink(guest.client, url);
    expect(after).toContain(`/object/sign/${PRIVATE}/`);
    expect((await fetch(after!)).ok).toBe(true);
  });

  describe('no public read is left', () => {
    const secrets = {
      listings: [
        'promptpay_qr_url',
        'promptpay_account_name',
        'promptpay_id',
        'promptpay_target_type',
        'promptpay_target',
      ],
      studios: [
        'default_promptpay_qr_url',
        'default_promptpay_account_name',
        'default_promptpay_id',
        'default_promptpay_target_type',
        'default_promptpay_target',
      ],
    };
    let listingId = '';
    let publicPath = '';
    let others: Array<[string, ReturnType<typeof createAnonClient>]> = [];

    beforeAll(async () => {
      ({ id: listingId } = await listing(
        qrColumns(reference(path), 'national_id', NATIONAL_ID),
      ));
      publicPath = await upload(host, PUBLIC);
      // Copied, so the guard above stays at zero
      await admin.storage
        .from(PUBLIC)
        .copy(publicPath, publicPath, { destinationBucket: PRIVATE });
      objects.push([PRIVATE, publicPath]);
      const guest = await users.createUser({ label: 't26-nobody' });
      others = [
        ['anon', createAnonClient()],
        ['a Guest who is not paying', guest.client],
        ['another Host', otherHost.client],
        // The owner and an Admin read through get_host_payment_details, not the table
        ['the owner', host.client],
        ['an Admin', platformAdmin.client],
      ];
    });

    it('through tables, computed fields or functions', async () => {
      for (const [who, client] of others) {
        for (const [table, columns] of Object.entries(secrets)) {
          for (const column of [...columns, '*']) {
            const { error } = await client.from(table).select(column);
            expect(error?.code, `${who} ${table}.${column}`).toBe('42501');
          }
        }
        const computed = await client
          .from('listings')
          .select('listing_payment_destination')
          .eq('id', listingId);
        expect(computed.error, who).not.toBeNull();
        const called = await client.rpc('listing_payment_destination', {
          l: { id: listingId, studio_id: studioId },
        });
        // The function grant itself: the column rules would also refuse, later
        expect(called.error?.message, who).toBe(
          'permission denied for function listing_payment_destination',
        );
        const filtered = await client
          .from('listings')
          .select('id')
          .eq('promptpay_target', NATIONAL_ID);
        expect(filtered.error?.code, who).toBe('42501');
        const embedded = await client
          .from('sessions')
          .select('listings(promptpay_target)');
        expect(embedded.error?.code, who).toBe('42501');
        for (const table of [
          'listing_promptpay_qrs',
          'booking_promptpay_targets',
        ]) {
          const { error } = await client.from(table).select('*');
          expect(error, `${who} ${table}`).not.toBeNull();
        }
        const notCopied = await client.rpc('payment_qrs_not_copied');
        expect(notCopied.error, who).not.toBeNull();
      }
    });

    it('through the old public bucket, for reads or uploads', async () => {
      const open = await fetch(
        `${SUPABASE_URL}/storage/v1/object/public/${PUBLIC}/${publicPath}`,
      );
      expect(open.ok).toBe(false);
      for (const [who, client] of others) {
        const bucket = client.storage.from(PUBLIC);
        expect((await bucket.download(publicPath)).error, who).not.toBeNull();
        expect(
          (await bucket.createSignedUrl(publicPath, 600)).error,
          who,
        ).not.toBeNull();
        expect((await bucket.list(host.id)).data ?? [], who).toEqual([]);
        const added = await bucket.upload(
          `${host.id}/new-${uniqueSuffix()}.png`,
          IMAGE,
        );
        expect(added.error, who).not.toBeNull();
      }
      const kept = await admin.storage.from(PUBLIC).download(publicPath);
      expect(kept.error).toBeNull();
    });

    it('keeps the rest of a Listing public', async () => {
      const anon = createAnonClient();
      const read = await anon
        .from('listings')
        .select('id, title, price, video, studio:studios(name)')
        .eq('id', listingId)
        .single();
      expect(read.error).toBeNull();
      expect((await anon.from('public_listings').select('*')).error).toBeNull();
    });
  });
});
