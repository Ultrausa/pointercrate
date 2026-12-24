// GitHub Pages adapter for the fork's read-only views.
const mount = '/pointercrate';
const russian = document.documentElement.lang === 'ru-RU';
const prefix = mount + (russian ? '/ru' : '');
window.active_list = document.documentElement.dataset.list;
window.listURL = prefix + '/' + active_list + '/';
window.localeURL = code => mount + (code === 'ru-RU' ? '/ru' : '') +
    location.pathname.slice(prefix.length).replace(/^\/$/,'/demonlist/') + location.search;
if (document.cookie.includes('preference-theme=dark')) document.documentElement.dataset.theme = 'dark';
if (document.cookie.includes('preference-locale=ru-RU') && !russian)
    location.replace(localeURL('ru-RU'));

// Keep links to levels and players from the earlier Pages site working.
const old = location.hash.match(/^#(level|player)\/(\d+)$/);
if (old) location.replace(prefix+'/ratedplus/'+(old[1]==='player'?'statsviewer/':'')+'?'+old[1]+'='+old[2]);
if (location.hash==='#players') location.replace(prefix+'/ratedplus/statsviewer/');

window.readPublicAPI = async function(path) {
    const url = new URL(path,'https://pointercrate.com');
    if (url.origin !== 'https://pointercrate.com' || !url.pathname.startsWith('/api/')) throw Error('Invalid API path');
    const ranking = url.pathname.endsWith('/ranking/');
    const params = url.searchParams;
    if (ranking) params.set('limit','50');
    const res = await fetch(url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(18000)});
    const data = await res.json();
    if (!res.ok) throw {status:res.status,data};
    const headers = {};
    if (ranking) {
        // Browsers cannot read the API's Links header cross-origin. Its cursor
        // is the global ranking index, not the player ID.
        const links = [];
        const cursor = Number(params.get('after')||0);
        function link(rel,value) {
            const query = new URLSearchParams(params);
            query.set('after',String(Math.max(0,value)));
            links.push('<'+url.pathname+'?'+query+'>; rel='+rel);
        }
        if (cursor) link('prev', cursor-50);
        if (data.length===50) link('next', Math.max(cursor+50,data.at(-1).rank||0));
        headers.links=links.join(',');
        if(window.statsViewer) statsViewer.currentLink=url.pathname+url.search;
    }
    return {status:res.status,data,headers};
};
function tick(callback) {
    let last = Date.now();
    function check() {
        if (!document.hidden && Date.now()-last>=300000) {
            last=Date.now();
            callback();
        }
    }
    setInterval(check,15000);
    document.addEventListener('visibilitychange',check);
}
tick(()=>{
    if (!window.statsViewer) return;
    statsViewer.refresh();
    const selected=statsViewer.currentObject;
    const id=selected?.id ?? selected?.country_code;
    if (id) statsViewer.selectArbitrary(id).catch(console.warn);
});
