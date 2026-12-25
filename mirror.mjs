// Shared by the independent editor and the public mirror. Never write upstream.
const host='https://pointercrate.com';
const publicRoot='https://ultrausa.github.io/pointercrate';
const cooldown='ultrausa:next-read';
const key='ultrausa:catalog-2';
const pending=new Map();
const ttl=300000;
function saved(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
async function load(url){
    const result=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(12000)});
    if(!result.ok)throw Error('Snapshot unavailable');
    return result.json();
}
export function backup(file){
    return load((location.pathname.startsWith('/pointercrate/')?'/pointercrate':publicRoot)+'/data/'+file+'.json');
}
export function publicRead(path){
    const url=new URL(path,host);
    if(url.origin!==host||!url.pathname.startsWith('/api/'))throw Error('Invalid API path');
    if(pending.has(url.href))return pending.get(url.href);
    const job=(async()=>{
        let cache,previous;
        try{
            cache=await caches.open('ultrausa-public-v2');
            const hit=await cache.match(url.href);
            if(hit)previous=await hit.json();
        }catch{}
        if(previous&&Date.now()-previous.time<ttl)return previous.value;
        try{
            if(Number(saved(cooldown))>Date.now())throw Error('Waiting for upstream refresh');
            const res=await fetch(url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});
            if(res.status===429){
                const delay=Math.max(600,Number(res.headers.get('Retry-After'))||0);
                save(cooldown,Date.now()+delay*1000);
                throw Error('Refresh paused');
            }
            if(!res.ok)throw {status:res.status,data:await res.json().catch(()=>null)};
            const value=await res.json();
            try{if(cache)await cache.put(url.href,Response.json({time:Date.now(),value}))}catch{}
            return value;
        }catch(e){if(previous&&e.status!==404)return previous.value;throw e}
    })().finally(()=>pending.delete(url.href));
    pending.set(url.href,job);
    return job;
}
let current;
export async function catalog(){
    const old=saved(key)||current;
    if(old&&Date.now()-old.updated<ttl)return old;
    try{
        const info=await publicRead('/api/v1/list_information/');
        const levels=[];
        for(;;){
            const batch=await publicRead('/api/v2/demons/listed/?limit=100&after='+levels.length);
            if(!Array.isArray(batch)||batch.some((d,i)=>d.position!==levels.length+i+1))throw Error('List changed');
            levels.push(...batch);
            if(batch.length<100)break;
        }
        let count=0;
        if(!(info.list_size>0&&info.extended_list_size>=info.list_size)||levels.length<info.extended_list_size||
            new Set(levels.map(d=>d.id)).size!==levels.length||
            levels.some(d=>d.rated_position!==(d.rated?++count:null)))throw Error('Incomplete list');
        current={levels,info,updated:Date.now()};
        save(key,current);
        return current;
    }catch{
        current=old||await (location.pathname.startsWith('/pointercrate/')?backup('list'):load('/catalog.json'));
        return current;
    }
}
export async function detail(id){
    if(id<0)return {records:[],creators:[]};
    try{return (await publicRead('/api/v2/demons/'+id+'/')).data}
    catch{
        const d=(await backup('levels-'+Math.floor(id/20)))[id];
        if(!d)throw Error('Records unavailable');
        return d;
    }
}
export function merge(levels,patches){
    const map=new Map(levels.map(d=>[d.id,{...d}]));
    for(const p of patches){
        if(p.removed){map.delete(p.id);continue}
        map.set(p.id,{...(map.get(p.id)||p.base),...p.values,id:p.id});
    }
    const out=Array.from(map.values());
    // Replay explicit placements in edit order. Unchanged entries follow the latest upstream order.
    for(const p of patches.filter(p=>!p.removed&&p.move).sort((a,b)=>a.move.time-b.move.time)){
        const index=out.findIndex(d=>d.id===p.id);
        const [item]=out.splice(index,1);
        let at=p.move.position-1;
        if(p.move.rated){
            let i=0;
            at=out.findIndex(d=>d.rated&&++i===p.move.position);
            if(at<0)at=out.length;
        }
        out.splice(at,0,item);
    }
    let rated=0;
    return out.map((d,i)=>({...d,position:i+1,rated_position:d.rated?++rated:null}));
}
export function runs(original,patch,admin=false){
    const list=new Map(original.map(r=>[r.id,r]));
    for(const [id,record] of Object.entries(patch?.records||{})){
        if(!record||(!admin&&record.status!=='approved'))list.delete(Number(id));
        else list.set(Number(id),record);
    }
    return Array.from(list.values()).sort((a,b)=>b.progress-a.progress);
}
export async function edits(){
    const k='ultrausa:public-edits';
    try{
        const r=await fetch('https://ultrausa-demonlist-accounts.mostfamousorauser.chatgpt.site/api/list',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
        if(!r.ok)throw Error('List changes unavailable');
        const data=await r.json();save(k,data);return data;
    }catch(e){const prior=saved(k);if(prior)return prior;throw e}
}
