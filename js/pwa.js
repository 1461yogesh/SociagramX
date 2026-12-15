/* Phases 15–17: progressive enhancement. Never require SW for login or publishing. */
(() => {
  const script = document.currentScript;
  const root = script ? new URL('../', script.src) : new URL('../', location.href);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost','127.0.0.1'].includes(location.hostname))) {
    window.addEventListener('load', () => navigator.serviceWorker.register(new URL('sw.js', root), { scope: root.pathname })
      .catch(error => console.warn('SociagramX offline shell unavailable:', error)), { once: true });
  }
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstall = event;
    updateInstall();
  });
  window.addEventListener('appinstalled', () => { deferredInstall = null; updateInstall('SociagramX installed.'); });
  function updateInstall(message = '') {
    const section = document.querySelector('[data-sgx-install-section]');
    if (!section) return;
    const button = section.querySelector('button');
    const status = section.querySelector('[role="status"]');
    if (button) button.hidden = !deferredInstall;
    if (message && status) status.textContent = message;
  }
  document.addEventListener('DOMContentLoaded', () => {
    if (document.body?.dataset.page !== 'settings') return;
    const main = document.querySelector('.main-column');
    if (!main) return;
    const section = document.createElement('section');
    section.className = 'content-card';
    section.dataset.sgxInstallSection = '';
    const heading = document.createElement('h2');
    heading.textContent = 'Install SociagramX';
    const info = document.createElement('p');
    info.className = 'muted tiny';
    info.textContent = 'Use your browser’s Install app or Add to Home Screen option. A secure HTTPS or localhost connection is required; private content still needs an internet connection.';
    const button = document.createElement('button');
    button.className = 'btn secondary small';
    button.textContent = 'Install app';
    button.type = 'button';
    button.hidden = !deferredInstall;
    const status = document.createElement('p');
    status.className = 'muted tiny';
    status.setAttribute('role','status');
    section.append(heading, info, button, status);
    main.append(section);
    button.addEventListener('click', async () => {
      if (!deferredInstall) return;
      const prompt = deferredInstall; deferredInstall = null;
      button.hidden = true;
      try { await prompt.prompt(); const choice = await prompt.userChoice; status.textContent = choice?.outcome === 'accepted' ? 'Install accepted.' : 'Install dismissed.'; }
      catch { status.textContent = 'Use your browser’s Install app menu instead.'; }
    });
    updateInstall();
  });
  let wasOffline = !navigator.onLine;
  function updateNetworkState() {
    const offline = !navigator.onLine;
    document.documentElement.toggleAttribute('data-network-offline', offline);
    if (offline && !wasOffline && window.SocioUtils?.toast) window.SocioUtils.toast('You are offline. Account data needs a connection.', 'error');
    wasOffline = offline;
  }
  window.addEventListener('offline', updateNetworkState);
  window.addEventListener('online', updateNetworkState);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateNetworkState, { once: true });
  else updateNetworkState();
})();
