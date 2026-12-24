'use strict';
const $ = s => document.querySelector(s);
const interval = 300000;
const key = 'ultrausa-list-v1';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const safe = url => /^https:\/\//i.test(url) ? esc(url) : '';
const outside = (url, text) => safe(url) ? '<a target="_blank" rel="noopener noreferrer" href="'+safe(url)+'">'+text+'</a>' : '';
const playerLink = p => '<a href="#player/'+Number(p.id)+'">'+esc(p.name)+'</a>';
const levelLink = d => '<a href="#level/'+Number(d.id)+'">'+esc(d.name)+'</a>';
const flag = p => {
    const code = p.nationality?.country_code;
    return /^[a-z]{2}$/i.test(code) ? '<img class="flag" src="flags/'+code.toLowerCase()+'.svg" alt="'+code+'" title="'+esc(p.nationality.nation)+'">' : '';
};
const thumb = d => '<div class="thumb"><img loading="lazy" alt="" src="'+safe(d.thumbnail)+'"><span class="rank">#'+pos(d)+'</span></div>';
const empty = text => '<p class="empty">'+esc(text)+'</p>';
const score = n => n == null ? '—' : n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const number = (label,value) => '<div><b>'+esc(value)+'</b><small>'+label+'</small></div>';
const clock = t => new Date(t).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
let rated = false, page = 0, tab = 'main', players = false, state, syncing = false;
let listRequest = 0, detailRequest = 0, leaderRequest = 0, timer, checked = 0;
const pos = d => rated ? d.rated_position : d.position;
const mode = () => rated ? 'demonlist' : 'ratedplus';
const query = () => $('#query').value.trim().toLowerCase();
const inList = d => !rated || d.rated_position != null;
const section = d => pos(d) <= state.info.list_size ? 'main' : pos(d) <= state.info.extended_list_size ? 'extended' : 'legacy';

async function api(path) {
    const response = await fetch('https://pointercrate.com/api/'+path, {
        credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) throw Error('Pointercrate returned '+response.status);
    return response.json();
}

async function download() {
    const info = await api('v1/list_information/');
    const levels = [];
    let batch;
    do {
        batch = await api('v2/demons/listed/?limit=100&after='+levels.length);
        if (!Array.isArray(batch) || batch.some((d,i) => d.position !== levels.length+i+1)) throw Error('List order changed');
        levels.push(...batch);
    } while (batch.length === 100);
    let count = 0;
    if (!(info.list_size > 0 && info.extended_list_size >= info.list_size) || levels.length < info.extended_list_size ||
        new Set(levels.map(d=>d.id)).size !== levels.length ||
        levels.some(d => d.rated_position !== (d.rated ? ++count : null))) throw Error('Incomplete list');
    return {levels,info,updated:Date.now()};
}

async function refresh() {
    if (syncing) return;
    syncing = true;
    checked = Date.now();
    $('#sync').disabled = true;
    $('#sync span').textContent = 'Syncing';
    $('#sync').classList.remove('live');
    loadTop();
    if (players) renderPlayers();
    showDetail(dialog.open);
    try {
        state = await download();
        try { localStorage.setItem(key,JSON.stringify(state)); } catch {}
        $('#sync span').textContent = 'Live';
        $('#sync').classList.add('live');
        $('#notice').hidden = true;
        renderList();
    } catch {
        $('#sync span').textContent = state ? 'Cached' : 'Offline';
        $('#notice').hidden = false;
        $('#notice').textContent = (state ? 'Showing the list saved '+clock(state.updated)+'. ' : '')+
            'Could not refresh from Pointercrate. Use the refresh button to retry.';
        if (!state && !players) $('#results').innerHTML = empty('Waiting for Pointercrate.');
    } finally {
        syncing = false;
        $('#sync').disabled = false;
    }
}

function renderList() {
    if (!state) return;
    $('#time').textContent = 'List updated '+clock(state.updated);
    $('#description').textContent = (rated ? 'Rated shows only rated levels.' : 'Rated+ includes unrated levels.')+
        ' The top '+state.info.list_size+' form the main list. Only 100% completions count on the extended list.';
    if (players) return;
    const term = query();
    const levels = state.levels.filter(d => inList(d) && (term ?
        [d.name,d.publisher.name,d.verifier.name].some(v => v.toLowerCase().includes(term)) ||
        '#'+pos(d) === term || String(d.level_id) === term : section(d) === tab));
    for (const b of document.querySelectorAll('[data-tab]')) active(b,!term && b.dataset.tab===tab);
    $('#results').innerHTML = levels.map(d =>
        '<a class="level" href="#level/'+d.id+'">'+thumb(d)+'<div><h3>'+esc(d.name)+'</h3>'+
        '<p>By <b>'+esc(d.publisher.name)+'</b></p><p>Verified by <b>'+esc(d.verifier.name)+'</b></p></div>'+
        '<div class="req">'+d.requirement+'%<small>Requirement</small></div><span class="arrow">›</span></a>'
    ).join('') || empty('No levels found. Try a level name, publisher, verifier, #rank or level ID.');
}

function playerRow(p, directory=false) {
    const rank = directory && rated ? p.rated_rank : p.rank;
    const points = directory && rated ? p.rated_score : p.score;
    return '<a class="row" href="#player/'+p.id+'"><span class="place">'+(rank ?? '–')+'</span>'+flag(p)+
        '<b>'+esc(p.name)+'</b><em>'+score(points)+'</em></a>';
}

async function loadTop() {
    const request = ++leaderRequest;
    try {
        const data = await api('v1/players/ranking/?limit=10&list='+mode());
        if (request===leaderRequest) $('#top').innerHTML = data.map(p=>playerRow(p)).join('');
    } catch {
        if (request===leaderRequest) $('#top').innerHTML = empty('Rankings unavailable. Try refresh.');
    }
}

let cursors = [0];
async function renderPlayers() {
    const request = ++listRequest;
    const term = query();
    const after = term ? cursors[page] : page*50;
    const path = term ? 'v1/players/?name_contains='+encodeURIComponent(term) : 'v1/players/ranking/?list='+mode();
    $('#results').innerHTML = empty('Loading players…');
    $('#pager').innerHTML = '';
    try {
        const data = await api(path+'&limit=50&after='+after);
        if (request !== listRequest) return;
        if (term && data.length) cursors[page+1] = data.at(-1).id;
        $('#results').innerHTML = data.length ? '<div class="panel">'+data.map(p=>playerRow(p,!!term)).join('')+'</div>' : empty('No more players found.');
        $('#pager').innerHTML = '<button id="prev" '+(!page?'disabled':'')+'>Previous</button>Page '+(page+1)+
            '<button id="next" '+(data.length<50?'disabled':'')+'>Next</button>';
        $('#prev').onclick = () => turn(-1);
        $('#next').onclick = () => turn(1);
    } catch {
        if (request===listRequest) $('#results').innerHTML = empty('Players unavailable. Use the refresh button to retry.');
    }
}
function turn(step) {
    page += step;
    renderPlayers();
    window.scrollTo(0,0);
}

function active(b,on) {
    b.classList.toggle('active',on);
    if (b.tagName==='BUTTON') b.setAttribute('aria-pressed',String(on));
}

function render() {
    clearTimeout(timer);
    ++listRequest;
    active($('#navLevels'),!players);
    active($('#navPlayers'),players);
    active($('#rated'),rated);
    active($('#plus'),!rated);
    $('#tabs').hidden = players;
    $('#leaderboard').hidden = players;
    $('h1').textContent = players ? 'Players' : 'Demonlist';
    $('#query').placeholder = players ? 'Search all players' : 'Search all levels';
    $('#query').setAttribute('aria-label',$('#query').placeholder);
    $('#pager').innerHTML = '';
    renderList();
    if (players && checked) renderPlayers();
    else if (!state) $('#results').innerHTML = empty('Loading the list…');
}

function recordTable(records,level) {
    if (!records.length) return empty('No approved records yet.');
    const html = records.map(r => '<div class="line">'+(level ? flag(r.player) : '<span>#'+pos(r.demon)+'</span>')+
        '<b>'+(level ? playerLink(r.player) : levelLink(r.demon))+'</b><em>'+r.progress+'%</em>'+
        (outside(r.video,'Video ↗') || '<span>No video</span>')+'</div>').join('');
    return '<label class="search"><input id="filter" type="search" aria-label="Filter records" placeholder="Filter records by '+
        (level?'player':'level')+'"></label><div id="records">'+html+'</div>';
}
function levelDetails(d) {
    const victors = d.records.filter(r=>r.progress===100).length;
    const credit = d.creators.map(playerLink).join(', ');
    const image = thumb(d);
    return '<h2>#'+pos(d)+' · '+esc(d.name)+'</h2><div class="meta">'+
        (outside(d.video,image) || image)+'<div><p>Published by '+playerLink(d.publisher)+'</p>'+
        '<p>Verified by '+playerLink(d.verifier)+'</p><p class="dim">Level ID '+(d.level_id??'—')+'</p>'+
        outside(d.video,'Watch verification ↗')+'</div></div>'+
        (credit?'<details><summary>Creators ('+d.creators.length+')</summary><p>'+credit+'</p></details>':'')+
        '<div class="numbers">'+number('Requirement',d.requirement+'%')+number('Victors',victors)+
        number('Progress records',d.records.length-victors)+'</div><h3>Records</h3>'+recordTable(d.records,true);
}
function playerDetails(p) {
    const rank = rated ? p.rated_rank : p.rank;
    const points = rated ? p.rated_score : p.score;
    const records = p.records.filter(r=>inList(r.demon)).sort((a,b)=>pos(a.demon)-pos(b.demon));
    const credits = ['verified','published','created'].map(key=>{
        const levels = p[key].filter(inList).sort((a,b)=>pos(a)-pos(b));
        return levels.length?'<details><summary>'+key[0].toUpperCase()+key.slice(1)+' ('+levels.length+')</summary><p>'+
            levels.map(levelLink).join(', ')+'</p></details>':'';
    }).join('');
    return '<h2>'+flag(p)+' '+esc(p.name)+'</h2><p class="dim">'+(rated?'Rated':'Rated+')+' · '+
        esc(p.nationality?.nation || 'No country listed')+'</p><div class="numbers">'+
        number('Rank',rank?'#'+rank:'Unranked')+number('Points',score(points))+
        number('100% records',records.filter(r=>r.progress===100).length)+'</div>'+credits+
        '<h3>Records ('+records.length+')</h3>'+recordTable(records,false);
}

const dialog = $('#detail');
let lastView = '#levels';
async function showDetail(quiet=false) {
    const request = ++detailRequest;
    const match = location.hash.match(/^#(level|player)\/(\d+)$/);
    if (!match) return;
    const level = match[1]==='level';
    if (!quiet) {
        $('#body').innerHTML = empty('Loading…');
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
    }
    try {
        const {data} = await api((level ? 'v2/demons/' : 'v1/players/')+match[2]+'/');
        if (request!==detailRequest) return;
        if (level && rated && !data.rated) { rated=false; render(); loadTop(); }
        const html = level ? levelDetails(data) : playerDetails(data);
        if (quiet && $('#body').dataset.last === html && !$('#body .warning')) return;
        const oldFilter = $('#filter')?.value ?? '';
        const scroll = dialog.scrollTop;
        $('#body').innerHTML = html;
        $('#body').dataset.last = html;
        const input = $('#filter');
        if (input) {
            input.oninput = () => {
                for (const row of document.querySelectorAll('#records .line'))
                    row.hidden = !row.querySelector('b').textContent.toLowerCase().includes(input.value.toLowerCase());
            };
            if (quiet) { input.value=oldFilter; input.oninput(); }
        }
        if (quiet) dialog.scrollTop = scroll;
    } catch {
        if (request!==detailRequest) return;
        if (!quiet || !$('#body h2')) $('#body').innerHTML = empty('Unable to load details from Pointercrate.')+'<button class="retry">Retry</button>';
        else if (!$('#body .warning')) $('#body').insertAdjacentHTML('afterbegin','<p class="warning">Last refresh failed.</p>');
    }
}
function route() {
    const hash = location.hash;
    if (/^#(level|player)\/\d+$/.test(hash)) { showDetail(); return; }
    ++detailRequest;
    if (dialog.open) dialog.close();
    if (lastView===hash && state) return;
    lastView = hash==='#players' ? '#players' : '#levels';
    players = lastView==='#players';
    page=0;
    $('#query').value='';
    render();
    window.scrollTo(0,0);
}
dialog.onclose = () => {
    if (dialog.open) return;
    ++detailRequest;
    history.replaceState(null,'',lastView);
};
dialog.onclick = e => {
    if (e.target.matches('.retry')) showDetail();
    if (e.target === dialog) {
        const box=dialog.getBoundingClientRect();
        if(e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) dialog.close();
    }
};
window.onhashchange=route;
$('#query').oninput = () => {
    ++listRequest;
    clearTimeout(timer);
    page=0;
    if (players) timer=setTimeout(renderPlayers,300);
    else renderList();
};
for(const b of document.querySelectorAll('[data-tab]')) b.onclick=()=>{
    tab=b.dataset.tab;
    $('#query').value='';
    renderList();
};
for(const b of [$('#rated'),$('#plus')]) b.onclick=()=>{
    rated=b.id==='rated';
    page=0;
    render();
    loadTop();
};
$('#sync').onclick=refresh;
document.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.hidden=true;},true);
try {state=JSON.parse(localStorage.getItem(key))} catch {}
players=location.hash==='#players';
lastView=players?'#players':'#levels';
render();
refresh();
function check() {
    if (!document.hidden && Date.now()-checked>=interval) refresh();
}
setInterval(check,15000);
document.addEventListener('visibilitychange',check);

