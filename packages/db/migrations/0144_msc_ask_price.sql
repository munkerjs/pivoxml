ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS ask_price_when_out_of_stock boolean NOT NULL DEFAULT false;
