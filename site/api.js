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
const localOwner={id:-1754202538,name:"UltraUSA"};
window.mirrorScore=function(d,progress=100,rated=false) {
    const p=rated?d.rated_position:d.position;
    if(!p||progress<d.requirement)return 0;
    const score=p<=3 ? 368.2899079915-18.2899079915*p :
        p<=20 ? (326.1*Math.exp(-0.0871*p)+51.09)*1.037117142 :
        p<=35 ? (166.611*Math.pow(1.0099685,2-p)-31.152)*1.0371139743 :
        p<=55 ? 1.0371139743*(212.61*Math.pow(1.036,1-p)+25.071) :
        p<=150 ? 1.039035131*(185.7*Math.exp(-0.02715*p)+14.84) : 0;
    return progress===100 ? score : score*5**((progress-d.requirement)/(100-d.requirement))/10;
};
function scoreLocal(p){
    const best=new Map(p.verified.map(d=>[d.id,{demon:d,progress:100}]));
    for(const r of p.records)if((best.get(r.demon.id)?.progress||0)<r.progress)best.set(r.demon.id,r);
    const total=rated=>[...best.values()].reduce((s,r)=>s+mirrorScore(r.demon,r.progress,rated),0);
    p.score=total(false);p.rated_score=total(true);
    return p;
}
async function matchingPlayers(params,lib){
    const term=params.get("name_contains")?.trim().toLowerCase();
    if(!term||params.has("nation")||params.has("subdivision")||params.has("continent")||Number(params.get("after")))return [];
    const changes=await lib.edits().catch(()=>[]);
    const players=new Map([[localOwner.id,localOwner]]);
    for(const c of changes)if(!c.removed)for(const r of Object.values(c.records)){
        if(r?.player.id<0&&r.status==="approved"&&r.player.id!==localOwner.id)players.set(r.player.id,r.player);
    }
    const found=[...players.values()].filter(p=>p.name.toLowerCase().includes(term)).slice(0,25);
    if(!found.length)return [];
    const source=await lib.catalog();
    const context=[source,changes];
    return Promise.all(found.map(async player=>{
        const {data:p}=await localPlayer(player.id,null,lib,context);
        return {...p,score:params.get("list")==="demonlist"?p.rated_score:p.score,rank:null};
    }));
}
async function localPlayer(id,upstream,lib,context){
    const [source,changes]=context||await Promise.all([lib.catalog(),lib.edits()]);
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
    const custom=id===localOwner.id?localOwner:changes.flatMap(c=>[...Object.values(c.records).map(r=>r?.player),...(c.values.creators||[]),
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
    return {data:id<0?scoreLocal(p):p};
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
    if(url.pathname==='/api/v1/players/ranking/'||url.pathname==='/api/v1/players/'){
        const local=await matchingPlayers(params,lib);
        if(local.length)data=[...local,...data.filter(p=>!local.some(l=>l.id===p.id))].slice(0,50);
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
