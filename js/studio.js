// Preferences are device-local. Apply them before the first paint.
(() => {
    'use strict';
    const root = document.documentElement;
    const colors = ['iris', 'ocean', 'jade', 'berry'];
    function read(key) {
        try { return localStorage.getItem(key); } catch { return null; }
    }
    function save(key, value) {
        try { localStorage.setItem(key, value); }
        catch {
            document.querySelector('[data-appearance-note]').textContent =
                'Browser storage is unavailable. This choice applies to the current page.';
        }
    }
    const color = read('sx-accent');
    root.dataset.accent = colors.includes(color) ? color : 'iris';
    root.dataset.motion = read('sx-motion') === 'reduce' ? 'reduce' : 'system';
    const system = matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = () => system.matches || root.dataset.motion === 'reduce';
    const paths = {
        dashboard: 'M3 10 12 3 21 10V21H15V14H9V21H3Z',
        explore: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16 8l-2.5 5.5L8 16l2.5-5.5Z',
        reels: 'M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3ZM3 8H21M7 3l3 5m3-5 3 5m-6 3v7l6-3.5Z',
        messages: 'M21 11.5a9.5 9.5 0 0 1-13 9L3 22l1-6A9.5 9.5 0 1 1 21 11.5ZM8 12h.2m3.6 0h.2m3.6 0h.2',
        notifications: 'M5 10a7 7 0 1 1 14 0q0 5 2 7H3q2-2 2-7Zm5 10q2 3 4 0',
        bookmarks: 'M5 4Q5 3 7 3H17Q19 3 19 4V21L12 16 5 21Z',
        profile: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
        settings: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
        search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
        moon: 'M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z',
        sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
        like: 'M12 21C-7 9 6-2 12 6 18-2 31 9 12 21Z',
        comment: 'M21 11a9 9 0 0 1-12 9l-6 1 1.5-5A9 9 0 1 1 21 11Z',
        share: 'M22 2 15 22 11 13 2 9ZM11 13 22 2',
        repost: 'M4 12V9Q4 6 7 6H20l-3-3m3 3-3 3m3 3v3q0 3-3 3H4l3 3m-3-3 3-3',
        photo: 'M3 3h18v18H3ZM3 17l5-6 5 5 3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
        story: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 8v8m-4-4h8',
        logout: 'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
        requests: 'M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20a7 6 0 0 1 14 0m3-13v6m-3-3h6',
        menu: 'M3 6h18M3 12h18M3 18h18',
        left: 'M15 5l-7 7 7 7',
        right: 'M9 5l7 7-7 7'
    };
    function icon(name) {
        if (!Object.hasOwn(paths, name)) return '';
        return `<svg class="sx-icon" aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
    }
    window.sxStudio = { icon, reduced };
    document.addEventListener('DOMContentLoaded', () => {
        const one = selector => document.querySelector(selector);
        for (const link of document.querySelectorAll('.nav-link[href], .mobile-nav a')) {
            const name = link.pathname.split('/').filter(Boolean).pop();
            const target = link.querySelector('span');
            if (target && icon(name)) target.innerHTML = icon(name);
            if (link.classList.contains('active')) link.setAttribute('aria-current', 'page');
        }
        const bell = one('.top-actions a[href$="/notifications/"]');
        if (bell) {
            bell.setAttribute('aria-label', 'Notifications');
            bell.innerHTML = icon('notifications');
        }
        const search = one('.top-search');
        if (search?.firstChild?.nodeType === 3) search.firstChild.remove();
        search?.insertAdjacentHTML('afterbegin', icon('search'));
        const theme = one('[data-theme]');
        if (theme) {
            const paint = () => {
                const dark = document.body.classList.contains('dark');
                theme.innerHTML = icon(dark ? 'sun' : 'moon');
                theme.setAttribute('aria-label', 'Dark appearance');
                theme.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
            };
            paint();
            new MutationObserver(paint).observe(document.body, { attributes:true, attributeFilter:['class'] });
        }
        document.querySelectorAll('.composer-shortcuts a').forEach(link => {
            const key = {Photo:'photo', Reel:'reels', Story:'story'}[link.textContent.trim()];
            if (key) link.insertAdjacentHTML('afterbegin', icon(key));
        });
        for (const choice of document.querySelectorAll('[name="sx-accent"]')) {
            choice.checked = choice.value === root.dataset.accent;
            choice.onchange = () => {
                root.dataset.accent = choice.value;
                save('sx-accent', choice.value);
            };
        }
        const motion = one('#sx-motion');
        if (motion) {
            motion.checked = root.dataset.motion === 'reduce';
            motion.onchange = () => {
                root.dataset.motion = motion.checked ? 'reduce' : 'system';
                save('sx-motion', root.dataset.motion);
            };
        }
        const row = one('.stories .story-row');
        if (row) {
            const controls = document.createElement('div');
            controls.className = 'sx-arrows';
            const buttons = ['left','right'].map((dir, i) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.ariaLabel = i ? 'More stories' : 'Earlier stories';
                button.innerHTML = icon(dir);
                button.onclick = () => row.scrollBy({
                    left:(i ? 1 : -1) * row.clientWidth * .8,
                    behavior: reduced() ? 'instant' : 'smooth'
                });
                controls.append(button);
                return button;
            });
            row.parentNode.querySelector('.section-top h2').after(controls);
            const update = () => {
                const end = row.scrollWidth - row.clientWidth;
                controls.hidden = end <= 1;
                buttons[0].disabled = row.scrollLeft <= 1;
                buttons[1].disabled = row.scrollLeft >= end - 1;
            };
            row.addEventListener('scroll', update, {passive:true});
            new ResizeObserver(update).observe(row);
            new MutationObserver(update).observe(row, {childList:true});
            update();
        }
        const art = one('.landing-visual');
        if (art && matchMedia('(pointer:fine)').matches) {
            art.addEventListener('pointermove', event => {
                if (reduced()) return;
                const box = art.getBoundingClientRect();
                art.style.setProperty('--dx', ((event.clientX-box.left)/box.width-.5)*22+'px');
                art.style.setProperty('--dy', ((event.clientY-box.top)/box.height-.5)*18+'px');
            });
            art.onpointerleave = () => {
                art.style.removeProperty('--dx');
                art.style.removeProperty('--dy');
            };
        }
    });
})();
