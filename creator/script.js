document.addEventListener('DOMContentLoaded', async () => {
    const owner = await window.sgxSession;
    if (!owner) return;
    const get = id => document.getElementById(id);
    const escape = text => window.SocioUtils.escapeHTML(String(text ?? ''));
    const number = value => Math.max(0, Number(value) || 0);
    let current = [];
    let report;
    let version = 0;
    function render() {
        if (!report) return;
        const format = get('format').value;
        const sort = get('order').value;
        current = report.items.filter(item => format === 'all' || item.kind === format).map(row => {
            const likes = number(row.likes_count);
            const comments = number(row.comments_count);
            const reposts = number(row.reposts_count);
            return {
                kind:row.kind, id:row.id, date:row.created_at,
                title:row.content || row.caption || 'Media without a caption',
                likes, comments, reposts, total:likes+comments+reposts
            };
        }).sort((a,b) => sort === 'new' ? Date.parse(b.date)-Date.parse(a.date) : b[sort]-a[sort]);
        const sum = key => current.reduce((n,row) => n+row[key],0);
        const stats = [
            ['Published',current.length], ['Interactions',sum('total')],
            ['Likes',sum('likes')], ['Comments',sum('comments')],
            ['Reposts',sum('reposts')], ['Per item',current.length ? (sum('total')/current.length).toFixed(1) : '—']
        ];
        get('metrics').innerHTML = stats.map(([label,value]) =>
            `<div><strong>${value}</strong><span>${label}</span></div>`).join('');
        get('scope').textContent = 'Lifetime interactions on items published in the last '+report.days+
            ' days. '+(report.limited ? 'Sample limited to the latest 100 per format.' : 'Includes visible items from your account.');
        const peak = Math.max(1,...current.map(item => item.total));
        get('results').innerHTML = current.map(item => `
            <a class="v3-result" href="../${item.kind === 'post' ? 'post' : 'reels'}/?id=${encodeURIComponent(item.id)}">
             <small class="muted">${item.kind.toUpperCase()} · ${escape(new Date(item.date).toLocaleDateString())}</small>
             <b>${escape(item.title.slice(0,110))}</b>
             <progress max="${peak}" value="${item.total}" aria-label="Interactions compared with best item"></progress>
             <span class="tiny">${item.total} interactions · ${item.likes} likes · ${item.comments} comments · ${item.reposts} reposts</span>
            </a>`).join('') || '<p>No content published in this selection.</p>';
        get('export').disabled = !current.length;
    }
    async function load() {
        const request = ++version;
        report = null;
        current = [];
        get('metrics').replaceChildren();
        get('results').replaceChildren();
        get('export').disabled = true;
        get('scope').textContent = 'Loading performance…';
        try {
            const result = await window.SocioAPI.getCreatorInsights({days:Number(get('period').value)});
            if (request !== version || (window.sgxActiveAccount && window.sgxActiveAccount() !== owner)) return;
            report = result;
            render();
        } catch {
            if (request === version) get('scope').textContent = 'Could not load insights. Select Refresh to retry.';
        }
    }
    get('refresh').onclick = load;
    get('period').onchange = load;
    get('format').onchange = get('order').onchange = render;
    get('export').onclick = () => {
        if (!current.length) return;
        const keys = ['kind','id','date','likes','comments','reposts','total'];
        const csv = [keys.join(','),...current.map(row => keys.map(key =>
            '"' + String(row[key]).replace(/^[\s=+@-]+/,'').replaceAll('"','""') + '"').join(','))].join('\r\n');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
        link.download = 'SociagramX-'+report.days+'d-'+get('format').value+'.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href),1500);
    };
    await load();
});
