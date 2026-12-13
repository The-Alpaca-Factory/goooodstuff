import { describe, expect, it, vi } from 'vitest';
import {
  Slip2GoVerifier,
  fetchTransport,
  buildCheckCondition,
  maskForLog,
  mapSlip2GoResponse,
  receiverCondition,
} from '../../../worker/payments/slip2go';
import { cannedTransport } from '../../../worker/payments/stub';
import { createVerifier } from '../../../worker/slipCheck';
import type {
  VerifiableBooking,
  VerificationResult,
  VerifyOutcome,
} from '../../../worker/payments/verifier';

const booking: VerifiableBooking = {
  id: 'b1',
  total: 500,
  createdAt: '2026-12-12T10:00:00.000Z',
  promptpayTargetType: 'phone',
  promptpayTarget: '0812345678',
};
const data = { transRef: 'REF1', amount: 500 };

function result(outcome: VerifyOutcome): VerificationResult {
  if (outcome.kind !== 'result')
    throw new Error(`expected a result, got ${outcome.kind}`);
  return outcome.result;
}

describe('receiverCondition', () => {
  it.each([
    ['phone', '0812345678', '02001'],
    ['national_id', '1234567890123', '02003'],
    ['ewallet', '004990000000123', '02004'],
  ])('maps %s to account type %s', (type, accountNumber, accountType) => {
    expect(receiverCondition({ type, target: accountNumber })).toEqual({
      accountType,
      accountNumber,
    });
  });

  it.each([
    null,
    undefined,
    { type: null, target: null },
    { type: 'phone', target: null },
    { type: 'biller', target: '010753600031501' },
    { type: 'other', target: '1' },
  ])('returns null for %j', (target) => {
    expect(receiverCondition(target)).toBeNull();
  });
});

describe('buildCheckCondition', () => {
  it('builds the strict set of checks', () => {
    expect(
      buildCheckCondition(booking, {
        accountType: '02001',
        accountNumber: '0812345678',
      }),
    ).toEqual({
      checkDuplicate: true,
      checkReceiver: [{ accountType: '02001', accountNumber: '0812345678' }],
      checkAmount: { type: 'eq', amount: 500 },
      checkDate: { type: 'gte', date: '2026-12-11T10:00:00.000Z' },
    });
  });
});

describe('buildCheckCondition without a receiver', () => {
  it('leaves out checkReceiver but keeps the other checks', () => {
    const condition = buildCheckCondition(booking, null);
    expect(condition).not.toHaveProperty('checkReceiver');
    expect(condition).toMatchObject({
      checkDuplicate: true,
      checkAmount: { type: 'eq', amount: 500 },
    });
  });
});

describe('maskForLog', () => {
  it('drops names and keeps only the last 4 digits of each number', () => {
    expect(
      maskForLog({
        account: {
          name: { th: 'นาย ทดสอบ', en: 'MR. TEST' },
          bank: { type: '01004', account: 'xxx-x-x4380-x' },
          proxy: { type: 'EWALLETID', account: '004999012347184' },
        },
        displayName: 'Someone',
        amount: 1,
      }),
    ).toEqual({
      account: {
        name: '[name]',
        bank: { type: '01004', account: 'xxx-x-x4380-x' },
        proxy: { type: 'EWALLETID', account: 'xxxxxxxxxxx7184' },
      },
      displayName: '[name]',
      amount: 1,
    });
  });
});

describe('mapSlip2GoResponse', () => {
  it('passes on 200000 with a bank reference', () => {
    expect(result(mapSlip2GoResponse('200000', data, booking))).toMatchObject({
      status: 'passed',
      providerRef: 'REF1',
      amount: 500,
      rawCode: '200000',
    });
  });

  it('passes on 200200 (Slip is valid) like 200000', () => {
    expect(result(mapSlip2GoResponse('200200', data, booking))).toMatchObject({
      status: 'passed',
      providerRef: 'REF1',
      rawCode: '200200',
    });
    expect(
      result(mapSlip2GoResponse('200200', { amount: 500 }, booking)).status,
    ).toBe('needs_host_review');
  });

  it('sends a pass without a reference to the Host', () => {
    expect(
      result(mapSlip2GoResponse('200000', { amount: 500 }, booking)).status,
    ).toBe('needs_host_review');
  });

  it('reports both amounts on 200402', () => {
    expect(
      result(
        mapSlip2GoResponse(
          '200402',
          { transRef: 'REF1', amount: 400 },
          booking,
        ),
      ),
    ).toMatchObject({
      status: 'mismatch',
      reason: 'Paid ฿400, expected ฿500',
      amount: 400,
    });
  });

  it.each(['200401', '200403'])('marks %s as a mismatch', (code) => {
    expect(result(mapSlip2GoResponse(code, data, booking)).status).toBe(
      'mismatch',
    );
  });

  it('retries a not found result once', () => {
    expect(mapSlip2GoResponse('200404', null, booking)).toEqual({
      kind: 'retry_once',
      rawCode: '200404',
    });
  });

  it('flags fraud', () => {
    expect(result(mapSlip2GoResponse('200500', null, booking)).status).toBe(
      'fraud',
    );
  });

  it('keeps 200501 as a non-deciding duplicate signal that still carries the reference', () => {
    expect(result(mapSlip2GoResponse('200501', data, booking))).toMatchObject({
      status: 'duplicate',
      providerRef: 'REF1',
    });
  });

  it.each(['200502', '429000', '500500', '500503', '500999'])(
    'retries %s with backoff',
    (code) => {
      expect(mapSlip2GoResponse(code, null, booking).kind).toBe('retry');
    },
  );

  it.each(['401004', '401005', '401006', '401001', '401007'])(
    'marks %s unchecked with an alert and no retry',
    (code) => {
      const outcome = mapSlip2GoResponse(code, null, booking);
      expect(outcome.kind).toBe('result');
      expect(result(outcome).status).toBe('unchecked');
      expect(outcome.kind === 'result' && outcome.alert).toContain(code);
    },
  );

  it('marks an unknown or bad request code unchecked with an alert', () => {
    const outcome = mapSlip2GoResponse('400001', null, booking);
    expect(result(outcome).status).toBe('unchecked');
    expect(outcome.kind === 'result' && outcome.alert).toBeTruthy();
  });
});

describe('Slip2GoVerifier', () => {
  const slip = {
    path: 'u/slip.jpg',
    load: async () => ({ base64: 'QUJD', mimeType: 'image/jpeg' }),
  };

  it('posts the slip with the strict conditions and a bearer key', async () => {
    const doFetch = vi.fn(async () =>
      Response.json({ code: '200000', message: 'ok', data }),
    );
    const verifier = new Slip2GoVerifier(
      'https://api.example.test/',
      'sk',
      fetchTransport(doFetch),
    );
    const outcome = await verifier.verify(booking, slip);

    expect(result(outcome).status).toBe('passed');
    const [url, init] = doFetch.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.example.test/api/verify-slip/qr-base64/info');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer sk');
    const body = JSON.parse(String(init.body));
    expect(body.payload.imageBase64).toBe('data:image/jpeg;base64,QUJD');
    expect(body.payload.checkCondition.checkAmount).toEqual({
      type: 'eq',
      amount: 500,
    });
  });

  const sentCondition = (doFetch: ReturnType<typeof vi.fn>) =>
    JSON.parse(
      String(
        (doFetch.mock.calls[0] as unknown as [string, RequestInit])[1].body,
      ),
    ).payload.checkCondition;

  it.each([
    ['phone', '0812345678', '02001'],
    ['national_id', '1234567890123', '02003'],
    ['ewallet', '004990000000123', '02004'],
  ])(
    'sends checkReceiver for a %s target',
    async (type, target, accountType) => {
      const doFetch = vi.fn(async () =>
        Response.json({ code: '200000', message: 'ok', data }),
      );
      await new Slip2GoVerifier(
        'https://x',
        'sk',
        fetchTransport(doFetch as never),
      ).verify(
        { ...booking, promptpayTargetType: type, promptpayTarget: target },
        slip,
      );
      expect(sentCondition(doFetch).checkReceiver).toEqual([
        { accountType, accountNumber: target },
      ]);
    },
  );

  it.each([
    [null, null, 'Host QR could not be read: review the slip'],
    ['biller', '010753600031501', 'Shop QR: check the receiver'],
  ])(
    'calls without checkReceiver and never auto-confirms a pass (%s)',
    async (type, target, reason) => {
      const doFetch = vi.fn(async () =>
        Response.json({ code: '200000', message: 'ok', data }),
      );
      const outcome = await new Slip2GoVerifier(
        'https://x',
        'sk',
        fetchTransport(doFetch as never),
      ).verify(
        { ...booking, promptpayTargetType: type, promptpayTarget: target },
        slip,
      );
      expect(sentCondition(doFetch)).not.toHaveProperty('checkReceiver');
      expect(result(outcome)).toMatchObject({
        status: 'needs_host_review',
        reason,
        providerRef: 'REF1',
      });
    },
  );

  it.each([
    ['ewallet', '004990000000123', 'passed', undefined],
    [
      null,
      null,
      'needs_host_review',
      'Host QR could not be read: review the slip',
    ],
  ])(
    'maps a 200200 for a %s target through the receiver rule',
    async (type, target, status, reason) => {
      const doFetch = vi.fn(async () =>
        Response.json({ code: '200200', message: 'Slip is valid.', data }),
      );
      const outcome = await new Slip2GoVerifier(
        'https://x',
        'sk',
        fetchTransport(doFetch as never),
      ).verify(
        { ...booking, promptpayTargetType: type, promptpayTarget: target },
        slip,
      );
      expect(result(outcome).status).toBe(status);
      if (reason) expect(result(outcome).reason).toBe(reason);
    },
  );

  it('keeps an amount mismatch as a mismatch when there is no receiver', async () => {
    const doFetch = vi.fn(async () =>
      Response.json({
        code: '200402',
        message: 'x',
        data: { transRef: 'R', amount: 400 },
      }),
    );
    const outcome = await new Slip2GoVerifier(
      'https://x',
      'sk',
      fetchTransport(doFetch as never),
    ).verify(
      { ...booking, promptpayTargetType: null, promptpayTarget: null },
      slip,
    );
    expect(result(outcome).status).toBe('mismatch');
  });

  it('logs the masked receiver Slip2Go returns', async () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const doFetch = vi.fn(async () =>
      Response.json({
        code: '200401',
        message: 'x',
        data: {
          ...data,
          receiver: {
            account: { name: { en: 'MR. X' }, bank: { account: '1234567890' } },
          },
        },
      }),
    );
    await new Slip2GoVerifier(
      'https://x',
      'sk',
      fetchTransport(doFetch as never),
    ).verify(
      {
        ...booking,
        promptpayTargetType: 'ewallet',
        promptpayTarget: '004990000000123',
      },
      slip,
    );
    const line = JSON.parse(String(spy.mock.calls.at(-1)?.[0]));
    expect(line).toMatchObject({
      message: 'slip2go receiver',
      code: '200401',
      sent: { accountType: '02004', accountNumber: 'xxxxxxxxxxx0123' },
      receiver: {
        account: { name: '[name]', bank: { account: 'xxxxxx7890' } },
      },
    });
    expect(JSON.stringify(line)).not.toContain('MR. X');
    spy.mockRestore();
  });

  // Workers rejects fetch called with another object as `this` ("Illegal invocation").
  const strictFetch = () =>
    vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError('Illegal invocation');
      }
      return Promise.resolve(
        Response.json({ code: '200000', message: 'ok', data }),
      );
    });

  it('calls an injected global fetch without a this binding', async () => {
    const doFetch = strictFetch();
    const outcome = await new Slip2GoVerifier(
      'https://x',
      'sk',
      fetchTransport(doFetch as never),
    ).verify(booking, slip);
    expect(result(outcome).status).toBe('passed');
    expect(doFetch).toHaveBeenCalledOnce();
  });

  it('works through createVerifier, as the queue job builds it', async () => {
    const doFetch = strictFetch();
    vi.stubGlobal('fetch', doFetch);
    try {
      const verifier = createVerifier(
        { SLIP2GO_API_URL: 'https://x', SLIP2GO_SECRET_KEY: 'sk' } as never,
        null,
      );
      expect(result(await verifier.verify(booking, slip)).status).toBe(
        'passed',
      );
      expect(doFetch).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries on a network error and on an HTTP 5xx without a body code', async () => {
    const down = new Slip2GoVerifier(
      'https://x',
      'sk',
      fetchTransport((async () => {
        throw new Error('boom');
      }) as never),
    );
    expect((await down.verify(booking, slip)).kind).toBe('retry');

    const bad = new Slip2GoVerifier(
      'https://x',
      'sk',
      fetchTransport(
        (async () => new Response('oops', { status: 502 })) as never,
      ),
    );
    expect((await bad.verify(booking, slip)).kind).toBe('retry');
  });
});

describe('Slip2GoVerifier characterization', () => {
  const slip = {
    path: 'u/slip.jpg',
    load: async () => ({ base64: 'QUJD', mimeType: 'image/jpeg' }),
  };
  const verifyWith = (doFetch: typeof fetch, b = booking) =>
    new Slip2GoVerifier('https://x', 'sk', fetchTransport(doFetch)).verify(
      b,
      slip,
    );

  it('reports a duplicate slip with its reference', async () => {
    const outcome = await verifyWith(async () =>
      Response.json({ code: '200501', message: 'duplicate', data }),
    );
    expect(result(outcome)).toMatchObject({
      status: 'duplicate',
      providerRef: 'REF1',
      rawCode: '200501',
    });
  });

  it('sends a receiver mismatch to the guest as a mismatch', async () => {
    const outcome = await verifyWith(async () =>
      Response.json({ code: '200401', message: 'receiver', data }),
    );
    expect(result(outcome)).toMatchObject({
      status: 'mismatch',
      reason: 'Paid to a different PromptPay than your QR',
    });
  });

  it('reports an amount mismatch with both amounts', async () => {
    const outcome = await verifyWith(async () =>
      Response.json({
        code: '200402',
        message: 'amount',
        data: { transRef: 'REF1', amount: 400 },
      }),
    );
    expect(result(outcome)).toMatchObject({
      status: 'mismatch',
      reason: 'Paid ฿400, expected ฿500',
    });
  });

  it('retries on HTTP 5xx and 429 when the body has no code', async () => {
    for (const status of [500, 502, 429]) {
      expect(
        await verifyWith(async () => new Response('oops', { status })),
      ).toEqual({
        kind: 'retry',
        rawCode: String(status),
        reason: `Slip2Go HTTP ${status}`,
      });
    }
  });

  it('marks an HTTP 4xx without a body code unchecked with an alert', async () => {
    const outcome = await verifyWith(
      async () => new Response('nope', { status: 400 }),
    );
    expect(result(outcome)).toMatchObject({
      status: 'unchecked',
      rawCode: '400',
    });
    expect(outcome.kind === 'result' && outcome.alert).toBe(
      'Slip2Go 400: unexpected response',
    );
  });

  it('treats a body without a string code as a bad body', async () => {
    const outcome = await verifyWith(async () =>
      Response.json({ code: 200000, data }, { status: 200 }),
    );
    expect(result(outcome)).toMatchObject({
      status: 'unchecked',
      rawCode: '200',
    });
  });

  it('retries with rawCode network when the request throws', async () => {
    expect(
      await verifyWith((async () => {
        throw new Error('boom');
      }) as never),
    ).toEqual({
      kind: 'retry',
      rawCode: 'network',
      reason: 'Slip2Go unreachable',
    });
  });

  it('sends a POST with a timeout signal and JSON headers', async () => {
    const doFetch = vi.fn(async () =>
      Response.json({ code: '200000', message: 'ok', data }),
    );
    await verifyWith(doFetch as never);
    const init = (doFetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Content-Type')).toBe(
      'application/json',
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('cannedTransport', () => {
  const slip = (path: string) => ({
    path,
    load: async () => ({ base64: '', mimeType: '' }),
  });
  const stub = (code: string | null = null) =>
    new Slip2GoVerifier('https://x', 'sk', cannedTransport(code));

  it('passes by default', async () => {
    expect(result(await stub().verify(booking, slip('u/a.jpg'))).status).toBe(
      'passed',
    );
  });

  it('reads the code from the slip path, and the header wins', async () => {
    expect(
      result(await stub().verify(booking, slip('u/1-stub-200402.jpg'))),
    ).toMatchObject({ status: 'mismatch', reason: 'Paid ฿400, expected ฿500' });
    expect(
      result(await stub('200500').verify(booking, slip('u/1-stub-200402.jpg')))
        .status,
    ).toBe('fraud');
  });

  it('can share one reference between two slips', async () => {
    const a = result(
      await stub().verify(booking, slip('u/stub-200000-ref-abc.jpg')),
    );
    expect(a.providerRef).toBe('STUBabc');
  });

  it('defaults the reference to the booking id', async () => {
    expect(
      result(await stub().verify(booking, slip('u/a.jpg'))).providerRef,
    ).toBe('STUBb1');
  });

  it('sends a shop QR pass to the Host, like production', async () => {
    expect(
      result(
        await stub().verify(
          {
            ...booking,
            promptpayTargetType: 'biller',
            promptpayTarget: '010753600031501',
          },
          slip('u/a.jpg'),
        ),
      ),
    ).toMatchObject({
      status: 'needs_host_review',
      reason: 'Shop QR: check the receiver',
    });
  });

  it('sends an unreadable QR pass to the Host, like production', async () => {
    expect(
      result(
        await stub().verify(
          { ...booking, promptpayTargetType: null, promptpayTarget: null },
          slip('u/a.jpg'),
        ),
      ).status,
    ).toBe('needs_host_review');
  });

  it.each([
    ['200401', 'mismatch'],
    ['200501', 'duplicate'],
    ['401005', 'unchecked'],
  ])('replays %s as %s', async (code, status) => {
    expect(
      result(await stub().verify(booking, slip(`u/stub-${code}.jpg`))).status,
    ).toBe(status);
  });

  it.each([
    ['200404', 'retry_once'],
    ['200502', 'retry'],
    ['429000', 'retry'],
    ['500503', 'retry'],
  ])('replays %s as %s', async (code, kind) => {
    expect(
      (await stub().verify(booking, slip(`u/stub-${code}.jpg`))).kind,
    ).toBe(kind);
  });
});

describe('fetchTransport', () => {
  const request = { url: 'https://x/api', headers: {}, body: '{}' };
  const context = { bookingId: 'b1', slipPath: 'u/a.jpg' };

  it('calls the injected fetch without a this binding', async () => {
    const doFetch = vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError('Illegal invocation');
      }
      return Promise.resolve(Response.json({ code: '200000' }));
    });
    const reply = await fetchTransport(doFetch as never)(request, context);
    expect(reply).toEqual({ status: 200, body: { code: '200000' } });
  });

  it('returns a null body when the reply is not JSON', async () => {
    const reply = await fetchTransport(
      (async () => new Response('oops', { status: 502 })) as never,
    )(request, context);
    expect(reply).toEqual({ status: 502, body: null });
  });

  it('rejects when the request fails', async () => {
    await expect(
      fetchTransport((async () => {
        throw new Error('boom');
      }) as never)(request, context),
    ).rejects.toThrow('boom');
  });
});
