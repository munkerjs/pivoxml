import {Queue,type ConnectionOptions} from 'bullmq';
import {listDueGrowthSites,listMonitoredGrowthSites} from '@velocity/db';
import {connection} from '../feeds/queue';
export const GROWTH_QUEUE='growth-assistant-runs';
export interface GrowthJob {tenantId:string;channelId:string;kind:'analysis'|'monitor'}
const queue=new Queue<GrowthJob,void,'run'>(GROWTH_QUEUE,{connection:connection as unknown as ConnectionOptions});
let lastMonitor=0;
export async function scheduleGrowth(){
 const due=await listDueGrowthSites();
 const monitored=Date.now()-lastMonitor>=300000?await listMonitoredGrowthSites():[];
 if(monitored.length)lastMonitor=Date.now();
 for(const [items,kind] of [[due,'analysis'],[monitored,'monitor']] as const){
  for(const item of items){
   const jobId=`growth-${kind}-${item.channelId}`;
   if(await queue.getJob(jobId))continue;
   await queue.add('run',{...item,kind},{jobId,attempts:1,removeOnComplete:true,removeOnFail:true});
  }
 }
}
