/* Shared live account shell: consistent profile avatar and logout across SociagramX pages. */
(() => {
  // Offline-neutral avatar with real initials; never load an invented person's photo.
  const fallbackAvatar = (seed) => {
    const letters = String(seed || '').trim().split(/\s+/).slice(0, 2)
      .map(part => (part.match(/[\p{L}\p{N}]/u)?.[0] || '').toUpperCase()).join('') || '?';
    const safeLetters = letters.replace(/[&<>"']/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="#ebe7fb"/><text x="50" y="53" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif" font-size="32" font-weight="700" fill="#61558e">${safeLetters}</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  };
  const escapeAttr = (value) => String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const onReady = (fn) => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn, { once: true }) : fn();

  onReady(async () => {
    if (window.sgxSession && !(await window.sgxSession)) return;
    const db = window.socioSupabase;
    const body = document.body;
    const page = body?.dataset?.page || '';
    if (!window.sgxSession || page === 'backend-check') return;
    // Preserve the existing navigation and layout. Only the two social discovery panels are enhanced here.
    const style = document.createElement('style');
    style.textContent = `
      .sgx-live-trend { display:flex; flex-direction:column; gap:4px; padding:10px 0; border-bottom:1px solid var(--border,#eee); }
      .sgx-live-trend:last-child { border-bottom:0; }
      .sgx-live-trend a { color:inherit; text-decoration:none; font-weight:700; }
      .sgx-live-trend small { color:var(--muted,#777); }
      .sgx-live-follow { display:flex; align-items:center; gap:10px; padding:9px 0; }
      .sgx-live-follow img { width:38px; height:38px; border-radius:50%; object-fit:cover; }
      .sgx-live-follow .sgx-person { min-width:0; flex:1; display:flex; flex-direction:column; text-decoration:none; color:inherit; }
      .sgx-live-follow .sgx-person small { color:var(--muted,#777); }
      .sgx-live-follow button { border:0; background:transparent; color:var(--primary,#7048ff); font-weight:700; cursor:pointer; }
    `;
    document.head.appendChild(style);

    const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    const safeAvatar = (value, label) => window.SocioUtils?.safeMediaURL(value) || fallbackAvatar(label);
    // Resolve from this script URL; works when hosted at a project subpath or domain root.
    const shellScriptUrl = document.querySelector('script[src*="/js/global-shell.js"]')?.src;
    const rootPrefix = shellScriptUrl ? new URL('../', shellScriptUrl).pathname : '../';
    const findPanelByHeading = title => [...document.querySelectorAll('h1,h2,h3')]
      .find(node => node.textContent.trim().toLowerCase() === title.toLowerCase())?.closest('.panel, .content-card, section');

    let socialPanelsInFlight = false;
    async function hydrateLiveSocialPanels({ quiet = false } = {}) {
      if (socialPanelsInFlight) return;
      socialPanelsInFlight = true;
      try {
      const api = window.SocioAPI;
      if (!api || !db) return;
      let trendsPromise;
      const getSharedTrends = () => trendsPromise ||= api.getTrendingTopics({ hours: 24, limit: 8 });
      const suggestionPanel = findPanelByHeading('Who to follow');
      if (suggestionPanel) {
        let list = suggestionPanel.querySelector('[data-follow-suggestions]');
        if (!list) {
          list = document.createElement('div');
          list.className = 'suggestions-list';
          list.dataset.followSuggestions = '';
          const heading = suggestionPanel.querySelector('.section-top, h2')?.closest('.section-top') || suggestionPanel.querySelector('h2');
          if (heading) heading.insertAdjacentElement('afterend', list); else suggestionPanel.appendChild(list);
        }
        if (!list.dataset.loaded) list.innerHTML = '<p class="muted tiny" role="status">Loading people…</p>';
        try {
          const people = await api.getFollowSuggestions({ limit: 4 });
          if (!people.length) { list.innerHTML = '<p class="muted tiny">No new people to suggest yet.</p>'; list.dataset.loaded = 'true'; }
          else {
            list.innerHTML = people.map(person => {
              const name = person.full_name || person.username || 'SociagramX member';
              const avatar = safeAvatar(person.avatar_url, name);
              const url = `${rootPrefix}profile/?id=${encodeURIComponent(person.id)}`;
              return `<div class="suggestion"><a class="suggestion-person" href="${url}" aria-label="View ${escapeHTML(name)}'s profile"><img class="avatar" src="${escapeAttr(avatar)}" alt="" loading="lazy"></a><div class="suggestion-info"><strong>${escapeHTML(name)}</strong><span>@${escapeHTML(person.username || 'member')}</span></div><button class="follow-btn" type="button" data-follow-user="${escapeAttr(person.id)}" data-follow-state="not-following" aria-pressed="false">Follow</button></div>`;
            }).join('');
            list.dataset.loaded = 'true';
            if (api.getFollowStatuses) {
              const versions = new Map([...list.querySelectorAll('[data-follow-user]')].map(b => [b,b.dataset.changeVersion]));
              const statuses = await api.getFollowStatuses(people.map(p => p.id));
              list.querySelectorAll('[data-follow-user]').forEach(button => {
                if (button.disabled || button.dataset.changeVersion !== versions.get(button)) return;
                const status = statuses[button.dataset.followUser];
                button.textContent = !status ? 'Follow' : status === 'pending' ? 'Requested' : 'Following';
                button.dataset.followState = !status ? 'not-following' : status === 'pending' ? 'pending' : 'following';
                button.setAttribute('aria-pressed', String(Boolean(status)));
                button.classList.toggle('is-following', status === 'accepted');
                button.classList.toggle('is-pending', status === 'pending');
              });
            }
          }
        } catch (error) { console.warn('Live suggestions unavailable:', error); if (!list.dataset.loaded) list.innerHTML = '<p class="muted tiny" role="alert">Suggestions are temporarily unavailable.</p>'; }
      }

      // Convert both sidebar trends and in-page "Popular topics" chips to actual recent hashtag activity.
      const popularPanel = findPanelByHeading('Popular topics');
      if (popularPanel && api.getTrendingTopics) {
        let popularList = popularPanel.querySelector('[data-live-popular-topics]');
        if (!popularList) {
          popularList = document.createElement('div');
          popularList.dataset.livePopularTopics = 'true';
          popularList.className = 'sgx-live-popular-topics';
          const oldContent = [...popularPanel.children].filter(node => !node.matches('h1,h2,h3,.section-top'));
          oldContent.forEach(node => node.remove());
          popularPanel.appendChild(popularList);
        }
        if (!popularList.dataset.loaded) popularList.innerHTML = '<p class="muted tiny" role="status">Loading popular topics…</p>';
        try {
          const topics = await getSharedTrends();
          popularList.innerHTML = topics.length ? topics.map(topic => `<a class="btn secondary small" style="margin:4px" href="${rootPrefix}hashtag/?tag=${encodeURIComponent(topic.name)}">#${escapeHTML(topic.name)} <span class="muted">${Number(topic.count).toLocaleString()}</span></a>`).join('') : '<p class="muted tiny">No popular hashtags in the last 24 hours yet.</p>';
          popularList.dataset.loaded = 'true';
        } catch (error) {
          console.warn('Live popular topics unavailable:', error);
          if (!popularList.dataset.loaded) popularList.innerHTML = '<p class="muted tiny" role="alert">Popular topics are temporarily unavailable.</p>'; 
        }
      }

      const trendPanel = findPanelByHeading('Trending topics');
      if (trendPanel && api.getTrendingTopics) {
        const oldTrends = [...trendPanel.querySelectorAll('.trend, [data-trending-list], .sgx-trend-list')];
        let list = trendPanel.querySelector('[data-trending-list]');
        if (!list) { list = document.createElement('div'); list.dataset.trendingList = ''; list.className = 'sgx-trend-list'; }
        oldTrends.forEach(node => { if (node !== list) node.remove(); });
        if (!list.isConnected) (trendPanel.querySelector('.section-top') || trendPanel.querySelector('h2') || trendPanel).insertAdjacentElement('afterend', list);
        if (!list.dataset.loaded) list.innerHTML = '<p class="muted tiny" role="status">Loading trending topics…</p>';
        try {
          const topics = (await getSharedTrends()).slice(0, 5);
          list.innerHTML = topics.length ? topics.map(topic => `<div class="sgx-live-trend"><a href="${rootPrefix}hashtag/?tag=${encodeURIComponent(topic.name)}">#${escapeHTML(topic.name)}</a><small>${Number(topic.count).toLocaleString()} ${topic.count === 1 ? 'post' : 'posts'} in the last 24 hours</small></div>`).join('') : '<p class="muted tiny">No trending hashtags in the last 24 hours yet.</p>';
          list.dataset.loaded = 'true';
        } catch (error) { console.warn('Live trending topics unavailable:', error); if (!list.dataset.loaded) list.innerHTML = '<p class="muted tiny" role="alert">Trending topics are temporarily unavailable.</p>';  }
      }
      } finally { socialPanelsInFlight = false; }
    }

    // Ensure every navigation/profile avatar is sourced from the signed-in user's real profile.
    let user = null;
    let profile = null;
    if (db?.auth) {
      try {
        user = await window.SocioAPI.currentUser();
        if (user && window.SocioAPI?.getProfile) profile = await window.SocioAPI.getProfile(user.id).catch(() => null);
      } catch (error) { console.warn('Could not load current SociagramX profile:', error); }
    }

    const displayName = user
      ? (profile?.full_name || profile?.username || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Your profile')
      : 'Sign in to view your profile';
    const avatar = safeAvatar(profile?.avatar_url || user?.user_metadata?.avatar_url, displayName);
    document.querySelectorAll('.top-actions img.avatar, [data-current-user-card] img, .composer [data-current-avatar], .right-column [data-current-avatar], [data-current-user-avatar]').forEach(img => {
      img.src = avatar;
      img.alt = `${displayName} profile photo`;
      img.loading = 'lazy';
      img.addEventListener('error', () => { img.src = fallbackAvatar(displayName); }, { once: true });
    });
    document.querySelectorAll('.right-column [data-current-user-name], .right-column [data-current-name]').forEach(el => { el.textContent = displayName; });
    document.querySelectorAll('.right-column [data-current-username], .right-column [data-current-handle]').forEach(el => { el.textContent = profile?.username ? `@${profile.username}` : (user?.email || ''); });
    document.querySelectorAll('.right-column [data-current-bio]').forEach(el => { el.textContent = user ? (profile?.bio || 'Share a little about yourself.') : ''; });
    // Use actual row counts instead of profile-card demo numbers or potentially stale counters.
    async function refreshCounts() {
      if (!db || !user || !document.querySelector(".right-column [data-current-posts]")) return;
      const countRows = async (table, column, statusFilter = false) => {
        let query = db.from(table).select('*', { count: 'exact', head: true }).eq(column, user.id);
        if (statusFilter) query = query.eq('status', 'accepted');
        const result = await query;
        if (result.error) throw result.error;
        return Number(result.count || 0);
      };
      try {
        const [postsCount, followersCount, followingCount] = await Promise.all([
          countRows('posts', 'user_id'),
          countRows('follows', 'following_id', true),
          countRows('follows', 'follower_id', true)
        ]);
        document.querySelectorAll('.right-column [data-current-posts]').forEach(el => { el.textContent = postsCount.toLocaleString(); });
        document.querySelectorAll('.right-column [data-current-followers]').forEach(el => { el.textContent = followersCount.toLocaleString(); });
        document.querySelectorAll('.right-column [data-current-following]').forEach(el => { el.textContent = followingCount.toLocaleString(); });
      } catch (error) { console.warn('Live profile counts unavailable:', error); }
    }

    void refreshCounts();

    // Populate existing user summary cards with real profile data rather than demo names/bios.
    document.querySelectorAll('[data-current-user-card]').forEach(card => {
      const nameNode = card.querySelector('[data-current-user-name]') || card.querySelector('b, strong');
      const handleNode = card.querySelector('[data-current-username]') || card.querySelector('.muted.tiny');
      if (nameNode && user) nameNode.textContent = displayName;
      if (handleNode && user) handleNode.textContent = profile?.username ? `@${profile.username}` : (user.email || '');
      const image = card.querySelector('img');
      if (image && user) image.src = avatar;
      const bioNode = card.querySelector('[data-current-user-bio]');
      if (bioNode && user) bioNode.textContent = profile?.bio || 'Share a little about yourself.';
    });

    // Standardized logout action on every page with a top action bar or sidebar.
    const addLogout = (host) => {
      if (!host || host.querySelector('[data-global-logout]')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'icon-btn global-logout-btn';
      button.dataset.globalLogout = 'true';
      button.title = 'Log out';
      button.setAttribute('aria-label', 'Log out');
      button.innerHTML = '<span aria-hidden="true">' + window.sxStudio.icon('logout') + '</span><span class="global-logout-label">Log out</span>';
      button.addEventListener('click', async () => {
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        try {
          if (db?.auth) {
            const { error } = await db.auth.signOut({ scope: "local" });
            if (error) throw error;
          }
          try { localStorage.removeItem('sx-user'); } catch (_) {}
          location.replace(rootPrefix + 'login/');
        } catch (error) {
          button.disabled = false;
          button.removeAttribute('aria-busy');
          const message = error?.message || 'Could not log out. Please try again.';
          if (window.SocioUtils?.toast) window.SocioUtils.toast(message, 'error'); else alert(message);
        }
      });
      host.appendChild(button);
    };
    if (window.sgxSession) {
      const actions = document.querySelector('.top-actions');
      if (actions && window.sgxSession) {
        const menu = document.createElement('details');
        menu.className = 'quick-pages';
        menu.innerHTML = '<summary class="icon-btn" aria-label="More pages">' + window.sxStudio.icon('menu') + '</summary><nav aria-label="More pages"></nav>';
        for (const [route, label] of Object.entries({
          search: 'Search', 'create-post': 'Create post', 'create-story': 'Add story',
          'create-reel': 'Create reel', bookmarks: 'Saved', 'follow-requests': 'Follow requests',
          profile: 'My profile', settings: 'Settings'
        })) {
          const link = document.createElement('a');
          link.href = rootPrefix + route + '/';
          link.textContent = label;
          if (page === route) link.setAttribute('aria-current', 'page');
          menu.querySelector('nav').append(link);
        }
        actions.append(menu);
        document.addEventListener('click', event => {
          if (!menu.contains(event.target)) menu.open = false;
        });
        document.addEventListener('keydown', event => {
          if (event.key === 'Escape' && menu.open) {
            menu.open = false;
            menu.querySelector('summary').focus();
          }
        });
      }
      addLogout(actions);
      const nav = document.querySelector('.sidebar .nav-card');
      if (nav) {
        if (!nav.querySelector('a[href$="/follow-requests/"]')) {
          const requests = document.createElement('a');
          requests.className = 'nav-link';
          requests.href = rootPrefix + 'follow-requests/';
          requests.innerHTML = '<span class="nav-icon" aria-hidden="true">' + window.sxStudio.icon('requests') + '</span> Follow requests';
          nav.append(requests);
        }
        const existing = nav.querySelector('[data-global-sidebar-logout]');
        if (!existing) {
          const link = document.createElement('button');
          link.type = 'button';
          link.className = 'nav-link global-sidebar-logout';
          link.dataset.globalSidebarLogout = 'true';
          link.innerHTML = '<span class="nav-icon" aria-hidden="true">' + window.sxStudio.icon('logout') + '</span> Log out';
          link.addEventListener('click', () => document.querySelector('[data-global-logout]')?.click());
          nav.appendChild(link);
        }
      }
    }

    // Keep all existing profile destinations connected to the current account.
    if (profile?.id) {
      document.querySelectorAll('a[href$="/profile/"], a[href$="/profile/index.html"]').forEach(link => {
        if (!link.dataset.viewingOtherProfile) link.setAttribute('aria-label', `Open ${displayName}'s profile`);
      });
    }

    hydrateLiveSocialPanels().catch(error => console.warn('Live social panels could not initialize:', error));
    // Avoid querying full trending data on every individual Realtime event. Pause
    // refreshes in background tabs; coalesce bursts of related row changes.
    let socialTimer = null;
    let socialPanelChannel = null;
    let socialLastRefresh = Date.now();
    let disposed = false;
    const scheduleSocialRefresh = (immediate = false) => {
      if (disposed || document.visibilityState !== 'visible') return;
      if (socialTimer) window.clearTimeout(socialTimer);
      const delay = immediate ? 0 : Math.max(600, 6000 - (Date.now() - socialLastRefresh));
      socialTimer = window.setTimeout(() => {
        socialTimer = null;
        if (disposed || document.visibilityState !== 'visible') return;
        socialLastRefresh = Date.now();
        void refreshCounts();
        hydrateLiveSocialPanels({ quiet: true }).catch(error => console.warn('Live social panel refresh failed:', error));
      }, delay);
    };
    const fallbackInterval = window.setInterval(() => scheduleSocialRefresh(), 60000);
    const onFocus = () => scheduleSocialRefresh();
    const onVisibility = () => { if (document.visibilityState === 'visible') scheduleSocialRefresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    if (db?.channel) {
      try {
        socialPanelChannel = db.channel('sgx-live-suggestions-trends')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, () => scheduleSocialRefresh())
          .on('postgres_changes', { event: '*', schema: 'public', table: 'post_hashtags' }, () => scheduleSocialRefresh())
          .on('postgres_changes', { event: '*', schema: 'public', table: 'follows' }, () => scheduleSocialRefresh())
          .subscribe();
      } catch (error) { console.warn('Supabase Realtime subscription unavailable; using periodic refresh.', error); }
    }
    window.addEventListener('pagehide', () => {
      disposed = true;
      window.clearInterval(fallbackInterval);
      if (socialTimer) window.clearTimeout(socialTimer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      if (socialPanelChannel) db?.removeChannel(socialPanelChannel);
    }, { once: true });

    // The shared app.js handler owns follow actions on every authenticated page.
    // Do not attach a second click handler: one click must never produce two writes.
    let socialRefreshQueued = false;
    window.addEventListener('sgx:data-change', event => {
      if (!['follow', 'follow-request', 'post', 'post-delete', 'block'].includes(event.detail?.kind)) return;
      if (socialRefreshQueued) return;
      socialRefreshQueued = true;
      Promise.resolve().then(() => scheduleSocialRefresh(true))
        .catch(error => console.warn('Social panel refresh failed:', error))
        .finally(() => { socialRefreshQueued = false; });
    });
  });
})();
