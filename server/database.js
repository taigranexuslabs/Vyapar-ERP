import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in the server environment')
}

export const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
})

export async function initializeDatabase() {
  const { error } = await supabase.from('entities').select('id').limit(1)
  if (error) {
    throw new Error(`Supabase database check failed: ${error.message}. Run server/schema.sql in the Supabase SQL Editor.`)
  }
}

export async function createOrderRecord({ values, userId, stamp, items, invoiceValues, paymentLines, receivedBy, auditDetails, ip }) {
  const { data, error } = await supabase.rpc('create_order_record', {
    order_values: JSON.stringify(values),
    creator_id: userId,
    created_stamp: stamp,
    items_json: JSON.stringify(items),
    invoice_values: JSON.stringify(invoiceValues),
    payment_lines_json: JSON.stringify(paymentLines),
    received_by_name: receivedBy,
    audit_details: JSON.stringify(auditDetails),
    request_ip: ip,
  })
  if (error) throw error
  return Number(data)
}

function purchaseRpcError(error) {
  const failure = new Error(error.message)
  if (/Inventory item .*not found|Inventory item .*already exists|Duplicate purchase bill|Purchase bill not found|later stock activity|stock snapshot|cannot be reconciled safely|cannot be edited safely|balances no longer include/i.test(error.message)) {
    failure.status = 409
  } else if (/Purchase|Vendor|Inventory|Bill|Discount|paid amount|quantity|unit price|Product details|reorder level|roll item|length unit|valid unit/i.test(error.message)) {
    failure.status = 400
  }
  return failure
}

function purchaseRpcRecord(data, operation) {
  if (!data || typeof data.values_json !== 'string') {
    throw new Error(`${operation} returned an invalid database record`)
  }
  let savedValues
  try {
    savedValues = JSON.parse(data.values_json)
  } catch {
    throw new Error(`${operation} returned invalid bill details`)
  }
  if (!Array.isArray(savedValues)) {
    throw new Error(`${operation} returned invalid bill details`)
  }
  return {
    id: data.id,
    values: savedValues,
    created_at: data.created_at,
    updated_at: data.updated_at,
  }
}

export async function createPurchaseRecord({ values, userId, stamp, ip }) {
  const { data, error } = await supabase.rpc('create_purchase_record', {
    purchase_values: JSON.stringify(values),
    acting_user_id: userId,
    request_ip: ip,
    stamped_at: stamp,
  })
  if (error) {
    throw purchaseRpcError(error)
  }
  return purchaseRpcRecord(data, 'Purchase save')
}

export async function updatePurchaseRecord({ id, values, userId, stamp, ip }) {
  const { data, error } = await supabase.rpc('update_purchase_record', {
    purchase_record_id: id,
    purchase_values: JSON.stringify(values),
    acting_user_id: userId,
    request_ip: ip,
    stamped_at: stamp,
  })
  if (error) {
    throw purchaseRpcError(error)
  }
  return purchaseRpcRecord(data, 'Purchase update')
}

export async function recordOrderPayments({ id, paymentLines, userId, receivedBy, ip, stamp }) {
  const { data, error } = await supabase.rpc('record_order_payments', {
    order_record_id: id,
    payment_lines_json: JSON.stringify(paymentLines),
    acting_user_id: userId,
    received_by_name: receivedBy,
    request_ip: ip,
    stamped_at: stamp,
  })
  if (error) {
    const failure = new Error(error.message)
    if (/Order record not found|completed day|payment exceeds|order balance|void invoice/i.test(error.message)) {
      failure.status = 409
    } else if (/payment|amount|method|reference/i.test(error.message)) {
      failure.status = 400
    }
    throw failure
  }
  let savedValues = data
  if (typeof savedValues === 'string') {
    try {
      savedValues = JSON.parse(savedValues)
    } catch {
      throw new Error('Order payment returned invalid order details')
    }
  } else if (savedValues && typeof savedValues === 'object' && !Array.isArray(savedValues) && typeof savedValues.values_json === 'string') {
    try {
      savedValues = JSON.parse(savedValues.values_json)
    } catch {
      throw new Error('Order payment returned invalid order details')
    }
  }
  if (!Array.isArray(savedValues)) {
    throw new Error('Order payment returned an invalid database record')
  }
  return savedValues
}

export async function updateOrderRecord({ id, values, userId, auditAction, ip, stamp }) {
  const { data, error } = await supabase.rpc('update_order_record', {
    order_record_id: id,
    updated_values: JSON.stringify(values),
    acting_user_id: userId,
    audit_action: auditAction,
    request_ip: ip,
    stamped_at: stamp,
  })
  if (error) {
    const failure = new Error(error.message)
    if (/Stock has already been deducted|Materials have already been issued|Inventory material|Completed orders cannot be edited|Order total cannot be changed|Paid amount can only be changed|no longer available|Insufficient (?:stock|inventory)|before production/i.test(error.message)) {
      failure.status = 409
    } else if (/Paid amount|Due amount|payment amounts must be valid|must include total, paid, and due/i.test(error.message)) {
      failure.status = 400
    }
    throw failure
  }
  return data
}

export async function saveProductRecord({ id, values, userId, ip, stamp }) {
  const { data, error } = await supabase.rpc('save_product_record', {
    product_record_id: id,
    updated_values: JSON.stringify(values),
    acting_user_id: userId,
    request_ip: ip,
    stamped_at: stamp,
  })
  if (error) {
    const failure = new Error(error.message)
    if (/Product record not found/i.test(error.message)) {
      failure.status = 404
    } else if (/Insufficient inventory|Inventory material|cannot be disabled|no longer available|Existing product stock/i.test(error.message)) {
      failure.status = 409
    } else if (/Product details|product details|Track stock|Product stock|stock must|material details|must be a list|is required/i.test(error.message)) {
      failure.status = 400
    }
    throw failure
  }
  return data
}
