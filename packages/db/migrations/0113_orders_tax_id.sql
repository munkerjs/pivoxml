-- Sipariş havuzu: müşteri vergi/kimlik no (TCKN/VKN) — filtre + fatura için (best-effort dolar).
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customer_tax_id" text;
