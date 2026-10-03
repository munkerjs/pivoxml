import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({db:Object.fromEntries(['getGrowthProposal','getImageProviderKeysForTenant','listAiModels','beginGrowthRun','reserveGrowthBudget','growthUsage','finishGrowthRun','editGrowthProposal','logAiUsage','claimGrowthAction','completeGrowthAction'].map(k=>[k,vi.fn()])),context:vi.fn(),save:vi.fn(),fetch:vi.fn()}));
vi.mock('@velocity/db',()=>m.db);
vi.mock('../uploads',()=>({saveUploadedImage:m.save}));
vi.mock('./service',()=>({growthContext:m.context,safeGrowthError:(e:unknown)=>e instanceof Error?e.message:'Unknown'}));
import {createGrowthImage} from './image';
const tid='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=';
const output=()=>({usageMetadata:{promptTokenCount:1000,candidatesTokenCount:200,thoughtsTokenCount:50},candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:png}}]}}]});
const response=(body:unknown)=>new Response(JSON.stringify(body),{status:200});
beforeEach(()=>{
 vi.resetAllMocks();vi.stubGlobal('fetch',m.fetch);
 vi.stubEnv('NEXT_PUBLIC_APP_URL','https://app.test');vi.stubEnv('AUTH_URL','');vi.stubEnv('NEXTAUTH_URL','');
 for(const fn of Object.values(m.db))fn.mockResolvedValue(undefined);
 m.context.mockResolvedValue({storeUrl:'https://shop.test'});
 m.db.getGrowthProposal.mockResolvedValue({id,revision:1,status:'draft',spec:{title:'Kampanya',body:'Yeni ürünler',imageUrl:''}});
 m.db.getImageProviderKeysForTenant.mockResolvedValue({gemini:'test-key'});
 m.db.listAiModels.mockResolvedValue([{provider:'gemini',modelId:'gemini-2.5-flash-image',isActive:true,inputCostPer1m:1,outputCostPer1m:2}]);
 m.db.beginGrowthRun.mockResolvedValue({id:'run',leaseId:'lease'});
 m.fetch.mockImplementation(async()=>response(output()));m.save.mockResolvedValue('/uploads/test.png');
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('growth image paid generation boundaries',()=>{
 it.each(['key','catalog','inactive','https','tariff'])('does not start a provider call with missing %s setup',async(kind)=>{
  if(kind==='key')m.db.getImageProviderKeysForTenant.mockResolvedValue({});
  if(kind==='catalog')m.db.listAiModels.mockResolvedValue([]);
  if(kind==='inactive')m.db.listAiModels.mockResolvedValue([{provider:'gemini',modelId:'gemini-2.5-flash-image',isActive:false}]);
  if(kind==='https')vi.stubEnv('NEXT_PUBLIC_APP_URL','http://app.test');
  if(kind==='tariff')m.db.listAiModels.mockResolvedValue([{provider:'gemini',modelId:'gemini-2.5-flash-image',isActive:true,inputCostPer1m:0,outputCostPer1m:0}]);
  await expect(createGrowthImage(tid,cid,id,1)).rejects.toThrow();
  expect(m.fetch).not.toHaveBeenCalled();expect(m.db.beginGrowthRun).not.toHaveBeenCalled();
 });
 it('rejects malformed HTTPS base before paying for a provider call',async()=>{
  vi.stubEnv('NEXT_PUBLIC_APP_URL','https://');
  await expect(createGrowthImage(tid,cid,id,1)).rejects.toThrow();
  expect(m.fetch).not.toHaveBeenCalled();
 });
 it.each(['active','stale'])('rejects %s proposals before reserving or generating',async(kind)=>{
  m.db.getGrowthProposal.mockResolvedValue({id,revision:kind==='stale'?2:1,status:kind==='active'?'active':'draft'});
  await expect(createGrowthImage(tid,cid,id,1)).rejects.toThrow();expect(m.fetch).not.toHaveBeenCalled();expect(m.db.reserveGrowthBudget).not.toHaveBeenCalled();
 });
 it('reserves budget before provider fetch and does not publish generated art',async()=>{
  await createGrowthImage(tid,cid,id,1);
  expect(m.db.reserveGrowthBudget).toHaveBeenCalledWith(tid,cid,'run','lease',expect.any(Number));
  expect(m.db.reserveGrowthBudget.mock.invocationCallOrder[0]).toBeLessThan(m.fetch.mock.invocationCallOrder[0]);
  expect(m.save).toHaveBeenCalledWith(expect.any(File),`growth-${id}-run`);
  expect(m.db.editGrowthProposal).toHaveBeenCalledWith(tid,cid,id,expect.objectContaining({imageUrl:'https://app.test/uploads/test.png'}),1);
  expect(m.db.claimGrowthAction).not.toHaveBeenCalled();expect(m.db.completeGrowthAction).not.toHaveBeenCalled();
  expect(m.fetch).toHaveBeenCalledTimes(1);expect(m.fetch.mock.calls[0][0]).toContain('generativelanguage.googleapis.com');
 });
 it('stops before provider call if reservation exceeds budget',async()=>{
  m.db.reserveGrowthBudget.mockRejectedValue(new Error('Budget exhausted'));
  await expect(createGrowthImage(tid,cid,id,1)).rejects.toThrow('Budget');expect(m.fetch).not.toHaveBeenCalled();expect(m.save).not.toHaveBeenCalled();
 });
 it.each(['missing','mime','empty'])('records provider usage even when image is %s',async(kind)=>{
  const body=output();
  if(kind==='missing')body.candidates=[];
  if(kind==='mime')body.candidates[0].content.parts[0].inlineData.mimeType='image/svg+xml';
  if(kind==='empty')body.candidates[0].content.parts[0].inlineData.data='';
  m.fetch.mockImplementation(async()=>response(body));
  await expect(createGrowthImage(tid,cid,id,1)).rejects.toThrow();
  expect(m.db.growthUsage).toHaveBeenCalledWith(tid,'run','lease',{inputTokens:1000,outputTokens:250,costUsd:.0015});
  expect(m.save).not.toHaveBeenCalled();expect(m.db.editGrowthProposal).not.toHaveBeenCalled();
 });
 it('retains unknown-cost reservation if usage metadata is absent',async()=>{
  const body={candidates:output().candidates};m.fetch.mockImplementation(async()=>response(body));
  await expect(createGrowthImage(tid,cid,id,1)).rejects.toThrow('bütçe');
  expect(m.db.reserveGrowthBudget).toHaveBeenCalledOnce();expect(m.db.growthUsage).not.toHaveBeenCalled();expect(m.save).not.toHaveBeenCalled();
  expect(m.db.finishGrowthRun).toHaveBeenCalledWith(tid,'run','lease',expect.objectContaining({error:expect.any(String)}));
 });
 it('keeps usage accounting on CAS edit failure without overwriting a newer draft',async()=>{
  m.db.editGrowthProposal.mockRejectedValue(new Error('Taslak değişti'));
  await expect(createGrowthImage(tid,cid,id,1)).rejects.toThrow('Taslak');
  expect(m.db.growthUsage).toHaveBeenCalledOnce();expect(m.db.editGrowthProposal).toHaveBeenCalledTimes(1);
  expect(m.db.editGrowthProposal.mock.calls[0][4]).toBe(1);
  expect(m.db.finishGrowthRun.mock.calls.every(c=>c[3].error)).toBe(true);
 });
});
