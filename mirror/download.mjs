import { rename, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

const host = 'https://pointercrate.com';
let nextRequest = 0;

async function get(path) {
    const url = new URL(path, host);
    if (url.origin !== host || !url.pathname.startsWith('/api/')) throw Error('Unexpected pagination URL');
    for (let attempt = 0; ; attempt++) {
        await sleep(Math.max(0, nextRequest - Date.now()));
        nextRequest = Date.now() + 250;
        let response;
        try {
            response = await fetch(url, {
                headers: { Accept: 'application/json', 'User-Agent': 'Pointercrate-public-list-import/1.0' },
                signal: AbortSignal.timeout(30000), redirect: 'error'
            });
            if (response.ok) return { json: await response.json(), links: response.headers.get('links') || '' };
        } catch (error) {
            if (attempt >= 5) throw error;
        }
        const status = response?.status;
        if (attempt >= 5 || (status && status < 500 && status !== 429 && !response.ok)) {
            throw Error(`GET ${path} failed (${status})`);
        }
        const delay = status === 429 ? Number(response.headers.get('retry-after')) || 60 : 2 ** attempt;
        console.warn(`Retrying ${path} after ${delay}s`);
        await sleep(delay * 1000);
    }
}

async function pages(path) {
    const rows = [];
    const visited = new Set();
    while (path) {
        if (visited.has(path)) throw Error('Pagination loop');
        visited.add(path);
        const { json, links } = await get(path);
        if (!Array.isArray(json)) throw Error('Expected an array from ' + path);
        rows.push(...json);
        path = links.match(/<([^>]+)>;\s*rel="?next"?/i)?.[1];
        if (!path && json.length === 100 && !links) throw Error('Missing pagination headers');
        if (rows.length && rows.length % 5000 === 0) console.log(rows.length, 'players');
    }
    return rows;
}

const listed = () => pages('/api/v2/demons/listed/?limit=100');
const started = new Date().toISOString();
const { json: info } = await get('/api/v1/list_information/');
const list = await listed();
if (list.length < info.extended_list_size || list.some((d, i) => d.position !== i + 1)) {
    throw Error('Incomplete or reordered list');
}
const demons = [];
for (const entry of list) {
    const { json: { data } } = await get(`/api/v2/demons/${entry.id}/`);
    const { creators, records, ...summary } = data;
    if (!isDeepStrictEqual(summary, entry) || !Array.isArray(creators) || !Array.isArray(records)) {
        throw Error('Level changed or incomplete at #' + entry.position);
    }
    demons.push(data);
    if (demons.length % 50 === 0) console.log(demons.length, 'of', list.length, 'levels');
}
const players = await pages('/api/v1/players/?limit=100');
if (!isDeepStrictEqual(list, await listed())) throw Error('List changed during download. Retry for a consistent snapshot.');
const snapshot = { started, finished: new Date().toISOString(), info, demons, players };
const out = process.argv[2] || 'mirror/snapshot.json';
const temp = out + '.' + process.pid + '.tmp';
await writeFile(temp, JSON.stringify(snapshot), { flag: 'wx' });
await rename(temp, out);
console.log('Saved', demons.length, 'levels and', players.length, 'players to', out);
