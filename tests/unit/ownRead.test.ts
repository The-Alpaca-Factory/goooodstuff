// @vitest-environment jsdom
import { isCancelledError, QueryObserver } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isSessionOfAnother, ownRead } from '../../src/lib/ownRead';
import { createQueryClient } from '../../src/lib/queryClient';
import { rereadUserQueries } from '../../src/store/useUserQueryCleanup';
import { queryKeys } from '../../src/lib/queryKeys';

vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');

const save = (id: string | null) =>
  id === null
    ? localStorage.clear()
    : localStorage.setItem(
        'sb-x-auth-token',
        JSON.stringify({ access_token: 't', user: { id } }),
      );

beforeEach(() => save('a'));

describe('isSessionOfAnother (#801)', () => {
  it.each([
    ['the owner', 'a', false],
    ['another User', 'b', true],
    ['nobody signed in', null, false],
  ])('%s', (_name, saved, other) => {
    save(saved);
    expect(isSessionOfAnother('a')).toBe(other);
  });
});

function setup() {
  const client = createQueryClient();
  const queryKey = queryKeys.userBookings('a');
  let answer!: (value: string) => void;
  let fail!: (error: Error) => void;
  const read = vi.fn(
    () =>
      new Promise<string>((resolve, reject) => {
        answer = resolve;
        fail = reject;
      }),
  );
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn: (context) => ownRead(context, read),
  });
  const stop = observer.subscribe(() => undefined);
  const state = () => client.getQueryState<string>(queryKey);
  return {
    client,
    queryKey,
    read,
    observer,
    stop,
    state,
    answer: async (value = 'rows') => {
      answer(value);
      await new Promise((r) => setTimeout(r, 0));
    },
    fail: async () => {
      fail(new Error('offline'));
      await new Promise((r) => setTimeout(r, 0));
    },
  };
}

const nothing = {
  status: 'pending',
  fetchStatus: 'idle',
  data: undefined,
  error: null,
};

describe('ownRead (#801)', () => {
  it('keeps the owner’s answer', async () => {
    const t = setup();
    await t.answer();
    expect(t.state()?.data).toBe('rows');
    t.stop();
  });

  it('stores nothing and shows no error when the session is another User’s', async () => {
    const t = setup();
    save('b');
    await t.answer();
    expect(t.state()).toMatchObject(nothing);
    t.stop();
  });

  it('also drops a failed read of another User', async () => {
    const t = setup();
    save('b');
    await t.fail();
    expect(t.state()).toMatchObject(nothing);
    t.stop();
  });

  it('keeps what the cache held', async () => {
    const t = setup();
    await t.answer('mine');
    void t.observer.refetch();
    save('b');
    await t.answer('theirs');
    expect(t.state()).toMatchObject({ data: 'mine', status: 'success' });
    t.stop();
  });

  it('drops an answer when the session changed back to the owner during the read', async () => {
    save('b');
    const t = setup();
    save('a');
    await t.answer();
    expect(t.state()).toMatchObject(nothing);
    t.stop();
  });

  it('drops the old answer without cancelling the new read when the entry was removed', async () => {
    const t = setup();
    const first = t.answer;
    t.stop();
    t.client.removeQueries({ queryKey: t.queryKey });
    const next = t.client.fetchQuery({
      queryKey: t.queryKey,
      queryFn: async (context) => ownRead(context, async () => 'new'),
    });
    await first('old');
    expect(await next).toBe('new');
    expect(t.state()?.data).toBe('new');
  });

  it('rejects a removed read as cancelled', async () => {
    const t = setup();
    const promise = t.observer.getCurrentQuery().promise;
    t.client.removeQueries({ queryKey: t.queryKey });
    await t.answer();
    await expect(promise).rejects.toSatisfy(isCancelledError);
    t.stop();
  });

  it('ends as before when nobody is signed in', async () => {
    const t = setup();
    save(null);
    await t.fail();
    expect(t.state()).toMatchObject({ status: 'error' });
    t.stop();
  });

  it('keeps an answer after a token refresh of the same User', async () => {
    const t = setup();
    localStorage.setItem(
      'sb-x-auth-token',
      JSON.stringify({ access_token: 'new', user: { id: 'a' } }),
    );
    await t.answer();
    expect(t.state()?.data).toBe('rows');
    t.stop();
  });

  it('reads at once, before any check ends', () => {
    const t = setup();
    expect(t.read).toHaveBeenCalledTimes(1);
    t.stop();
  });

  it('leaves a key with no User alone', async () => {
    const client = createQueryClient();
    expect(
      await client.fetchQuery({
        queryKey: queryKeys.featureFlags(null),
        queryFn: (context) => ownRead(context, async () => 'flags'),
      }),
    ).toBe('flags');
  });
});

describe('storage that names the User late (#812)', () => {
  // Each read waits for its own answer, so the older one can end last
  function reads() {
    const answers: ((value: string) => void)[] = [];
    const read = () =>
      new Promise<string>((resolve) => void answers.push(resolve));
    const client = createQueryClient();
    const queryKey = queryKeys.userBookings('b');
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn: (context) => ownRead(context, read),
    });
    const stop = observer.subscribe(() => undefined);
    const answer = async (index: number, value: string) => {
      answers[index](value);
      await new Promise((r) => setTimeout(r, 0));
    };
    return { client, queryKey, answers, answer, stop };
  }

  it('reads again, although the dropped read is still in flight', async () => {
    const t = reads();
    save('b');
    void rereadUserQueries(t.client, 'b');
    await vi.waitFor(() => expect(t.answers).toHaveLength(2));
    await t.answer(1, 'mine');
    expect(t.client.getQueryData(t.queryKey)).toBe('mine');
    t.stop();
  });

  it('a late dropped read does not cancel the newer one', async () => {
    const t = reads();
    save('b');
    void rereadUserQueries(t.client, 'b');
    await vi.waitFor(() => expect(t.answers).toHaveLength(2));
    await t.answer(0, 'old');
    expect(t.client.getQueryState(t.queryKey)?.fetchStatus).toBe('fetching');
    await t.answer(1, 'mine');
    expect(t.client.getQueryData(t.queryKey)).toBe('mine');
    t.stop();
  });
});
