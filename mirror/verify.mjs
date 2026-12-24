// Optional end-to-end test. Only touches an in-memory PostgreSQL instance.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { seed } from './seed.mjs';

const snapshot = JSON.parse(await readFile('mirror/snapshot.json', 'utf8'));
const sql = seed(snapshot);
const db = new PGlite({ extensions: { citext } });
const rows = async query => (await db.query(query)).rows;
try {
    await db.exec('CREATE ROLE pointercrate');
    const migrations = (await readdir('migrations')).filter(f => f.endsWith('.up.sql')).sort();
    for (const file of migrations) await db.exec(await readFile('migrations/' + file, 'utf8'));
    await db.exec(sql);

    const levels = await rows(`SELECT id, position, rated_position, name::text, level_id::int,
        rated, requirement, video, thumbnail, publisher, verifier FROM demons ORDER BY position`);
    assert.equal(levels.length, snapshot.demons.length);
    for (const [i, d] of snapshot.demons.entries()) {
        const { creators, records, publisher, verifier, ...rest } = d;
        assert.deepEqual(levels[i], { ...rest, publisher: publisher.id, verifier: verifier.id });
    }

    const credits = await rows('SELECT demon, creator FROM creators ORDER BY demon, creator');
    assert.deepEqual(credits, snapshot.demons.flatMap(d => d.creators.map(p => ({ demon: d.id, creator: p.id })))
        .sort((a, b) => a.demon - b.demon || a.creator - b.creator));

    const records = await rows(`SELECT r.id, r.demon, r.player, r.progress, r.video, lower(r.status_::text) AS status
        FROM records r JOIN demons d ON d.id = r.demon ORDER BY d.position, r.progress DESC, r.date, r.id`);
    let index = 0;
    for (const d of snapshot.demons) {
        for (const { id, player, progress, video, status } of d.records) {
            assert.deepEqual(records[index++], { id, demon: d.id, player: player.id, progress, video, status });
        }
    }
    assert.equal(index, records.length);

    const players = await rows(`SELECT p.id, p.name::text, p.banned, p.nationality, p.subdivision,
        p.score AS rated_score, p.ratedplus_score AS score, r.rank::int AS rated_rank, r.ratedplus_rank::int AS rank
        FROM players p LEFT JOIN player_ranks r ON p.id = r.id`);
    const directory = new Map(players.map(p => [p.id, p]));
    assert.equal(players.filter(p => !p.banned).length, snapshot.players.length);
    for (const { nationality, ...p } of snapshot.players) {
        assert.deepEqual(directory.get(p.id), { ...p, nationality: nationality?.country_code ?? null,
            subdivision: nationality?.subdivision?.iso_code ?? null });
    }
    await assert.rejects(db.exec(sql), /empty list database/);
    await db.exec('ROLLBACK');
    assert.equal((await rows('SELECT count(*)::int AS n FROM records'))[0].n, index);
    console.log('Verified', { migrations: migrations.length, levels: levels.length,
        rated: levels.filter(d => d.rated).length, credits: credits.length,
        directory: snapshot.players.length, totalPlayers: players.length,
        records: index, completions: records.filter(r => r.progress === 100).length });
} finally {
    await db.close();
}
