import { describe, it, expect } from 'vitest';
import { visibleRun, schedulerState, type MonitorRun } from './state';
const run: MonitorRun = { id:'a', source:'manual', startedAt:0, updatedAt:1000, finishedAt:null, state:'running',total:10,processed:2,sent:2,failed:0,current:[{id:'p',name:'Ürün',sku:'1'}],phase:'sending' };
describe('sync monitor truthfulness', () => {
  it('expires active products after a worker stops',()=>{expect(visibleRun(run,92000)).toMatchObject({state:'interrupted',current:[]}); expect(run.state).toBe('running');});
  it('keeps fresh requests and completed history',()=>{expect(visibleRun(run,2000)).toEqual(run);expect(visibleRun({...run,state:'done'},999999).state).toBe('done');});
  it('does not invent a scheduler deadline after heartbeat loss',()=>{expect(schedulerState({at:1000,nextCheckAt:300000},100000)).toEqual({schedulerFresh:false,nextCheckAt:null});});
  it('distinguishes scheduled check from a check already due',()=>{expect(schedulerState({at:1000,nextCheckAt:4000},2000).nextCheckAt).toBe(4000);expect(schedulerState({at:1000,nextCheckAt:1500},2000).nextCheckAt).toBeNull();});
});
