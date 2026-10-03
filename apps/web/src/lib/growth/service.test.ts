import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({
 db:Object.fromEntries(['listActiveGrowthProposals','ensureGrowthSite','readGrowthSite','setGrowthSettings','beginGrowthRun','reserveGrowthBudget','growthUsage','finishGrowthRun','insertGrowthProposals','getGrowthProposal','editGrowthProposal','claimGrowthAction','completeGrowthAction','growthEvidence','getChannel','getChannelCredentials','getTenantAiSettings','getActiveAiConfigForTenant','listAiModels','getSubscriptionState','getPlatformSettings'].map(k=>[k,vi.fn()])),
 remote:vi.fn(), generate:vi.fn(),
}));
vi.mock('@velocity/db',()=>mocks.db);
vi.mock('../woo/client',()=>({vstRequest:mocks.remote}));
vi.mock('../ai/generate',()=>({generateText:mocks.generate}));
import {analyzeSite,applyProposal,saveProposal,stopProposal,monitorSite} from './service';
const tid='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const spec=()=>({title:'Öneri',body:'Ürünleri inceleyin',buttonText:'İncele',url:'https://shop.test/product',imageUrl:'',kind:'banner',audience:'all',placement:'shortcode',productIds:[12],couponCode:'',endsAt:new Date(Date.now()+86400000).toISOString(),enabled:true});
const ok=(body:unknown)=>new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
const report=(rows:unknown[])=>({products:{rows,pages:1,total:rows.length,notes:[],summary:{}},currency:'TRY',sources:{summary:{}},coupons:{},funnel:{}});
const row={product_id:12,label:'Kalem',url:'https://shop.test/product',views:100,visitors:100,cart_visitors:0,stock:'instock'};
beforeEach(()=>{
 vi.resetAllMocks();
 for(const mock of Object.values(mocks.db))mock.mockResolvedValue(undefined);
 mocks.db.getChannel.mockResolvedValue({id:cid,name:'Mağaza',type:'woocommerce',status:true,storeUrl:'https://shop.test'});
 mocks.db.getTenantAiSettings.mockResolvedValue({activeAiModelId:id});
 mocks.db.getChannelCredentials.mockResolvedValue({authMethod:'app_password',storeUrl:'https://shop.test'});
 mocks.db.getGrowthProposal.mockResolvedValue({id,revision:1,spec:spec(),updated_at:'2026-10-01T12:00:00Z'});
 mocks.db.claimGrowthAction.mockResolvedValue({id,revision:2,spec:spec(),updated_at:'2026-10-01T12:00:01Z'});
 mocks.db.growthEvidence.mockResolvedValue({products:[{woo_product_id:12,msc_id:id,list_price:'10'}],orders:[]});
 mocks.db.readGrowthSite.mockResolvedValue({site:{settings:{modelId:id,monthlyBudgetUsd:20,dailyEnabled:true,prompt:'Analiz'},next_run_at:new Date()},runs:[],proposals:[],budget:{spent:0,reserved:0}});
 mocks.db.getPlatformSettings.mockResolvedValue({gracePeriodDays:7});
 mocks.db.getSubscriptionState.mockResolvedValue({state:'active'});
 mocks.db.beginGrowthRun.mockResolvedValue({id:'run',leaseId:'lease'});
 mocks.db.getActiveAiConfigForTenant.mockResolvedValue({provider:'openai',modelId:'test',apiKey:'fake'});
 mocks.db.listAiModels.mockResolvedValue([{provider:'openai',modelId:'test',inputCostPer1m:1,outputCostPer1m:2}]);
 mocks.remote.mockImplementation(async(_c:unknown,path:string,init?:RequestInit)=>{
  if(path.startsWith('/growth/report?'))return ok(report([row]));
  if(init?.method==='PUT'||init?.method==='POST')return ok({});
  return ok({id,active:true,spec:spec(),shortcode:`[velocity_campaign id="${id}"]`,stats:{views:0,clicks:0}});
 });
 mocks.generate.mockResolvedValue(JSON.stringify({report:'Yeterli veri var; kontrollü deney önerisi.',proposals:[{title:'Öneri',rationale:'100 ziyaret',placementAdvice:'Ana sayfa',productIds:[12],body:'Ürünleri inceleyin',kind:'banner'}]}));
});
describe('growth service boundaries',()=>{
 it('rejects a channel outside the authenticated tenant before remote or DB writes',async()=>{
  mocks.db.getChannel.mockResolvedValue(null);
  await expect(applyProposal(tid,cid,id,1)).rejects.toThrow();
  expect(mocks.db.getChannel).toHaveBeenCalledWith(tid,cid);
  expect(mocks.db.claimGrowthAction).not.toHaveBeenCalled();expect(mocks.remote).not.toHaveBeenCalled();
 });
 it('does not apply a proposal after its published product disappeared',async()=>{
  mocks.db.growthEvidence.mockResolvedValue({products:[],orders:[]});
  await expect(applyProposal(tid,cid,id,1)).rejects.toThrow();
  expect(mocks.remote).not.toHaveBeenCalled();
 });
 it('does not save unpublished foreign product ids',async()=>{
  await expect(saveProposal(tid,cid,id,{...spec(),productIds:[999]},1)).rejects.toThrow();
  expect(mocks.db.editGrowthProposal).not.toHaveBeenCalled();
 });
 it('a concurrent edit after read causes expected-revision claim rejection, never an outdated write',async()=>{
  mocks.db.claimGrowthAction.mockImplementation(async(_tid:string,_cid:string,_id:string,_action:string,expected:number)=>{
   expect(expected).toBe(1);
   throw new Error('Kampanya durumu değişti; sayfayı yenileyin.'); // DB kaydı artık revision=2.
  });
  await expect(applyProposal(tid,cid,id,1)).rejects.toThrow();
  expect(mocks.remote).not.toHaveBeenCalled();
 });
 it('rejects stale reviewed revisions before claiming or changing remote state',async()=>{
  mocks.db.getGrowthProposal.mockResolvedValue({id,revision:2,spec:spec()});
  await expect(applyProposal(tid,cid,id,1)).rejects.toThrow();
  expect(mocks.db.claimGrowthAction).not.toHaveBeenCalled();expect(mocks.remote).not.toHaveBeenCalled();
 });
 it('binds apply completion to the revision returned by its claim',async()=>{
  await applyProposal(tid,cid,id,1);
  expect(mocks.db.claimGrowthAction).toHaveBeenCalledWith(tid,cid,id,'apply',1);
  expect(mocks.db.completeGrowthAction).toHaveBeenCalledWith(tid,cid,id,'active',expect.any(Object),2);
 });
 it('monitor completion uses the revision observed before remote readback',async()=>{
  mocks.db.listActiveGrowthProposals.mockResolvedValue([{id,revision:7,status:'active',spec:spec(),created_at:new Date(),updated_at:new Date()}]);
  await monitorSite(tid,cid);
  expect(mocks.db.completeGrowthAction).toHaveBeenCalledWith(tid,cid,id,'active',expect.any(Object),7);
 });
 it('does not call remote when another action owns the claim',async()=>{
  mocks.db.claimGrowthAction.mockRejectedValue(new Error('Kampanya durumu değişti; sayfayı yenileyin.'));
  await expect(applyProposal(tid,cid,id,1)).rejects.toThrow();
  expect(mocks.remote).not.toHaveBeenCalled();
 });
 it('does not mark active from a successful write alone',async()=>{
  mocks.remote.mockResolvedValue(ok({id,active:false}));
  await expect(applyProposal(tid,cid,id,1)).rejects.toThrow();
  expect(mocks.db.completeGrowthAction.mock.calls.some(c=>c[3]==='active')).toBe(false);
 });
 it('does not mark stopped when readback remains active',async()=>{
  await expect(stopProposal(tid,cid,id,1)).rejects.toThrow();
  expect(mocks.db.completeGrowthAction.mock.calls.some(c=>c[3]==='stopped')).toBe(false);
 });
 it('does not charge AI when no traffic signal exists',async()=>{
  mocks.remote.mockImplementation(async()=>ok(report([{...row,views:0,visitors:0}])));
  await analyzeSite(tid,cid);
  expect(mocks.db.reserveGrowthBudget).not.toHaveBeenCalled();expect(mocks.generate).not.toHaveBeenCalled();
  expect(mocks.db.finishGrowthRun).toHaveBeenCalledWith(tid,'run','lease',expect.objectContaining({report:expect.stringContaining('ücretli AI çağrısı yapılmadı')}));
 });
 it('reserves budget before provider calls and stops when reservation fails',async()=>{
  mocks.db.reserveGrowthBudget.mockRejectedValue(new Error('Aylık site AI bütçesi bu işlem için yetersiz.'));
  await expect(analyzeSite(tid,cid)).rejects.toThrow('bütçesi');
  expect(mocks.generate).not.toHaveBeenCalled();expect(mocks.db.insertGrowthProposals).not.toHaveBeenCalled();
 });
 it('retains measured usage even when provider advice is invalid',async()=>{
  mocks.generate.mockImplementation(async(_cfg:unknown,_system:string,_user:string,_tokens:number,opts:{onUsage:(u:{inputTokens:number;outputTokens:number})=>Promise<void>})=>{
   await opts.onUsage({inputTokens:1000,outputTokens:200});return 'not json';
  });
  await expect(analyzeSite(tid,cid)).rejects.toThrow();
  expect(mocks.db.growthUsage).toHaveBeenCalledWith(tid,'run','lease',{inputTokens:1000,outputTokens:200,costUsd:.0014});
  expect(mocks.db.insertGrowthProposals).not.toHaveBeenCalled();
 });
 it('does not turn current out-of-stock traffic into a promotional proposal',async()=>{
  mocks.remote.mockImplementation(async()=>ok(report([{...row,stock:'Stok yok',out_views:1}])));
  await expect(analyzeSite(tid,cid)).rejects.toThrow();
  expect(mocks.db.insertGrowthProposals).not.toHaveBeenCalled();
 });
 it('never saves AI-suggested ids outside the current published evidence',async()=>{
  mocks.generate.mockResolvedValue(JSON.stringify({report:'Rapor',proposals:[{title:'Başlık',rationale:'Neden',placementAdvice:'Yerleşim',productIds:[999],body:'Metin',kind:'banner'}]}));
  await expect(analyzeSite(tid,cid)).rejects.toThrow();expect(mocks.db.insertGrowthProposals).not.toHaveBeenCalled();
 });
});
