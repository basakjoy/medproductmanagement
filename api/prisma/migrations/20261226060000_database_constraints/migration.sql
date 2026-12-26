ALTER TABLE "medicines"
  ADD CONSTRAINT "medicines_tp_paisa_nonnegative" CHECK ("tpPaisa" >= 0),
  ADD CONSTRAINT "medicines_vat_paisa_nonnegative" CHECK ("vatPerUnitPaisa" >= 0),
  ADD CONSTRAINT "medicines_low_stock_nonnegative" CHECK ("lowStockThreshold" >= 0);

ALTER TABLE "batches"
  ADD CONSTRAINT "batches_stock_nonnegative" CHECK ("stockQty" >= 0);

ALTER TABLE "shops"
  ADD CONSTRAINT "shops_opening_due_nonnegative" CHECK ("openingDuePaisa" >= 0),
  ADD CONSTRAINT "shops_current_due_nonnegative" CHECK ("currentDuePaisa" >= 0);

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_sequence_positive" CHECK ("seqNumber" > 0),
  ADD CONSTRAINT "invoices_money_nonnegative" CHECK (
    "tpTotalPaisa" >= 0 AND
    "vatTotalPaisa" >= 0 AND
    "subtotalPaisa" >= 0 AND
    "discountPaisa" >= 0 AND
    "netBeforeRoundPaisa" >= 0 AND
    "payablePaisa" >= 0 AND
    "paidPaisa" >= 0
  );

ALTER TABLE "invoice_items"
  ADD CONSTRAINT "invoice_items_quantity_positive" CHECK ("qty" > 0),
  ADD CONSTRAINT "invoice_items_bonus_nonnegative" CHECK ("bonusQty" >= 0),
  ADD CONSTRAINT "invoice_items_money_nonnegative" CHECK (
    "tpPaisa" >= 0 AND
    "vatPerUnitPaisa" >= 0 AND
    "tpValuePaisa" >= 0 AND
    "vatTotalPaisa" >= 0 AND
    "lineTotalPaisa" >= 0
  );

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive" CHECK ("amountPaisa" > 0);

ALTER TABLE "sync_logs"
  ADD CONSTRAINT "sync_attempt_count_nonnegative" CHECK ("attemptCount" >= 0);
