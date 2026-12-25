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

const mirrorModule=import('./mirror.mjs');
async function localPlayer(id,upstream,lib){
    const [source,changes]=await Promise.all([lib.catalog(),lib.edits()]);
    const levels=lib.merge(source.levels,changes);
    const index=new Map(levels.map(d=>[d.id,d]));
    let p=upstream?.data;
    if(!p&&id>0){
        const players=await lib.backup("players");
        const info=players.find(x=>x.id===id);
        if(info){
            const group=await lib.backup("profiles-"+Math.floor(id/500)).catch(()=>({}));
            const entries=group[id]||{};
            p={...info,records:(entries.records||[]).map(([id,d,progress,video])=>({id,demon:{id:d},progress,video}))};
            for(const k of ["created","published","verified"])p[k]=(entries[k]||[]).map(id=>({id}));
        }
    }
    const custom=changes.flatMap(c=>[...Object.values(c.records).map(r=>r?.player),...(c.values.creators||[]),
        c.values.verifier||c.base.verifier,c.values.publisher||c.base.publisher]).find(x=>x?.id===id);
    if(!p&&custom)p={...custom,created:[],published:[],verified:[],records:[],rank:null,rated_rank:null,score:0,rated_score:0,nationality:null};
    if(!p)throw {data:{message:'Player currently unavailable.'}};
    const changed=new Map(changes.map(c=>[c.id,c]));
    const existing=new Set(p.created.map(d=>d.id));
    p.created=levels.filter(d=>d.creators?d.creators.some(x=>x.id===id):existing.has(d.id));
    p.published=levels.filter(d=>d.publisher.id===id);
    p.verified=levels.filter(d=>d.verifier.id===id);
    p.records=p.records.filter(r=>index.has(r.demon.id)&&changed.get(r.demon.id)?.records[r.id]===undefined)
      .map(r=>({...r,demon:index.get(r.demon.id)}));
    for(const c of changes)if(index.has(c.id)){
        for(const r of Object.values(c.records))if(r?.player.id===id&&r.status==='approved')p.records.push({...r,demon:index.get(c.id)});
    }
    return {data:p};
}
async function fallbackRanking(params,lib){
    const rated=params.get('list')==='demonlist',name=(params.get('name_contains')||'').toLowerCase();
    const rows=await lib.backup('players');
    const nation=params.get('nation'),sub=params.get('subdivision');
    const list=rows.filter(p=>!p.banned&&p.name.toLowerCase().includes(name)&&
        (!nation||p.nationality?.country_code===nation)&&(!sub||p.nationality?.subdivision?.iso_code===sub))
        .map(p=>({...p,score:rated?p.rated_score:p.score,rank:rated?p.rated_rank:p.rank}))
        .filter(p=>p.rank||name).sort((a,b)=>(a.rank||Infinity)-(b.rank||Infinity));
    return list.filter(p=>(p.rank||Infinity)>Number(params.get('after')||0)).slice(0,50);
}
window.readPublicAPI = async function(path) {
    const url = new URL(path,'https://pointercrate.com');
    if (url.origin !== 'https://pointercrate.com' || !url.pathname.startsWith('/api/')) throw Error('Invalid API path');
    const ranking = url.pathname.endsWith('/ranking/');
    const params = url.searchParams;
    if (ranking) params.set('limit','50');
    const lib=await mirrorModule;
    const person=url.pathname.match(/^\/api\/v1\/players\/(-?\d+)\/$/);
    let data;
    try{
        if(person){
            const upstream=Number(person[1])>0?await lib.publicRead(url.href).catch(()=>null):null;
            data=await localPlayer(Number(person[1]),upstream,lib);
        }else data=await lib.publicRead(url.href);
    }catch(error){
        if(url.pathname==='/api/v1/players/ranking/')data=await fallbackRanking(params,lib);
        else if(url.pathname==='/api/v1/list_information/')data=(await lib.catalog()).info;
        else if(url.pathname==='/api/v1/players/')data=(await lib.backup('players')).filter(p=>p.name.toLowerCase().includes((params.get('name_contains')||'').toLowerCase())).slice(0,100);
        else throw {status:503,data:{message:russian?'Нет сохранённых данных. Обновление будет повторено позже.':'No saved data for this view. Refresh will resume automatically.'}};
    }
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
    return {status:200,data,headers};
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
