import net from 'node:net';

const realConnect = net.Socket.prototype.connect;
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '::1'];

interface Target {
  host?: string;
  port?: number | string;
  path?: string;
}

function readTarget(args: unknown[]): Target {
  // net.connect and tls.connect pass their arguments already normalized, as one [options, callback] array.
  const [first, second] = Array.isArray(args[0]) ? args[0] : args;
  if (typeof first === 'object' && first !== null) return first as Target;
  if (typeof first === 'string' && Number.isNaN(Number(first))) {
    return { path: first };
  }
  return {
    port: first as number | string,
    host: typeof second === 'string' ? second : undefined,
  };
}

// node:http, node:https and node:tls all connect through this method.
function guardSockets(isAllowed: (target: Target) => boolean): void {
  net.Socket.prototype.connect = function connect(
    this: net.Socket,
    ...args: unknown[]
  ) {
    const target = readTarget(args);
    if (isAllowed(target)) {
      return Reflect.apply(realConnect, this, args) as net.Socket;
    }
    const name =
      target.port === undefined
        ? (target.path ?? 'an unknown target')
        : `${target.host ?? 'localhost'}:${target.port}`;
    throw new Error(
      `Unit tests must not make network calls: a socket to ${name}`,
    );
  };
}

export function blockSockets(): void {
  guardSockets(() => false);
}

// Only for a test that runs its own local server, such as workerd. Remote hosts stay blocked.
export function allowLoopbackSockets(): void {
  guardSockets(
    ({ host, port }) =>
      port !== undefined && LOOPBACK_HOSTS.includes(host ?? 'localhost'),
  );
}
