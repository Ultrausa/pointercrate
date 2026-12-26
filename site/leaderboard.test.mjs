import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBoard,insertion,localStandings} from './leaderboard.mjs';

function players(count){
    let previous;
    return Array.from({length:count},(_,i)=>{
        const score=Math.ceil((count-i)/3);
        const p={id:i+1,score,rank:previous?.score===score?previous.rank:i+1};
        previous=p;
        return p;
    });
}

test('find the beginning of ties and exact page boundaries even with a stale hint',async()=>{
    for(const size of [0,1,100,101,200,201,1461]){
        const entries=players(size);
        for(const score of [.01,1,2,34,34.5,50,145,439,999]){
            for(const estimate of [0,17,120,1900]){
                const i=await insertion(score,async n=>entries.slice(n*100,n*100+100),estimate);
                assert.equal(i,entries.filter(p=>p.score>score).length);
            }
        }
    }
});

test('paginate the combined list exactly once per player and use competition ranking',async()=>{
    const entries=players(455);
    const locals=[200,137,137,70,45.5,20.5,1,.1,0].map((score,i)=>({id:-10+i,score,rated_score:score}));
    const expected=[...entries,...locals.filter(p=>p.score)].sort((a,b)=>b.score-a.score||a.id-b.id);
    const board=await createBoard('demonlist',locals,async n=>entries.slice(n*100,n*100+100));
    const results=[];
    for(let n=0;n<500;n+=50){
        const page=await board.page(n);
        assert.equal(page.more,n+50<expected.length);
        results.push(...page.data);
    }
    assert.deepEqual(results.map(p=>p.id),expected.map(p=>p.id));
    for(const r of results){
        const rank=1+expected.filter(p=>p.score>r.score).length;
        assert.equal(r.rank,rank);
        if(r.id<0)assert.equal(board.profile(r.id).rank,rank);
    }
    assert.equal(board.profile(-2).rank,null);
});

test('count one best approved run per active level including verification and keep the lists separate',async()=>{
    const owner={id:-1,name:'UltraUSA'};
    const d1={id:1,verifier:owner,rated_position:1},d2={id:2,verifier:{id:4},rated_position:null};
    const run=(progress,status='approved')=>({player:owner,progress,status});
    const changes=[{id:1,records:[run(95)]},{id:2,records:[run(100,'submitted'),run(58),run(77),null]},{id:3,records:[run(88)]}];
    const local=localStandings([d1,d2],changes,owner,(d,progress,rated)=>rated&&!d.rated_position?0:progress);
    assert.equal(local[0].score,177);assert.equal(local[0].rated_score,100);
    for(const mode of ['ratedplus','demonlist']){
        const board=await createBoard(mode,local,async()=>[{id:9,rank:1,score:150}]);
        assert.equal(board.profile(-1).rank,mode==='ratedplus'?1:2);
    }
});
