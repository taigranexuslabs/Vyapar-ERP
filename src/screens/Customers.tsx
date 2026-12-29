import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Eye, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { api } from '../api'
import type { Screen } from './types'
import { amount, collectCustomers, type CustomerOrder, type CustomerProfile, type CustomerSummary } from './customerUtils'

type CustomerForm = { name: string; phone: string; optIn: boolean }
const emptyForm = (): CustomerForm => ({ name: '', phone: '', optIn: false })
const money = (value: number) => `Rs ${value.toLocaleString()}`
const displayDate = (value: string) => {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleDateString() : '—'
}

export default function Customers({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  const [profiles, setProfiles] = useState<CustomerProfile[]>([])
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<CustomerSummary | null>(null)
  const [selected, setSelected] = useState<CustomerSummary | null>(null)
  const [form, setForm] = useState<CustomerForm>(emptyForm)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [customerRecords, orderRecords] = await Promise.all([
        api.listEntity('customers'),
        api.listEntity('orders'),
      ])
      setProfiles(customerRecords)
      setOrders(orderRecords)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load customers and order history')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const customers = useMemo(() => collectCustomers(profiles, orders), [profiles, orders])
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const phoneQuery = query.replace(/\D/g, '')
  const filtered = customers.filter(customer =>
    customer.customer.toLocaleLowerCase().includes(normalizedQuery)
    || customer.phone.toLocaleLowerCase().includes(normalizedQuery)
    || (phoneQuery.length > 0 && customer.phone.replace(/\D/g, '').includes(phoneQuery)))
  const outstanding = customers.reduce((sum, customer) => sum + customer.balance, 0)
  const repeatCustomers = customers.filter(customer => customer.orderCount > 1).length

  function openForm(customer?: CustomerSummary) {
    setError('')
    setEditing(customer || null)
    setForm(customer
      ? { name: customer.customer, phone: customer.phone, optIn: customer.optIn }
      : emptyForm())
  }

  async function saveCustomer(event: FormEvent) {
    event.preventDefault()
    const name = form.name.trim()
    const phone = form.phone.trim()
    if (name.length < 2) {
      setError('Enter a customer name with at least two characters')
      return
    }
    if (phone && phone.replace(/\D/g, '').length < 7) {
      setError('Enter a valid phone number or leave it blank')
      return
    }

    setSaving(true)
    setError('')
    setMessage('')
    const values = [
      name,
      phone,
      editing?.profileValues[2] || 'Rs 0',
      editing?.profileValues[3] || 'Rs 0',
      form.optIn ? 'Yes' : 'No',
    ]
    try {
      if (editing?.profileId) {
        await api.updateEntity('customers', editing.profileId, values)
        setMessage('Customer profile updated')
      } else {
        await api.createEntity('customers', values)
        setMessage('Customer saved. Their existing orders are now linked by phone number.')
      }
      setEditing(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save customer')
    } finally {
      setSaving(false)
    }
  }

  async function removeProfile(customer: CustomerSummary) {
    if (!customer.profileId || !window.confirm(
      `Remove the saved profile for ${customer.customer}? Historical orders will remain in the customer list.`,
    )) return
    setError('')
    setMessage('')
    try {
      await api.deleteEntity('customers', customer.profileId)
      setEditing(null)
      setMessage('Saved customer profile removed; order history was kept.')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to remove customer profile')
    }
  }

  return <div className="space-y-4">
    {error && <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {message && <div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}

    <div className="grid gap-3 sm:grid-cols-3">
      <div className="card p-4"><p className="text-sm text-slate-500">Customers</p><p className="mt-1 text-2xl font-bold text-slate-900">{customers.length}</p><p className="mt-1 text-xs text-slate-500">Saved profiles and customers from orders</p></div>
      <div className="card p-4"><p className="text-sm text-slate-500">Repeat customers</p><p className="mt-1 text-2xl font-bold text-slate-900">{repeatCustomers}</p><p className="mt-1 text-xs text-slate-500">More than one order</p></div>
      <div className="card p-4"><p className="text-sm text-slate-500">Outstanding balance</p><p className="mt-1 text-2xl font-bold text-slate-900">{money(outstanding)}</p><p className="mt-1 text-xs text-slate-500">Unpaid amounts across all orders</p></div>
    </div>

    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
        <div>
          <h2 className="font-bold text-slate-900">Customer directory</h2>
          <p className="mt-1 text-xs text-slate-500">Customers from orders appear automatically. Search, view their order history, and save contact or WhatsApp opt-in details.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => openForm()}><Plus size={16}/> Add customer</button>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <label className="relative block min-w-[220px] flex-1">
          <span className="sr-only">Search customers by name or phone</span>
          <Search className="absolute left-3 top-2.5 text-slate-400" size={16}/>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} className="field w-full pl-9" placeholder="Search customer or phone"/>
        </label>
        <span className="text-xs text-slate-500">{filtered.length} customers</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-separate border-spacing-0">
          <thead className="table-head"><tr>{['Customer','Phone','Orders','Total business','Baki','Opt-in','Latest order','Action'].map(column => <th key={column} className="whitespace-nowrap px-4 py-3 text-left">{column}</th>)}</tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">Loading customers and order history...</td></tr>
              : filtered.length === 0 ? <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">{customers.length ? 'No customers match your search.' : 'No customers yet. Add one here or create the first order.'}</td></tr>
                : filtered.map(customer => <tr key={customer.key} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3 text-sm font-medium">{customer.customer}</td>
                  <td className="px-4 py-3 text-sm">{customer.phone || '—'}</td>
                  <td className="px-4 py-3 text-sm">{customer.orderCount}</td>
                  <td className="px-4 py-3 text-sm">{money(customer.totalBusiness)}</td>
                  <td className="px-4 py-3 text-sm font-semibold">{money(customer.balance)}</td>
                  <td className="px-4 py-3 text-sm">{customer.optIn ? 'Yes' : 'No'}</td>
                  <td className="px-4 py-3 text-sm">{displayDate(customer.latestOrderAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <button type="button" aria-label={`View ${customer.customer} order history`} title="View order history" className="btn-secondary h-8 w-8 p-0" onClick={() => setSelected(customer)}><Eye size={15}/></button>
                      <button type="button" aria-label={`Edit ${customer.customer} profile`} title="Edit customer profile" className="btn-secondary h-8 w-8 p-0" onClick={() => openForm(customer)}><Pencil size={15}/></button>
                    </div>
                  </td>
                </tr>)}
          </tbody>
        </table>
      </div>
    </div>

    {editing && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={() => !saving && setEditing(null)}>
      <form className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onSubmit={saveCustomer} onMouseDown={event => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <div><h2 className="text-lg font-bold text-slate-900">{editing.profileId ? 'Edit customer profile' : 'Save customer profile'}</h2><p className="mt-1 text-xs text-slate-500">Business totals and balance are calculated from orders.</p></div>
          <button type="button" aria-label="Close customer form" onClick={() => setEditing(null)}><X size={20}/></button>
        </div>
        <label className="label" htmlFor="customer-name">Customer name</label>
        <input id="customer-name" className="field" autoFocus required minLength={2} value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))}/>
        <label className="label mt-4" htmlFor="customer-phone">Phone number</label>
        <input id="customer-phone" className="field" type="tel" value={form.phone} onChange={event => setForm(current => ({ ...current, phone: event.target.value }))} placeholder="Optional; orders are matched by phone when provided"/>
        <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.optIn} onChange={event => setForm(current => ({ ...current, optIn: event.target.checked }))} className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"/>
          <span><b>WhatsApp opt-in</b><span className="mt-0.5 block text-xs text-slate-500">Mark Yes only if the customer has agreed to receive WhatsApp messages.</span></span>
        </label>
        <div className="mt-6 flex flex-wrap justify-between gap-2">
          {editing.profileId && <button type="button" className="btn-secondary text-red-600" onClick={() => removeProfile(editing)}><Trash2 size={15}/> Remove saved profile</button>}
          <div className="ml-auto flex gap-2"><button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save customer'}</button></div>
        </div>
      </form>
    </div>}

    {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={() => setSelected(null)}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={event => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold text-slate-900">{selected.customer}</h2><p className="text-sm text-slate-500">{selected.phone || 'No phone on record'} · {selected.orderCount} orders · Balance {money(selected.balance)}</p></div>
          <button type="button" aria-label="Close customer order history" onClick={() => setSelected(null)}><X size={20}/></button>
        </div>
        {selected.orders.length ? <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="table-head"><tr>{['Order','Date','Status','Total','Paid','Due'].map(column => <th key={column} className="px-4 py-3">{column}</th>)}</tr></thead>
            <tbody>{selected.orders.map(order => <tr key={order.id} className="border-t border-slate-100">
              <td className="px-4 py-3">{order.orderNo}</td><td className="px-4 py-3">{displayDate(order.date)}</td><td className="px-4 py-3">{order.status || '—'}</td>
              <td className="px-4 py-3">{money(order.total)}</td><td className="px-4 py-3">{money(order.paid)}</td><td className="px-4 py-3 font-semibold">{money(order.due)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No orders are linked to this customer yet.</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => { setSelected(null); openForm(selected) }}><Pencil size={15}/> Edit profile</button>
          {selected.orderCount > 0 && <button type="button" className="btn-primary" onClick={() => onNavigate('Orders')}>Go to Orders</button>}
        </div>
      </div>
    </div>}
  </div>
}
