import { expect, test } from "vitest";
import { evaluateProduct, type MappingRow } from "@velocity/db";
import { computeMscPricing } from "../msc/pricing";
import { explodeVariants } from "./variantSplit";

const mappings = ["matchValue", "price", "vat", "currency", "discount1"].map(targetField => ({targetField,sourcePath:targetField,transforms:[],multiValueStrategy:"direct"} as unknown as MappingRow));
test.each([["TRY",1,"0",156,30],["USD",40,"10",5616,1080]] as const)("%s dahil fiyat → iskonto/kur/marj → tek KDV", (currency,fx,discount,sale,profit) => {
  const fields = Object.entries({matchValue:"S",price:"120",vat:"20",currency,discount1:discount}).map(([path,value])=>({path,value}));
  const result = evaluateProduct(fields,mappings,[],{feedId:"f",supplierId:null,fallbackCurrency:"TRY",rates:{USD:40},pricesIncludeVat:true});
  if(result.kind!=="ready") throw new Error("Beklenen ürün üretilemedi");
  const p = result.input;
  const pricing = computeMscPricing({listPrice:Number(p.price),fxRate:fx,discounts:[Number(p.discount1)],supplierMargin:0,marginValue:30,marginType:"percent",vatRate:Number(p.vat),extraShipping:0});
  expect(pricing.saleIncVatTRY).toBeCloseTo(sale,6);
  expect(pricing.netProfitTRY).toBeCloseTo(profit,6);
  const variants = explodeVariants(p,{variants:{variant:[{color:"Gri",size:"XL",quantity:"7"}]}},{enabled:true,listPath:"variants.variant",colorPath:"color",sizePath:"size",stockPath:"quantity"});
  expect(variants[0].price).toBe("100"); expect(variants[0].priceRaw).toBe("120");
});
