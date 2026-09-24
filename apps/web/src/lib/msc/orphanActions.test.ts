import {beforeEach,describe,it,expect,vi} from 'vitest';
const f=vi.hoisted(()=>({tenant:vi.fn(),channel:vi.fn(),credentials:vi.fn(),list:vi.fn(),row:vi.fn(),bind:vi.fn(),remove:vi.fn(),woo:vi.fn()}));
vi.mock('@/lib/tenant',()=>({currentTenantId:f.tenant,currentUserId:async()=>'actor'}));
vi.mock('@velocity/db',()=>({getChannel:f.channel,getChannelCredentials:f.credentials,listOrphanSiteProducts:f.list,assertOrphanSiteProduct:f.row,bindOrphanSiteProduct:f.bind,deleteOrphanSiteProduct:f.remove}));
vi.mock('@/lib/woo/client',()=>({wooRequest:f.woo}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
import {fetchOrphanProducts,repairOrphanProduct,deleteOrphanProduct} from '../../app/(with-layout)/channels/[id]/orphanActions';
const cid='44b0dcec-6655-4a5b-9fd9-ffeb0720bd69',id='cd4e52e6-9280-4619-9d25-810e43a7ac61';
beforeEach(()=>{vi.resetAllMocks();f.tenant.mockResolvedValue('tenant');f.channel.mockResolvedValue({type:'woocommerce',status:true,settings:{}});f.credentials.mockResolvedValue({});f.row.mockResolvedValue({wooId:16198,sku:'22167',name:'Rotring'});});
describe('bağlantısız ürün sunucu yetki ve canlı kontrolü',()=>{
 it('oturumsuz isteği reddeder',async()=>{f.tenant.mockResolvedValue(null);expect((await deleteOrphanProduct(cid,id)).ok).toBe(false);expect(f.remove).not.toHaveBeenCalled();});
 it('tenant erişimi olmayan kanala yazmaz',async()=>{f.channel.mockResolvedValue(null);expect((await repairOrphanProduct(cid,id,id)).ok).toBe(false);expect(f.bind).not.toHaveBeenCalled();});
 it('tarama sırasında eksik liste göstermez',async()=>{f.channel.mockResolvedValue({type:'woocommerce',status:true,settings:{reconcile:{status:'running'}}});expect((await fetchOrphanProducts(cid)).ok).toBe(false);expect(f.list).not.toHaveBeenCalled();});
 it('canlı SKU değişince bağlamaz',async()=>{f.woo.mockResolvedValue(new Response(JSON.stringify({id:16198,sku:'other',name:'Rotring',status:'publish'})));expect((await repairOrphanProduct(cid,id,id)).ok).toBe(false);expect(f.bind).not.toHaveBeenCalled();});
 it('doğrulanmış canlı ürünü oturum tenantı ve kullanıcıyla bağlar',async()=>{f.woo.mockResolvedValue(new Response(JSON.stringify({id:16198,sku:'22167',name:'Rotring',status:'publish',price:'10',stock_quantity:2})));f.bind.mockResolvedValue({mscId:id});expect((await repairOrphanProduct(cid,id,id)).ok).toBe(true);expect(f.bind).toHaveBeenCalledWith('tenant',cid,id,id,{id:16198,sku:'22167',name:'Rotring',price:'10',stock:2},'actor');});
});
