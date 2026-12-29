import type { OrderPaymentInput } from './paymentMethods'

const API_URL = import.meta.env.VITE_API_URL || '/api'
export const SESSION_TIMEOUT_MS = 10 * 60 * 1000
const MUTATION_DEDUPE_WINDOW_MS = 1000
const mutationRequests = new Map<string, { promise: Promise<unknown>; settled: boolean; expiresAt: number }>()

export type ApiUser = { id: number; name: string; role: string }
export type AuditRecord = {
  id: number
  user_id: number | null
  action: string
  entity: string | null
  entity_id: string | null
  details: Record<string, unknown> | null
  ip: string | null
  at: string
}
export type DailyClosingData = {
  date: string
  byMethod: Record<string, number>
  expectedCash: number
  closing: {
    countedCash: number
    difference: number
    note: string
    closedAt: string
    closedBy: number
  } | null
}
export type DashboardData = {
  stats: { label: string; value: string; detail: string }[]
  salesTrend: {
    labels: string[]
    current: number[]
    previous: number[]
    currentTotal: number
    previousTotal: number
  }
  orderFlow: [string, number][]
  paymentMethods: [string, number][]
  attention: { name: string; detail: string; time: string; status: string }[]
  health: { database: string; pending: string; lastBackup: string }
}
export type SalesData = {
  sales: {
    id:number
    orderNo:string
    invoiceNo:string
    customer:string
    itemSummary:string
    completedAt:string
    status:string
    total:number
    paid:number
    due:number
  }[]
  products: {
    product:string
    sku:string
    unit:string
    quantity:number
    revenue:number
    cost:number
    profit:number
  }[]
}

function token() { return localStorage.getItem('vyapar_token') || '' }
function clearSession() {
  localStorage.removeItem('vyapar_token')
  localStorage.removeItem('vyapar_last_activity')
}
function setToken(value: string) {
  localStorage.setItem('vyapar_token', value)
  localStorage.setItem('vyapar_last_activity', String(Date.now()))
}

function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method=(options.method||'GET').toUpperCase()
  const authToken=token()
  const perform=async ():Promise<T>=>{
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(options.headers || {}),
      },
    })
    if (response.status === 204) return undefined as T
    const body = await response.json().catch(() => ({ error: 'Invalid server response' }))
    if (!response.ok) {
      if (response.status === 401) {
        clearSession()
        window.dispatchEvent(new Event('vyapar-auth-expired'))
      }
      throw new Error(body.error || `Request failed (${response.status})`)
    }
    return body as T
  }

  if (method==='GET'||method==='HEAD') return perform()

  const key=JSON.stringify([method,path,authToken,options.body??''])
  const existing=mutationRequests.get(key)
  if (existing&&(!existing.settled||existing.expiresAt>Date.now())) return existing.promise as Promise<T>

  const promise=perform()
  const entry={promise,settled:false,expiresAt:0}
  mutationRequests.set(key,entry)
  promise.then(()=>{
    entry.settled=true
    entry.expiresAt=Date.now()+MUTATION_DEDUPE_WINDOW_MS
    window.setTimeout(()=>{
      if (mutationRequests.get(key)===entry) mutationRequests.delete(key)
    },MUTATION_DEDUPE_WINDOW_MS)
  },()=>{
    if (mutationRequests.get(key)===entry) mutationRequests.delete(key)
  })
  return promise
}

export const api = {
  getToken: token,
  clearSession,
  async login(username: string, password: string) {
    const result = await request<{token:string,user:ApiUser}>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
    setToken(result.token)
    return result.user
  },
  async me() {
    const result = await request<{user:ApiUser}>('/auth/me')
    return result.user
  },
  dashboard(period: 'Today' | 'Week' | 'Month') {
    return request<DashboardData>(`/dashboard?period=${period}`)
  },
  dailyClosing() {
    return request<DailyClosingData>('/daily-closing')
  },
  closeDay(payload: { countedCash: number; note: string }) {
    return request<DailyClosingData>('/daily-closing', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  async logout() {
    const pendingLogout = request('/auth/logout', { method: 'POST' })
    clearSession()
    try { await pendingLogout } finally { clearSession() }
  },
  listEntity(entity: string) {
    return request<{id:number;values:string[];created_at:string;updated_at:string;phone?:string;paymentBreakdown?:Record<string,number>}[]>(`/entities/${entity}`)
  },
  createEntity(entity: string, values: string[]) {
    return request(`/entities/${entity}`, { method: 'POST', body: JSON.stringify({ values }) })
  },
  updateEntity(entity: string, id: number, values: string[]) {
    return request<{id:number;values:string[];updated_at:string}>(`/entities/${entity}/${id}`, {
      method: 'PATCH', body: JSON.stringify({ values }),
    })
  },
  deleteEntity(entity: string, id: number) {
    return request<void>(`/entities/${entity}/${id}`, { method: 'DELETE' })
  },
  entityAction(entity: string, id: number, action: string, payload: Record<string,string> = {}) {
    return request<{ok?:boolean;message?:string;download?:string;content?:string;values?:string[];bill?:{
      invoice:string;customer:string;date:string;amount:string;paid:string;due:string;status:string
    }}>(`/entities/${entity}/${id}/action`, {
      method: 'POST', body: JSON.stringify({ action, ...payload }),
    })
  },
  createOrder(payload: {
    customer:string;phone:string;deliveryDate:string;payments:OrderPaymentInput[];isUdharo:boolean;
    discount:number;vatRate:number;
    items:{productId?:number;name:string;size:string;qty:number;rate:number}[];
  }) {
    return request<{id:number;orderNo:string;invoiceNo:string;total:number}>('/orders', { method: 'POST', body: JSON.stringify(payload) })
  },
  receiveOrderPayments(id: number, payments: OrderPaymentInput[]) {
    return request<{id:number;values:string[]}>(`/orders/${id}/payments`, {
      method: 'POST', body: JSON.stringify({ payments }),
    })
  },
  orderDetails(id: number) {
    return request<{
      id:number;orderNo:string;customer:string;phone:string;itemSummary:string;deliveryDate:string;
      fulfilment:string;status:string;isUdharo:boolean;total:string;paid:string;due:string;
      tax?:{subtotal:number;discount:number;taxable:number;vatRate:number;vat:number;grandTotal:number};
      items:{name:string;sku:string;unit:string;size:string;qty:number;rate:number}[]
      payments:{id:number;receipt:string;method:string;amount:number;receivedBy:string;receivedAt:string;reference:string}[];
    }>(`/orders/${id}`)
  },
  sales(date?:string) {
    return request<SalesData>(`/sales${date?`?date=${encodeURIComponent(date)}`:''}`)
  },
  profitReport(start?: string, end?: string) {
    const params = new URLSearchParams()
    if (start) params.set('start', start)
    if (end) params.set('end', end)
    const query = params.toString()
    return request<{ revenue: number; cost: number; expenses: number; grossProfit: number; netProfit: number }>(`/reports/profit${query ? `?${query}` : ''}`)
  },
  action(name: string, payload: unknown = {}) {
    return request<{ok:boolean;message:string;file?:string}>(`/actions/${name}`, {
      method: 'POST', body: JSON.stringify(payload),
    })
  },
  settings() {
    return request<Record<string, unknown>>('/settings')
  },
  taxSettings() {
    return request<{taxPercent:number}>('/tax-settings')
  },
  audit() {
    return request<AuditRecord[]>('/audit')
  },
  saveSettings(payload: Record<string, unknown>) {
    return request('/settings', { method: 'PUT', body: JSON.stringify(payload) })
  },
  commitImport(type: string, rows: Record<string,string|number|null>[]) {
    return request<{batch:string,type:string,imported:number,errors:{row:number,error:string}[]}>('/imports', {
      method:'POST', body:JSON.stringify({type,rows}),
    })
  },
  undoImport(batch: string) {
    return request<{ok:boolean,batch:string,records:number}>(`/imports/${encodeURIComponent(batch)}/undo`, { method:'POST' })
  },
  createBackup() {
    return request<{ok:boolean;filename:string;bytes:number;payload:{version:number;createdAt:string;application:string;tables:Record<string,unknown[]>}}>('/backups', { method:'POST' })
  },
  restoreBackup(filename: string, payload: unknown) {
    return request<{ok:boolean;message:string;filename:string}>('/backups/restore', {
      method:'POST', body:JSON.stringify({filename,payload}),
    })
  },
}
