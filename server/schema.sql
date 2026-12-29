CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entities (
  id SERIAL PRIMARY KEY,
  entity TEXT NOT NULL,
  values_json TEXT NOT NULL,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS entities_entity_id_idx ON entities(entity, id);

CREATE TABLE IF NOT EXISTS audit (
  id SERIAL PRIMARY KEY,
  user_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  details TEXT,
  ip TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_details (
  order_id INTEGER PRIMARY KEY,
  details_json TEXT NOT NULL,
  completed_at TEXT,
  stock_deducted_at TEXT,
  materials_deducted_at TEXT
);

ALTER TABLE order_details ADD COLUMN IF NOT EXISTS stock_deducted_at TEXT;
ALTER TABLE order_details ADD COLUMN IF NOT EXISTS materials_deducted_at TEXT;

UPDATE order_details AS details
SET stock_deducted_at = details.completed_at
FROM entities AS orders
WHERE orders.id = details.order_id
  AND orders.entity = 'orders'
  AND details.completed_at IS NOT NULL
  AND details.stock_deducted_at IS NULL
  AND orders.values_json::JSONB->>5 IN ('Delivered', 'Picked up');

DO $$
DECLARE
  ready_order RECORD;
  stock_item RECORD;
  product entities%ROWTYPE;
  product_values JSONB;
  stock_text TEXT;
  available_stock NUMERIC;
  migration_stamp TEXT := NOW()::TEXT;
BEGIN
  FOR ready_order IN
    SELECT orders.id, orders.created_by, order_details.details_json
    FROM entities AS orders
    JOIN order_details ON order_details.order_id = orders.id
    WHERE orders.entity = 'orders'
      AND orders.deleted_at IS NULL
      AND orders.values_json::JSONB->>5 = 'Ready'
      AND order_details.stock_deducted_at IS NULL
    ORDER BY orders.id
    FOR UPDATE OF orders, order_details
  LOOP
    FOR stock_item IN
      SELECT (item->>'productId')::INTEGER AS product_id,
        SUM((item->>'qty')::NUMERIC) AS quantity
      FROM jsonb_array_elements(ready_order.details_json::JSONB) AS expanded(item)
      WHERE item->>'productId' IS NOT NULL
        AND COALESCE((item->>'trackStock')::BOOLEAN, FALSE)
      GROUP BY (item->>'productId')::INTEGER
    LOOP
      SELECT * INTO product
      FROM entities
      WHERE id = stock_item.product_id AND entity = 'products' AND deleted_at IS NULL
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Ready order #% references missing product #%',
          ready_order.id, stock_item.product_id;
      END IF;

      product_values := product.values_json::JSONB;
      IF COALESCE(product_values->>7, '') <> 'Yes' THEN
        CONTINUE;
      END IF;

      stock_text := regexp_replace(COALESCE(product_values->>8, ''), '[^0-9.-]', '', 'g');
      BEGIN
        available_stock := stock_text::NUMERIC;
      EXCEPTION WHEN OTHERS THEN
        available_stock := NULL;
      END;
      IF available_stock IS NULL THEN
        RAISE EXCEPTION 'Ready order #% has invalid stock for %',
          ready_order.id, COALESCE(product_values->>0, 'product #' || stock_item.product_id::TEXT);
      END IF;

      product_values := jsonb_set(
        product_values,
        '{8}',
        to_jsonb(round(available_stock - stock_item.quantity, 6)::TEXT)
      );
      UPDATE entities
      SET values_json = product_values::TEXT, updated_at = migration_stamp
      WHERE id = product.id;

      INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
      VALUES (
        ready_order.created_by,
        'stock_deducted',
        'products',
        product.id::TEXT,
        jsonb_build_object(
          'orderId', ready_order.id,
          'quantity', stock_item.quantity,
          'remaining', product_values->>8,
          'migration', 'ready_status_stock_deduction'
        )::TEXT,
        NULL,
        migration_stamp
      );
    END LOOP;

    UPDATE order_details
    SET stock_deducted_at = migration_stamp
    WHERE order_id = ready_order.id;
  END LOOP;
END;
$$;

CREATE TABLE IF NOT EXISTS day_closings (
  id SERIAL PRIMARY KEY,
  business_date DATE UNIQUE NOT NULL,
  expected_by_method JSONB NOT NULL,
  expected_cash_paisa BIGINT NOT NULL CHECK (expected_cash_paisa >= 0),
  counted_cash_paisa BIGINT NOT NULL CHECK (counted_cash_paisa >= 0),
  difference_paisa BIGINT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  closed_by INTEGER NOT NULL,
  closed_at TEXT NOT NULL
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE day_closings ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE users, entities, audit, settings, order_details, day_closings TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

CREATE OR REPLACE FUNCTION public.create_day_closing(
  p_business_date DATE,
  p_expected_by_method JSONB,
  p_expected_cash_paisa BIGINT,
  p_counted_cash_paisa BIGINT,
  p_difference_paisa BIGINT,
  p_note TEXT,
  p_closed_by INTEGER,
  p_closed_at TEXT,
  p_request_ip TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO day_closings(
    business_date,
    expected_by_method,
    expected_cash_paisa,
    counted_cash_paisa,
    difference_paisa,
    note,
    closed_by,
    closed_at
  )
  VALUES (
    p_business_date,
    p_expected_by_method,
    p_expected_cash_paisa,
    p_counted_cash_paisa,
    p_difference_paisa,
    p_note,
    p_closed_by,
    p_closed_at
  );

  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    p_closed_by,
    'close_day',
    'day_closings',
    p_business_date::TEXT,
    jsonb_build_object(
      'expectedCashPaisa', p_expected_cash_paisa,
      'countedCashPaisa', p_counted_cash_paisa,
      'differencePaisa', p_difference_paisa,
      'expectedByMethodPaisa', p_expected_by_method,
      'note', p_note
    )::TEXT,
    p_request_ip,
    p_closed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_day_closing(DATE, JSONB, BIGINT, BIGINT, BIGINT, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_day_closing(DATE, JSONB, BIGINT, BIGINT, BIGINT, TEXT, INTEGER, TEXT, TEXT) TO service_role;

DROP FUNCTION IF EXISTS public.create_order_record(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.create_order_record(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.create_order_record(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.create_order_record(
  order_values TEXT,
  creator_id INTEGER,
  created_stamp TEXT,
  items_json TEXT,
  invoice_values TEXT,
  payment_lines_json TEXT,
  received_by_name TEXT,
  audit_details TEXT,
  request_ip TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_order_id INTEGER;
  inserted_payment_id INTEGER;
  invoice_values_json JSONB;
  invoice_number TEXT;
  order_payload JSONB;
  payment_lines JSONB;
  payment_line JSONB;
  payment_method TEXT;
  payment_reference TEXT;
  payment_amount NUMERIC;
  payment_total NUMERIC := 0;
BEGIN
  order_payload := order_values::JSONB;
  payment_lines := payment_lines_json::JSONB;
  IF jsonb_typeof(payment_lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Payments must be an array';
  END IF;
  FOR payment_line IN SELECT value FROM jsonb_array_elements(payment_lines)
  LOOP
    payment_method := payment_line->>'method';
    IF COALESCE(payment_method, '') NOT IN ('Cash', 'Bank Transfer', 'eSewa', 'Khalti', 'Card', 'Cheque') THEN
      RAISE EXCEPTION 'Invalid payment method';
    END IF;
    BEGIN
      payment_amount := (payment_line->>'amount')::NUMERIC;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Payment amount must be a valid number';
    END;
    IF payment_amount IS NULL OR payment_amount <= 0 OR round(payment_amount, 2) <> payment_amount THEN
      RAISE EXCEPTION 'Payment amounts must be positive and have no more than two decimal places';
    END IF;
    payment_total := payment_total + payment_amount;
  END LOOP;
  IF ABS(payment_total - regexp_replace(COALESCE(order_payload->>7, ''), '[^0-9.-]', '', 'g')::NUMERIC) > 0.000001 THEN
    RAISE EXCEPTION 'Payment lines must equal the order advance';
  END IF;

  INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
  VALUES ('orders', order_values, creator_id, created_stamp, created_stamp)
  RETURNING id INTO inserted_order_id;

  INSERT INTO order_details(order_id, details_json)
  VALUES (inserted_order_id, items_json);

  invoice_values_json := invoice_values::JSONB;
  invoice_number := 'INV-' || LPAD(inserted_order_id::TEXT, 6, '0');

  INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
  VALUES (
    'billing',
    jsonb_build_array(
      invoice_number,
      order_payload->>1,
      invoice_values_json->>0,
      invoice_values_json->>1,
      invoice_values_json->>2,
      invoice_values_json->>3,
      invoice_values_json->>4
    )::TEXT,
    creator_id,
    created_stamp,
    created_stamp
  );

  FOR payment_line IN SELECT value FROM jsonb_array_elements(payment_lines)
  LOOP
    payment_method := payment_line->>'method';
    payment_amount := (payment_line->>'amount')::NUMERIC;
    payment_reference := left(COALESCE(payment_line->>'reference', ''), 100);
    INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
    VALUES (
      'payments',
      jsonb_build_array(
        '',
        order_payload->>1,
        payment_method,
        'Rs ' || payment_amount::TEXT,
        received_by_name,
        created_stamp,
        order_payload->>0,
        invoice_number,
        payment_reference,
        inserted_order_id::TEXT
      )::TEXT,
      creator_id,
      created_stamp,
      created_stamp
    )
    RETURNING id INTO inserted_payment_id;

    UPDATE entities
    SET values_json = jsonb_set(values_json::JSONB, '{0}', to_jsonb('RCT-' || LPAD(inserted_payment_id::TEXT, 6, '0')))::TEXT
    WHERE id = inserted_payment_id;

    INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
    VALUES (
      creator_id,
      'receive_payment',
      'payments',
      inserted_payment_id::TEXT,
      jsonb_build_object(
        'orderId', inserted_order_id,
        'orderNo', order_payload->>0,
        'amount', payment_amount,
        'method', payment_method,
        'reference', payment_reference
      )::TEXT,
      request_ip,
      created_stamp
    );
  END LOOP;

  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (creator_id, 'create_order', 'orders', inserted_order_id::TEXT, audit_details, request_ip, created_stamp);

  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    creator_id,
    'create_invoice',
    'billing',
    invoice_number,
    jsonb_build_object('orderId', inserted_order_id, 'orderNo', order_values::JSONB->>0)::TEXT,
    request_ip,
    created_stamp
  );

  RETURN inserted_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_inventory_recipe(
  recipe_json JSONB,
  product_quantity NUMERIC,
  acting_user_id INTEGER,
  source_entity TEXT,
  source_record_id TEXT,
  request_ip TEXT,
  stamped_at TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  material_item RECORD;
  inventory_item entities%ROWTYPE;
  inventory_values JSONB;
  stock_text TEXT;
  inventory_unit TEXT;
  available_stock NUMERIC;
  inventory_value NUMERIC;
  reorder_level NUMERIC;
  roll_length NUMERIC;
  required_stock NUMERIC;
  consumed_value NUMERIC;
  remaining_value NUMERIC;
  remaining_stock NUMERIC;
BEGIN
  IF jsonb_typeof(recipe_json) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Product material recipe must be a list';
  END IF;
  IF product_quantity IS NULL OR product_quantity <= 0 THEN
    RAISE EXCEPTION 'Production quantity must be greater than zero';
  END IF;
  IF source_entity NOT IN ('orders', 'products') THEN
    RAISE EXCEPTION 'Invalid material stock source';
  END IF;

  FOR material_item IN
    SELECT (material->>'materialId')::INTEGER AS inventory_id,
      SUM((material->>'quantity')::NUMERIC) * product_quantity AS quantity,
      material->>'unit' AS unit
    FROM jsonb_array_elements(recipe_json) AS recipe(material)
    WHERE material->>'materialId' IS NOT NULL
    GROUP BY (material->>'materialId')::INTEGER, material->>'unit'
    ORDER BY (material->>'materialId')::INTEGER
  LOOP
    IF material_item.inventory_id <= 0 OR material_item.quantity <= 0 OR COALESCE(trim(material_item.unit), '') = '' THEN
      RAISE EXCEPTION 'Each tracked product material needs an inventory item, unit, and positive quantity';
    END IF;

    SELECT * INTO inventory_item
    FROM entities
    WHERE id = material_item.inventory_id
      AND entity = 'inventory'
      AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory material #% is no longer available', material_item.inventory_id;
    END IF;

    inventory_values := inventory_item.values_json::JSONB;
    IF jsonb_typeof(inventory_values) IS DISTINCT FROM 'array'
      OR jsonb_array_length(inventory_values) < 6 THEN
      RAISE EXCEPTION 'Inventory material % has invalid stock details', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
    END IF;

    inventory_unit := lower(trim(COALESCE(inventory_values->>1, '')));
    stock_text := regexp_replace(COALESCE(inventory_values->>2, ''), '[^0-9.-]', '', 'g');
    BEGIN
      available_stock := stock_text::NUMERIC;
      inventory_value := regexp_replace(COALESCE(inventory_values->>3, ''), '[^0-9.-]', '', 'g')::NUMERIC;
      reorder_level := regexp_replace(COALESCE(inventory_values->>4, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Inventory material % has invalid on-hand quantity, value, or reorder level', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
    END;

    IF available_stock < 0 OR inventory_value < 0 OR reorder_level < 0 THEN
      RAISE EXCEPTION 'Inventory material % has negative stock, value, or reorder level', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
    END IF;

    IF inventory_unit = 'roll' THEN
      IF jsonb_array_length(inventory_values) < 8 THEN
        RAISE EXCEPTION 'Set the length per roll for inventory material % before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
      END IF;
      IF lower(trim(COALESCE(inventory_values->>7, ''))) <> lower(trim(material_item.unit)) THEN
        RAISE EXCEPTION 'The length unit for inventory material % changed; update the product recipe before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
      END IF;
      BEGIN
        roll_length := (inventory_values->>6)::NUMERIC;
      EXCEPTION WHEN OTHERS THEN
        roll_length := NULL;
      END;
      IF roll_length IS NULL OR roll_length <= 0 THEN
        RAISE EXCEPTION 'Set a valid length per roll for inventory material % before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
      END IF;
      required_stock := material_item.quantity / roll_length;
      IF available_stock * roll_length < material_item.quantity THEN
        RAISE EXCEPTION 'Insufficient inventory for %: % % available, % % required',
          COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT),
          round(available_stock * roll_length, 6), material_item.unit,
          round(material_item.quantity, 6), material_item.unit;
      END IF;
    ELSE
      IF inventory_unit <> lower(trim(material_item.unit)) THEN
        RAISE EXCEPTION 'The unit for inventory material % changed; update the product recipe before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
      END IF;
      required_stock := material_item.quantity;
      IF available_stock < required_stock THEN
        RAISE EXCEPTION 'Insufficient inventory for %: % % available, % % required',
          COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT),
          round(available_stock, 6), inventory_unit,
          round(required_stock, 6), inventory_unit;
      END IF;
    END IF;

    remaining_stock := round(available_stock - required_stock, 6);
    consumed_value := CASE
      WHEN available_stock = 0 THEN 0
      ELSE inventory_value * required_stock / available_stock
    END;
    remaining_value := greatest(inventory_value - consumed_value, 0);
    inventory_values := jsonb_set(inventory_values, '{2}', to_jsonb(remaining_stock::TEXT));
    inventory_values := jsonb_set(inventory_values, '{3}', to_jsonb('Rs ' || round(remaining_value, 2)::TEXT));
    inventory_values := jsonb_set(
      inventory_values,
      '{5}',
      to_jsonb(CASE WHEN remaining_stock <= reorder_level THEN 'Low stock' ELSE 'OK' END)
    );
    UPDATE entities
    SET values_json = inventory_values::TEXT, updated_at = stamped_at
    WHERE id = inventory_item.id;

    INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
    VALUES (
      acting_user_id,
      'material_stock_deducted',
      'inventory',
      inventory_item.id::TEXT,
      jsonb_build_object(
        'sourceEntity', source_entity,
        'sourceRecordId', source_record_id,
        'quantity', material_item.quantity,
        'unit', material_item.unit,
        'stockUsed', round(required_stock, 6),
        'remaining', inventory_values->>2,
        'remainingValue', inventory_values->>3
      )::TEXT,
      request_ip,
      stamped_at
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_product_record(
  product_record_id INTEGER,
  updated_values TEXT,
  acting_user_id INTEGER,
  request_ip TEXT,
  stamped_at TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_product entities%ROWTYPE;
  saved_product entities%ROWTYPE;
  previous_values JSONB;
  next_values JSONB;
  recipe_json JSONB;
  stock_text TEXT;
  previous_stock NUMERIC := 0;
  next_stock NUMERIC;
  production_quantity NUMERIC;
  product_action TEXT;
BEGIN
  next_values := updated_values::JSONB;
  IF jsonb_typeof(next_values) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Product details must be a list';
  END IF;
  IF jsonb_array_length(next_values) = 7 THEN
    next_values := next_values || jsonb_build_array('No', '0', '[]');
  ELSIF jsonb_array_length(next_values) = 8 THEN
    next_values := next_values || jsonb_build_array('0', '[]');
  ELSIF jsonb_array_length(next_values) = 9 THEN
    next_values := next_values || jsonb_build_array('[]');
  END IF;
  IF jsonb_array_length(next_values) <> 10 THEN
    RAISE EXCEPTION 'Product details must include stock tracking, stock on hand, and material details';
  END IF;
  IF COALESCE(next_values->>7, '') NOT IN ('Yes', 'No') THEN
    RAISE EXCEPTION 'Track stock must be Yes or No';
  END IF;

  BEGIN
    stock_text := regexp_replace(COALESCE(next_values->>8, ''), '[^0-9.-]', '', 'g');
    next_stock := stock_text::NUMERIC;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Product stock must be a non-negative number';
  END;
  IF next_stock < 0 THEN
    RAISE EXCEPTION 'Product stock must be a non-negative number';
  END IF;
  IF next_values->>7 = 'No' AND next_stock <> 0 THEN
    RAISE EXCEPTION 'Product stock must be zero when Track stock is No';
  END IF;

  BEGIN
    recipe_json := COALESCE(NULLIF(next_values->>9, '')::JSONB, '[]'::JSONB);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Product material details are invalid';
  END;
  IF jsonb_typeof(recipe_json) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Product material details must be a list';
  END IF;
  next_values := jsonb_set(next_values, '{9}', to_jsonb(recipe_json::TEXT));

  IF product_record_id IS NULL THEN
    INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
    VALUES ('products', next_values::TEXT, acting_user_id, stamped_at, stamped_at)
    RETURNING * INTO saved_product;
    previous_stock := 0;
    product_action := 'create';
  ELSE
    SELECT * INTO current_product
    FROM entities
    WHERE id = product_record_id AND entity = 'products' AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product record not found';
    END IF;
    previous_values := current_product.values_json::JSONB;
    BEGIN
      previous_stock := regexp_replace(COALESCE(previous_values->>8, '0'), '[^0-9.-]', '', 'g')::NUMERIC;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Existing product stock is invalid; correct it before updating this product';
    END;
    IF previous_stock < 0 THEN
      RAISE EXCEPTION 'Existing product stock is invalid; correct it before updating this product';
    END IF;
    IF COALESCE(previous_values->>7, 'No') = 'Yes'
      AND next_values->>7 = 'No'
      AND previous_stock <> 0 THEN
      RAISE EXCEPTION 'Track stock cannot be disabled while finished stock remains; reduce stock to zero first';
    END IF;
    UPDATE entities
    SET values_json = next_values::TEXT, updated_at = stamped_at
    WHERE id = current_product.id
    RETURNING * INTO saved_product;
    product_action := 'update';
  END IF;

  production_quantity := next_stock - previous_stock;
  IF next_values->>7 = 'Yes'
    AND production_quantity > 0
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(recipe_json) AS material(item)
      WHERE item->>'materialId' IS NOT NULL
        AND item->>'materialId' <> ''
    ) THEN
    PERFORM public.consume_inventory_recipe(
      recipe_json,
      production_quantity,
      acting_user_id,
      'products',
      saved_product.id::TEXT,
      request_ip,
      stamped_at
    );
  END IF;

  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    acting_user_id,
    product_action,
    'products',
    saved_product.id::TEXT,
    jsonb_build_object(
      'name', next_values->>0,
      'trackStock', next_values->>7,
      'stockBefore', previous_stock,
      'stockAfter', next_stock,
      'productionQuantity', greatest(production_quantity, 0)
    )::TEXT,
    request_ip,
    stamped_at
  );
  RETURN to_jsonb(saved_product);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_order_record(
  order_record_id INTEGER,
  updated_values TEXT,
  acting_user_id INTEGER,
  audit_action TEXT,
  request_ip TEXT,
  stamped_at TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_order entities%ROWTYPE;
  current_details order_details%ROWTYPE;
  current_invoice entities%ROWTYPE;
  previous_values JSONB;
  next_values JSONB;
  invoice_values JSONB;
  invoice_number TEXT;
  invoice_status TEXT;
  invoice_found BOOLEAN;
  order_total NUMERIC;
  previous_order_total NUMERIC;
  previous_paid_amount NUMERIC;
  paid_amount NUMERIC;
  due_amount NUMERIC;
  payment_changed BOOLEAN;
  stock_item RECORD;
  material_item RECORD;
  product entities%ROWTYPE;
  inventory_item entities%ROWTYPE;
  product_values JSONB;
  inventory_values JSONB;
  stock_text TEXT;
  available_stock NUMERIC;
  inventory_value NUMERIC;
  required_stock NUMERIC;
  consumed_value NUMERIC;
  remaining_value NUMERIC;
  remaining_stock NUMERIC;
  reorder_level NUMERIC;
  roll_length NUMERIC;
  inventory_unit TEXT;
  materials_issued BOOLEAN;
  readying_order BOOLEAN;
  completing_order BOOLEAN;
  starting_production BOOLEAN;
  issuing_stock BOOLEAN;
  has_order_details BOOLEAN;
BEGIN
  SELECT * INTO current_order
  FROM entities
  WHERE id = order_record_id AND entity = 'orders' AND deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order record not found';
  END IF;

  SELECT * INTO current_details
  FROM order_details
  WHERE order_id = order_record_id
  FOR UPDATE;
  has_order_details := FOUND;

  previous_values := current_order.values_json::JSONB;
  next_values := updated_values::JSONB;
  invoice_number := 'INV-' || LPAD(order_record_id::TEXT, 6, '0');

  SELECT * INTO current_invoice
  FROM entities
  WHERE entity = 'billing'
    AND values_json::JSONB->>0 = invoice_number
    AND deleted_at IS NULL
  FOR UPDATE;
  invoice_found := FOUND;
  invoice_values := CASE WHEN invoice_found THEN current_invoice.values_json::JSONB ELSE NULL END;

  IF jsonb_array_length(next_values) = 7 THEN
    IF invoice_found THEN
      next_values := next_values || jsonb_build_array(
        invoice_values->>4,
        invoice_values->>5,
        'No'
      );
    ELSE
      next_values := next_values || jsonb_build_array('Rs 0', previous_values->>6, 'No');
    END IF;
  END IF;
  IF jsonb_array_length(next_values) = 9 THEN
    next_values := next_values || jsonb_build_array('No');
  END IF;
  IF jsonb_array_length(next_values) <> 10 THEN
    RAISE EXCEPTION 'Order must include total, paid, due, and Udharo selection';
  END IF;
  IF next_values->>9 IS NULL THEN
    next_values := jsonb_set(next_values, '{9}', '"No"'::JSONB);
  END IF;
  IF COALESCE(next_values->>9, 'No') NOT IN ('Yes', 'No') THEN
    RAISE EXCEPTION 'Udharo selection must be Yes or No';
  END IF;

  BEGIN
    order_total := regexp_replace(COALESCE(next_values->>6, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    paid_amount := regexp_replace(COALESCE(next_values->>7, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    due_amount := regexp_replace(COALESCE(next_values->>8, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    previous_order_total := CASE
      WHEN invoice_found THEN regexp_replace(COALESCE(invoice_values->>3, ''), '[^0-9.-]', '', 'g')::NUMERIC
      ELSE regexp_replace(COALESCE(previous_values->>6, ''), '[^0-9.-]', '', 'g')::NUMERIC
    END;
    previous_paid_amount := CASE
      WHEN jsonb_array_length(previous_values) >= 8 THEN regexp_replace(COALESCE(previous_values->>7, ''), '[^0-9.-]', '', 'g')::NUMERIC
      WHEN invoice_found THEN regexp_replace(COALESCE(invoice_values->>4, ''), '[^0-9.-]', '', 'g')::NUMERIC
      ELSE 0
    END;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Order payment amounts must be valid numbers';
  END;

  IF order_total < 0 OR paid_amount < 0 OR due_amount < 0 OR paid_amount > order_total THEN
    RAISE EXCEPTION 'Paid amount must be between zero and the order total';
  END IF;
  IF ABS(due_amount - (order_total - paid_amount)) > 0.000001 THEN
    RAISE EXCEPTION 'Due amount must equal the order total minus the paid amount';
  END IF;
  IF order_total <> previous_order_total THEN
    RAISE EXCEPTION 'Order total cannot be changed here';
  END IF;
  IF paid_amount <> previous_paid_amount THEN
    RAISE EXCEPTION 'Paid amount can only be changed by recording a linked payment';
  END IF;

  payment_changed := NOT invoice_found
    OR invoice_values->>4 IS DISTINCT FROM next_values->>7
    OR invoice_values->>5 IS DISTINCT FROM next_values->>8;
  IF current_details.stock_deducted_at IS NOT NULL AND (
    previous_values->>0 IS DISTINCT FROM next_values->>0
    OR previous_values->>1 IS DISTINCT FROM next_values->>1
    OR previous_values->>2 IS DISTINCT FROM next_values->>2
    OR previous_values->>3 IS DISTINCT FROM next_values->>3
    OR previous_values->>4 IS DISTINCT FROM next_values->>4
    OR (
      previous_values->>5 IS DISTINCT FROM next_values->>5
      AND NOT (
        previous_values->>5 = 'Ready'
        AND next_values->>5 IN ('Delivered', 'Picked up')
      )
    )
    OR order_total <> previous_order_total
  ) THEN
    RAISE EXCEPTION 'Stock has already been deducted; order details and status cannot be rolled back';
  END IF;

  IF current_details.materials_deducted_at IS NOT NULL AND (
    previous_values->>0 IS DISTINCT FROM next_values->>0
    OR previous_values->>1 IS DISTINCT FROM next_values->>1
    OR previous_values->>2 IS DISTINCT FROM next_values->>2
    OR previous_values->>3 IS DISTINCT FROM next_values->>3
    OR previous_values->>4 IS DISTINCT FROM next_values->>4
    OR (
      previous_values->>5 IS DISTINCT FROM next_values->>5
      AND next_values->>5 IN ('New', 'Design')
    )
  ) THEN
    RAISE EXCEPTION 'Materials have already been issued to production; order details cannot be rolled back';
  END IF;

  readying_order := previous_values->>5 IS DISTINCT FROM 'Ready'
    AND next_values->>5 = 'Ready';
  completing_order := previous_values->>5 NOT IN ('Delivered', 'Picked up')
    AND next_values->>5 IN ('Delivered', 'Picked up');
  starting_production := has_order_details
    AND current_details.materials_deducted_at IS NULL
    AND previous_values->>5 NOT IN ('Printing', 'Ready', 'Delivered', 'Picked up')
    AND next_values->>5 IN ('Printing', 'Ready', 'Delivered', 'Picked up');
  issuing_stock := has_order_details
    AND current_details.stock_deducted_at IS NULL
    AND (readying_order OR completing_order);

  IF starting_production THEN
    materials_issued := FALSE;
    FOR material_item IN
      SELECT (recipe.material->>'materialId')::INTEGER AS inventory_id,
        SUM((recipe.material->>'quantity')::NUMERIC * (order_line.item->>'qty')::NUMERIC) AS quantity,
        recipe.material->>'unit' AS unit
      FROM jsonb_array_elements(current_details.details_json::JSONB) AS order_line(item)
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(order_line.item->'materialRecipe') = 'array'
            THEN order_line.item->'materialRecipe'
          ELSE '[]'::JSONB
        END
      ) AS recipe(material)
      WHERE order_line.item->>'productId' IS NOT NULL
        AND NOT COALESCE((order_line.item->>'trackStock')::BOOLEAN, FALSE)
        AND recipe.material->>'materialId' IS NOT NULL
      GROUP BY (recipe.material->>'materialId')::INTEGER, recipe.material->>'unit'
      ORDER BY (recipe.material->>'materialId')::INTEGER
    LOOP
      SELECT * INTO inventory_item
      FROM entities
      WHERE id = material_item.inventory_id
        AND entity = 'inventory'
        AND deleted_at IS NULL
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Inventory material #% on this order is no longer available', material_item.inventory_id;
      END IF;

      inventory_values := inventory_item.values_json::JSONB;
      IF jsonb_typeof(inventory_values) IS DISTINCT FROM 'array'
        OR jsonb_array_length(inventory_values) < 6 THEN
        RAISE EXCEPTION 'Inventory material % has invalid stock details', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
      END IF;

      inventory_unit := lower(trim(COALESCE(inventory_values->>1, '')));
      stock_text := regexp_replace(COALESCE(inventory_values->>2, ''), '[^0-9.-]', '', 'g');
      BEGIN
        available_stock := stock_text::NUMERIC;
        inventory_value := regexp_replace(COALESCE(inventory_values->>3, ''), '[^0-9.-]', '', 'g')::NUMERIC;
        reorder_level := regexp_replace(COALESCE(inventory_values->>4, ''), '[^0-9.-]', '', 'g')::NUMERIC;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Inventory material % has invalid on-hand quantity, value, or reorder level', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
      END;

      IF available_stock < 0 OR inventory_value < 0 OR reorder_level < 0 THEN
        RAISE EXCEPTION 'Inventory material % has negative stock, value, or reorder level', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
      END IF;

      IF inventory_unit = 'roll' THEN
        IF jsonb_array_length(inventory_values) < 8 THEN
          RAISE EXCEPTION 'Set the length per roll for inventory material % before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
        END IF;
        IF lower(trim(COALESCE(inventory_values->>7, ''))) <> lower(trim(material_item.unit)) THEN
          RAISE EXCEPTION 'The length unit for inventory material % changed; update the product recipe before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
        END IF;
        BEGIN
          roll_length := (inventory_values->>6)::NUMERIC;
        EXCEPTION WHEN OTHERS THEN
          roll_length := NULL;
        END;
        IF roll_length IS NULL OR roll_length <= 0 THEN
          RAISE EXCEPTION 'Set a valid length per roll for inventory material % before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
        END IF;
        required_stock := material_item.quantity / roll_length;
        IF available_stock * roll_length < material_item.quantity THEN
          RAISE EXCEPTION 'Insufficient inventory for %: % % available, % % required',
            COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT),
            round(available_stock * roll_length, 6), material_item.unit,
            round(material_item.quantity, 6), material_item.unit;
        END IF;
      ELSE
        IF inventory_unit <> lower(trim(material_item.unit)) THEN
          RAISE EXCEPTION 'The unit for inventory material % changed; update the product recipe before production', COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT);
        END IF;
        required_stock := material_item.quantity;
        IF available_stock < required_stock THEN
          RAISE EXCEPTION 'Insufficient inventory for %: % % available, % % required',
            COALESCE(inventory_values->>0, 'item #' || material_item.inventory_id::TEXT),
            round(available_stock, 6), inventory_unit,
            round(required_stock, 6), inventory_unit;
        END IF;
      END IF;

      remaining_stock := round(available_stock - required_stock, 6);
      consumed_value := CASE
        WHEN available_stock = 0 THEN 0
        ELSE inventory_value * required_stock / available_stock
      END;
      remaining_value := greatest(inventory_value - consumed_value, 0);
      inventory_values := jsonb_set(
        inventory_values,
        '{2}',
        to_jsonb(remaining_stock::TEXT)
      );
      inventory_values := jsonb_set(
        inventory_values,
        '{3}',
        to_jsonb('Rs ' || round(remaining_value, 2)::TEXT)
      );
      inventory_values := jsonb_set(
        inventory_values,
        '{5}',
        to_jsonb(CASE WHEN remaining_stock <= reorder_level THEN 'Low stock' ELSE 'OK' END)
      );
      UPDATE entities
      SET values_json = inventory_values::TEXT, updated_at = stamped_at
      WHERE id = inventory_item.id;

      INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
      VALUES (
        acting_user_id,
        'material_stock_deducted',
        'inventory',
        inventory_item.id::TEXT,
        jsonb_build_object(
          'orderId', order_record_id,
          'quantity', material_item.quantity,
          'unit', material_item.unit,
          'stockUsed', round(required_stock, 6),
          'remaining', inventory_values->>2,
          'remainingValue', inventory_values->>3
        )::TEXT,
        request_ip,
        stamped_at
      );
      materials_issued := TRUE;
    END LOOP;

    IF materials_issued THEN
      UPDATE order_details
      SET materials_deducted_at = stamped_at
      WHERE order_id = order_record_id;
    END IF;
  END IF;

  IF issuing_stock THEN
    FOR stock_item IN
      SELECT (item->>'productId')::INTEGER AS product_id,
        SUM((item->>'qty')::NUMERIC) AS quantity
      FROM jsonb_array_elements(current_details.details_json::JSONB) AS expanded(item)
      WHERE item->>'productId' IS NOT NULL
        AND COALESCE((item->>'trackStock')::BOOLEAN, FALSE)
      GROUP BY (item->>'productId')::INTEGER
      ORDER BY (item->>'productId')::INTEGER
    LOOP
      SELECT * INTO product
      FROM entities
      WHERE id = stock_item.product_id AND entity = 'products' AND deleted_at IS NULL
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Product #% on this order is no longer available in the catalog', stock_item.product_id;
      END IF;

      product_values := product.values_json::JSONB;
      IF COALESCE(product_values->>7, '') <> 'Yes' THEN
        CONTINUE;
      END IF;

      stock_text := regexp_replace(COALESCE(product_values->>8, ''), '[^0-9.-]', '', 'g');
      BEGIN
        available_stock := stock_text::NUMERIC;
      EXCEPTION WHEN OTHERS THEN
        available_stock := NULL;
      END;
      IF available_stock IS NULL OR available_stock < stock_item.quantity THEN
        RAISE EXCEPTION 'Insufficient stock for %: % available, % required',
          COALESCE(product_values->>0, 'product #' || stock_item.product_id::TEXT),
          COALESCE(available_stock, 0), stock_item.quantity;
      END IF;

      product_values := jsonb_set(
        product_values,
        '{8}',
        to_jsonb(round(available_stock - stock_item.quantity, 6)::TEXT)
      );
      UPDATE entities
      SET values_json = product_values::TEXT, updated_at = stamped_at
      WHERE id = product.id;

      INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
      VALUES (
        acting_user_id,
        'stock_deducted',
        'products',
        product.id::TEXT,
        jsonb_build_object(
          'orderId', order_record_id,
          'quantity', stock_item.quantity,
          'remaining', product_values->>8
        )::TEXT,
        request_ip,
        stamped_at
      );
    END LOOP;

    UPDATE order_details SET stock_deducted_at = stamped_at WHERE order_id = order_record_id;
  END IF;

  IF completing_order AND has_order_details AND current_details.completed_at IS NULL THEN
    UPDATE order_details SET completed_at = stamped_at WHERE order_id = order_record_id;
  END IF;

  IF invoice_found THEN
    invoice_status := COALESCE(invoice_values->>6, 'Issued');
    IF payment_changed AND invoice_status <> 'Void' THEN
      invoice_status := CASE WHEN order_total > 0 AND due_amount = 0 THEN 'Paid' ELSE 'Issued' END;
    END IF;
    invoice_values := jsonb_set(invoice_values, '{1}', to_jsonb(next_values->>1));
    invoice_values := jsonb_set(invoice_values, '{3}', to_jsonb(next_values->>6));
    invoice_values := jsonb_set(invoice_values, '{4}', to_jsonb(next_values->>7));
    invoice_values := jsonb_set(invoice_values, '{5}', to_jsonb(next_values->>8));
    invoice_values := jsonb_set(invoice_values, '{6}', to_jsonb(invoice_status));
    UPDATE entities
    SET values_json = invoice_values::TEXT, updated_at = stamped_at
    WHERE id = current_invoice.id;
  ELSE
    invoice_status := CASE WHEN order_total > 0 AND due_amount = 0 THEN 'Paid' ELSE 'Issued' END;
    invoice_values := jsonb_build_array(
      invoice_number,
      next_values->>1,
      substr(stamped_at, 1, 10),
      next_values->>6,
      next_values->>7,
      next_values->>8,
      invoice_status
    );
    INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
    VALUES ('billing', invoice_values::TEXT, acting_user_id, stamped_at, stamped_at);
  END IF;

  UPDATE entities
  SET values_json = next_values::TEXT, updated_at = stamped_at
  WHERE id = order_record_id;

  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    acting_user_id,
    audit_action,
    'orders',
    order_record_id::TEXT,
    jsonb_build_object(
      'from', previous_values->>5,
      'to', next_values->>5,
      'values', next_values
    )::TEXT,
    request_ip,
    stamped_at
  );

  RETURN next_values;
END;
$$;

DROP FUNCTION IF EXISTS public.record_order_payments(INTEGER, TEXT, INTEGER, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.record_order_payments(
  order_record_id INTEGER,
  payment_lines_json TEXT,
  acting_user_id INTEGER,
  received_by_name TEXT,
  request_ip TEXT,
  stamped_at TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_order entities%ROWTYPE;
  current_invoice entities%ROWTYPE;
  previous_values JSONB;
  next_values JSONB;
  invoice_values JSONB;
  payment_lines JSONB;
  payment_line JSONB;
  payment_method TEXT;
  payment_reference TEXT;
  payment_amount NUMERIC;
  payment_total NUMERIC := 0;
  order_total NUMERIC;
  paid_amount NUMERIC;
  due_amount NUMERIC;
  invoice_number TEXT;
  invoice_status TEXT;
  invoice_found BOOLEAN;
  inserted_payment_id INTEGER;
BEGIN
  SELECT * INTO current_order
  FROM entities
  WHERE id = order_record_id AND entity = 'orders' AND deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order record not found';
  END IF;

  previous_values := current_order.values_json::JSONB;
  next_values := previous_values;
  invoice_number := 'INV-' || LPAD(order_record_id::TEXT, 6, '0');

  SELECT * INTO current_invoice
  FROM entities
  WHERE entity = 'billing'
    AND values_json::JSONB->>0 = invoice_number
    AND deleted_at IS NULL
  FOR UPDATE;
  invoice_found := FOUND;
  invoice_values := CASE WHEN invoice_found THEN current_invoice.values_json::JSONB ELSE NULL END;

  IF jsonb_array_length(next_values) = 7 THEN
    IF invoice_found THEN
      next_values := next_values || jsonb_build_array(
        invoice_values->>4,
        invoice_values->>5,
        'No'
      );
    ELSE
      next_values := next_values || jsonb_build_array('Rs 0', previous_values->>6, 'No');
    END IF;
  END IF;
  IF jsonb_array_length(next_values) = 9 THEN
    next_values := next_values || jsonb_build_array('No');
  END IF;
  IF jsonb_array_length(next_values) <> 10 THEN
    RAISE EXCEPTION 'Order must include total, paid, due, and Udharo selection';
  END IF;

  BEGIN
    order_total := regexp_replace(COALESCE(next_values->>6, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    paid_amount := regexp_replace(COALESCE(next_values->>7, ''), '[^0-9.-]', '', 'g')::NUMERIC;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Order payment amounts must be valid numbers';
  END;
  IF order_total < 0 OR paid_amount < 0 OR paid_amount > order_total THEN
    RAISE EXCEPTION 'Order paid amount must be between zero and the order total';
  END IF;

  payment_lines := payment_lines_json::JSONB;
  IF jsonb_typeof(payment_lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Payment lines must be an array';
  END IF;
  IF jsonb_array_length(payment_lines) = 0 THEN
    RAISE EXCEPTION 'At least one payment line is required';
  END IF;
  FOR payment_line IN SELECT value FROM jsonb_array_elements(payment_lines)
  LOOP
    payment_method := payment_line->>'method';
    IF COALESCE(payment_method, '') NOT IN ('Cash', 'Bank Transfer', 'eSewa', 'Khalti', 'Card', 'Cheque') THEN
      RAISE EXCEPTION 'Invalid payment method';
    END IF;
    BEGIN
      payment_amount := (payment_line->>'amount')::NUMERIC;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Payment amount must be a valid number';
    END;
    IF payment_amount IS NULL OR payment_amount <= 0 OR round(payment_amount, 2) <> payment_amount THEN
      RAISE EXCEPTION 'Payment amounts must be positive and have no more than two decimal places';
    END IF;
    payment_total := payment_total + payment_amount;
  END LOOP;

  due_amount := order_total - paid_amount;
  IF payment_total > due_amount THEN
    RAISE EXCEPTION 'Payment exceeds the order balance';
  END IF;
  due_amount := due_amount - payment_total;
  paid_amount := paid_amount + payment_total;
  next_values := jsonb_set(next_values, '{7}', to_jsonb('Rs ' || paid_amount::TEXT));
  next_values := jsonb_set(next_values, '{8}', to_jsonb('Rs ' || due_amount::TEXT));

  IF invoice_found AND invoice_values->>6 = 'Void' THEN
    RAISE EXCEPTION 'Cannot receive payment for a void invoice';
  END IF;
  invoice_status := CASE WHEN due_amount = 0 THEN 'Paid' ELSE 'Issued' END;
  IF invoice_found THEN
    invoice_values := jsonb_set(invoice_values, '{1}', to_jsonb(next_values->>1));
    invoice_values := jsonb_set(invoice_values, '{3}', to_jsonb(next_values->>6));
    invoice_values := jsonb_set(invoice_values, '{4}', to_jsonb(next_values->>7));
    invoice_values := jsonb_set(invoice_values, '{5}', to_jsonb(next_values->>8));
    invoice_values := jsonb_set(invoice_values, '{6}', to_jsonb(invoice_status));
    UPDATE entities
    SET values_json = invoice_values::TEXT, updated_at = stamped_at
    WHERE id = current_invoice.id;
  ELSE
    invoice_values := jsonb_build_array(
      invoice_number,
      next_values->>1,
      substr(stamped_at, 1, 10),
      next_values->>6,
      next_values->>7,
      next_values->>8,
      invoice_status
    );
    INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
    VALUES ('billing', invoice_values::TEXT, acting_user_id, stamped_at, stamped_at);
  END IF;

  UPDATE entities
  SET values_json = next_values::TEXT, updated_at = stamped_at
  WHERE id = current_order.id;

  FOR payment_line IN SELECT value FROM jsonb_array_elements(payment_lines)
  LOOP
    payment_method := payment_line->>'method';
    payment_amount := (payment_line->>'amount')::NUMERIC;
    payment_reference := left(COALESCE(payment_line->>'reference', ''), 100);
    INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
    VALUES (
      'payments',
      jsonb_build_array(
        '',
        next_values->>1,
        payment_method,
        'Rs ' || payment_amount::TEXT,
        received_by_name,
        stamped_at,
        next_values->>0,
        invoice_number,
        payment_reference,
        current_order.id::TEXT
      )::TEXT,
      acting_user_id,
      stamped_at,
      stamped_at
    )
    RETURNING id INTO inserted_payment_id;

    UPDATE entities
    SET values_json = jsonb_set(values_json::JSONB, '{0}', to_jsonb('RCT-' || LPAD(inserted_payment_id::TEXT, 6, '0')))::TEXT
    WHERE id = inserted_payment_id;

    INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
    VALUES (
      acting_user_id,
      'receive_payment',
      'payments',
      inserted_payment_id::TEXT,
      jsonb_build_object(
        'orderId', current_order.id,
        'orderNo', next_values->>0,
        'amount', payment_amount,
        'method', payment_method,
        'reference', payment_reference
      )::TEXT,
      request_ip,
      stamped_at
    );
  END LOOP;

  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    acting_user_id,
    'receive_payment',
    'orders',
    current_order.id::TEXT,
    jsonb_build_object(
      'paidBefore', previous_values->>7,
      'paidAfter', next_values->>7,
      'dueAfter', next_values->>8,
      'payments', payment_lines
    )::TEXT,
    request_ip,
    stamped_at
  );

  RETURN next_values;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_purchase_record(
  purchase_values TEXT,
  acting_user_id INTEGER,
  request_ip TEXT,
  stamped_at TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  next_values JSONB;
  purchase_lines JSONB;
  purchase_line JSONB;
  purchase_line_entry RECORD;
  vendor_record entities%ROWTYPE;
  inventory_record entities%ROWTYPE;
  saved_purchase entities%ROWTYPE;
  vendor_values JSONB;
  inventory_values JSONB;
  vendor_name TEXT;
  vendor_phone TEXT;
  vendor_due NUMERIC;
  vendor_paid NUMERIC;
  bill_amount NUMERIC;
  bill_paid NUMERIC;
  discount NUMERIC;
  subtotal NUMERIC := 0;
  line_quantity NUMERIC;
  line_unit_price NUMERIC;
  purchase_quantity NUMERIC;
  purchase_unit_price NUMERIC;
  purchase_unit TEXT;
  quantity_per_purchase_unit NUMERIC;
  stock_quantity NUMERIC;
  line_gross NUMERIC;
  line_discount NUMERIC;
  line_value NUMERIC;
  allocated_discount NUMERIC := 0;
  item_reorder_level NUMERIC;
  item_length NUMERIC;
  stock_on_hand NUMERIC;
  stock_value NUMERIC;
  reorder_level NUMERIC;
  new_stock NUMERIC;
  new_value NUMERIC;
  inventory_name TEXT;
  item_length_unit TEXT;
  expected_status TEXT;
  is_new_inventory_item BOOLEAN;
  line_position INTEGER := 0;
  line_number INTEGER := 0;
  line_count INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(794552114::BIGINT);

  next_values := purchase_values::JSONB;
  IF jsonb_typeof(next_values) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Purchase bill details must be a list';
  END IF;
  IF jsonb_array_length(next_values) <> 9 THEN
    RAISE EXCEPTION 'Purchase bill details are incomplete';
  END IF;
  vendor_name := trim(COALESCE(next_values->>1, ''));
  vendor_phone := trim(COALESCE(next_values->>7, ''));
  IF trim(COALESCE(next_values->>0, '')) = '' OR vendor_name = '' THEN
    RAISE EXCEPTION 'Bill number and vendor are required';
  END IF;
  IF trim(COALESCE(next_values->>2, '')) = '' THEN
    RAISE EXCEPTION 'Bill date is required';
  END IF;
  BEGIN
    PERFORM (next_values->>2)::DATE;
    bill_amount := regexp_replace(COALESCE(next_values->>3, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    bill_paid := regexp_replace(COALESCE(next_values->>4, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    discount := regexp_replace(COALESCE(next_values->>8, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    purchase_lines := COALESCE(NULLIF(next_values->>6, '')::JSONB, '[]'::JSONB);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Bill date, amount, paid amount, discount, or item details are invalid';
  END;
  IF jsonb_typeof(purchase_lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Purchase item details must be a list';
  END IF;
  IF jsonb_array_length(purchase_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one Inventory item to the purchase bill';
  END IF;
  IF bill_amount < 0 OR bill_paid < 0 OR discount < 0 THEN
    RAISE EXCEPTION 'Bill amounts cannot be negative';
  END IF;
  BEGIN
    SELECT COALESCE(SUM(
      CASE
        WHEN value ? 'purchaseQuantity' AND value ? 'purchaseUnitPrice'
          THEN (value->>'purchaseQuantity')::NUMERIC * (value->>'purchaseUnitPrice')::NUMERIC
        ELSE (value->>'quantity')::NUMERIC * (value->>'unitPrice')::NUMERIC
      END
    ), 0)
    INTO subtotal
    FROM jsonb_array_elements(purchase_lines);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Purchase item quantity and unit price must be valid numbers';
  END;
  IF discount > subtotal OR round(subtotal - discount, 2) <> round(bill_amount, 2) THEN
    RAISE EXCEPTION 'Bill total must equal item subtotal minus discount';
  END IF;
  IF bill_paid > bill_amount THEN
    RAISE EXCEPTION 'Paid amount cannot exceed the purchase bill total';
  END IF;
  line_count := jsonb_array_length(purchase_lines);

  FOR purchase_line_entry IN
    SELECT value, ordinality
    FROM jsonb_array_elements(purchase_lines) WITH ORDINALITY AS purchase_items(value, ordinality)
    ORDER BY
      CASE
        WHEN value ? 'purchaseQuantity' AND value ? 'purchaseUnitPrice'
          THEN (value->>'purchaseQuantity')::NUMERIC * (value->>'purchaseUnitPrice')::NUMERIC
        ELSE (value->>'quantity')::NUMERIC * (value->>'unitPrice')::NUMERIC
      END,
      ordinality
  LOOP
    purchase_line := purchase_line_entry.value;
    line_position := purchase_line_entry.ordinality;
    line_number := line_number + 1;
    is_new_inventory_item := COALESCE(purchase_line->>'newInventoryItem', 'false') = 'true';
    IF COALESCE(purchase_line->>'custom', 'false') = 'true'
      OR trim(COALESCE(purchase_line->>'product', '')) = ''
      OR trim(COALESCE(purchase_line->>'unit', '')) = ''
      OR trim(COALESCE(purchase_line->>'purchaseUnit', purchase_line->>'unit', '')) = ''
      OR (is_new_inventory_item AND COALESCE(purchase_line->>'productId', '') <> '')
      OR (NOT is_new_inventory_item AND COALESCE(purchase_line->>'productId', '') !~ '^[0-9]+$') THEN
      RAISE EXCEPTION 'Each bill item must link to an existing or new Inventory item';
    END IF;
    BEGIN
      line_quantity := (purchase_line->>'quantity')::NUMERIC;
      line_unit_price := (purchase_line->>'unitPrice')::NUMERIC;
      purchase_quantity := COALESCE(NULLIF(purchase_line->>'purchaseQuantity', '')::NUMERIC, line_quantity);
      purchase_unit_price := COALESCE(NULLIF(purchase_line->>'purchaseUnitPrice', '')::NUMERIC, line_unit_price);
      quantity_per_purchase_unit := COALESCE(NULLIF(purchase_line->>'quantityPerPurchaseUnit', '')::NUMERIC, 1);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Purchase item quantity, package size, and unit price must be valid numbers';
    END;
    purchase_unit := trim(COALESCE(purchase_line->>'purchaseUnit', purchase_line->>'unit', ''));
    IF purchase_unit = ''
      OR length(purchase_unit) > 24
      OR purchase_unit !~ '^[[:alnum:]][[:alnum:] ._/-]{0,23}$' THEN
      RAISE EXCEPTION 'Enter a valid supplier purchase unit for %', trim(purchase_line->>'product');
    END IF;
    IF (purchase_line ? 'purchaseQuantity') <> (purchase_line ? 'purchaseUnitPrice')
      OR (
        purchase_line ? 'purchaseQuantity'
        AND (
          NULLIF(purchase_line->>'purchaseQuantity', '') IS NULL
          OR NULLIF(purchase_line->>'purchaseUnitPrice', '') IS NULL
        )
      ) THEN
      RAISE EXCEPTION 'Purchase package quantity and cost must be supplied together';
    END IF;
    IF purchase_quantity <= 0 OR purchase_unit_price < 0 OR quantity_per_purchase_unit <= 0 THEN
      RAISE EXCEPTION 'Purchase quantity and package size must be positive and unit price cannot be negative';
    END IF;
    IF lower(purchase_unit) = lower(trim(purchase_line->>'unit')) AND quantity_per_purchase_unit <> 1 THEN
      RAISE EXCEPTION 'Package size must be 1 when the purchase unit is the same as the Inventory unit';
    END IF;
    stock_quantity := round(purchase_quantity * quantity_per_purchase_unit, 6);
    IF round(line_quantity, 6) <> stock_quantity THEN
      RAISE EXCEPTION 'Inventory quantity does not match package quantity and size for %', trim(purchase_line->>'product');
    END IF;
    line_quantity := stock_quantity;
    line_unit_price := purchase_unit_price / quantity_per_purchase_unit;
    line_gross := purchase_quantity * purchase_unit_price;
    IF line_number = line_count THEN
      line_discount := discount - allocated_discount;
    ELSIF subtotal > 0 THEN
      line_discount := LEAST(discount - allocated_discount, line_gross, round(discount * line_gross / subtotal, 2));
    ELSE
      line_discount := 0;
    END IF;
    allocated_discount := allocated_discount + line_discount;
    line_value := line_gross - line_discount;
    IF line_value < 0 THEN
      RAISE EXCEPTION 'Discount allocation cannot make an item value negative';
    END IF;

    inventory_name := trim(purchase_line->>'product');
    IF is_new_inventory_item THEN
      IF length(trim(purchase_line->>'unit')) > 24
        OR trim(purchase_line->>'unit') !~ '^[[:alnum:]][[:alnum:] ._/-]{0,23}$' THEN
        RAISE EXCEPTION 'Enter a valid Inventory unit for item %', inventory_name;
      END IF;
      BEGIN
        item_reorder_level := (purchase_line->>'reorderLevel')::NUMERIC;
        item_length := CASE WHEN lower(trim(purchase_line->>'unit')) = 'roll'
          THEN (purchase_line->>'lengthPerRoll')::NUMERIC
          ELSE 0 END;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Reorder level and roll length must be valid numbers for %', inventory_name;
      END;
      item_length_unit := COALESCE(purchase_line->>'lengthUnit', '');
      IF item_reorder_level < 0 THEN
        RAISE EXCEPTION 'Reorder level for % cannot be negative', inventory_name;
      END IF;
      IF lower(trim(purchase_line->>'unit')) = 'roll' THEN
        IF item_length <= 0 OR item_length_unit NOT IN ('ft','in','yd','m','cm','mm') THEN
          RAISE EXCEPTION 'New roll item % needs a positive length and valid length unit', inventory_name;
        END IF;
      ELSIF COALESCE(purchase_line->>'lengthPerRoll', '') <> ''
        OR item_length_unit <> '' THEN
        RAISE EXCEPTION 'Roll measurements are only valid for roll items';
      END IF;
      IF EXISTS (
        SELECT 1
        FROM entities
        WHERE entity = 'inventory'
          AND deleted_at IS NULL
          AND lower(trim(COALESCE(values_json::JSONB->>0, ''))) = lower(inventory_name)
      ) THEN
        RAISE EXCEPTION 'Inventory item % already exists. Select it from the list instead', inventory_name;
      END IF;
      inventory_values := jsonb_build_array(
        inventory_name,
        lower(trim(purchase_line->>'unit')),
        '0',
        'Rs 0',
        item_reorder_level::TEXT,
        'Low stock',
        CASE WHEN item_length > 0 THEN item_length::TEXT ELSE '' END,
        item_length_unit
      );
      INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
      VALUES ('inventory', inventory_values::TEXT, acting_user_id, stamped_at, stamped_at)
      RETURNING * INTO inventory_record;
      stock_on_hand := 0;
      stock_value := 0;
      reorder_level := item_reorder_level;
    ELSE
      SELECT * INTO inventory_record
      FROM entities
      WHERE id = (purchase_line->>'productId')::INTEGER
        AND entity = 'inventory'
        AND deleted_at IS NULL
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Inventory item % was not found', inventory_name;
      END IF;
      inventory_values := inventory_record.values_json::JSONB;
      IF jsonb_typeof(inventory_values) IS DISTINCT FROM 'array'
        OR jsonb_array_length(inventory_values) < 6 THEN
        RAISE EXCEPTION 'Inventory item % has incomplete stock details', inventory_name;
      END IF;
      inventory_name := trim(COALESCE(inventory_values->>0, ''));
      IF lower(inventory_name) <> lower(trim(purchase_line->>'product'))
        OR lower(trim(COALESCE(inventory_values->>1, ''))) <> lower(trim(purchase_line->>'unit')) THEN
        RAISE EXCEPTION 'Inventory item details changed. Select the item again and retry the bill';
      END IF;
      BEGIN
        stock_on_hand := regexp_replace(COALESCE(inventory_values->>2, ''), '[^0-9.-]', '', 'g')::NUMERIC;
        stock_value := regexp_replace(COALESCE(inventory_values->>3, ''), '[^0-9.-]', '', 'g')::NUMERIC;
        reorder_level := regexp_replace(COALESCE(inventory_values->>4, ''), '[^0-9.-]', '', 'g')::NUMERIC;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Inventory item % has invalid quantity, value, or reorder level', inventory_name;
      END;
    END IF;
    IF stock_on_hand < 0 OR stock_value < 0 OR reorder_level < 0 THEN
      RAISE EXCEPTION 'Inventory item % has negative stock details', inventory_name;
    END IF;
    new_stock := round(stock_on_hand + stock_quantity, 6);
    new_value := round(stock_value + line_value, 2);
    inventory_values := jsonb_set(inventory_values, '{2}', to_jsonb(new_stock::TEXT));
    inventory_values := jsonb_set(inventory_values, '{3}', to_jsonb('Rs ' || round(new_value, 2)::TEXT));
    inventory_values := jsonb_set(
      inventory_values,
      '{5}',
      to_jsonb(CASE WHEN new_stock <= reorder_level THEN 'Low stock' ELSE 'OK' END)
    );
    UPDATE entities
    SET values_json = inventory_values::TEXT, updated_at = stamped_at
    WHERE id = inventory_record.id;
    INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
    VALUES (
      acting_user_id,
      'purchase_stock_received',
      'inventory',
      inventory_record.id::TEXT,
      jsonb_build_object(
        'bill', next_values->>0,
        'vendor', vendor_name,
        'newItem', is_new_inventory_item,
        'quantity', stock_quantity,
        'unit', purchase_line->>'unit',
        'purchaseQuantity', purchase_quantity,
        'purchaseUnit', purchase_unit,
        'purchaseUnitPrice', purchase_unit_price,
        'quantityPerPurchaseUnit', quantity_per_purchase_unit,
        'billLineValue', line_value,
        'discount', line_discount,
        'stockBefore', stock_on_hand,
        'stockAfter', new_stock,
        'valueBefore', stock_value,
        'valueAfter', new_value
      )::TEXT,
      request_ip,
      stamped_at
    );
    purchase_lines := jsonb_set(
      purchase_lines,
      ARRAY[(line_position - 1)::TEXT],
      purchase_line || jsonb_build_object(
        'productId', inventory_record.id,
        'quantity', line_quantity,
        'unitPrice', line_unit_price,
        'purchaseUnit', purchase_unit,
        'purchaseQuantity', purchase_quantity,
        'purchaseUnitPrice', purchase_unit_price,
        'quantityPerPurchaseUnit', quantity_per_purchase_unit
      ),
      false
    );
  END LOOP;

  expected_status := CASE
    WHEN bill_amount = 0 THEN 'Pending'
    WHEN bill_paid >= bill_amount THEN 'Paid'
    WHEN bill_paid > 0 THEN 'Partial'
    ELSE 'Pending'
  END;
  next_values := jsonb_set(next_values, '{5}', to_jsonb(expected_status));
  next_values := jsonb_set(next_values, '{6}', to_jsonb(purchase_lines::TEXT));
  next_values := next_values || jsonb_build_array('Auto-posted');

  SELECT * INTO vendor_record
  FROM entities
  WHERE entity = 'vendors'
    AND deleted_at IS NULL
    AND lower(trim(COALESCE(values_json::JSONB->>0, ''))) = lower(vendor_name)
  ORDER BY id
  LIMIT 1
  FOR UPDATE;

  IF EXISTS (
    SELECT 1
    FROM entities
    WHERE entity = 'purchases'
      AND deleted_at IS NULL
      AND lower(trim(COALESCE(values_json::JSONB->>0, ''))) = lower(trim(next_values->>0))
      AND lower(trim(COALESCE(values_json::JSONB->>1, ''))) = lower(vendor_name)
  ) THEN
    RAISE EXCEPTION 'Duplicate purchase bill number for this vendor';
  END IF;

  IF vendor_record.id IS NOT NULL THEN
    vendor_values := vendor_record.values_json::JSONB;
    WHILE jsonb_array_length(vendor_values) < 5 LOOP
      vendor_values := vendor_values || jsonb_build_array('');
    END LOOP;
    BEGIN
      vendor_due := COALESCE(NULLIF(regexp_replace(COALESCE(vendor_values->>2, '0'), '[^0-9.-]', '', 'g'), '')::NUMERIC, 0);
      vendor_paid := COALESCE(NULLIF(regexp_replace(COALESCE(vendor_values->>3, '0'), '[^0-9.-]', '', 'g'), '')::NUMERIC, 0);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Vendor balance details are invalid; correct the vendor record before saving this bill';
    END;
    vendor_values := jsonb_set(vendor_values, '{1}', to_jsonb(CASE WHEN vendor_phone = '' THEN COALESCE(vendor_values->>1, '') ELSE vendor_phone END));
    vendor_values := jsonb_set(vendor_values, '{2}', to_jsonb('Rs ' || round(vendor_due + bill_amount - bill_paid, 2)::TEXT));
    vendor_values := jsonb_set(vendor_values, '{3}', to_jsonb('Rs ' || round(vendor_paid + bill_paid, 2)::TEXT));
    vendor_values := jsonb_set(vendor_values, '{4}', to_jsonb(next_values->>2));
    UPDATE entities
    SET values_json = vendor_values::TEXT, updated_at = stamped_at
    WHERE id = vendor_record.id;
    INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
    VALUES (
      acting_user_id,
      'purchase_vendor_balance_updated',
      'vendors',
      vendor_record.id::TEXT,
      jsonb_build_object('bill', next_values->>0, 'billAmount', bill_amount, 'paid', bill_paid, 'newBalance', vendor_values->>2)::TEXT,
      request_ip,
      stamped_at
    );
  ELSE
    vendor_values := jsonb_build_array(
      vendor_name,
      vendor_phone,
      'Rs ' || round(bill_amount - bill_paid, 2)::TEXT,
      'Rs ' || round(bill_paid, 2)::TEXT,
      next_values->>2
    );
    INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
    VALUES ('vendors', vendor_values::TEXT, acting_user_id, stamped_at, stamped_at)
    RETURNING * INTO vendor_record;
    INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
    VALUES (
      acting_user_id,
      'create_from_purchase',
      'vendors',
      vendor_record.id::TEXT,
      jsonb_build_object('bill', next_values->>0, 'billAmount', bill_amount, 'paid', bill_paid, 'balance', vendor_values->>2)::TEXT,
      request_ip,
      stamped_at
    );
  END IF;

  INSERT INTO entities(entity, values_json, created_by, created_at, updated_at)
  VALUES ('purchases', next_values::TEXT, acting_user_id, stamped_at, stamped_at)
  RETURNING * INTO saved_purchase;
  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    acting_user_id,
    'create',
    'purchases',
    saved_purchase.id::TEXT,
    jsonb_build_object(
      'bill', next_values->>0,
      'vendor', vendor_name,
      'amount', bill_amount,
      'paid', bill_paid,
      'discount', discount,
      'items', purchase_lines
    )::TEXT,
    request_ip,
    stamped_at
  );
  RETURN to_jsonb(saved_purchase);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_purchase_record(
  purchase_record_id INTEGER,
  purchase_values TEXT,
  acting_user_id INTEGER,
  request_ip TEXT,
  stamped_at TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  original_purchase entities%ROWTYPE;
  original_vendor entities%ROWTYPE;
  inventory_record entities%ROWTYPE;
  receipt_audit audit%ROWTYPE;
  saved_purchase entities%ROWTYPE;
  replacement_purchase JSONB;
  original_values JSONB;
  original_lines JSONB;
  replacement_values JSONB;
  inventory_values JSONB;
  vendor_values JSONB;
  old_vendor_name TEXT;
  new_vendor_name TEXT;
  latest_bill TEXT;
  old_amount NUMERIC;
  old_paid NUMERIC;
  vendor_due NUMERIC;
  vendor_paid NUMERIC;
  original_quantity NUMERIC;
  original_value NUMERIC;
  current_stock NUMERIC;
  current_value NUMERIC;
  reorder_level NUMERIC;
  receipt_stock NUMERIC;
  receipt_value NUMERIC;
  line_inventory_id INTEGER;
  receipt_audit_id INTEGER;
  replacement_id INTEGER;
  item_name TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(794552114::BIGINT);

  SELECT * INTO original_purchase
  FROM entities
  WHERE id = purchase_record_id
    AND entity = 'purchases'
    AND deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase bill not found';
  END IF;

  original_values := original_purchase.values_json::JSONB;
  IF jsonb_typeof(original_values) IS DISTINCT FROM 'array'
    OR jsonb_array_length(original_values) <> 10
    OR original_values->>9 IS DISTINCT FROM 'Auto-posted' THEN
    RAISE EXCEPTION 'Only posted purchase bills can use the reconciled edit workflow';
  END IF;
  replacement_values := purchase_values::JSONB;
  IF jsonb_typeof(replacement_values) IS DISTINCT FROM 'array'
    OR jsonb_array_length(replacement_values) <> 9 THEN
    RAISE EXCEPTION 'Purchase bill details are incomplete';
  END IF;
  old_vendor_name := trim(COALESCE(original_values->>1, ''));
  new_vendor_name := trim(COALESCE(replacement_values->>1, ''));
  IF old_vendor_name = '' OR new_vendor_name = '' THEN
    RAISE EXCEPTION 'Bill vendor is required';
  END IF;

  BEGIN
    old_amount := regexp_replace(COALESCE(original_values->>3, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    old_paid := regexp_replace(COALESCE(original_values->>4, ''), '[^0-9.-]', '', 'g')::NUMERIC;
    original_lines := COALESCE(NULLIF(original_values->>6, '')::JSONB, '[]'::JSONB);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'The existing bill cannot be reconciled because its saved values are invalid';
  END;
  IF jsonb_typeof(original_lines) IS DISTINCT FROM 'array'
    OR jsonb_array_length(original_lines) = 0
    OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements(original_lines) AS bill_line(line)
      WHERE COALESCE(bill_line.line->>'productId', '') !~ '^[0-9]+$'
    ) THEN
    RAISE EXCEPTION 'The existing bill has incomplete Inventory links and cannot be reconciled safely';
  END IF;

  SELECT * INTO original_vendor
  FROM entities
  WHERE entity = 'vendors'
    AND deleted_at IS NULL
    AND lower(trim(COALESCE(values_json::JSONB->>0, ''))) = lower(old_vendor_name)
  ORDER BY id
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The existing vendor is missing; the bill cannot be reconciled safely';
  END IF;

  FOR line_inventory_id IN
    SELECT DISTINCT (bill_line.line->>'productId')::INTEGER AS inventory_id
    FROM jsonb_array_elements(original_lines) AS bill_line(line)
    ORDER BY inventory_id
  LOOP
    SELECT * INTO receipt_audit
    FROM audit
    WHERE entity = 'inventory'
      AND entity_id = line_inventory_id::TEXT
      AND action = 'purchase_stock_received'
      AND details::JSONB->>'bill' = original_values->>0
    ORDER BY id DESC
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory history for item #% is missing; the bill cannot be reconciled safely', line_inventory_id;
    END IF;
    receipt_audit_id := receipt_audit.id;
    item_name := COALESCE(receipt_audit.details::JSONB->>'item', 'item #' || line_inventory_id::TEXT);
    IF EXISTS (
      SELECT 1
      FROM audit
      WHERE entity = 'inventory'
        AND entity_id = line_inventory_id::TEXT
        AND id > receipt_audit_id
    ) THEN
      RAISE EXCEPTION 'Inventory item % has later stock activity; this bill cannot be edited safely', item_name;
    END IF;

    SELECT
      COALESCE(SUM((details::JSONB->>'quantity')::NUMERIC), 0),
      COALESCE(SUM((details::JSONB->>'billLineValue')::NUMERIC), 0)
    INTO original_quantity, original_value
    FROM audit
    WHERE entity = 'inventory'
      AND entity_id = line_inventory_id::TEXT
      AND action = 'purchase_stock_received'
      AND details::JSONB->>'bill' = original_values->>0;

    SELECT * INTO inventory_record
    FROM entities
    WHERE id = line_inventory_id
      AND entity = 'inventory'
      AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory item #% no longer exists', line_inventory_id;
    END IF;
    inventory_values := inventory_record.values_json::JSONB;
    IF jsonb_typeof(inventory_values) IS DISTINCT FROM 'array'
      OR jsonb_array_length(inventory_values) < 6 THEN
      RAISE EXCEPTION 'Inventory item #% has incomplete stock details', line_inventory_id;
    END IF;
    item_name := COALESCE(inventory_values->>0, 'item #' || line_inventory_id::TEXT);
    BEGIN
      current_stock := regexp_replace(COALESCE(inventory_values->>2, ''), '[^0-9.-]', '', 'g')::NUMERIC;
      current_value := regexp_replace(COALESCE(inventory_values->>3, ''), '[^0-9.-]', '', 'g')::NUMERIC;
      reorder_level := regexp_replace(COALESCE(inventory_values->>4, ''), '[^0-9.-]', '', 'g')::NUMERIC;
      receipt_stock := (receipt_audit.details::JSONB->>'stockAfter')::NUMERIC;
      receipt_value := regexp_replace(COALESCE(receipt_audit.details::JSONB->>'valueAfter', ''), '[^0-9.-]', '', 'g')::NUMERIC;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Inventory item % has invalid stock history and cannot be reconciled safely', item_name;
    END;
    IF current_stock <> receipt_stock OR current_value <> receipt_value THEN
      RAISE EXCEPTION 'Inventory item % no longer matches this bill''s stock snapshot; edit is blocked', item_name;
    END IF;
    IF current_stock < original_quantity OR current_value < original_value THEN
      RAISE EXCEPTION 'Inventory item % cannot reverse this bill without making stock or value negative', item_name;
    END IF;

    current_stock := round(current_stock - original_quantity, 6);
    current_value := round(current_value - original_value, 2);
    inventory_values := jsonb_set(inventory_values, '{2}', to_jsonb(current_stock::TEXT));
    inventory_values := jsonb_set(inventory_values, '{3}', to_jsonb('Rs ' || current_value::TEXT));
    inventory_values := jsonb_set(
      inventory_values,
      '{5}',
      to_jsonb(CASE WHEN current_stock <= reorder_level THEN 'Low stock' ELSE 'OK' END)
    );
    UPDATE entities
    SET values_json = inventory_values::TEXT, updated_at = stamped_at
    WHERE id = inventory_record.id;
    INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
    VALUES (
      acting_user_id,
      'purchase_stock_reversed',
      'inventory',
      inventory_record.id::TEXT,
      jsonb_build_object(
        'bill', original_values->>0,
        'quantity', original_quantity,
        'unit', inventory_values->>1,
        'value', original_value,
        'stockAfter', current_stock,
        'valueAfter', inventory_values->>3
      )::TEXT,
      request_ip,
      stamped_at
    );
  END LOOP;

  vendor_values := original_vendor.values_json::JSONB;
  WHILE jsonb_array_length(vendor_values) < 5 LOOP
    vendor_values := vendor_values || jsonb_build_array('');
  END LOOP;
  BEGIN
    vendor_due := COALESCE(NULLIF(regexp_replace(COALESCE(vendor_values->>2, '0'), '[^0-9.-]', '', 'g'), '')::NUMERIC, 0);
    vendor_paid := COALESCE(NULLIF(regexp_replace(COALESCE(vendor_values->>3, '0'), '[^0-9.-]', '', 'g'), '')::NUMERIC, 0);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Vendor balance details are invalid; the bill cannot be reconciled safely';
  END;
  IF vendor_due + 0.0001 < old_amount - old_paid OR vendor_paid + 0.0001 < old_paid THEN
    RAISE EXCEPTION 'Vendor balances no longer include this bill; edit is blocked to avoid an incorrect balance';
  END IF;

  UPDATE entities
  SET deleted_at = stamped_at, updated_at = stamped_at
  WHERE id = original_purchase.id
    AND entity = 'purchases';

  vendor_values := jsonb_set(vendor_values, '{2}', to_jsonb('Rs ' || round(vendor_due - old_amount + old_paid, 2)::TEXT));
  vendor_values := jsonb_set(vendor_values, '{3}', to_jsonb('Rs ' || round(vendor_paid - old_paid, 2)::TEXT));
  SELECT COALESCE(MAX(values_json::JSONB->>2), '')
  INTO latest_bill
  FROM entities
  WHERE entity = 'purchases'
    AND deleted_at IS NULL
    AND lower(trim(COALESCE(values_json::JSONB->>1, ''))) = lower(old_vendor_name);
  vendor_values := jsonb_set(vendor_values, '{4}', to_jsonb(latest_bill));
  UPDATE entities
  SET values_json = vendor_values::TEXT, updated_at = stamped_at
  WHERE id = original_vendor.id;
  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    acting_user_id,
    'purchase_vendor_balance_reversed',
    'vendors',
    original_vendor.id::TEXT,
    jsonb_build_object(
      'bill', original_values->>0,
      'amount', old_amount,
      'paid', old_paid,
      'balance', vendor_values->>2,
      'paidTotal', vendor_values->>3
    )::TEXT,
    request_ip,
    stamped_at
  );

  replacement_purchase := public.create_purchase_record(
    purchase_values,
    acting_user_id,
    request_ip,
    stamped_at
  );
  replacement_id := (replacement_purchase->>'id')::INTEGER;
  replacement_values := (replacement_purchase->>'values_json')::JSONB;
  UPDATE audit
  SET action = 'purchase_reposted_for_edit',
      entity_id = original_purchase.id::TEXT,
      details = jsonb_build_object(
        'bill', replacement_values->>0,
        'replacementId', replacement_id,
        'replacedBill', original_values->>0
      )::TEXT
  WHERE entity = 'purchases'
    AND entity_id = replacement_id::TEXT
    AND action = 'create';
  DELETE FROM entities
  WHERE id = replacement_id
    AND entity = 'purchases';

  UPDATE entities
  SET values_json = replacement_purchase->>'values_json',
      deleted_at = NULL,
      updated_at = stamped_at
  WHERE id = original_purchase.id
    AND entity = 'purchases'
  RETURNING * INTO saved_purchase;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Updated purchase bill could not be restored';
  END IF;

  INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
  VALUES (
    acting_user_id,
    'update',
    'purchases',
    original_purchase.id::TEXT,
    jsonb_build_object(
      'previousValues', original_values,
      'updatedValues', replacement_values,
      'stockAndVendorBalancesReconciled', TRUE
    )::TEXT,
    request_ip,
    stamped_at
  );

  FOR original_vendor IN
    SELECT *
    FROM entities
    WHERE entity = 'vendors'
      AND deleted_at IS NULL
      AND lower(trim(COALESCE(values_json::JSONB->>0, ''))) IN (
        lower(old_vendor_name),
        lower(new_vendor_name)
      )
    ORDER BY id
    FOR UPDATE
  LOOP
    vendor_values := original_vendor.values_json::JSONB;
    WHILE jsonb_array_length(vendor_values) < 5 LOOP
      vendor_values := vendor_values || jsonb_build_array('');
    END LOOP;
    SELECT COALESCE(MAX(values_json::JSONB->>2), '')
    INTO latest_bill
    FROM entities
    WHERE entity = 'purchases'
      AND deleted_at IS NULL
      AND lower(trim(COALESCE(values_json::JSONB->>1, ''))) = lower(trim(vendor_values->>0));
    IF vendor_values->>4 IS DISTINCT FROM latest_bill THEN
      vendor_values := jsonb_set(vendor_values, '{4}', to_jsonb(latest_bill));
      UPDATE entities
      SET values_json = vendor_values::TEXT, updated_at = stamped_at
      WHERE id = original_vendor.id;
      INSERT INTO audit(user_id, action, entity, entity_id, details, ip, at)
      VALUES (
        acting_user_id,
        'purchase_last_bill_recomputed',
        'vendors',
        original_vendor.id::TEXT,
        jsonb_build_object('lastBill', latest_bill)::TEXT,
        request_ip,
        stamped_at
      );
    END IF;
  END LOOP;

  RETURN to_jsonb(saved_purchase);
END;
$$;

REVOKE ALL ON FUNCTION public.create_order_record(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_purchase_record(TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_purchase_record(INTEGER, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_inventory_recipe(JSONB, NUMERIC, INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_product_record(INTEGER, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_order_record(INTEGER, TEXT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_order_payments(INTEGER, TEXT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_record(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_purchase_record(TEXT, INTEGER, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_purchase_record(INTEGER, TEXT, INTEGER, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_product_record(INTEGER, TEXT, INTEGER, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_order_record(INTEGER, TEXT, INTEGER, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_order_payments(INTEGER, TEXT, INTEGER, TEXT, TEXT, TEXT) TO service_role;
