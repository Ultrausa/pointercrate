import {test} from 'node:test';
import assert from 'node:assert/strict';
import {merge,runs} from './mirror.mjs';
const list=[1,2,3,4,5].map(id=>({id,name:'Demon '+id,requirement:65,rated:id!==2}));
test('later source refresh preserves edits and excludes removals',()=>{
  const patches=[
    {id:4,base:list[3],values:{requirement:87},move:{position:1,rated:true,time:1}},
    {id:3,removed:true},
    {id:-1,base:{name:'Local',rated:false},values:{},move:{position:2,rated:false,time:2}}
  ];
  for(const upstream of [list,[{id:6,rated:true},...list.slice().reverse()],list.slice(0,3)]){
    const result=merge(upstream,patches);
    assert.equal(result[0].id,4);
    assert.equal(result[0].requirement,87);
    assert.equal(result[1].id,-1);
    assert.equal(result[1].rated_position,null);
    assert(!result.some(d=>d.id===3));
    let rated=0;
    result.forEach((d,i)=>{
      assert.equal(d.position,i+1);
      assert.equal(d.rated_position,d.rated?++rated:null);
    });
  }
  assert.equal(list[3].requirement,65);
});
test('records merge by ID, retaining new source runs and private review status',()=>{
  const original=[{id:1,progress:100},{id:2,progress:53},{id:3,progress:77}];
  const changes={records:{1:null,2:{id:2,status:'approved',progress:92},
    '-1':{id:-1,status:'submitted',progress:100},'-2':{id:-2,status:'approved',progress:100},
    '-3':{id:-3,status:'rejected',progress:100}}};
  assert.deepEqual(runs(original,changes).map(r=>r.id),[-2,2,3]);
  assert.equal(runs(original,changes,true).length,5);
  assert.equal(runs(original,null).length,3);
});
