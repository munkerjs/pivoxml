import {beforeEach,expect,it,vi}from 'vitest';
const fake=vi.hoisted(()=>({card:{longDescription:'Yeni içerik'},pub:{id:'pub',status:'published',wooProductId:123,updateFields:null as string[]|null},channel:{status:true,storeUrl:'https://example.com',settings:{seo:{plugin:'rankmath'}}},woo:vi.fn()}));
vi.mock('@velocity/db',()=>({getChannelCredentials:async()=>({storeUrl:'https://example.com'}),getMasterStockCard:async()=>fake.card,getPublication:async()=>fake.pub,getChannel:async()=>fake.channel}));
vi.mock('../woo/client',()=>({wooRequest:fake.woo}));
import {syncSeoTarget}from './sync';
const target={publicationId:'pub',channelId:'c',channelName:'site',type:'woocommerce',wooProductId:123,externalSku:null,settings:{url:'https://example.com',seo:{plugin:'rankmath'}},status:'published',contentEnabled:true};
beforeEach(()=>{vi.resetAllMocks();fake.card.longDescription='Yeni içerik';fake.pub.status='published';fake.pub.wooProductId=123;fake.pub.updateFields=null;fake.channel.storeUrl='https://example.com';fake.channel.status=true;});
it.each(['card','publication','permissions','url','pause'])('GET sırasında %s değişince PUT yapmaz',async(kind)=>{
 let allowed=true;
 fake.woo.mockImplementation(async()=>{
  if(kind==='card')fake.card.longDescription='Kullanıcı düzenledi';
  if(kind==='publication')fake.pub.status='draft';
  if(kind==='permissions')fake.pub.updateFields=['price'];
  if(kind==='url')fake.channel.storeUrl='https://different.example.com';
  if(kind==='pause')allowed=false;
  return new Response(JSON.stringify({id:123,description:'Eski içerik'}));
 });
 await expect(syncSeoTarget('t','m',target,{longDescription:'Yeni içerik'},async()=>allowed)).rejects.toThrow();
 expect(fake.woo.mock.calls).toHaveLength(1);
});
it('PUT HTTP200 sonrasında içerik değişmediyse doğrulanmış saymaz',async()=>{
 fake.woo.mockImplementation(async()=>new Response(JSON.stringify({id:123,description:'Eski içerik'})));
 await expect(syncSeoTarget('t','m',target,{longDescription:'Yeni içerik'})).rejects.toThrow(/doğrulanamadı/);
 expect(fake.woo.mock.calls).toHaveLength(3);
});
