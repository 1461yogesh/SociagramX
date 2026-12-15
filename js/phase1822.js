/**
 * SociagramX Phases 18–22: progressive, account-scoped enhancements.
 * Report status is read from existing reports table under existing RLS.
 * No admin privileges, mock reports, browser-persisted private data or schema changes.
 */
(() => {
  'use strict';
  const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const make = (tag, { className = '', text = '', href = '', type = '' } = {}) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    if (href) el.setAttribute('href', href);
    if (type) el.type = type;
    return el;
  };

  async function showOwnReportHistory(main, api) {
    const panel = make('section', { className: 'content-card sgx-phase-section' });
    panel.setAttribute('aria-label', 'Your report history');
    const top = make('div', { className: 'sgx-phase-heading' });
    const heading = make('h2', { text: 'Your report history' });
    const reload = make('button', { className: 'btn secondary small', text: 'Refresh', type: 'button' });
    const info = make('p', { className: 'muted tiny', text: 'Only reports you submitted are shown. Pending means received, not reviewed. A reviewed report does not necessarily result in action.' });
    const list = make('div', { className: 'sgx-report-history' });
    list.setAttribute('aria-live', 'polite');
    list.setAttribute('aria-busy', 'true');
    top.append(heading, reload);
    panel.append(top, info, list);
    main.append(panel);
    let inFlight = false;
    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      reload.disabled = true;
      list.setAttribute('aria-busy', 'true');
      list.replaceChildren(make('p', { className: 'muted tiny', text: 'Loading your reports…' }));
      try {
        const reports = await api.listMyReports({ limit: 20 });
        list.replaceChildren();
        if (!reports.length) {
          list.append(make('p', { className: 'muted tiny', text: 'You have not submitted any reports yet.' }));
          return;
        }
        for (const report of reports) {
          const row = make('div', { className: 'sgx-report-row' });
          const body = make('div', { className: 'sgx-report-main' });
          const post = UUID.test(String(report.post_id || '')) ? report.post_id : null;
          const user = UUID.test(String(report.reported_user_id || '')) ? report.reported_user_id : null;
          const label = post ? 'Reported post' : user ? 'Reported account' : 'Report';
          const title = post ? make('a', { href: `../post/?id=${encodeURIComponent(post)}`, text: label })
            : user ? make('a', { href: `../profile/?id=${encodeURIComponent(user)}`, text: label })
              : make('strong', { text: label });
          const detail = make('p', { className: 'muted tiny sgx-report-reason', text: String(report.reason || 'No reason recorded').slice(0, 300) });
          const dateString = window.SocioUtils?.formatDate?.(report.created_at) || '';
          const date = make('span', { className: 'muted tiny', text: dateString });
          body.append(title, detail, date);
          const status = String(report.status || 'pending').toLowerCase();
          const badge = make('span', {
            className: `sgx-report-status ${['pending', 'reviewed', 'dismissed'].includes(status) ? status : 'unknown'}`,
            text: ['pending', 'reviewed', 'dismissed'].includes(status) ? status : 'Unknown'
          });
          row.append(body, badge);
          list.append(row);
        }
      } catch (error) {
        list.replaceChildren(make('p', {
          className: 'muted tiny',
          text: `Report history unavailable: ${error?.message || 'Please try again.'}`
        }));
      } finally {
        list.setAttribute('aria-busy', 'false');
        reload.disabled = false;
        inFlight = false;
      }
    }
    reload.addEventListener('click', () => void refresh());
    window.addEventListener('sgx:report-submitted', () => void refresh());
    await refresh();
  }

  async function showProfileSetup(main, api) {
    try {
      const user = await api.currentUser();
      const profile = await api.getProfile(user.id);
      if (!profile) return;
      const missing = [];
      if (!profile.full_name?.trim() || profile.full_name === 'SociagramX Member') missing.push('name');
      if (!profile.bio?.trim()) missing.push('bio');
      if (!profile.avatar_url?.trim() || /(?:dicebear\.com|pravatar\.cc)/i.test(profile.avatar_url)) missing.push('profile photo');
      if (!missing.length) return;
      const panel = make('section', { className: 'content-card sgx-phase-section sgx-profile-setup' });
      const title = make('h2', { text: 'Complete your profile' });
      const text = make('p', { className: 'muted tiny', text: `Add your ${missing.join(', ')} to help people recognize your account.` });
      const edit = make('a', { className: 'btn secondary small', text: 'Edit profile', href: '../settings-profile/' });
      panel.append(title, text, edit);
      const heading = main.querySelector('.page-heading');
      if (heading) heading.insertAdjacentElement('afterend', panel);
      else main.prepend(panel);
    } catch (error) {
      // Onboarding is optional: it must never block the feed/authentication.
      console.warn('Profile suggestions unavailable:', error);
    }
  }

  function showSafetyLinks(main) {
    const panel = make('section', { className: 'content-card sgx-phase-section' });
    panel.append(
      make('h2', { text: 'Account safety & reports' }),
      make('p', { className: 'muted tiny', text: 'Manage blocked accounts, review your own submitted reports, and check privacy settings. Account privacy cannot revoke media URLs previously uploaded to public Storage.' })
    );
    const links = make('div', { className: 'sgx-phase-actions' });
    links.append(
      make('a', { className: 'btn secondary small', href: '../settings-privacy/', text: 'Privacy & safety' }),
      make('a', { className: 'btn secondary small', href: '../report/', text: 'My reports' })
    );
    panel.append(links);
    main.append(panel);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    if (window.sgxSession && !(await window.sgxSession)) return;
    const page = document.body?.dataset.page;
    const api = window.SocioAPI;
    const main = document.querySelector('main.main-column');
    if (!api || !main) return;
    if (page === 'report') void showOwnReportHistory(main, api);
    if (page === 'dashboard') void showProfileSetup(main, api);
    if (page === 'settings') showSafetyLinks(main);
  });
})();
