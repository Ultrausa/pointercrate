import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
export function backup(put){
  const archive=fileURLToPath(new URL('./baseline.json.gz',import.meta.url));
  if(!existsSync(archive)||process.env.REFRESH_BASELINE==='1'){
    const bytes=readFileSync(new URL('../mirror/snapshot.json',import.meta.url));
    writeFileSync(archive,gzipSync(bytes,{level:9}));
  }
  const {demons,players,info,finished}=JSON.parse(gunzipSync(readFileSync(archive)));
  const levels=demons.map(({records,creators,...d})=>d);
  put('data/list.json',JSON.stringify({levels,info,updated:Date.parse(finished)}));
  put('data/players.json',JSON.stringify(players));
  const scores=field=>players.filter(p=>!p.banned&&p[field]>0).map(p=>p[field]).sort((a,b)=>b-a);
  put('data/scores.json',JSON.stringify({demonlist:scores('rated_score'),ratedplus:scores('score')}));
  const groups={},profiles={};
  for(const d of demons){
    (groups[Math.floor(d.id/20)]??={})[d.id]=d;
    for(const [type,people] of Object.entries({created:d.creators,published:[d.publisher],verified:[d.verifier]})){
      for(const p of people)((profiles[p.id]??={})[type]??=[]).push(d.id);
    }
    for(const r of d.records)((profiles[r.player.id]??={}).records??=[]).push([r.id,d.id,r.progress,r.video]);
  }
  for(const [n,group] of Object.entries(groups)) put('data/levels-'+n+'.json',JSON.stringify(group));
  const batches={};
  for(const [id,profile] of Object.entries(profiles))(batches[Math.floor(Number(id)/500)]??={})[id]=profile;
  for(const [n,group] of Object.entries(batches)) put('data/profiles-'+n+'.json',JSON.stringify(group));
}
