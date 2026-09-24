'use server';
import {
  getChannel, getChannelCredentials, listOrphanSiteProducts, assertOrphanSiteProduct,
  bindOrphanSiteProduct, deleteOrphanSiteProduct, type OrphanSiteRow,
} from '@velocity/db';
import { currentTenantId, currentUserId } from '@/lib/tenant';
import { wooRequest } from '@/lib/woo/client';
import { readOrphanSiteProduct, deleteOrphanSiteProductVerified } from '../../../../lib/msc/orphanSiteOps';
import { revalidatePath } from 'next/cache';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function checkIds(...ids:string[]) { if(ids.some(id=>!uuid.test(id))) throw new Error('Geçersiz kayıt kimliği.'); }
async function context(channelId:string) {
  checkIds(channelId);
  const tid=await currentTenantId(); if(!tid) throw new Error('Oturum yok.');
  const channel=await getChannel(tid,channelId);
  if(!channel || channel.type!=='woocommerce' || !channel.status) throw new Error('Aktif WooCommerce sitesi bulunamadı.');
  return {tid,channel};
}
const errorText=(e:unknown)=>e instanceof Error?e.message:'İşlem tamamlanamadı.';
export async function fetchOrphanProducts(channelId:string):Promise<{ok:boolean;rows?:OrphanSiteRow[];scannedAt?:string|null;error?:string}> {
  try {
    const {tid,channel}=await context(channelId);
    if(channel.settings?.reconcile?.status==='running') throw new Error('Site taraması sürüyor. Tamamlandıktan sonra listeyi yenileyin.');
    return {ok:true,rows:await listOrphanSiteProducts(tid,channelId),scannedAt:channel.settings?.reconcile?.finishedAt??null};
  } catch(e) { return {ok:false,error:errorText(e)}; }
}
export async function repairOrphanProduct(channelId:string,rowId:string,feedProductId:string):Promise<{ok:boolean;mscId?:string;error?:string}> {
  try {
    checkIds(rowId,feedProductId);
    const {tid}=await context(channelId);
    const row=await assertOrphanSiteProduct(tid,channelId,rowId);
    const credentials=await getChannelCredentials(tid,channelId);
    if(!credentials) throw new Error('Site erişimi bulunamadı.');
    const live=await readOrphanSiteProduct((path,init)=>wooRequest(credentials,path,init),row);
    const result=await bindOrphanSiteProduct(tid,channelId,rowId,feedProductId,live,await currentUserId());
    revalidatePath('/msc'); revalidatePath(`/channels/${channelId}`); revalidatePath('/publish');
    return {ok:true,mscId:result.mscId};
  } catch(e) { return {ok:false,error:errorText(e)}; }
}
export async function deleteOrphanProduct(channelId:string,rowId:string):Promise<{ok:boolean;error?:string}> {
  try {
    checkIds(rowId);
    const {tid}=await context(channelId);
    const credentials=await getChannelCredentials(tid,channelId);
    if(!credentials) throw new Error('Site erişimi bulunamadı.');
    await deleteOrphanSiteProduct(tid,channelId,rowId,
      row=>deleteOrphanSiteProductVerified((path,init)=>wooRequest(credentials,path,init),row),await currentUserId());
    revalidatePath(`/channels/${channelId}`);
    return {ok:true};
  } catch(e) { return {ok:false,error:errorText(e)}; }
}
