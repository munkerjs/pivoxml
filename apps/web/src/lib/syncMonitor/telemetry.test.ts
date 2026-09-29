import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ data: new Map<string,string>(), fail:false }));
vi.mock('ioredis', () => ({ default: class {
 on() {}
 pipeline() {
   const actions: (()=>void)[]=[];
   const pipe = {set:(key:string,value:string)=>{actions.push(()=>mock.data.set(key,value));return pipe;},zadd:()=>pipe,zremrangebyscore:()=>pipe,expire:()=>pipe,exec:async()=>{if(mock.fail)throw new Error('unavailable');actions.forEach(a=>a());return [];}};
   return pipe;
 }
}}));
import { SyncObservation } from './telemetry';
const read = () => [...mock.data.values()].map(s=>JSON.parse(s));
beforeEach(()=>{mock.data.clear();mock.fail=false;});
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
 it('does not reject a send path when observation storage fails',async()=>{
   mock.fail=true;const a=await new SyncObservation('tenant','manual',[{channelId:'site',total:1}]).start();
   await expect(a.sending('site',[{id:'p',name:'P',sku:null}])).resolves.toBeUndefined();
   await expect(a.settled('site',1,1)).resolves.toBeUndefined();await expect(a.finish()).resolves.toBeUndefined();
 });
});
