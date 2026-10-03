'use server';
import {auth} from '@/auth';
import {currentTenantId} from '@/lib/tenant';
import {requireModule} from '@/lib/moduleGate';
import {getTenantSubscriptionState} from '@/lib/subscription';
import {cloneProposal,growthState,saveSettings,analyzeSite,saveProposal,applyProposal,stopProposal,safeGrowthError} from '@/lib/growth/service';
import {createGrowthImage} from '@/lib/growth/image';
import type {GrowthResult,GrowthSettings,CampaignSpec} from '@/lib/growth/types';
async function authorize(){
 const session=await auth(),tid=await currentTenantId();
 const user=session?.user as {id?:string;isPlatformAdmin?:boolean;memberships?:{tenantId:string;role:string}[]}|undefined;
 if(!tid||!user?.id||!user.memberships?.some(m=>m.tenantId===tid&&m.role!=='supplier'))throw new Error('Unauthorized');
 if(await requireModule('msc'))throw new Error('Unauthorized');
 if(!user.isPlatformAdmin){const sub=await getTenantSubscriptionState();if(sub&&['locked','suspended'].includes(sub.state))throw new Error('Unauthorized');}
 return tid;
}
async function execute(cid:string,fn?:(tid:string)=>Promise<unknown>):Promise<GrowthResult>{
 try{const tid=await authorize();if(fn)await fn(tid);return {ok:true,data:await growthState(tid,cid)};}
 catch(e){return {ok:false,error:safeGrowthError(e)};}
}
export async function loadGrowthState(channelId:string):Promise<GrowthResult>{return execute(channelId);}
export async function saveGrowthSettings(channelId:string,settings:GrowthSettings):Promise<GrowthResult>{return execute(channelId,tid=>saveSettings(tid,channelId,settings));}
export async function analyzeGrowth(channelId:string):Promise<GrowthResult>{return execute(channelId,tid=>analyzeSite(tid,channelId));}
export async function saveGrowthProposal(channelId:string,id:string,spec:CampaignSpec,revision:number):Promise<GrowthResult>{return execute(channelId,tid=>saveProposal(tid,channelId,id,spec,revision));}
export async function applyGrowthProposal(channelId:string,id:string,revision:number):Promise<GrowthResult>{return execute(channelId,tid=>applyProposal(tid,channelId,id,revision));}
export async function stopGrowthProposal(channelId:string,id:string,revision:number):Promise<GrowthResult>{return execute(channelId,tid=>stopProposal(tid,channelId,id,revision));}
export async function generateGrowthImage(channelId:string,id:string,revision:number):Promise<GrowthResult>{return execute(channelId,tid=>createGrowthImage(tid,channelId,id,revision));}

export async function cloneGrowthProposal(channelId:string,id:string,revision:number):Promise<GrowthResult>{return execute(channelId,tid=>cloneProposal(tid,channelId,id,revision));}
