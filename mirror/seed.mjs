import { readFile, rename, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

// Keep all values inside JSON strings, including names containing quotes,
// backslashes or newlines. Only the fixed schema below supplies SQL syntax.
function batches(rows, columns, insert) {
    let sql = '';
    for (let i = 0; i < rows.length; i += 500) {
        const json = JSON.stringify(rows.slice(i, i + 500)).replaceAll("'", "''");
        sql += insert + " FROM jsonb_to_recordset('" + json + "'::jsonb) AS src(" + columns + ");\n";
    }
    return sql;
}

export function seed({ info, demons, players }) {
    if (!Number.isInteger(info.extended_list_size) || demons.length < info.extended_list_size || !players.length) {
        throw Error('Incomplete snapshot');
    }
    const people = new Map(players.map(p => [p.id, p]));
    if (people.size !== players.length) throw Error('Duplicate player ID');
    const levels = [], creators = [], records = [];
    const seen = new Set();
    let rated = 0;
    function player(p, nationality) {
        // The directory omits banned players who can still have public credits.
        if (!people.has(p.id)) {
            if (!p.banned) throw Error('Missing player ' + p.id);
            people.set(p.id, { ...p, nationality });
        }
        const person = people.get(p.id);
        if (p.name !== person.name || p.banned !== person.banned) throw Error('Player changed: ' + p.id);
        if (nationality && !person.nationality && p.banned) person.nationality = nationality;
        return p.id;
    }
    for (const d of demons) {
        if (d.position !== levels.length + 1 || d.rated_position !== (d.rated ? ++rated : null)) {
            throw Error('Inconsistent list positions at ' + d.id);
        }
        const { records: runs, creators: authors, ...level } = d;
        levels.push({ ...level, publisher: player(d.publisher), verifier: player(d.verifier) });
        for (const p of authors) creators.push({ demon: d.id, creator: player(p) });
        for (const [ordinal, r] of runs.entries()) {
            if (r.status !== 'approved' || seen.has(r.id)) throw Error('Invalid or duplicate record ' + r.id);
            seen.add(r.id);
            records.push({ id: r.id, demon: d.id, player: player(r.player, r.nationality),
                progress: r.progress, video: r.video, ordinal });
        }
    }
    const directory = Array.from(people.values(), p => ({
        id: p.id, name: p.name, banned: p.banned, nationality: p.nationality?.country_code,
        subdivision: p.nationality?.subdivision?.iso_code, score: p.rated_score, ratedplus_score: p.score
    }));

    let sql = `BEGIN;
SET LOCAL standard_conforming_strings = on;
SET LOCAL client_encoding = 'UTF8';
LOCK TABLE players, demons, creators, submitters, records IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
    IF EXISTS (SELECT FROM players) OR EXISTS (SELECT FROM demons) OR EXISTS (SELECT FROM records)
       OR EXISTS (SELECT FROM creators) OR EXISTS (SELECT FROM submitters) THEN
        RAISE EXCEPTION 'Import requires an empty list database';
    END IF;
END $$;
-- Public records have no submitter identity. Use one reserved documentation address.
INSERT INTO submitters (submitter_id, ip_address) VALUES (1, '192.0.2.1');
`;
    sql += batches(directory,
        'id int, name text, banned boolean, nationality text, subdivision text, score float8, ratedplus_score float8',
        'INSERT INTO players (id,name,banned,nationality,subdivision,score,ratedplus_score) SELECT *');
    // Inserting with a video would replace custom thumbnails via set_initial_thumbnail().
    sql += 'CREATE TEMP TABLE incoming_levels (LIKE demons) ON COMMIT DROP;\n';
    sql += batches(levels,
        'id int, name text, position smallint, rated_position smallint, rated boolean, requirement smallint, ' +
        'publisher int, verifier int, level_id bigint, video text, thumbnail text',
        'INSERT INTO incoming_levels (id,name,position,rated_position,rated,requirement,publisher,verifier,level_id,video,thumbnail) SELECT *');
    sql += `INSERT INTO demons (id,name,position,rated_position,rated,requirement,publisher,verifier,level_id,thumbnail)
SELECT id,name,position,rated_position,rated,requirement,publisher,verifier,level_id,thumbnail FROM incoming_levels;
UPDATE demons SET video = src.video FROM incoming_levels src WHERE demons.id = src.id AND src.video IS NOT NULL;
`;
    sql += batches(creators, 'demon int, creator int', 'INSERT INTO creators (demon,creator) SELECT *');
    // Level responses are already in display order, without dates. Use the
    // import time with a microsecond offset so ties retain that exact order.
    sql += batches(records, 'id int, demon int, player int, progress smallint, video text, ordinal int',
        `INSERT INTO records (id,demon,player,progress,video,submitter,status_,date)
SELECT id,demon,player,progress,video,1,'APPROVED',timezone('UTC', now()) + ordinal * interval '1 microsecond'`);
    sql += `SELECT recompute_nation_scores();
SELECT recompute_subdivision_scores();
REFRESH MATERIALIZED VIEW player_ranks;
SET CONSTRAINTS ALL IMMEDIATE;
`;
    for (const table of ['players', 'demons', 'records', 'submitters']) {
        const key = table === 'submitters' ? 'submitter_id' : 'id';
        sql += `SELECT setval(pg_get_serial_sequence('${table}','${key}'), coalesce(max(${key}),1), count(*)>0) FROM ${table};\n`;
    }
    return sql + 'COMMIT;\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { positionals } = parseArgs({ allowPositionals: true });
    const [input = 'mirror/snapshot.json', output = 'mirror/seed.sql'] = positionals;
    const snapshot = JSON.parse(await readFile(input, 'utf8'));
    const sql = seed(snapshot);
    const temp = output + '.' + process.pid + '.tmp';
    await writeFile(temp, sql, { flag: 'wx' });
    await rename(temp, output);
    console.log('Generated', output, 'for', snapshot.demons.length, 'levels,',
        snapshot.demons.reduce((n, d) => n + d.records.length, 0), 'approved records');
    console.log(`LIST_SIZE=${snapshot.info.list_size} EXTENDED_LIST_SIZE=${snapshot.info.extended_list_size}`);
}
