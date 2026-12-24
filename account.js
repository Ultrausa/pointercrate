// A browser bookmark, never an assertion of player ownership.
const key = 'ultrausa-mirror:player';
const byId = id => document.getElementById(id);
const t = (en,ru) => russian ? ru : en;
const matches = byId('matches');
const input = byId('player-query');
const status = byId('profile-status');
const searchStatus = byId('search-status');
const errorText = t('Could not load player data. Please try again.', 'Не удалось загрузить данные. Попробуйте ещё раз.');
let selected = null, searchVersion = 0, profileVersion = 0;
try {
    const id = Number(localStorage.getItem(key));
    if (Number.isSafeInteger(id) && id > 0) selected = id;
} catch {}

function clearSearch() {
    searchVersion++;
    searchStatus.textContent = '';
    matches.replaceChildren();
    matches.hidden = true;
}

async function refreshProfile() {
    const id = selected;
    const version = ++profileVersion;
    byId('forget').hidden = !id;
    if (!id) {
        status.textContent = t('Search for a player to save their profile here.', 'Найдите игрока, чтобы сохранить его профиль.');
        return;
    }
    if (byId('profile').hidden) status.textContent = t('Loading…','Загрузка…');
    try {
        const {data:{data:p}} = await readPublicAPI('/api/v1/players/'+id+'/');
        if (version !== profileVersion) return;
        if (p.id !== id) throw Error('Player ID mismatch');
        byId('player-name').textContent = p.name;
        const values = [
            [t('Demonlist rank','Место в демонлисте'), p.rated_rank ? '#'+p.rated_rank : '—'],
            [t('Rated+ rank','Место в Rated+'), p.rank ? '#'+p.rank : '—'],
            [t('100% records','Рекорды на 100%'), p.records.filter(r=>r.progress===100).length],
            [t('Progress records','Неполные прохождения'), p.records.filter(r=>r.progress<100).length]
        ];
        byId('things').replaceChildren(...values.map(([label,value])=>{
            const item = document.createElement('span');
            const title = document.createElement('b');
            title.textContent = label;
            item.append(title,document.createElement('br'),String(value));
            return item;
        }));
        byId('stats-link').href = prefix+'/demonlist/statsviewer/?player='+id;
        byId('plus-link').href = prefix+'/ratedplus/statsviewer/?player='+id;
        byId('profile').hidden = false;
        status.textContent = '';
    } catch {
        if (version === profileVersion) status.textContent = errorText;
    }
}

function selectPlayer(id) {
    try {
        if (id) localStorage.setItem(key,String(id));
        else localStorage.removeItem(key);
    } catch {
        searchStatus.textContent = t('Browser storage is unavailable.', 'Хранилище браузера недоступно.');
        return;
    }
    selected = id;
    clearSearch();
    input.value = '';
    byId('profile').hidden = true;
    refreshProfile();
}

input.oninput = clearSearch;
byId('forget').onclick = ()=>selectPlayer(null);
byId('player-search').onsubmit = async event=>{
    event.preventDefault();
    clearSearch();
    const term = input.value.trim();
    if (!term) return;
    const version = searchVersion;
    searchStatus.textContent = t('Searching…','Поиск…');
    try {
        const {data:players} = await readPublicAPI('/api/v1/players/?limit=100&name_contains='+encodeURIComponent(term));
        if (version !== searchVersion) return;
        searchStatus.textContent = !players.length ? t('No players found.', 'Игроки не найдены.') :
            players.length===100 ? t('Showing the first 100 matches. Try a longer name.', 'Первые 100 результатов. Уточните имя.') : '';
        for (const player of players) {
            const row = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = player.name+' · ID '+player.id;
            const save = document.createElement('button');
            save.type = 'button';
            save.className = 'button blue hover';
            save.textContent = t('Save','Сохранить');
            save.onclick = ()=>selectPlayer(player.id);
            row.append(name,save);
            matches.append(row);
        }
        matches.hidden = !players.length;
    } catch {
        if (version === searchVersion) searchStatus.textContent = errorText;
    }
};
refreshProfile();
tick(refreshProfile);
