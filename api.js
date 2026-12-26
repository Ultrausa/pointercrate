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
const boardModule=import('./leaderboard.mjs');
let cachedContext,contextTime=0,changeKey='',lastRefresh=0;
const signature=changes=>changes.map(c=>c.id+':'+c.revision).sort().join(',');
function getContext(lib,changes){
    if(!changes&&cachedContext&&Date.now()-contextTime<300000)return cachedContext;
    contextTime=Date.now();
    cachedContext=Promise.all([lib.catalog(),changes||lib.edits(),boardModule]).then(([source,patches,board])=>{
        const levels=lib.merge(source.levels,patches);
        const local=board.localStandings(levels,patches,localOwner,window.mirrorScore);
        changeKey=signature(patches);
        const directory=board.createDirectory(lib,active_list);
        return {levels,patches,local,directory,standings:directory.board(local),filters:new Map()};
    }).catch(error=>{cachedContext=null;throw error});
    return cachedContext;
}
async function matchingPlayers(params,lib){
    const term=params.get("name_contains")?.trim().toLowerCase();
    if(!term||Number(params.get("after")))return [];
    const {local,standings}=await getContext(lib);
    const board=await standings;
    return local.filter(p=>p.name.toLowerCase().includes(term)).slice(0,25).map(p=>({...p,
        [active_list==='demonlist'?'rated_rank':'rank']:board.profile(p.id)?.rank??null}));
}
let followProfile=true;
let scrollPlayer=null;
function highlightPlayer(){
    const root=document.querySelector('#stats-viewer-pagination .selection-list');
    if(!root)return;
    const id=Number(new URLSearchParams(location.search).get('player'));
    const jump=document.getElementById('show-placement');
    if(jump){
        const rank=document.getElementById('rank')?.textContent;
        jump.hidden=!(id<0&&Number(rank)>0);
        jump.href=listURL+'statsviewer/?player='+id;
    }
    for(const item of root.children){
        const selected=Number(item.dataset.id)===id;
        item.classList.toggle('mirror-selected',selected);
        if(selected&&id===scrollPlayer){
            root.scrollTop=Math.max(0,item.offsetTop-(root.clientHeight-item.offsetHeight)/2);
            scrollPlayer=null;
        }
    }
}
async function playerPage(url,lib){
    const params=url.searchParams;
    const ctx=await getContext(lib);
    const board=await ctx.standings;
    let start=Math.max(0,Math.floor(Number(params.get('after'))||0));
    const filtered=['nation','continent','subdivision','name_contains'].some(k=>params.get(k)?.trim());
    if((followProfile||!params.has('after'))&&!filtered){
        const selected=board.profile(Number(new URLSearchParams(location.search).get('player')));
        if(selected?.rank){
            start=Math.floor(selected.offset/50)*50;
            scrollPlayer=selected.id;
        }
    }
    followProfile=false;
    let page;
    if(filtered){
        const key=new URLSearchParams(params);
        key.delete('after');
        if(!ctx.filters.has(key.toString()))ctx.filters.set(key.toString(),ctx.directory.filter(key,board));
        page=await ctx.filters.get(key.toString())(start);
    }else page=await board.page(start);
    function link(value){
        const query=new URLSearchParams(params);
        query.set('after',String(Math.max(0,value)));
        return url.pathname+'?'+query;
    }
    const links=[];
    if(start)links.push('<'+link(start-50)+'>; rel=prev');
    if(page.more)links.push('<'+link(start+50)+'>; rel=next');
    if(window.statsViewer)statsViewer.currentLink=link(start);
    requestAnimationFrame(highlightPlayer);
    return {status:200,data:page.data,headers:{links:links.join(',')}};
}
async function localPlayer(id,upstream,lib){
    const {levels,patches:changes,standings,local}=await getContext(lib);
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
    const board=await standings;
    const rated=active_list==='demonlist';
    if(id<0){
        Object.assign(p,local.find(person=>person.id===id));
        p[rated?'rated_rank':'rank']=board.profile(id)?.rank??null;
    }else{
        const rank=rated?'rated_rank':'rank',score=rated?'rated_score':'score';
        p[rank]=board.adjusted({rank:p[rank],score:p[score]}).rank;
    }
    requestAnimationFrame(highlightPlayer);
    return {data:p};
}
window.readPublicAPI = async function(path) {
    const url = new URL(path,'https://pointercrate.com');
    if (url.origin !== 'https://pointercrate.com' || !url.pathname.startsWith('/api/')) throw Error('Invalid API path');
    const ranking = url.pathname.endsWith('/ranking/');
    const params = url.searchParams;
    if (ranking) params.set('limit','50');
    const lib=await mirrorModule;
    if(url.pathname==='/api/v1/players/ranking/')return playerPage(url,lib);
    const person=url.pathname.match(/^\/api\/v1\/players\/(-?\d+)\/$/);
    let data;
    try{
        if(person){
            const upstream=Number(person[1])>0?await lib.publicRead(url.href).catch(()=>null):null;
            data=await localPlayer(Number(person[1]),upstream,lib);
        }else data=await lib.publicRead(url.href);
    }catch(error){
        if(url.pathname==='/api/v1/list_information/')data=(await lib.catalog()).info;
        else if(url.pathname==='/api/v1/players/')data=(await lib.backup('players')).filter(p=>p.name.toLowerCase().includes((params.get('name_contains')||'').toLowerCase())).slice(0,100);
        else throw {status:503,data:{message:russian?'Нет сохранённых данных. Обновление будет повторено позже.':'No saved data for this view. Refresh will resume automatically.'}};
    }
    if(url.pathname==='/api/v1/players/'){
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
function refreshStats(){
    if(!window.statsViewer)return;
    const selected=statsViewer.currentObject;
    const id=selected?.id??selected?.country_code;
    const filtered=['name_contains','nation','continent','subdivision'].some(k=>statsViewer.queryData[k]);
    if(id<0&&!filtered)followProfile=true;
    statsViewer.refresh();
    if(id)statsViewer.selectArbitrary(id).catch(console.warn);
}
tick(refreshStats);

// Submissions run on the account origin. On return, read the public revision
// before redrawing so a new personal best can move to a different page.
async function checkRecords(){
    if(document.hidden||window.statsViewer?.endpoint!=='/api/v1/players/ranking/'||Date.now()-lastRefresh<1000)return;
    lastRefresh=Date.now();
    try{
        const lib=await mirrorModule;
        const changes=await lib.edits();
        if(signature(changes)!==changeKey){
            await getContext(lib,changes);
            refreshStats();
        }
    }catch(error){console.warn(error)}
}
document.addEventListener('visibilitychange',checkRecords);
window.addEventListener('focus',checkRecords);
window.addEventListener('pageshow',event=>{if(event.persisted)checkRecords()});
setInterval(checkRecords,20000);
