/**
 * SociagramX shared Realtime + polling coordinator (Phases 24/26).
 * One debounced refresh at a time, one trailing refresh when updates arrive
 * during a request, and a visibility/online-aware polling fallback.
 * The callback must read only data authorized by the signed-in session.
 */
(() => {
  'use strict';

  function create({ db, channelName, filters = [], onRefresh, intervalMs = 30000,
                    debounceMs = 350, localKinds = [], userId = null }) {
    if (typeof onRefresh !== 'function') throw new TypeError('onRefresh must be a function');
    let disposed = false;
    let timer = null;
    let running = false;
    let queued = false;
    let channel = null;
    let lastRequest = 0;
    let status = 'polling';
    let authSubscription = null;
    const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
    const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

    async function run() {
      if (disposed || !visible() || !online()) return;
      if (running) { queued = true; return; }
      running = true;
      lastRequest = Date.now();
      try { await onRefresh(); }
      catch (error) { console.warn('SociagramX background refresh failed:', error); }
      finally {
        running = false;
        if (queued && !disposed) { queued = false; schedule(); }
      }
    }
    function schedule(immediate = false) {
      if (disposed || !visible() || !online()) return;
      if (running) { queued = true; return; }
      if (timer !== null) clearTimeout(timer);
      // Clamp even event storms after Realtime reconnect.
      const delay = immediate ? 0 : Math.max(debounceMs, 700 - (Date.now() - lastRequest));
      timer = setTimeout(() => { timer = null; void run(); }, delay);
    }
    const wake = () => schedule(true);
    const local = event => {
      if (!localKinds.length || localKinds.includes(event?.detail?.kind)) schedule();
    };
    const pulse = setInterval(() => schedule(), Math.max(intervalMs, 5000));
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', wake);
      window.addEventListener('online', wake);
      window.addEventListener('sgx:data-change', local);
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);

    if (db?.channel && filters.length) {
      try {
        let subscription = db.channel(channelName);
        for (const filter of filters) {
          subscription = subscription.on('postgres_changes', filter, () => schedule());
        }
        channel = subscription.subscribe(next => {
          if (disposed) return;
          status = next === 'SUBSCRIBED' ? 'live' : 'polling';
          if (next === 'SUBSCRIBED') schedule(true); // Reconcile missed events after reconnect.
          else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(next)) {
            console.warn(`SociagramX Realtime ${channelName}: ${next}; polling remains active.`);
          }
        });
      } catch (error) {
        status = 'polling';
        console.warn(`SociagramX Realtime ${channelName} unavailable; polling remains active:`, error);
      }
    }
    // In another tab, an account can be switched without reloading this page.
    // Stop listening rather than displaying data for a stale signed-in identity.
    if (userId && db?.auth?.onAuthStateChange) {
      try {
        const { data } = db.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT' || (session?.user?.id && session.user.id !== userId)) dispose();
        });
        authSubscription = data?.subscription;
      } catch (error) { console.warn('Account refresh guard unavailable:', error); }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(pulse);
      if (timer !== null) clearTimeout(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', wake);
        window.removeEventListener('online', wake);
        window.removeEventListener('sgx:data-change', local);
      }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', wake);
      try { authSubscription?.unsubscribe?.(); } catch (_) { /* no-op */ }
      if (channel) {
        try { void db?.removeChannel?.(channel); }
        catch (error) { console.warn('Realtime channel cleanup failed:', error); }
      }
    }
    return { schedule, dispose, getStatus: () => status, isDisposed: () => disposed };
  }

  window.SgxLiveRefresh = Object.freeze({ create });
})();
