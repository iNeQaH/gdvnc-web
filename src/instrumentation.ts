export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.DISABLE_AUTO_LIST_SYNC === '1') return;

  const globalRef = globalThis as unknown as { __gdvnAutoSyncStarted?: boolean };
  if (globalRef.__gdvnAutoSyncStarted) return;
  globalRef.__gdvnAutoSyncStarted = true;

  const INTERVAL_MS = 10 * 60_000;
  const runTick = async () => {
    try {
      const { checkAndSyncExternalLists } = await import('@/lib/autoSyncLists');
      const res = await checkAndSyncExternalLists();
      if (res.classicTriggered || res.platformerTriggered) {
        console.log('[AutoSyncLists] Updated:', JSON.stringify(res));
      }
    } catch (err) {
      console.warn('[AutoSyncLists] Tick failed:', err);
    }
  };

  setTimeout(() => {
    void runTick();
    setInterval(() => {
      void runTick();
    }, INTERVAL_MS);
  }, 60_000);
}
