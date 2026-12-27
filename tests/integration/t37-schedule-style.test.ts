import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fetchScheduleStyle,
  saveScheduleStyle,
} from '../../src/services/scheduleStyleService';
import {
  DEFAULT_STYLE,
  LOOKS,
  scheduleStyleRow,
  type ScheduleStyle,
} from '../../src/utils/scheduleStyle';
import { createStudio } from './helpers/fixtures';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

const TABLE = 'studio_schedule_styles';

describe('T37 (#864): the Schedule Image Style of a Studio', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let host: TestUserContext;
  let other: TestUserContext;
  let studioId: string;
  let otherStudioId: string;

  const clay: ScheduleStyle = {
    ...DEFAULT_STYLE,
    ...LOOKS.clay,
    note: 'รวมค่าเผาแล้ว',
    photoFade: 0,
  };

  beforeAll(async () => {
    host = await registry.createUser({ label: 't37-host' });
    other = await registry.createUser({ label: 't37-other' });
    const approvedBy = await registry.createUser({
      label: 't37-admin',
      isAdmin: true,
    });
    studioId = await createStudio(host, { approvedBy });
    otherStudioId = await createStudio(other, { approvedBy });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('starts empty, then keeps the last save', async () => {
    const fresh = await registry.createUser({ label: 't37-fresh' });
    const id = await createStudio(fresh);
    const options = { client: fresh.client };
    expect(await fetchScheduleStyle(fresh.id, id, options)).toBeNull();
    await saveScheduleStyle(fresh.id, id, DEFAULT_STYLE, options);
    await saveScheduleStyle(fresh.id, id, clay, options);
    expect(await fetchScheduleStyle(fresh.id, id, options)).toEqual(clay);
  });

  it('does not let another Host, a Guest or a Visitor read or change it', async () => {
    const guest = await registry.createUser({ label: 't37-guest' });
    await saveScheduleStyle(host.id, studioId, clay, { client: host.client });

    for (const { client } of [other, guest]) {
      const read = await client
        .from(TABLE)
        .select('*')
        .eq('studio_id', studioId);
      expect(read).toMatchObject({ error: null, data: [] });
      const update = await client
        .from(TABLE)
        .update({ note: 'mine' })
        .eq('studio_id', studioId)
        .select();
      expect(update.data).toEqual([]);
      const upsert = await client
        .from(TABLE)
        .upsert({ studio_id: studioId, ...scheduleStyleRow(DEFAULT_STYLE) });
      expect(upsert.error?.code).toBe('42501');
    }
    const visitor = createAnonClient();
    expect((await visitor.from(TABLE).select('*')).error?.code).toBe('42501');
    expect(
      (
        await visitor
          .from(TABLE)
          .insert({ studio_id: studioId, ...scheduleStyleRow(DEFAULT_STYLE) })
      ).error?.code,
    ).toBe('42501');

    // A Host cannot move their style to another Studio
    const move = await host.client
      .from(TABLE)
      .update({ studio_id: otherStudioId })
      .eq('studio_id', studioId);
    expect(move.error?.code).toBe('42501');

    // The service says no before the request
    await expect(
      fetchScheduleStyle(host.id, studioId, { client: other.client }),
    ).rejects.toThrow();
    await expect(
      saveScheduleStyle(host.id, studioId, DEFAULT_STYLE, {
        client: other.client,
      }),
    ).rejects.toThrow();
    expect(
      await fetchScheduleStyle(host.id, studioId, { client: host.client }),
    ).toEqual(clay);
  });

  it.each([
    ['design', 'poster'],
    ['photo_place', 'left'],
    ['photo_fade', 101],
    ['title_size', 71],
    ['title_font', 'comic'],
    ['body_font', ''],
    ['note', 'x'.repeat(51)],
    ['ink', 'red'],
    ['highlight', '#FFFFFF'],
    ['background', null],
    ['time_format', '24h'],
    ['date_style', 'round'],
  ])('refuses a wrong %s', async (column, value) => {
    const { error } = await host.client.from(TABLE).upsert({
      studio_id: studioId,
      ...scheduleStyleRow(clay),
      [column]: value,
    });
    expect(error?.code).toBe('23514');
  });

  it('goes away with the Studio', async () => {
    const leaving = await registry.createUser({ label: 't37-leaving' });
    const id = await createStudio(leaving);
    await saveScheduleStyle(leaving.id, id, clay, { client: leaving.client });
    const { error } = await admin.from('studios').delete().eq('id', id);
    expect(error).toBeNull();
    const { data } = await admin
      .from(TABLE)
      .select('studio_id')
      .eq('studio_id', id);
    expect(data).toEqual([]);
  });
});
