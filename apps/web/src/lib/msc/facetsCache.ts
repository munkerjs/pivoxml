// Ürün listesi süzgeç seçenekleri (marka/tedarikçi/feed/fiyat aralığı) birkaç sayfada her açılışta hesaplanıyordu.
// Seçenekler dakikalar içinde anlamlı değişmez → kiracı başına 60 sn süreç içi önbellek.
import { getMscFacets, type MscFacets } from "@velocity/db";
import { ttlCached } from "../ttlCache";

export function cachedMscFacets(tid: string): Promise<MscFacets> {
  return ttlCached(`msc-facets:${tid}`, 60_000, () => getMscFacets(tid));
}
