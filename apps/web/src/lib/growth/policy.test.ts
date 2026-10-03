import {describe,it,expect} from 'vitest';
import {parseCampaign, parseAdvice, selectSignals, estimateReservation, parseSettings} from './policy';
const base={title:'Kampanya',body:'Ürünleri inceleyin',buttonText:'İncele',url:'https://shop.test/urun/a',imageUrl:'',kind:'banner',audience:'all',placement:'shortcode',productIds:[12],couponCode:'',endsAt:new Date(Date.now()+86400000).toISOString(),enabled:true};
describe('growth safety',()=>{
 it('rejects foreign destinations and executable schemes',()=>{
  expect(()=>parseCampaign({...base,url:'https://evil.test'},'https://shop.test')).toThrow();
  expect(()=>parseCampaign({...base,imageUrl:'javascript:alert(1)'},'https://shop.test')).toThrow();
 });
 it('rejects arbitrary code, stale dates and broad invalid kinds',()=>{
  expect(()=>parseCampaign({...base,title:'<script>x</script>'},'https://shop.test')).toThrow();
  expect(()=>parseCampaign({...base,endsAt:'2020-01-01'},'https://shop.test')).toThrow();
  expect(()=>parseCampaign({...base,kind:'php'},'https://shop.test')).toThrow();
 });
 it('validates cardinality and never silently adds product ids',()=>{
  expect(parseCampaign(base,'https://shop.test').productIds).toEqual([12]);
  expect(()=>parseAdvice({report:'rapor',proposals:[{title:'Öneri',rationale:'neden',placementAdvice:'ana sayfa',productIds:[99]}]},new Set([12]))).toThrow();
 });
 it('reserves conservatively and rejects missing tariffs',()=>{
  expect(estimateReservation('12345', {input:1,output:2},1000)).toBeGreaterThanOrEqual(.002005);
  expect(()=>estimateReservation('a',{input:0,output:0},1000)).toThrow();
 });
 it('rejects unbounded budgets and invalid model ids',()=>{
  expect(()=>parseSettings({modelId:'abc',monthlyBudgetUsd:20,dailyEnabled:true,prompt:''})).toThrow();
 });
 it('never invents opportunities on insufficient traffic',()=>{
  const rows=[{product_id:12,label:'Kalem',sku:'A',url:base.url,currency:'TRY',views:2,visitors:2,cart_visitors:0,adds:0,carts:0,orders:0,revenue:0,stock:'10'}];
  expect(selectSignals(rows,new Map([[12,{mscId:'a',costKnown:true}]]))).toEqual([]);
 });
 it('ignores unlinked site products and separates currency rows',()=>{
  const row={product_id:12,label:'Kalem',views:100,visitors:100,cart_visitors:1,adds:1,carts:1,orders:0,revenue:0,stock:'10',currency:'TRY'};
  expect(selectSignals([row],new Map())).toEqual([]);
  expect(selectSignals([row],new Map([[12,{mscId:'a',costKnown:false}]]))[0].costKnown).toBe(false);
 });
});
