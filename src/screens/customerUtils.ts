export type CustomerProfile = {
  id: number
  values: string[]
  created_at?: string
}

export type CustomerOrder = {
  id: number
  values: string[]
  created_at?: string
  phone?: string
}

export type CustomerOrderSummary = {
  id: number
  orderNo: string
  date: string
  status: string
  total: number
  paid: number
  due: number
}

export type CustomerSummary = {
  key: string
  customer: string
  phone: string
  optIn: boolean
  profileId?: number
  profileValues: string[]
  orderCount: number
  totalBusiness: number
  balance: number
  latestOrderAt: string
  orders: CustomerOrderSummary[]
}

export function normalizePhone(value: string) {
  return value.replace(/\D/g, '')
}

export function amount(value: string | undefined) {
  const parsed = Number((value || '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function normalizedName(value: string) {
  return value.trim().toLocaleLowerCase()
}

function customerKey(name: string, phone: string) {
  const digits = normalizePhone(phone)
  return digits ? `phone:${digits}` : `name:${normalizedName(name)}`
}

export function collectCustomers(profiles: CustomerProfile[], orders: CustomerOrder[]) {
  const customers = new Map<string, CustomerSummary>()

  function getCustomer(name: string, phone: string) {
    const customer = name.trim() || 'Unknown customer'
    const normalizedPhone = phone.trim()
    const key = customerKey(customer, normalizedPhone)
    let entry = customers.get(key)

    if (!entry) {
      const nameMatches = [...customers.values()].filter(candidate =>
        normalizedName(candidate.customer) === normalizedName(customer)
        && (!normalizePhone(candidate.phone) || !normalizePhone(normalizedPhone)))
      if (nameMatches.length === 1) entry = nameMatches[0]
    }

    if (!entry) {
      entry = {
        key,
        customer,
        phone: normalizedPhone,
        optIn: false,
        profileValues: [],
        orderCount: 0,
        totalBusiness: 0,
        balance: 0,
        latestOrderAt: '',
        orders: [],
      }
      customers.set(key, entry)
    }
    if (entry.customer === 'Unknown customer' && customer !== 'Unknown customer') entry.customer = customer
    if (!entry.phone && normalizedPhone) entry.phone = normalizedPhone
    return entry
  }

  for (const profile of profiles) {
    const [name = '', phone = ''] = profile.values
    const entry = getCustomer(name, phone)
    entry.profileId = profile.id
    entry.profileValues = profile.values
    entry.optIn = profile.values[4] === 'Yes'
    entry.totalBusiness = amount(profile.values[2])
    entry.balance = amount(profile.values[3])
    if (name.trim()) entry.customer = name.trim()
    if (phone.trim()) entry.phone = phone.trim()
  }

  for (const order of orders) {
    const [orderNo = '', name = '', , , , status = '', totalValue, paidValue, dueValue] = order.values
    const entry = getCustomer(name || 'Unknown customer', order.phone || '')
    const total = amount(totalValue)
    const paid = amount(paidValue)
    const due = Math.max(0, dueValue === undefined ? total - paid : amount(dueValue))
    entry.orderCount += 1
    entry.totalBusiness += total
    entry.balance += due
    entry.orders.push({
      id: order.id,
      orderNo: orderNo || `Order ${order.id}`,
      date: order.created_at || '',
      status: status || '',
      total,
      paid,
      due,
    })
    if (!entry.latestOrderAt || Date.parse(order.created_at || '') > Date.parse(entry.latestOrderAt)) {
      entry.latestOrderAt = order.created_at || ''
    }
  }

  return [...customers.values()]
    .map(entry => ({
      ...entry,
      orders: entry.orders.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    }))
    .sort((a, b) => b.totalBusiness - a.totalBusiness || a.customer.localeCompare(b.customer))
}
