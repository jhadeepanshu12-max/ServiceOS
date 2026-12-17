import { describe, expect, it } from "vitest";
import { canTransitionPurchaseOrder, validateReceiptQuantities } from "@/lib/modules/procurement-calculations";
describe("procurement calculations",()=>{
 it("accepts a receipt split into accepted and damaged quantities",()=>expect(validateReceiptQuantities(10,8,2,12)).toEqual({ok:true}));
 it("rejects quantity mismatch",()=>expect(validateReceiptQuantities(10,8,1,12)).toEqual({ok:false,reason:"QUANTITY_MISMATCH"}));
 it("rejects over-receiving",()=>expect(validateReceiptQuantities(13,13,0,12)).toEqual({ok:false,reason:"OVER_RECEIPT"}));
 it("rejects negative and non-finite values",()=>expect(validateReceiptQuantities(2,-1,3,10)).toEqual({ok:false,reason:"INVALID_QUANTITY"}));
 it("allows only forward purchase order transitions",()=>{expect(canTransitionPurchaseOrder("DRAFT","SUBMITTED")).toBe(true);expect(canTransitionPurchaseOrder("SUBMITTED","APPROVED")).toBe(true);expect(canTransitionPurchaseOrder("RECEIVED","APPROVED")).toBe(false);});
});
