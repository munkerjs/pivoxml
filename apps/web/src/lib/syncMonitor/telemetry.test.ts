import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ data: new Map<string,string>(), hashes: new Map<string,Map<string,string>>(), sets: new Map<string,Map<string,number>>(), fail:false }));
vi.mock('ioredis', () => ({ default: class {
 on() {}
 async get(key:string) { return mock.data.get(key) ?? null; }
 async zcard(key:string) { return mock.sets.get(key)?.size ?? 0; }
 async zrevrange(key:string,start:number,end:number) { return [...(mock.sets.get(key) ?? [])].sort((a,b)=>b[1]-a[1]).slice(start,end+1).map(([id])=>id); }
 async hmget(key:string,...ids:string[]) { return ids.map(id=>mock.hashes.get(key)?.get(id) ?? null); }
 pipeline() {
   const actions: (()=>void)[]=[];
   const pipe = {set:(key:string,value:string)=>{actions.push(()=>mock.data.set(key,value));return pipe;},zadd:(key:string,score:number,id:string)=>{actions.push(()=>{const set=mock.sets.get(key)??new Map();set.set(id,score);mock.sets.set(key,set);});return pipe;},hset:(key:string,id:string,value:string)=>{actions.push(()=>{const hash=mock.hashes.get(key)??new Map();hash.set(id,value);mock.hashes.set(key,hash);});return pipe;},zremrangebyscore:()=>pipe,expire:()=>pipe,exec:async()=>{if(mock.fail)throw new Error('unavailable');actions.forEach(a=>a());return [];}};
   return pipe;
 }
}}));
import { SyncObservation, readMonitorRunDetails } from './telemetry';
const read = () => [...mock.data.values()].map(s=>JSON.parse(s));
beforeEach(()=>{mock.data.clear();mock.hashes.clear();mock.sets.clear();mock.fail=false;});
describe('sync observation',()=>{
 it('keeps overlapping runs separate and active batch exact',async()=>{
   const a=await new SyncObservation('tenant','manual',[{channelId:'site',total:3}]).start();
   const b=await new SyncObservation('tenant','feed-sync',[{channelId:'site',total:1}]).start();
   await a.sending('site',[{id:'p',name:'Ürün',sku:'A'}]);
   expect(read()).toHaveLength(2);
   expect(read().find(r=>r.source==='manual').current[0].id).toBe('p');
   await a.settled('site',1,1);await a.finish();await b.settled('site',1,0,1);await b.finish();
   expect(read().find(r=>r.source==='manual')).toMatchObject({state:'interrupted',processed:1,total:3,current:[]});
   expect(read().find(r=>r.source==='feed-sync')).toMatchObject({state:'done',sent:0,failed:1});
 });
 it('counts no-change processing separately from sends',async()=>{
   const a=await new SyncObservation('tenant','feed-sync',[{channelId:'site',total:2}]).start();
   await a.settled('site',1);await a.settled('site',1,1);await a.finish();
   expect(read()[0]).toMatchObject({processed:2,sent:1,failed:0,state:'done'});
 });
 it('retains outcomes, pages by latest activity and isolates site and tenant',async()=>{
   const a=await new SyncObservation('tenant','manual',[{channelId:'site',total:3}]).start();
   await a.sending('site',[{id:'p',name:'Ürün',sku:'A',price:120,stock:2}]);
   a.record('site',[
     {id:'p',name:'Ürün',sku:'A',at:1,state:'sent',price:120,stock:2},
     {id:'q',name:'Q',sku:null,at:2,state:'error',note:'timeout'},
     {id:'r',name:'R',sku:null,at:3,state:'skipped'},
   ]);
   await a.settled('site',3,1,1);await a.finish();
   const id=read()[0].id;
   const first=await readMonitorRunDetails('tenant','site',id,0,2);
   expect(first).toMatchObject({available:true,total:3,run:{state:'done',current:[]}});
   expect(first?.rows.map(r=>r.id)).toEqual(['r','q']);
   expect((await readMonitorRunDetails('tenant','site',id,1,2))?.rows).toEqual([expect.objectContaining({id:'p',state:'sent',price:120,stock:2})]);
   expect(await readMonitorRunDetails('other','site',id,0,25)).toBeNull();
   expect(await readMonitorRunDetails('tenant','other',id,0,25)).toBeNull();
 });
 it('filters across Redis chunks before pagination and preserves the recorded count',async()=>{
   const a=await new SyncObservation('tenant','manual',[{channelId:'site',total:503}]).start();
   a.record('site',Array.from({length:503},(_,i)=>({id:`p${i}`,name:i<3?'İndirimli ürün':'Diğer',sku:`SKU-${i}`,at:i,state:i===1?'error' as const:'sent' as const})));
   await a.settled('site',503,502,1);await a.finish();
   const id=read()[0].id;
   const result=await readMonitorRunDetails('tenant','site',id,1,1,{search:'indirimli',state:'sent'});
   expect(result).toMatchObject({total:2,recordedTotal:503,rows:[{id:'p0'}]});
   expect((await readMonitorRunDetails('tenant','site',id,0,10,{search:'SKU-1',state:'error'}))?.rows.map(r=>r.id)).toEqual(['p1']);
   expect((await readMonitorRunDetails('tenant','site',id,0,10,{search:'bulunamayan'}))?.total).toBe(0);
 });
 it('does not invent results for unfinished or legacy records',async()=>{
   const a=await new SyncObservation('tenant','manual',[{channelId:'site',total:1}]).start();
   await a.sending('site',[{id:'p',name:'P',sku:null}]);await a.finish();
   const run=read()[0];
   expect((await readMonitorRunDetails('tenant','site',run.id,0,25))?.rows[0].state).toBe('unknown');
   delete run.detailsVersion;
   mock.data.set(`sync-monitor:tenant:site:${run.id}`,JSON.stringify(run));
   expect((await readMonitorRunDetails('tenant','site',run.id,0,25))?.available).toBe(false);
 });
 it('does not reject a send path when observation storage fails',async()=>{
   mock.fail=true;const a=await new SyncObservation('tenant','manual',[{channelId:'site',total:1}]).start();
   await expect(a.sending('site',[{id:'p',name:'P',sku:null}])).resolves.toBeUndefined();
   await expect(a.settled('site',1,1)).resolves.toBeUndefined();await expect(a.finish()).resolves.toBeUndefined();
 });
});
