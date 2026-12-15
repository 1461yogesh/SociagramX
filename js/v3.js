(() => {
    'use strict';
    const tags = text => [...new Set((String(text || '').toLowerCase()
        .match(/#[\p{L}\p{M}\p{N}_]+/gu) || []).map(t => t.slice(1,41)))].slice(0,12);
    function read(key, fallback) {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
        catch { return fallback; }
    }
    function write(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; }
        catch { return false; }
    }
    const key = id => 'sx3:topics:' + id;
    const discovery = window.SXDiscovery = {
        load(id) {
            const data = read(key(id), {});
            return {
                topics: Array.isArray(data.topics) ? data.topics.slice(0,12) : [],
                learn: data.learn === true,
                recent: data.recent === true,
                signals: data.learn && Array.isArray(data.signals)
                    ? data.signals.filter(s => Array.isArray(s?.tags) && s.at > Date.now()-2592000000).slice(-60) : []
            };
        },
        record(id, action, item, text, on) {
            const data = this.load(id);
            if (!data.learn) return;
            const ref = action + ':' + item;
            data.signals = data.signals.filter(s => s.ref !== ref);
            const topics = tags(text);
            if (on && topics.length) data.signals.push({ref, tags:topics, at:Date.now()});
            data.signals = data.signals.slice(-60);
            write(key(id), data);
        },
        boost(data, text) {
            const values = tags(text);
            if (!values.length) return 0;
            let bonus = values.some(tag => data.topics.includes(tag)) ? 5 : 0;
            for (const signal of data.signals) {
                if (signal.tags.some(t => values.includes(t))) {
                    bonus += Math.exp(-Math.max(0, Date.now()-signal.at)/604800000);
                }
            }
            return Math.min(8, bonus);
        }
    };
    document.addEventListener('DOMContentLoaded', async () => {
        const form = document.querySelector('#v3-preferences');
        if (!form) return;
        const id = await window.sgxSession;
        if (!id) return;
        const fields = form.elements;
        const status = form.querySelector('#pref-status');
        function paint(data) {
            fields.topics.value = data.topics.join(', ');
            fields.learn.checked = data.learn;
            fields.recent.checked = data.recent;
        }
        paint(discovery.load(id));
        function store(data) {
            if (!write(key(id),data)) { status.textContent = 'Browser storage unavailable.'; return; }
            paint(data);
            status.textContent = 'Saved. Reopen your feed to see changes.';
        }
        form.onsubmit = event => {
            event.preventDefault();
            const topics = tags(fields.topics.value.split(/[\s,]+/).map(t => '#'+t).join(' '));
            store({topics, learn:fields.learn.checked, recent:fields.recent.checked,
                signals:fields.learn.checked ? discovery.load(id).signals : []});
        };
        form.querySelector('#forget').onclick = () => store({topics:[], learn:false, recent:false, signals:[]});
    });

    window.SXInbox = (layout, user, notify) => {
        const get = selector => layout.querySelector(selector);
        const store = 'sx3:mail:' + user;
        const data = read(store, {});
        const pins = new Set(Array.isArray(data.pins) ? data.pins : []);
        const stars = new Set(Array.isArray(data.stars) ? data.stars : []);
        const input = get('#message-compose');
        const search = get('#message-thread-search');
        let recipient;
        get('#message-conversations').insertAdjacentHTML('beforebegin', `
            <div class="v3-tools">
             <input id="inbox-find" type="search" placeholder="Filter recent chats" aria-label="Filter recent chats">
             <select aria-label="Show chats" id="inbox-mode">
              <option value="all">All chats</option><option value="unread">Unread</option><option value="pins">Pinned</option>
             </select>
            </div>`);
        get('#message-thread-title').insertAdjacentHTML('afterend', `
            <div id="thread-tools" hidden>
             <div class="v3-tools">
              <button type="button" class="btn secondary small" id="pin-thread">Pin chat</button>
              <button type="button" class="btn secondary small" id="stars-only" aria-pressed="false">Starred only</button>
              <button type="button" class="btn secondary small" id="jump-end">Latest</button>
             </div>
             <p class="tiny muted">Pins and stars stay in this browser. Starred searches cover loaded messages.</p>
            </div>`);
        input.insertAdjacentHTML('afterend', `
            <div class="v3-tools">
              <span class="tiny muted">Ctrl / ⌘ + Enter to send</span>
              <output class="tiny muted" id="length"></output>
            </div>`);
        function counter() { get('#length').textContent = input.value.length+' / 5000'; }
        input.addEventListener('input',counter);
        layout.addEventListener('click',() => queueMicrotask(counter));
        input.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && !event.repeat) {
                event.preventDefault();
                input.form.requestSubmit();
            }
        });
        const redraw = () => layout.dispatchEvent(new Event('sx-inbox'));
        get('#inbox-mode').onchange = redraw;
        get('#inbox-find').oninput = redraw;
        const pin = get('#pin-thread');
        const only = get('#stars-only');
        function paint() {
            pin.textContent = pins.has(recipient) ? 'Unpin chat' : 'Pin chat';
            pin.ariaPressed = String(pins.has(recipient));
        }
        function toggle(set, id) {
            if (set.has(id)) set.delete(id);
            else set.add(id);
            if (!write(store, {pins:[...pins],stars:[...stars]})) notify('Saved only until this page closes.');
        }
        pin.onclick = () => { toggle(pins,recipient); paint(); redraw(); };
        only.onclick = () => {
            only.ariaPressed = String(only.ariaPressed !== 'true');
            search.dispatchEvent(new Event('input'));
        };
        get('#jump-end').onclick = () => {
            const box = get('#message-thread-content');
            box.scrollTop = box.scrollHeight;
        };
        layout.addEventListener('click', async event => {
            const bubble = event.target.closest('[data-message-id]');
            if (!bubble) return;
            const id = bubble.dataset.messageId;
            if (event.target.closest('[data-star]')) {
                const scroll = get('#message-thread-content').scrollTop;
                toggle(stars,id);
                search.dispatchEvent(new Event('input'));
                get('#message-thread-content').scrollTop = scroll;
            }
            if (event.target.closest('[data-copy]')) {
                try { await navigator.clipboard.writeText(bubble.querySelector('p').textContent); notify('Copied'); }
                catch { notify('Clipboard unavailable. Select the message text to copy.'); }
            }
        });
        return {
            open(id) { recipient=id; get('#thread-tools').hidden=false; only.ariaPressed='false'; paint(); counter(); },
            visible(id) { return only.ariaPressed !== 'true' || stars.has(String(id)); },
            actions(id) {
                const on = stars.has(String(id));
                return `<div class="v3-actions"><button type="button" data-star aria-pressed="${on}">${on ? '★ Starred' : '☆ Star'}</button>
                    <button type="button" data-copy>Copy</button></div>`;
            },
            pinned(id) { return pins.has(id); },
            filter(rows) {
                const q = get('#inbox-find').value.toLowerCase().trim();
                const mode = get('#inbox-mode').value;
                return rows.filter(row => (mode !== 'unread' || row.unreadCount)
                    && (mode !== 'pins' || pins.has(row.userId))
                    && [row.profile?.username,row.profile?.full_name,row.lastMessage.content]
                        .some(s => String(s || '').toLowerCase().includes(q)))
                    .sort((a,b) => Number(pins.has(b.userId))-Number(pins.has(a.userId)));
            }
        };
    };

    window.SXMedia = {
        story(viewer, story, user, api, notify) {
            if (story.user_id === user) {
                const label = document.createElement('p');
                label.className = 'tiny muted';
                label.textContent = 'Checking viewers…';
                viewer.append(label);
                api.storyAudience(story.id).then(count => {
                    label.textContent = count == null ? 'Views unavailable' : count+' unique viewers · excludes you';
                }).catch(() => { label.textContent = 'Views unavailable'; });
                return;
            }
            if (!viewer.querySelector('.sx-stage')) return;
            const reply = document.createElement('button');
            reply.className = 'btn small';
            reply.type = 'button';
            reply.textContent = 'Reply privately';
            viewer.append(reply);
            reply.onclick = () => {
                const pause = viewer.querySelector('[data-story-pause]');
                if (pause?.textContent === 'Pause') pause.click();
                viewer.querySelector('video')?.pause();
                const form = document.createElement('form');
                form.className = 'v3-tools';
                form.innerHTML = `<textarea aria-label="Story reply" required maxlength="1500" placeholder="Reply by direct message"></textarea>
                    <button class="btn small">Send reply</button><button type="button" class="btn secondary small">Cancel</button>`;
                reply.replaceWith(form);
                const box = form.querySelector('textarea');
                box.focus();
                form.lastElementChild.onclick = () => form.replaceWith(reply);
                form.onsubmit = async event => {
                    event.preventDefault();
                    if (!box.value.trim() || box.disabled) return;
                    if (Date.parse(story.expires_at) <= Date.now()) return notify('Story expired.');
                    box.disabled = true;
                    form.lastElementChild.disabled = true;
                    try {
                        const link = new URL('./',location.href);
                        link.searchParams.set('id',story.id);
                        await api.sendMessage({receiverId:story.user_id, content:'Reply to your story · '+link.href+'\n'+box.value.trim()});
                        form.replaceWith(reply);
                        notify('Reply sent');
                    } catch (error) { notify(error.message || 'Reply failed.'); }
                    finally { box.disabled = false; form.lastElementChild.disabled = false; }
                };
            };
        },
        reels(main) {
            if (!main) return;
            const list = () => [...main.querySelectorAll('[data-reel] video')];
            const toolbar = document.createElement('section');
            toolbar.className = 'content-card v3-tools';
            toolbar.innerHTML = `<label>Speed <select aria-label="Playback speed">
                <option>0.75</option><option selected>1</option><option>1.25</option><option>1.5</option><option>2</option>
                </select> ×</label>
                <label><input type="checkbox" id="loop-video"> Loop reel</label>
                <label><input type="checkbox" id="advance-video"> Next on finish</label>
                <small class="muted">Use ↑ and ↓ to move between reels.</small>`;
            main.querySelector('[data-live-reels-status]')?.before(toolbar);
            const speed = toolbar.querySelector('select');
            const loop = toolbar.querySelector('#loop-video');
            const advance = toolbar.querySelector('#advance-video');
            function apply(video) {
                video.playbackRate = Number(speed.value);
                video.loop = loop.checked;
            }
            toolbar.onchange = event => {
                if (event.target === loop && loop.checked) advance.checked = false;
                if (event.target === advance && advance.checked) loop.checked = false;
                list().forEach(apply);
            };
            main.addEventListener('play', e => { if (e.target.matches('video')) apply(e.target); },true);
            function move(video, step, play) {
                const videos = list();
                const next = videos[videos.indexOf(video)+step];
                if (!next) return;
                video.pause();
                next.scrollIntoView({block:'center',behavior:window.sxStudio.reduced() ? 'instant':'smooth'});
                if (play) {
                    next.muted = video.muted;
                    next.play().catch(() => {});
                }
            }
            main.addEventListener('ended', e => {
                if (e.target.matches('video') && advance.checked && !document.hidden && !window.sxStudio.reduced()) move(e.target,1,true);
            },true);
            document.addEventListener('keydown', e => {
                if (e.altKey || e.metaKey || e.ctrlKey || !['ArrowDown','ArrowUp'].includes(e.key)
                    || e.target.closest('input,textarea,select,button,video,[contenteditable],dialog')
                    || main.querySelector('[data-reel-comments-panel]:not([hidden])')) return;
                const distance = v => Math.abs(v.getBoundingClientRect().top + v.offsetHeight/2 - innerHeight/2);
                const current = list().sort((a,b) => distance(a)-distance(b))[0];
                if (current) { e.preventDefault(); move(current,e.key === 'ArrowDown' ? 1 : -1,false); }
            });
        }
    };
})();
