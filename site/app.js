// Browser renderer for the fork's overview.rs, lib.rs and demon_page.rs.
// Use its styles, localized message bundles, navigation and drop-down controls.
import {trp} from './static/core/js/modules/localization.js';
import {initializeHistoryTable} from './static/demonlist/js/demonlist.js';

const data = document.querySelector('#data');
const notice = document.createElement('div');
notice.id = 'notice';
data.before(notice);
const levelId = Number(new URLSearchParams(location.search).get('level'));
const rated = active_list === 'demonlist';
const position = d => rated ? d.rated_position : d.position;
const overview = (message,args={}) => trp('demonlist','overview',message,args);
const text = (message,args={}) => trp('demonlist',message.startsWith('record-')?'record':'demon',message,args);
const api = async path => (await readPublicAPI('/api/'+path)).data;
const level = id => listURL+'?level='+Number(id);
const escape = v => String(v??'').replace(/[&<>"']/g,c=>({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const url = v => /^https:\/\//i.test(v) ? escape(v) : '';
const player = p => `<a class="underdotted" href="${listURL}statsviewer/?player=${Number(p.id)}"
    data-id="${Number(p.id)}" target="_blank" rel="noopener">${escape(p.name)}</a>`;
const blank = 'target="_blank" rel="noopener"';
const key = 'ultrausa-list-v1';
let snapshot, running=false, lastDetail, historyLoaded=false;

// pointercrate-demonlist/src/demon/mod.rs — Demon::score.
function points(d,progress=100) {
    const p=position(d);
    const score=p<=3 ? 368.2899079915-18.2899079915*p :
        p<=20 ? (326.1*Math.exp(-0.0871*p)+51.09)*1.037117142 :
        p<=35 ? (166.611*Math.pow(1.0099685,2-p)-31.152)*1.0371139743 :
        p<=55 ? 1.0371139743*(212.61*Math.pow(1.036,1-p)+25.071) :
        p<=150 ? 1.039035131*(185.7*Math.exp(-0.02715*p)+14.84) : 0;
    return (progress===100 ? score : score/10).toFixed(2);
}

function card(d) {
    const score = position(d)>list_length ? overview('demon-info.score-short',{score:points(d)}) :
        overview('demon-info.score',{'minimal-score':points(d,d.requirement),requirement:d.requirement,'total-score':points(d)});
    return `<section class="panel fade flex mobile-col" style="overflow:hidden">
        <a class="thumb ratio-16-9" aria-label="${escape(d.name)}" href="${url(d.video)||level(d.id)}"
          data-thumb="${url(d.thumbnail)}" style="position:relative"></a>
        <div class="flex demon-info" style="align-items:center"><div class="demon-byline">
            <h2 style="text-align:left;margin-bottom:0"><a href="${level(d.id)}">#${position(d)} – ${escape(d.name)}</a></h2>
            <h3 style="text-align:left">${overview('demon-info',{publisher:player(d.publisher)})}</h3>
            <div style="text-align:left;font-size:0.8em">${score}</div>
        </div></div></section>`;
}
const lazy = new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries) if(isIntersecting) {
        target.style.backgroundImage='url('+JSON.stringify(target.dataset.thumb)+')';
        lazy.unobserve(target);
    }
},{rootMargin:'700px'});

function showList(fresh) {
    const {info,levels}=fresh;
    window.list_length=info.list_size;
    window.extended_list_length=info.extended_list_size;
    const list=levels.filter(d=>position(d)!=null);
    const menus={mainlist:[],extended:[],legacy:[]};
    for(const d of list) {
        const p=position(d);
        const name=escape(d.name);
        const category=p<=list_length?'mainlist':p<=extended_list_length?'extended':'legacy';
        menus[category].push(`<li class="hover white" title="#${p} - ${name}"><a href="${level(d.id)}">${category==='legacy'?'':'#'+p+' - '}${name}<br><i>${escape(d.publisher.name)}</i></a></li>`);
    }
    for(const [id,rows] of Object.entries(menus)) {
        const el=document.getElementById(id);
        el.querySelector('ul').innerHTML=rows.join('');
        el.querySelector('input').dispatchEvent(new Event('change'));
    }
    if(!levelId) {
        lazy.disconnect();
        data.innerHTML=list.slice(0,extended_list_length).map(card).join('');
        data.querySelectorAll('.thumb').forEach(el=>lazy.observe(el));
    }
    snapshot=fresh;
}

function byline(d) {
    const [first,...others]=d.creators;
    const publisher=player(d.publisher),verifier=player(d.verifier);
    const same=d.publisher.id===d.verifier.id;
    const credits=text('demon-headline.'+(same?'same':'unique')+'-verifier-publisher',{publisher,verifier});
    const args={publisher,verifier,'verified-and-published':credits};
    if(!first) return text('demon-headline.no-creators',args);
    args.creator=player(first);
    if(!others.length) {
        if(first.id===d.publisher.id && same) return text('demon-headline-by',args);
        const suffix=first.id===d.publisher.id?'-is-publisher':first.id===d.verifier.id?'-is-verifier':'';
        return text('demon-headline.one-creator'+suffix,args);
    }
    if(others.length===1) return text('demon-headline.two-creators',{...args,creator1:args.creator,creator2:player(others[0])});
    const more=`<div class="tooltip underdotted">${text('demon-headline.more-creators-tooltip')}<div class="tooltiptext fade">${others.map(p=>escape(p.name)).join(', ')}</div></div>`;
    return text('demon-headline.more-creators',{...args,more});
}
function row(r) {
    const cc=r.nationality?.country_code;
    const flag=/^[a-z]{2}$/i.test(cc)?`<span class="flag-icon" style="background-image:url(${mount}/static/demonlist/images/flags/${cc.toLowerCase()}.svg)" title="${escape(r.nationality.nation)}"></span>`:'';
    const video=url(r.video);
    const host=video?(video.includes('youtu')?'YouTube':video.includes('twitch.tv')?'Twitch':'Video'):'';
    return `<tr style="${r.progress===100?'font-weight:bold':''}"><td>${flag}</td><td>${player(r.player)}</td>
        <td>${video?'<a class="mobile-only-link" href="'+video+'" '+blank+'>'+r.progress+'%</a>':r.progress+'%'}</td>
        <td class="video-link">${video?'<a class="link" href="'+video+'" '+blank+'>'+host+'</a>':'—'}</td></tr>`;
}

function records(d) {
    const p=position(d), runs=d.records;
    if(p>extended_list_length && !runs.length) return '';
    const qualify=p<=extended_list_length?'<h3>'+text('demon-records-qualify',{percent:p<=list_length?d.requirement:100})+'</h3>':'';
    const totals=text('demon-records-total',{'num-records':runs.length,'num-completions':runs.filter(r=>r.progress===100).length});
    return `<section class="records panel fade"><div class="underlined pad"><h2>${text('demon-records')}</h2>${qualify}
        ${runs.length?'<h4>'+totals+'</h4>':''}</div>`+
        (runs.length?`<table><tbody><tr><th class="blue"></th>
            <th class="blue">${text('record-holder')}</th><th class="blue">${text('record-progress')}</th>
            <th class="video-link blue">${text('record-videoproof')}</th></tr>${runs.map(row).join('')}</tbody></table>`:
            '<h3>'+text('demon-records.none-yet')+'</h3>')+'</section>';
}
const facts=levelId?fetch(mount+'/facts.json').then(r=>r.json()).catch(()=>({})):null;
function infoPanel(d,meta) {
    if(meta?.['Level ID']!==String(d.level_id)) meta={'Level ID':d.level_id};
    const fields={'Level Password':'password','Level ID':'id','Level Length':'length','Object Count':'objects',
        'In-Game Difficulty':'difficulty','Created In':'gdversion','Newgrounds Song':'ngsong'};
    const items=[];
    for(const [label,id] of Object.entries(fields)) {
        const v=meta[label];
        if(!v) continue;
        const song=id==='ngsong' && v.match(/\(ID (\d+)\)$/);
        const value=song?'<a class="link" href="https://www.newgrounds.com/audio/listen/'+song[1]+'">'+escape(v)+'</a>':escape(v);
        items.push(`<span ${song?'style="width:100%"':''}><b>${text('demon-'+id)}</b><br>${value}</span>`);
    }
    function score(percent) {
        return '<span><b>'+text('demon-score',{percent})+'</b><br>'+points(d,percent)+'</span>';
    }
    if(position(d)<=extended_list_length) items.push(score(100));
    if(position(d)<=list_length) items.push(score(d.requirement));
    return '<div class="underlined pad flex wrap" id="level-info">'+items.join('')+'</div>';
}

async function showDetail(d) {
    if(!position(d)) {
        location.replace(prefix+'/ratedplus/?level='+Number(d.id));
        return;
    }
    const list=snapshot.levels.filter(x=>position(x)!=null);
    const index=list.findIndex(x=>x.id===d.id);
    function arrow(next) {
        const target=list[index+(next?1:-1)];
        if(!target) return '';
        return `<a href="${level(target.id)}" aria-label="${escape(target.name)}"><i class="fa fa-chevron-${next?'right':'left'}" style="padding-${next?'left':'right'}:5%"></i></a>`;
    }
    document.title='#'+position(d)+' – '+d.name+' · Pointercrate Mirror';
    const id=d.video?.match(/(?:[?&]v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1];
    const video=id?`<iframe class="ratio-16-9" style="width:90%;margin:15px 5%;height:auto" title="Verification video" allowfullscreen src="https://www.youtube.com/embed/${id}"></iframe>`:
        url(d.video)?'<a class="link" href="'+url(d.video)+'">'+text('demon-video')+'</a>':'';
    const header=`<div class="underlined"><h1 id="demon-heading" style="overflow:hidden">${arrow(false)}${escape(d.name)}${arrow(true)}</h1><h3>${byline(d)}</h3></div>`;
    const info=infoPanel(d,(await facts)[d.id]);
    if(!historyLoaded || lastDetail?.video!==d.video) {
        data.innerHTML='<section class="panel fade" id="demon">'+header+video+info+'</section>'+
            document.querySelector('#history').innerHTML+'<div id="runs"></div>';
        window.demon_id=d.id;
        document.querySelector('#history-trigger').closest('.js-collapse').classList.remove('js-scroll-anim');
        initializeHistoryTable().catch(()=>{
            document.querySelector('#history-trigger').closest('.js-collapse').hidden=true;
        });
        const trigger=document.querySelector('#history-trigger');
        trigger.parentElement.onclick=()=>{
            const panel=trigger.closest('.js-collapse');
            panel.classList.toggle('active');
            panel.querySelector('.js-collapse-content').style.display=panel.classList.contains('active')?'block':'none';
        };
        historyLoaded=true;
    } else {
        document.querySelector('#demon .underlined').outerHTML=header;
        document.querySelector('#level-info').outerHTML=info;
    }
    document.querySelector('#demon-heading').onclick=e=>{
        if(!e.target.closest('a')) navigator.clipboard?.writeText(location.href);
    };
    document.querySelector('#runs').innerHTML=records(d);
    lastDetail=d;
}

async function download() {
    const info=await api('v1/list_information/');
    const levels=[];
    let batch;
    do {
        batch=await api('v2/demons/listed/?limit=100&after='+levels.length);
        if(!Array.isArray(batch)||batch.some((d,i)=>d.position!==levels.length+i+1)) throw Error('List changed');
        levels.push(...batch);
    } while(batch.length===100);
    let count=0;
    if(!(info.list_size>0 && info.extended_list_size>=info.list_size) || levels.length<info.extended_list_size ||
        new Set(levels.map(d=>d.id)).size!==levels.length ||
        levels.some(d=>d.rated_position!==(d.rated?++count:null))) throw Error('Incomplete list');
    return {levels,info,updated:Date.now()};
}
async function refresh() {
    if(running) return;
    running=true;
    try {
        const [fresh,detail]=await Promise.all([download(),levelId?api('v2/demons/'+levelId+'/'):null]);
        if(JSON.stringify(snapshot?.levels)!==JSON.stringify(fresh.levels) ||
            JSON.stringify(snapshot?.info)!==JSON.stringify(fresh.info)) showList(fresh);
        else snapshot=fresh;
        try { localStorage.setItem(key,JSON.stringify(fresh)); } catch {}
        if(detail) await showDetail(detail.data);
        notice.textContent='';
        document.querySelector('#sync').textContent='Updated '+new Date(fresh.updated).toLocaleTimeString();
    } catch(err) {
        console.warn(err);
        notice.innerHTML='Pointercrate could not refresh. '+(snapshot?'Showing the list from '+new Date(snapshot.updated).toLocaleString()+'. ':'')+
            '<a class="link" href="#">Retry</a>';
        notice.querySelector('a').onclick=e=>{e.preventDefault();refresh();};
    } finally { running=false; }
}
try {
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved) showList(saved);
} catch(err) { console.warn(err); }
refresh();
tick(refresh);
