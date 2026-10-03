import type {CampaignSpec,GrowthSettings,GrowthSignal} from './types';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class GrowthError extends Error {}
export function text(value: unknown,max: number,required=false): string {
  if(typeof value!=='string'||value.length>max||/[<>\u0000]/.test(value)||(required&&!value.trim())) throw new GrowthError('Metin alanı geçersiz veya çok uzun.');
  return value.trim();
}
export function parseSettings(value: unknown): GrowthSettings {
  const v=value as GrowthSettings;
  if(!v||!UUID.test(v.modelId)||typeof v.dailyEnabled!=='boolean'||!Number.isFinite(v.monthlyBudgetUsd)||v.monthlyBudgetUsd<1||v.monthlyBudgetUsd>1000) throw new GrowthError('Model seçin; aylık bütçe 1–1000 USD olmalı.');
  return {...v,prompt:text(v.prompt,4000),monthlyBudgetUsd:Math.round(v.monthlyBudgetUsd*100)/100};
}
export function parseCampaign(value: unknown,storeUrl: string): CampaignSpec {
  const v=value as CampaignSpec;
  if(!v||!['banner','popup','products'].includes(v.kind)||!['all','cart'].includes(v.audience)||!['shortcode','site','product','cart'].includes(v.placement))throw new GrowthError('Kampanya türü veya yerleşimi geçersiz.');
  const url=new URL(v.url,storeUrl);
  if(url.origin!==new URL(storeUrl).origin||!['https:','http:'].includes(url.protocol)||url.username||url.password)throw new GrowthError('Hedef bağlantı bu siteye ait olmalı.');
  const imageUrl=text(v.imageUrl,2000);
  if(imageUrl){let u:URL;try{u=new URL(imageUrl);}catch{throw new GrowthError('Görsel bağlantısı geçersiz.');}if(u.protocol!=='https:'||u.username||u.password)throw new GrowthError('Görsel HTTPS olmalı.');}
  const end=new Date(v.endsAt).getTime();
  if(!Number.isFinite(end)||end<=Date.now()||end>Date.now()+90*86400000)throw new GrowthError('Bitiş tarihi önümüzdeki 90 gün içinde olmalı.');
  if(!Array.isArray(v.productIds)||v.productIds.length>8||v.productIds.some(x=>!Number.isSafeInteger(x)||x<=0))throw new GrowthError('En fazla 8 geçerli ürün seçilebilir.');
  if((v.kind==='products'||v.placement==='product')&&!v.productIds.length)throw new GrowthError('Bu yerleşim için ürün seçin.');
  return {title:text(v.title,120,true),body:text(v.body,1500,true),buttonText:text(v.buttonText,60,true),url:url.href,imageUrl,kind:v.kind,audience:v.audience,placement:v.placement,productIds:[...new Set(v.productIds)],couponCode:text(v.couponCode,100),endsAt:new Date(end).toISOString(),enabled:true};
}
export function estimateReservation(prompt:string,rates:{input:number;output:number},maxOutput=8000){
 if(!Number.isFinite(rates.input)||!Number.isFinite(rates.output)||rates.input<=0||rates.output<=0)throw new GrowthError('Modelin giriş ve çıkış birim maliyetlerini entegrasyonlarda tanımlayın.');
 // UTF-8 bayt sayısı muhafazakâr token üst sınırı; rol/envelope payı dahil.
 return Math.ceil(((Buffer.byteLength(prompt,'utf8')+4096)*rates.input+maxOutput*rates.output)/1e6*1e6)/1e6;
}
export interface Advice {report:string;proposals:{title:string;rationale:string;placementAdvice:string;productIds:number[];body:string;kind:'banner'|'popup'|'products'}[]}
export function parseAdvice(value:unknown,allowed:Set<number>):Advice{
 const v=value as Advice;
 if(!v||!Array.isArray(v.proposals)||v.proposals.length>5)throw new GrowthError('AI öneri biçimi doğrulanamadı.');
 return {report:text(v.report,12000,true),proposals:v.proposals.map(p=>{
 if(!p||!Array.isArray(p.productIds)||p.productIds.length<1||p.productIds.length>8||p.productIds.some(x=>!allowed.has(x))||!['banner','popup','products'].includes(p.kind))throw new GrowthError('AI önerisi incelenen ürünlerle eşleşmiyor.');
 return {title:text(p.title,120,true),rationale:text(p.rationale,2000,true),placementAdvice:text(p.placementAdvice,1000,true),body:text(p.body,1500,true),kind:p.kind,productIds:[...new Set(p.productIds)]};
 })};
}
export function selectSignals(rows:Record<string,unknown>[],publications:Map<number,{mscId:string;costKnown:boolean}>):GrowthSignal[]{
 const result:GrowthSignal[]=[];
 for(const r of rows){const id=Number(r.product_id),pub=publications.get(id);if(!pub)continue;
 const n=(k:string)=>Math.max(0,Number(r[k])||0);
 let reason='';
 if(n('out_views')>=5)reason='Stok yokken ziyaret alıyor; kampanya öncesi stok kontrolü gerekli.';
 else if(n('carts')>=5&&n('abandoned_carts')/n('carts')>=.5)reason='En az 5 sepet ve %50 terk: sepet teklifi denemesi değerlendirilebilir.';
 else if(n('visitors')>=20&&n('cart_visitors')/n('visitors')<=.05)reason='En az 20 günlük tekil oturum toplamında sepete ekleme oranı %5 veya altında.';
 else if(n('orders')>=3)reason='Sipariş alan ürün; mevcut performansı koruyarak görünürlük denemesi değerlendirilebilir.';
 if(!reason)continue;
 result.push({productId:id,mscId:pub.mscId,costKnown:pub.costKnown,name:String(r.label||'Ürün').slice(0,160),sku:String(r.sku||'').slice(0,80),url:String(r.url||''),currency:String(r.currency||''),views:n('views'),visitors:n('visitors'),adds:n('adds'),orders:n('orders'),revenue:n('revenue'),carts:n('carts'),abandonedCarts:n('abandoned_carts'),stock:String(r.stock||''),reason});
 }return result.sort((a,b)=>b.views-a.views).slice(0,40);
}

export function hasStock(stock: string): boolean {
 const s=stock.trim().toLowerCase();
 return ['stokta','instock'].includes(s)||(/^\d+(?:[.,]\d+)?$/.test(s)&&Number(s.replace(',','.'))>0);
}
/** WordPress tarihleri saniye duyarlılığına normalleştirir; diğer onaylı alanlar aynı kalmalı. */
export function sameCampaign(expected:CampaignSpec,actual:unknown):boolean {
 if(!actual||typeof actual!=='object')return false;
 const a=actual as CampaignSpec;
 const keys=['title','body','buttonText','url','imageUrl','kind','audience','placement','couponCode','enabled'] as const;
 return keys.every(k=>a[k]===expected[k])&&Array.isArray(a.productIds)&&JSON.stringify(a.productIds)===JSON.stringify(expected.productIds)&&Math.floor(Date.parse(a.endsAt)/1000)===Math.floor(Date.parse(expected.endsAt)/1000);
}
