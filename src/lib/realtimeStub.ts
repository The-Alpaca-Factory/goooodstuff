// The app never uses Realtime; this stub keeps supabase-js from bundling realtime-js (about 60 kB).
export class RealtimeClient {
  setAuth(): Promise<void> {
    return Promise.resolve();
  }
  channel(): never {
    throw new Error('Realtime is disabled in this build');
  }
  getChannels(): never[] {
    return [];
  }
  removeChannel(): Promise<'ok'> {
    return Promise.resolve('ok');
  }
  removeAllChannels(): Promise<'ok'[]> {
    return Promise.resolve([]);
  }
}
