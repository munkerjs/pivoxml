import { describe, expect, it, vi } from 'vitest';
import { readOrphanSiteProduct, deleteOrphanSiteProductVerified } from './orphanSiteOps';
const row = { wooId: 16198, sku: '22167', name: 'Rotring Set' };
const product = { id: 16198, sku: '22167', name: 'Rotring Set', status: 'publish', price: '120.00', stock_quantity: 5 };
const response = (body: unknown, status=200) => new Response(JSON.stringify(body), {status});
const missing = () => response({code:'woocommerce_rest_product_invalid_id'},404);
describe('bağlantısız site ürününde kimlik ve silme doğrulaması',()=>{
 it('farklı ürün kimliğini bağlamaz',async()=>{
  await expect(readOrphanSiteProduct(vi.fn().mockResolvedValue(response({...product,id:42})),row)).rejects.toThrow();
 });
 it.each([{sku:'999'},{name:'Pebeo Fırça'},{status:'draft'}])('değişmiş veya yayında olmayan ürünü bağlamaz: %j',async change=>{
  await expect(readOrphanSiteProduct(vi.fn().mockResolvedValue(response({...product,...change})),row)).rejects.toThrow();
 });
 it('canlı üründen fiyat ve stoğu alır',async()=>{
  expect(await readOrphanSiteProduct(vi.fn().mockResolvedValue(response(product)),row)).toEqual({id:16198,sku:'22167',name:'Rotring Set',price:'120.00',stock:5});
 });
 it('silme HTTP hatasında başarı vermez',async()=>{
  const req=vi.fn().mockResolvedValueOnce(response(product)).mockResolvedValueOnce(response({},500));
  await expect(deleteOrphanSiteProductVerified(req,row)).rejects.toThrow();
 });
 it('silme 2xx olsa da ürün hâlâ duruyorsa başarı vermez',async()=>{
  const req=vi.fn().mockResolvedValue(response(product));
  await expect(deleteOrphanSiteProductVerified(req,row)).rejects.toThrow();
 });
 it('genel 404ü silindi saymaz',async()=>{
  await expect(deleteOrphanSiteProductVerified(vi.fn().mockResolvedValue(response({code:'rest_no_route'},404)),row)).rejects.toThrow();
 });
 it('ürün yokluğu doğrulandığında tamamlar',async()=>{
  const req=vi.fn().mockResolvedValueOnce(response(product)).mockResolvedValueOnce(response(product)).mockResolvedValueOnce(missing());
  await expect(deleteOrphanSiteProductVerified(req,row)).resolves.toBeUndefined();
  expect(req.mock.calls.map(c=>c[1]?.method??'GET')).toEqual(['GET','DELETE','GET']);
 });
 it('önceki istekte silinmiş ürünü idempotent tamamlar',async()=>{
  await expect(deleteOrphanSiteProductVerified(vi.fn().mockResolvedValue(missing()),row)).resolves.toBeUndefined();
 });
 it('başka SKUya dönüşmüş ürünü silmez',async()=>{
  const req=vi.fn().mockResolvedValue(response({...product,sku:'other'}));
  await expect(deleteOrphanSiteProductVerified(req,row)).rejects.toThrow();
  expect(req).toHaveBeenCalledTimes(1);
 });
});
