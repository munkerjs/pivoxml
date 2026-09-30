export type ExcelParsedFile = { headers: string[]; rows: string[][] };
export type ExcelColumnMapping = Partial<
  Record<
    "code" | "name" | "barcode" | "stock" | "cost" | "vat" | "unit" | "minimum",
    string
  >
>;
export type ExcelSourceRow = {
  rowNumber: number;
  code: string;
  name: string;
  barcode: string;
  stock: number | null;
  cost: number | null;
  vat: number | null;
  unit: string;
  minimum: number | null;
  errors: string[];
};
export type ExcelRule = {
  field:
    | "name"
    | "code"
    | "barcode"
    | "stock"
    | "cost"
    | "unit"
    | "availableStock";
  operator: "contains" | "not_contains" | "eq" | "gt" | "gte" | "lt" | "lte";
  value: string;
  effect: "include" | "exclude";
};
export type ExcelRuleLogic = "all" | "any";
