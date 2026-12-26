// All positions in this file are zero-based offsets. Tied scores share a one-based rank.
const blockSize=100;
const pageSize=50;
const greater=(a,b)=>a-b>1e-9;
function ahead(rows,score){
    let lo=0,hi=rows.length;
    while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(greater(rows[mid].score,score))lo=mid+1;
        else hi=mid;
    }
    return lo;
}

export function localStandings(levels,patches,owner,score){
    const players=new Map();
    function include(player){
        if(!(player?.id<0))return;
        if(!players.has(player.id))players.set(player.id,{id:player.id,name:player.name,score:0,rated_score:0,nationality:null});
        return players.get(player.id);
    }
    include(owner);
    const byLevel=new Map(patches.map(c=>[c.id,c.records]));
    for(const d of levels){
        const best=new Map();
        function count(person,progress){
            const p=include(person);
            if(p)best.set(p,Math.max(progress,best.get(p)||0));
        }
        count(d.verifier,100);
        for(const run of Object.values(byLevel.get(d.id)||{})){
            if(run?.status==='approved')count(run.player,run.progress);
        }
        for(const [p,progress] of best){
            p.score+=score(d,progress,false);
            p.rated_score+=score(d,progress,true);
        }
    }
    return [...players.values()];
}

// A snapshot provides a starting point. Read only the live blocks surrounding
// the target score and widen the search if scores have changed since the export.
export async function insertion(score,block,estimate=0){
    let low=0,high=Infinity,n=Math.floor(estimate/blockSize);
    for(let attempts=0;attempts<40;attempts++){
        const rows=await block(n);
        const offset=ahead(rows,score);
        if(offset===0&&n>0){
            high=n;
        }else if(offset===blockSize){
            low=n+1;
        }else return n*blockSize+offset;
        if(low===high)return low*blockSize;
        n=Number.isFinite(high)?Math.floor((low+high)/2):Math.max(low,n*2);
    }
    throw Error('Ranking changed while loading');
}

export async function createBoard(list,players,block,hints=[]){
    const rated=list==='demonlist';
    const locals=players.map(p=>({...p,score:rated?p.rated_score:p.score,rank:null}))
        .sort((a,b)=>b.score-a.score||a.id-b.id);
    const ranked=locals.filter(p=>p.score>0);
    // Place mirror entries ahead of upstream entries with exactly the same score.
    // Sequential lookups share cached blocks and avoid bursts against the public API.
    let previous;
    for(const [i,p] of ranked.entries()){
        const tied=previous&&!greater(previous.score,p.score);
        const before=tied?previous.before:await insertion(p.score,block,ahead(hints,p.score));
        p.before=before;
        p.offset=before+i;
        p.rank=tied?previous.rank:p.offset+1;
        previous=p;
    }
    function adjusted(p){
        return {...p,rank:p.rank?p.rank+ahead(ranked,p.score):null};
    }
    function profile(id){
        return locals.find(p=>p.id===id);
    }
    async function page(start){
        const end=start+pageSize;
        const visible=ranked.filter(p=>p.offset>=start&&p.offset<=end);
        const skip=ranked.filter(p=>p.offset<start).length;
        let cursor=start-skip;
        const data=[];
        for(let slot=start;slot<=end;slot++){
            const local=visible.find(p=>p.offset===slot);
            if(local){data.push(local);continue}
            const rows=await block(Math.floor(cursor/blockSize));
            const official=rows[cursor%blockSize];
            if(!official||!official.rank)break;
            data.push(adjusted(official));
            cursor++;
        }
        return {data:data.slice(0,pageSize),more:data.length>pageSize};
    }
    return {locals,profile,adjusted,page};
}

export function createDirectory(lib,list){
    const rated=list==='demonlist';
    const blocks=new Map();
    let backup,offline=false;
    async function saved(){
        backup??=lib.backup('players').then(rows=>rows.filter(p=>!p.banned)
            .map(p=>({...p,score:rated?p.rated_score:p.score,rank:rated?p.rated_rank:p.rank}))
            .sort((a,b)=>b.score-a.score||a.id-b.id));
        return backup;
    }
    function block(n){
        if(!blocks.has(n))blocks.set(n,(async()=>{
            const start=n*blockSize;
            if(!offline)try{
                const rows=await lib.publicRead('/api/v1/players/ranking/?list='+list+'&limit='+blockSize+'&after='+start);
                if(!Array.isArray(rows))throw Error('Missing leaderboard');
                return rows;
            }catch{offline=true}
            return (await saved()).slice(start,start+blockSize);
        })());
        return blocks.get(n);
    }
    async function board(players){
        let hints=[];
        if(players.some(p=>(rated?p.rated_score:p.score)>0)){
            try{hints=(await lib.backup('scores'))[list].map(score=>({score}))}catch{}
        }
        return createBoard(list,players,block,hints);
    }
    // Filtered requests use upstream row indices, which can differ from ranks
    // across ties. Find the precise cursor only at the end of a full page.
    async function cursorOf(row){
        if(!row.rank)return null;
        let n=Math.floor((row.rank-1)/blockSize);
        for(let i=0;i<100;i++,n++){
            const rows=await block(n);
            const index=rows.findIndex(p=>p.id===row.id);
            if(index!==-1)return n*blockSize+index+1;
            if(rows.length<blockSize||rows.at(-1).rank!==row.rank)break;
        }
        return row.rank;
    }
    function filter(params,standings){
        const term=(params.get('name_contains')||'').trim().toLowerCase();
        const nation=params.get('nation'),sub=params.get('subdivision'),continent=params.get('continent');
        const matched=nation||sub||continent?[]:standings.locals.filter(p=>p.name.toLowerCase().includes(term));
        let exhausted=false,cursor=0;
        const found=[];
        return async start=>{
            while(!exhausted&&found.length<=start+pageSize){
                const q=new URLSearchParams(params);
                q.set('after',String(cursor));q.set('limit',String(blockSize));
                let rows;
                try{
                    if(offline)throw Error();
                    rows=await lib.publicRead('/api/v1/players/ranking/?'+q);
                }catch{
                    rows=(await saved()).slice(cursor).filter(p=>p.name.toLowerCase().includes(term)&&
                      (!nation||p.nationality?.country_code===nation)&&(!sub||p.nationality?.subdivision?.iso_code===sub)).slice(0,blockSize);
                }
                found.push(...rows.map(standings.adjusted));
                if(rows.length<blockSize)exhausted=true;
                else{
                    const next=await cursorOf(rows.at(-1));
                    if(!next||next<=cursor)exhausted=true;
                    else cursor=next;
                }
            }
            const all=[...matched,...found].sort((a,b)=>b.score-a.score||a.id-b.id);
            return {data:all.slice(start,start+pageSize),more:all.length>start+pageSize||!exhausted};
        };
    }
    return {board,filter};
}
