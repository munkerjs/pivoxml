import {sql} from 'drizzle-orm';
import {withTenant,getDb} from './client';
import {getTenantLimit} from './subscriptions';
import {countAiRequestsThisMonth} from './ai';
export type GrowthRecord=Record<string,unknown>;
const json=(v:unknown)=>JSON.stringify(v);
export async function ensureGrowthSite(tid:string,cid:string,defaults:unknown){
 return withTenant(tid,async tx=>{
  const c=await tx.execute(sql`select id,name from channels where id=${cid}::uuid and tenant_id=${tid}::uuid and type='woocommerce' and status=true`);
  if(!c.length)throw new Error('Site bulunamadı veya etkin değil.');
  await tx.execute(sql`insert into growth_sites(tenant_id,channel_id,settings) values(${tid}::uuid,${cid}::uuid,${json(defaults)}::jsonb) on conflict do nothing`);
  return String(c[0].name);
 });
}
export async function readGrowthSite(tid:string,cid:string){
 return withTenant(tid,async tx=>{
  await tx.execute(sql`update growth_runs set status='error',error='İşlem süresi doldu; belirsiz kullanım bütçesi korundu.',updated_at=now() where channel_id=${cid}::uuid and status='running' and lease_until<=now()`);
  const sites=await tx.execute(sql`select * from growth_sites where channel_id=${cid}::uuid`);
  const runs=await tx.execute(sql`select * from growth_runs where channel_id=${cid}::uuid order by created_at desc limit 60`);
  const proposals=await tx.execute(sql`select * from growth_proposals where channel_id=${cid}::uuid order by case when status in ('active','applying','stopping','error') then 0 else 1 end,created_at desc limit 300`);
  const budget=await tx.execute(sql`select coalesce(sum(cost_usd),0) as spent,coalesce(sum(case when cost_usd is null then reserved_usd else 0 end),0) as reserved from growth_runs where channel_id=${cid}::uuid and created_at >= date_trunc('month',now())`);
  return {site:sites[0],runs:[...runs],proposals:[...proposals],budget:budget[0]};
 });
}
export async function setGrowthSettings(tid:string,cid:string,settings:unknown){
 await withTenant(tid,async tx=>{
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'growth:'+tid+':'+cid},0))`);
  await tx.execute(sql`update growth_sites set settings=${json(settings)}::jsonb,updated_at=now() where channel_id=${cid}::uuid`);
 });
}
export async function beginGrowthRun(tid:string,cid:string,purpose:'analysis'|'image'){
 return withTenant(tid,async tx=>{
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'growth:'+tid+':'+cid},0))`);
  await tx.execute(sql`update growth_runs set status='error',error='İşlem süresi doldu; bilinmeyen kullanım için ayrılan bütçe korunuyor.',updated_at=now() where channel_id=${cid}::uuid and status='running' and lease_until<=now()`);
  const running=await tx.execute(sql`select id from growth_runs where channel_id=${cid}::uuid and status='running'`);
  if(running.length)throw new Error('Bu site için başka bir işlem sürüyor.');
  const count=await tx.execute(sql`select count(*)::int n from growth_runs where channel_id=${cid}::uuid and created_at>now()-interval '1 hour'`);
  if(Number(count[0]?.n)>=10)throw new Error('Saatlik 10 işlem sınırına ulaşıldı.');
  const rows=await tx.execute(sql`insert into growth_runs(tenant_id,channel_id,purpose) values(${tid}::uuid,${cid}::uuid,${purpose}) returning id,lease_id`);
  if(purpose==='analysis')await tx.execute(sql`update growth_sites set next_run_at=now()+interval '24 hours' where channel_id=${cid}::uuid`);
  return {id:String(rows[0].id),leaseId:String(rows[0].lease_id)};
 });
}
/** Aynı kilit tüm AI özelliklerinin paket kotasıyla yarışmasını önler. */
export async function reserveGrowthBudget(tid:string,cid:string,rid:string,lease:string,amount:number){
 if(!Number.isFinite(amount)||amount<=0)throw new Error('Geçerli maliyet rezervasyonu gerekli.');
 return withTenant(tid,async tx=>{
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'seo-ai-quota:'+tid},0))`);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'growth:'+tid+':'+cid},0))`);
  const settings=await tx.execute(sql`select settings from growth_sites where channel_id=${cid}::uuid for update`);
  const limit=Number((settings[0]?.settings as {monthlyBudgetUsd?:number})?.monthlyBudgetUsd);
  const sums=await tx.execute(sql`select coalesce(sum(coalesce(cost_usd,reserved_usd)),0) spent from growth_runs where channel_id=${cid}::uuid and created_at>=date_trunc('month',now())`);
  if(!Number.isFinite(limit)||limit<=0||Number(sums[0]?.spent)+amount>limit)throw new Error('Aylık site AI bütçesi bu işlem için yetersiz.');
  const quota=await getTenantLimit(tid,'maxAiRequestsPerMonth',tx);
  if(quota!==null&&(await countAiRequestsThisMonth(tid,tx))>=quota)throw new Error('Aylık AI istek kotası doldu.');
  const r=await tx.execute(sql`update growth_runs set reserved_usd=${amount},updated_at=now() where id=${rid}::uuid and channel_id=${cid}::uuid and lease_id=${lease}::uuid and status='running' and lease_until>now() and reserved_usd=0 returning id`);
  if(!r.length)throw new Error('İşlem kilidi veya rezervasyonu geçersiz.');
 });
}
export async function growthUsage(tid:string,rid:string,lease:string,u:{inputTokens:number;outputTokens:number;costUsd:number}){
 await withTenant(tid,tx=>tx.execute(sql`update growth_runs set input_tokens=${u.inputTokens},output_tokens=${u.outputTokens},cost_usd=${u.costUsd},updated_at=now() where id=${rid}::uuid and lease_id=${lease}::uuid and status='running'`));
}
export async function finishGrowthRun(tid:string,rid:string,lease:string,data:{report?:string;snapshot?:unknown;error?:string}){
 await withTenant(tid,tx=>tx.execute(sql`update growth_runs set status=${data.error?'error':'completed'},report=${data.report??''},cost_usd=case when reserved_usd=0 then 0 else cost_usd end,snapshot=${json(data.snapshot??null)}::jsonb,error=${data.error??null},updated_at=now() where id=${rid}::uuid and lease_id=${lease}::uuid and status='running'`));
}
export async function insertGrowthProposals(tid:string,cid:string,rid:string,lease:string,items:{title:string;rationale:string;placementAdvice:string;spec:unknown;baseline:unknown}[]){
 await withTenant(tid,async tx=>{
  const run=await tx.execute(sql`select id from growth_runs where id=${rid}::uuid and channel_id=${cid}::uuid and status='running' and lease_id=${lease}::uuid and lease_until>now() for update`);
  if(!run.length)throw new Error('Analiz süresi doldu.');
  for(const p of items)await tx.execute(sql`insert into growth_proposals(tenant_id,channel_id,run_id,title,rationale,placement_advice,spec,baseline) values(${tid}::uuid,${cid}::uuid,${rid}::uuid,${p.title},${p.rationale},${p.placementAdvice},${json(p.spec)}::jsonb,${json(p.baseline)}::jsonb)`);
 });
}
export async function getGrowthProposal(tid:string,cid:string,id:string){
 return withTenant(tid,async tx=>(await tx.execute(sql`select * from growth_proposals where id=${id}::uuid and channel_id=${cid}::uuid`))[0]??null);
}
export async function editGrowthProposal(tid:string,cid:string,id:string,spec:unknown,expectedRevision:number){
 return withTenant(tid,async tx=>{
  const r=await tx.execute(sql`update growth_proposals set spec=${json(spec)}::jsonb,error=null,revision=revision+1,updated_at=now() where id=${id}::uuid and channel_id=${cid}::uuid and status='draft' and revision=${expectedRevision} returning id`);
  if(!r.length)throw new Error('Yalnız güncel taslak düzenlenebilir; sayfayı yenileyin.');
 });
}
export async function claimGrowthAction(tid:string,cid:string,id:string,action:'apply'|'stop',expectedRevision:number){
 return withTenant(tid,async tx=>{
  const allowed=action==='apply'?sql`status in ('draft','error') or (status='applying' and updated_at<now()-interval '10 minutes')`:sql`status in ('active','error') or (status in ('applying','stopping') and updated_at<now()-interval '10 minutes')`;
  const r=await tx.execute(sql`update growth_proposals set status=${action==='apply'?'applying':'stopping'},error=null,revision=revision+1,updated_at=now() where id=${id}::uuid and channel_id=${cid}::uuid and revision=${expectedRevision} and (${allowed}) returning *`);
  if(!r.length)throw new Error('Kampanya durumu değişti; sayfayı yenileyin.');
  return r[0];
 });
}
export async function completeGrowthAction(tid:string,cid:string,id:string,status:'active'|'stopped'|'error',data:{error?:string;shortcode?:string;stats?:unknown;result?:unknown},expectedRevision:number){
 await withTenant(tid,tx=>tx.execute(sql`update growth_proposals set status=${status},revision=revision+1,error=${data.error??null},shortcode=coalesce(${data.shortcode??null},shortcode),stats=coalesce(${data.stats?json(data.stats):null}::jsonb,stats),result=coalesce(${data.result?json(data.result):null}::jsonb,result),applied_at=case when ${status}='active' then coalesce(applied_at,now()) else applied_at end,updated_at=now() where id=${id}::uuid and channel_id=${cid}::uuid and revision=${expectedRevision}`));
}
export async function growthEvidence(tid:string,cid:string){
 return withTenant(tid,async tx=>{
  const products=await tx.execute(sql`select p.woo_product_id,p.msc_id,m.list_price from msc_publications p join master_stock_cards m on m.id=p.msc_id and m.tenant_id=p.tenant_id where p.channel_id=${cid}::uuid and p.status='published' and p.woo_product_id is not null`);
  const orders=await tx.execute(sql`select currency,count(*)::int orders,count(profit_total)::int costed_orders,sum(total_amount) revenue,sum(profit_total) estimated_contribution,max(synced_at) last_synced_at from orders where channel_id=${cid}::uuid and order_date>=now()-interval '30 days' and normalized_status in ('processing','shipped','delivered') group by currency`);
  const productProfits=await tx.execute(sql`select i.msc_id,o.currency,count(distinct o.id)::int order_count,
    sum(i.quantity) units,count(*)::int lines,count(i.unit_cost)::int costed_lines,
    sum(i.line_profit) contribution_before_channel_expenses
    from order_items i join orders o on o.id=i.order_id and o.tenant_id=i.tenant_id
    where o.channel_id=${cid}::uuid and o.order_date>=now()-interval '30 days'
      and o.normalized_status in ('processing','shipped','delivered') and i.msc_id is not null
    group by i.msc_id,o.currency`);
  return {products:[...products],orders:[...orders],productProfits:[...productProfits]};
 });
}
/** Yalnız worker scheduler: tenant-dışı keşif; çalışma daima withTenant'a geri döner. */
export async function listDueGrowthSites(){
 const rows=await getDb().execute(sql`with due as (select s.tenant_id,s.channel_id from growth_sites s join channels c on c.id=s.channel_id and c.tenant_id=s.tenant_id where s.settings->>'dailyEnabled'='true' and s.next_run_at<=now() and c.status=true order by s.next_run_at asc limit 50 for update of s skip locked) update growth_sites s set next_run_at=now()+interval '15 minutes' from due where s.tenant_id=due.tenant_id and s.channel_id=due.channel_id returning s.tenant_id,s.channel_id`);
 return [...rows].map(r=>({tenantId:String(r.tenant_id),channelId:String(r.channel_id)}));
}
export async function listMonitoredGrowthSites(){
 const rows=await getDb().execute(sql`select p.tenant_id,p.channel_id from growth_proposals p join channels c on c.id=p.channel_id and c.tenant_id=p.tenant_id where p.status='active' and c.status=true group by p.tenant_id,p.channel_id order by min(p.updated_at) asc limit 50`);
 return [...rows].map(r=>({tenantId:String(r.tenant_id),channelId:String(r.channel_id)}));
}
export async function listActiveGrowthProposals(tid:string,cid:string){
 return withTenant(tid,async tx=>[...await tx.execute(sql`select * from growth_proposals where channel_id=${cid}::uuid and status='active' order by updated_at asc,id asc limit 20`)]);
}
export async function cloneGrowthDraft(tid:string,cid:string,id:string,revision:number){
 return withTenant(tid,async tx=>{
  const rows=await tx.execute(sql`insert into growth_proposals(tenant_id,channel_id,run_id,title,rationale,placement_advice,spec,baseline)
   select tenant_id,channel_id,run_id,title,rationale,placement_advice,
    jsonb_set(spec,'{endsAt}',to_jsonb(to_char(now()+interval '7 days','YYYY-MM-DD"T"HH24:MI:SSOF'))),baseline
   from growth_proposals where id=${id}::uuid and channel_id=${cid}::uuid and revision=${revision} returning id`);
  if(!rows.length)throw new Error('Kampanya durumu değişti; sayfayı yenileyin.');
 });
}
