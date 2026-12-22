import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { expect, it } from 'vitest';

const connections: Array<[string, () => unknown, string]> = [
  [
    'node:net',
    () => net.connect(443, 'slip2go.invalid'),
    'slip2go.invalid:443',
  ],
  [
    'node:net, new Socket()',
    () => new net.Socket().connect(443, 'slip2go.invalid'),
    'slip2go.invalid:443',
  ],
  [
    'node:http',
    () => http.get('http://slip2go.invalid/'),
    'slip2go.invalid:80',
  ],
  [
    'node:https',
    () => https.get('https://slip2go.invalid/'),
    'slip2go.invalid:443',
  ],
  [
    'node:tls',
    () => tls.connect({ host: 'slip2go.invalid', port: 443 }),
    'slip2go.invalid:443',
  ],
  ['loopback', () => net.connect(5432, '127.0.0.1'), '127.0.0.1:5432'],
];

export function itBlocksSockets() {
  it.each(connections)('blocks a socket through %s', (_name, open, target) => {
    expect(open).toThrow(
      `Unit tests must not make network calls: a socket to ${target}`,
    );
  });
}
