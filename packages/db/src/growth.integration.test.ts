/** Gerçek Postgres üzerinde, yalnız geçici container: mevcut DATABASE_URL asla kullanılmaz.
 * DOCKER_HOST=unix://... pnpm --filter @velocity/db exec vitest run src/growth.integration.test.ts
 * Growth migration gerçek dosyadan uygulanır; diğer modüller için yalnız sorgulanan kolonlar kurulur.
 */
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {PostgreSqlContainer,type StartedPostgreSqlContainer} from '@testcontainers/postgresql';
import postgres from 'postgres';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {sql} from 'drizzle-orm';
import {closeDb,getDb,withTenant} from './client';
import {ensureGrowthSite,readGrowthSite,setGrowthSettings,beginGrowthRun,reserveGrowthBudget,finishGrowthRun,insertGrowthProposals,getGrowthProposal,editGrowthProposal,claimGrowthAction,completeGrowthAction} from './growth';
import {executeAssistantQuery,validateAssistantQuery} from './assistant-tools';
import {countAiRequestsThisMonth} from './ai';
let container:StartedPostgreSqlContainer|undefined,admin:ReturnType<typeof postgres>|undefined,migration:string;
const originalUrl=process.env.DATABASE_URL;
const ta=randomUUID(),tb=randomUUID();
async function site(tenant=ta,budget=1){
 const channel=randomUUID();
 await admin!`insert into channels(id,tenant_id,name,type,status) values(${channel},${tenant},'Test','woocommerce',true)`;
 await ensureGrowthSite(tenant,channel,{monthlyBudgetUsd:budget,dailyEnabled:false});
 return channel;
}
async function rawRun(channel:string,tenant=ta){
 const [r]=await admin!`insert into growth_runs(tenant_id,channel_id) values(${tenant},${channel}) returning id,lease_id`;
 return {id:String(r.id),leaseId:String(r.lease_id)};
}
beforeAll(async()=>{
 await closeDb();
 container=await new PostgreSqlContainer('postgres:16').start();
 process.env.DATABASE_URL=container.getConnectionUri();
 admin=postgres(container.getConnectionUri(),{max:3});
 await admin.unsafe(`
 CREATE ROLE velocity_app NOLOGIN;
 CREATE TABLE tenants(id uuid PRIMARY KEY,limit_overrides jsonb);
 CREATE TABLE channels(id uuid PRIMARY KEY,tenant_id uuid NOT NULL REFERENCES tenants(id),name text,type text,status boolean);
 CREATE TABLE seo_calls(id uuid DEFAULT gen_random_uuid(),tenant_id uuid,created_at timestamptz DEFAULT now());
 CREATE TABLE assistant_ai_calls(id uuid DEFAULT gen_random_uuid(),tenant_id uuid,created_at timestamptz DEFAULT now());
 CREATE TABLE ai_usage_logs(id uuid DEFAULT gen_random_uuid(),tenant_id uuid,status text,feature text,created_at timestamptz DEFAULT now());
 GRANT SELECT ON tenants,channels,seo_calls,assistant_ai_calls,ai_usage_logs TO velocity_app;
 `);
 await admin`insert into tenants(id,limit_overrides) values(${ta},${JSON.stringify({maxAiRequestsPerMonth:100})}),(${tb},${JSON.stringify({maxAiRequestsPerMonth:100})})`;
 migration=await readFile(new URL('../migrations/0150_growth_assistant.sql',import.meta.url),'utf8');
 await admin.unsafe(migration);
 getDb(container.getConnectionUri());
},120000);
afterAll(async()=>{
 await closeDb();await admin?.end();await container?.stop();
 if(originalUrl===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=originalUrl;
});
describe('growth Postgres isolation, budget and CAS',()=>{
 it('migration is idempotent and enforces RLS on all three new tables',async()=>{
  await admin!.unsafe(migration);
  const rows=await admin!`select relname,relrowsecurity,relforcerowsecurity from pg_class where relname in ('growth_sites','growth_runs','growth_proposals')`;
  expect(rows).toHaveLength(3);expect(rows.every(r=>r.relrowsecurity&&r.relforcerowsecurity)).toBe(true);
  const policies=await admin!`select tablename from pg_policies where policyname='tenant_isolation' and tablename like 'growth_%'`;
  expect(policies).toHaveLength(3);
 });
 it('ensures only owned active Woo channels and preserves existing settings',async()=>{
  const c=await site();await ensureGrowthSite(ta,c,{monthlyBudgetUsd:999});
  expect((await readGrowthSite(ta,c)).site.settings).toMatchObject({monthlyBudgetUsd:1});
  await expect(ensureGrowthSite(tb,c,{})).rejects.toThrow('Site bulunamadı');
  await admin!`update channels set status=false where id=${c}`;
  await expect(ensureGrowthSite(ta,c,{})).rejects.toThrow('Site bulunamadı');
  const other=await readGrowthSite(tb,c);expect(other.site).toBeUndefined();expect(other.runs).toEqual([]);
 });
 it('cannot read, edit, claim or settle another tenant proposal',async()=>{
  const c=await site(),run=await beginGrowthRun(ta,c,'analysis');
  await insertGrowthProposals(ta,c,run.id,run.leaseId,[{title:'Teklif',rationale:'Neden',placementAdvice:'Yer',spec:{title:'İlk'},baseline:{}}]);
  const [p]=(await readGrowthSite(ta,c)).proposals;
  expect(await getGrowthProposal(tb,c,String(p.id))).toBeNull();
  await expect(editGrowthProposal(tb,c,String(p.id),{title:'Saldırı'},1)).rejects.toThrow();
  await expect(claimGrowthAction(tb,c,String(p.id),'apply',1)).rejects.toThrow();
  await completeGrowthAction(tb,c,String(p.id),'active',{},1);
  expect((await getGrowthProposal(ta,c,String(p.id)))?.status).toBe('draft');
  await expect(withTenant(tb,tx=>tx.execute(sql`insert into growth_sites(tenant_id,channel_id) values(${ta}::uuid,${c}::uuid)`))).rejects.toThrow();
 });
 it('serializes concurrent run creation',async()=>{
  const c=await site();
  const results=await Promise.allSettled([beginGrowthRun(ta,c,'analysis'),beginGrowthRun(ta,c,'analysis')]);
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect((await readGrowthSite(ta,c)).runs).toHaveLength(1);
 });
 it('concurrent budget reservations cannot exceed the site limit',async()=>{
  const c=await site(),a=await rawRun(c),b=await rawRun(c);
  const results=await Promise.allSettled([reserveGrowthBudget(ta,c,a.id,a.leaseId,.7),reserveGrowthBudget(ta,c,b.id,b.leaseId,.7)]);
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect(results.filter(r=>r.status==='rejected')).toHaveLength(1);
  expect(Number((await readGrowthSite(ta,c)).budget.reserved)).toBe(.7);
 });
 it('preserves uncertain charged reservations after a failed run and rejects stale leases',async()=>{
  const c=await site(),r=await beginGrowthRun(ta,c,'analysis');
  await reserveGrowthBudget(ta,c,r.id,r.leaseId,.7);
  await finishGrowthRun(ta,r.id,r.leaseId,{error:'Provider timeout'});
  const next=await beginGrowthRun(ta,c,'analysis');
  await expect(reserveGrowthBudget(ta,c,next.id,next.leaseId,.4)).rejects.toThrow('bütçesi');
  await expect(reserveGrowthBudget(ta,c,next.id,randomUUID(),.1)).rejects.toThrow('kilidi');
  expect(Number((await readGrowthSite(ta,c)).budget.reserved)).toBe(.7);
 });
 it('tenant-wide quota serializes different sites and telemetry does not double count growth',async()=>{
  await admin!`update tenants set limit_overrides=${JSON.stringify({maxAiRequestsPerMonth:1})} where id=${tb}`;
  const ca=await site(tb),cb=await site(tb),a=await rawRun(ca,tb),b=await rawRun(cb,tb);
  const results=await Promise.allSettled([reserveGrowthBudget(tb,ca,a.id,a.leaseId,.1),reserveGrowthBudget(tb,cb,b.id,b.leaseId,.1)]);
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  await admin!`insert into ai_usage_logs(tenant_id,status,feature) values(${tb},'ok','growth-analysis')`;
  expect(await countAiRequestsThisMonth(tb)).toBe(1);
 });
 it('rejects stale saves and claims, and stale monitor completion cannot undo stop',async()=>{
  const c=await site(),run=await beginGrowthRun(ta,c,'analysis');
  await insertGrowthProposals(ta,c,run.id,run.leaseId,[{title:'Teklif',rationale:'Neden',placementAdvice:'Yer',spec:{title:'İlk'},baseline:{}}]);
  const [p]=(await readGrowthSite(ta,c)).proposals,id=String(p.id);
  await editGrowthProposal(ta,c,id,{title:'Son'},1);
  await expect(editGrowthProposal(ta,c,id,{title:'Eski'},1)).rejects.toThrow();
  await expect(claimGrowthAction(ta,c,id,'apply',1)).rejects.toThrow();
  const applying=await claimGrowthAction(ta,c,id,'apply',2);
  expect(applying.spec).toEqual({title:'Son'});expect(Number(applying.revision)).toBe(3);
  await completeGrowthAction(ta,c,id,'active',{},3);
  const observedRevision=Number((await getGrowthProposal(ta,c,id))?.revision);
  const stopping=await claimGrowthAction(ta,c,id,'stop',observedRevision);
  await completeGrowthAction(ta,c,id,'active',{stats:{views:999}},observedRevision);
  expect((await getGrowthProposal(ta,c,id))?.status).toBe('stopping');
  await completeGrowthAction(ta,c,id,'stopped',{},Number(stopping.revision));
  await completeGrowthAction(ta,c,id,'active',{},observedRevision);
  const final=await getGrowthProposal(ta,c,id);expect(final?.status).toBe('stopped');expect(final?.stats).toBeNull();
 });
});

it('chat growth tool returns bounded owned snapshots without raw contacts or payloads',async()=>{
 const c=await site(),foreign=await site(tb),r=await rawRun(c),other=await rawRun(foreign,tb);
 const snapshot={signals:[{email:'PRIVATE-CONTACT'}],totals:{from:'2026-09-01',to:'2026-09-30',currency:'TRY',products:{views:42,orders:2},orders:[{email:'PRIVATE-ORDER'}]},allProducts:[{secret:'PRIVATE-PAYLOAD'}]};
 await admin!`update growth_runs set status='completed',report=${'Rapor'.repeat(500)},snapshot=${JSON.stringify(snapshot)}::jsonb where id=${r.id}`;
 await admin!`update growth_runs set status='completed',report='FOREIGN-GROWTH' where id=${other.id}`;
 await admin!`insert into growth_proposals(tenant_id,channel_id,run_id,title,rationale,placement_advice,status,spec,stats,result) values(${ta},${c},${r.id},'Seçki','Neden','Yer','active','{"kind":"banner","secret":"PRIVATE-SPEC"}'::jsonb,'{"views":5,"clicks":1,"contact":"PRIVATE-STATS"}'::jsonb,'{"secret":"PRIVATE-RESULT"}'::jsonb)`;
 const result=await executeAssistantQuery(ta,{tool:'growth_status',siteId:c,limit:1}),data=result.data as any;
 expect(data.runs).toHaveLength(1);expect(data.runs[0].report.length).toBe(2000);expect(data.runs[0].evidence.views).toBe(42);expect(data.runs[0].evidence.signalCount).toBe(1);
 expect(data.campaigns[0].stats).toEqual({views:5,clicks:1});expect(JSON.stringify(data)).not.toMatch(/PRIVATE-|FOREIGN-GROWTH/);
 expect(result.sources.some(s=>s.href.endsWith(`?siteId=${c}`))).toBe(true);
 const denied=(await executeAssistantQuery(ta,{tool:'growth_status',siteId:foreign})).data as any;expect(denied.runs).toEqual([]);expect(denied.campaigns).toEqual([]);
 for(const q of [{tool:'growth_status',search:'x'},{tool:'growth_status',limit:31},{tool:'growth_status',siteId:'bad'},{tool:'growth_status',tenantId:tb}])expect(()=>validateAssistantQuery(q)).toThrow();
});
