import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { api } from '../api'
import type { Screen } from './types'
import { collectCustomers } from './customerUtils'
import { PAYMENT_METHODS, type OrderPaymentInput } from '../paymentMethods'

type CatalogProduct = { id: number; values: string[] }
type OrderItem = {
  productId?: number
  name: string
  size: string
  qty: number
  rate: number
  tracked?: boolean
  stock?: number
  hasInventoryRecipe?: boolean
}
type PaymentDraft = { method: string; amount: string; reference: string }

const blankItem = (): OrderItem => ({ name: '', size: '', qty: 1, rate: 0 })
const initialItems = (): OrderItem[] => [blankItem()]
const blankPayment = (): PaymentDraft => ({ method: '', amount: '', reference: '' })
const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function price(value: string | undefined) {
  const amount = Number(String(value || '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(amount) ? amount : 0
}

function hasInventoryRecipe(value: string | undefined) {
  if (!value) return false
  try {
    const materials: unknown = JSON.parse(value)
    return Array.isArray(materials) && materials.some(material =>
      typeof material === 'object' && material !== null
      && 'materialId' in material
      && Number.isSafeInteger(Number(material.materialId))
      && Number(material.materialId) > 0)
  } catch {
    return false
  }
}

export default function NewOrder({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  const [items, setItems] = useState(initialItems)
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [productError, setProductError] = useState('')
  const [customerChoices, setCustomerChoices] = useState<{key:string;customer:string;phone:string;orderCount:number}[]>([])
  const [customerError, setCustomerError] = useState('')
  const [selectedCustomerKey, setSelectedCustomerKey] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [showCustomerResults, setShowCustomerResults] = useState(false)
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [deliveryDate, setDeliveryDate] = useState(today)
  const [paymentLines, setPaymentLines] = useState<PaymentDraft[]>([])
  const [isUdharo, setIsUdharo] = useState(false)
  const [discount, setDiscount] = useState(0)
  const [vatRate, setVatRate] = useState(13)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.rate, 0)
  const normalizedDiscount = Math.round(Math.min(Math.max(discount || 0, 0), subtotal) * 100) / 100
  const taxable = Math.round(Math.max(subtotal - normalizedDiscount, 0) * 100) / 100
  const normalizedVatRate = Math.min(Math.max(vatRate || 0, 0), 100)
  const vat = Math.round(taxable * normalizedVatRate) / 100
  const total = Math.round((taxable + vat) * 100) / 100
  const receivedNow = paymentLines.reduce((sum, line) => sum + Math.round((Number(line.amount) || 0) * 100), 0) / 100
  const dueAfterOrder = total - receivedNow
  const cashReceived = paymentLines.filter(line => line.method === 'Cash')
    .reduce((sum, line) => sum + (Number(line.amount) || 0), 0)
  const digitalReceived = paymentLines.filter(line => ['Bank Transfer','eSewa','Khalti','Card'].includes(line.method))
    .reduce((sum, line) => sum + (Number(line.amount) || 0), 0)
  const chequeReceived = paymentLines.filter(line => line.method === 'Cheque')
    .reduce((sum, line) => sum + (Number(line.amount) || 0), 0)
  const normalizedCustomerSearch = customerSearch.trim().toLocaleLowerCase()
  const phoneSearch = customerSearch.replace(/\D/g, '')
  const matchingCustomers = customerChoices.filter(choice =>
    choice.customer.toLocaleLowerCase().includes(normalizedCustomerSearch)
    || choice.phone.toLocaleLowerCase().includes(normalizedCustomerSearch)
    || (phoneSearch.length > 0 && choice.phone.replace(/\D/g, '').includes(phoneSearch)))

  useEffect(() => {
    api.listEntity('products')
      .then(records => setProducts(records
        .filter(record => record.values[6] === 'Active')
        .map(({ id, values }) => ({ id, values }))))
      .catch(e => setProductError(e instanceof Error ? e.message : 'Unable to load products'))
  }, [])

  useEffect(() => {
    api.taxSettings()
      .then(settings => {
        const percent=Number(settings.taxPercent)
        if (Number.isFinite(percent) && percent>=0 && percent<=100) setVatRate(percent)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    Promise.all([
      api.listEntity('customers'),
      api.listEntity('orders'),
    ]).then(([profiles, orders]) => {
      setCustomerChoices(collectCustomers(
        profiles,
        orders,
      ).map(({ key, customer, phone, orderCount }) => ({ key, customer, phone, orderCount })))
    }).catch(e => setCustomerError(e instanceof Error ? e.message : 'Unable to load saved customers'))
  }, [])

  function chooseCustomer(key: string) {
    setSelectedCustomerKey(key)
    const choice = customerChoices.find(candidate => candidate.key === key)
    if (!choice) return
    setCustomer(choice.customer)
    setPhone(choice.phone)
    setCustomerSearch('')
    setShowCustomerResults(false)
  }

  function updatePayment(index: number, field: keyof PaymentDraft, value: string) {
    setPaymentLines(current => current.map((line, lineIndex) =>
      lineIndex === index ? { ...line, [field]: value } : line))
  }

  function selectProduct(index: number, productId: string) {
    const product = products.find(candidate => String(candidate.id) === productId)
    setItems(current => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item
      if (!product) return { ...item, productId: undefined, tracked: false, stock: undefined, hasInventoryRecipe: false }
      const tracked = product.values[7] === 'Yes'
      return {
        ...item,
        productId: product.id,
        name: product.values[0],
        size: product.values[3],
        rate: price(product.values[5]),
        tracked,
        stock: tracked ? price(product.values[8]) : undefined,
        hasInventoryRecipe: !tracked && hasInventoryRecipe(product.values[9]),
      }
    }))
  }

  async function save(print = false) {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      if (customer.trim().length < 2 || phone.trim().length < 7) throw new Error('Customer name and valid phone are required')
      if (!deliveryDate) throw new Error('Delivery date is required')
      if (items.some(item => !item.name.trim() || !Number.isFinite(item.qty) || item.qty <= 0 || !Number.isFinite(item.rate) || item.rate < 0)) throw new Error('Each item needs a name, positive quantity and valid rate')
      const submittedPayments: OrderPaymentInput[] = paymentLines.map(line => {
        const method = PAYMENT_METHODS.find(candidate => candidate === line.method)
        const amount = Number(line.amount)
        if (!method) throw new Error('Choose a payment method for each amount received')
        if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) throw new Error('Each payment must be greater than zero and have no more than two decimal places')
        return {
          method,
          amount,
          reference: line.reference.trim(),
        }
      })
      const advanceAmount = submittedPayments.reduce((sum, payment) => sum + Math.round(payment.amount * 100), 0) / 100
      if (advanceAmount > total + 0.000001) throw new Error('Payments received cannot exceed the order total')
      const result = await api.createOrder({
        customer: customer.trim(),
        phone: phone.trim(),
        deliveryDate,
        items: items.map(({ productId, name, size, qty, rate }) => ({ productId, name, size, qty, rate })),
        payments: submittedPayments,
        isUdharo,
        discount: normalizedDiscount,
        vatRate: normalizedVatRate,
      })
      setMessage(`Order ${result.orderNo} saved with invoice ${result.invoiceNo}`)
      if (print) window.print()
      setItems(initialItems())
      setCustomer('')
      setPhone('')
      setSelectedCustomerKey('')
      setCustomerSearch('')
      setShowCustomerResults(false)
      setDeliveryDate(today())
      setPaymentLines([])
      setIsUdharo(false)
      setDiscount(0)
      setVatRate(13)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save order')
    } finally {
      setSaving(false)
    }
  }

  return <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
    <div className="space-y-5">
      {error && <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div>}
      {message && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><span>{message}</span><div className="flex gap-2"><button type="button" onClick={() => onNavigate('Orders')} className="font-semibold underline">View order</button><button type="button" onClick={() => onNavigate('Billing')} className="font-semibold underline">View invoice</button></div></div>}
      {productError && <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800" role="alert">Catalog products could not be loaded: {productError}</div>}
      {customerError && <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800" role="alert">Saved customers could not be loaded. You can still enter the customer manually: {customerError}</div>}
      <div className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-bold text-slate-900">Customer</h2><p className="mt-1 text-xs text-slate-500">Choose an existing customer or enter a new one. History is matched by phone number.</p></div>
          <button type="button" onClick={() => onNavigate('Customers')} className="text-sm font-semibold text-brand-600">Open customer directory</button>
        </div>
        {customerChoices.length > 0 && <div className="mb-4" onBlur={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setShowCustomerResults(false)
        }}>
          <label className="label" htmlFor="existing-customer-search">Search existing customers</label>
          <input
            id="existing-customer-search"
            className="field"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showCustomerResults}
            aria-controls="existing-customer-results"
            value={customerSearch}
            onFocus={() => setShowCustomerResults(true)}
            onChange={event => {
              setCustomerSearch(event.target.value)
              setShowCustomerResults(true)
            }}
            onKeyDown={event => {
              if (event.key === 'Escape') setShowCustomerResults(false)
            }}
            placeholder="Type a name or phone number"
          />
          {selectedCustomerKey && <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>Selected: {customer}{phone ? ` · ${phone}` : ''}</span>
            <button type="button" className="font-semibold text-brand-600" onClick={() => {
              setSelectedCustomerKey('')
              setCustomer('')
              setPhone('')
            }}>Clear selection</button>
          </div>}
          {showCustomerResults && normalizedCustomerSearch && <div id="existing-customer-results" role="listbox" aria-label="Matching customers" className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
            {matchingCustomers.length ? matchingCustomers.map(choice => <button
              key={choice.key}
              type="button"
              role="option"
              aria-selected={choice.key === selectedCustomerKey}
              className="block w-full border-b border-slate-100 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-slate-50"
              onMouseDown={event => event.preventDefault()}
              onClick={() => chooseCustomer(choice.key)}
            >
              <span className="block font-medium text-slate-800">{choice.customer}</span>
              <span className="text-xs text-slate-500">{choice.phone || 'No phone on record'}{choice.orderCount ? ` · ${choice.orderCount} orders` : ''}</span>
            </button>) : <p className="px-3 py-3 text-sm text-slate-500">No matching customers. Enter a new customer below.</p>}
          </div>}
        </div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Customer name</label><input className="field" type="text" value={customer} onChange={e => { setSelectedCustomerKey(''); setCustomer(e.target.value) }} placeholder="Customer name" /></div>
          <div><label className="label">Phone number</label><input className="field" type="tel" value={phone} onChange={e => { setSelectedCustomerKey(''); setPhone(e.target.value) }} placeholder="+977 98..." /></div>
          <div><label className="label">Delivery date</label><input className="field" type="date" required value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} /></div>
        </div>
      </div>
      <div className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold text-slate-900">Order items</h2>
          <button onClick={() => setItems(current => [...current, blankItem()])} className="btn-secondary py-1.5"><Plus size={16} /> Add item</button>
        </div>
        {items.map((item, index) => <div key={index} className="border-t border-slate-100 py-4">
          <label className="label" htmlFor={`order-product-${index}`}>Product</label>
          <select id={`order-product-${index}`} className="field" value={item.productId ? String(item.productId) : ''} onChange={e => selectProduct(index, e.target.value)}>
            <option value="">Custom item (no stock tracking)</option>
            {products.map(product => <option key={product.id} value={product.id}>{product.values[0]} · {product.values[1]} · Rs {price(product.values[5]).toLocaleString()} / {product.values[3]}</option>)}
          </select>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_130px_80px_110px_36px]">
            <div><label className="sr-only" htmlFor={`order-item-name-${index}`}>Item name</label><input id={`order-item-name-${index}`} className="field" type="text" placeholder="Item name" readOnly={Boolean(item.productId)} value={item.name} onChange={e => setItems(current => current.map((line, i) => i === index ? { ...line, name: e.target.value } : line))} /></div>
            <div><label className="sr-only" htmlFor={`order-item-size-${index}`}>Unit or size</label><input id={`order-item-size-${index}`} className="field" type="text" placeholder="Unit / size" readOnly={Boolean(item.productId)} value={item.size} onChange={e => setItems(current => current.map((line, i) => i === index ? { ...line, size: e.target.value } : line))} /></div>
            <div><label className="sr-only" htmlFor={`order-item-qty-${index}`}>Quantity</label><input id={`order-item-qty-${index}`} className="field" type="number" min="0.01" step="any" value={item.qty} onChange={e => setItems(current => current.map((line, i) => i === index ? { ...line, qty: Number(e.target.value) } : line))} /></div>
            <div><label className="sr-only" htmlFor={`order-item-rate-${index}`}>Rate in rupees</label><input id={`order-item-rate-${index}`} className="field" type="number" min="0" step="any" value={item.rate} onChange={e => setItems(current => current.map((line, i) => i === index ? { ...line, rate: Number(e.target.value) } : line))} /></div>
            <button aria-label="Remove item" title="Remove item" disabled={items.length === 1} onClick={() => setItems(current => current.filter((_, i) => i !== index))} className="btn-secondary h-10 w-9 p-0 text-red-600 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={16} /></button>
          </div>
          {item.productId && item.tracked && <p className={`mt-2 text-xs ${item.qty > (item.stock || 0) ? 'text-amber-700' : 'text-slate-500'}`}>
            Available stock: {item.stock} {item.size}{item.qty > (item.stock || 0) ? ' · This order cannot be marked Ready until enough stock is available.' : ''}
          </p>}
          {item.productId && item.hasInventoryRecipe && <p className="mt-2 text-xs text-slate-500">Linked Inventory materials are checked and consumed when this make-to-order item enters Printing.</p>}
        </div>)}
      </div>
    </div>
    <div className="card h-fit p-5">
      <h2 className="mb-5 font-bold text-slate-900">Order summary</h2>
      <div className="space-y-3 text-sm">
        <div className="flex justify-between"><span>Subtotal</span><b>Rs {subtotal.toLocaleString()}</b></div>
        <div className="flex items-center justify-between gap-3"><span>Discount</span><input aria-label="Discount amount" className="field h-8 w-28 text-right" type="number" min="0" step="0.01" max={subtotal} value={discount} onChange={e => setDiscount(Number(e.target.value))}/></div>
        <div className="flex justify-between"><span>Taxable amount</span><b>Rs {taxable.toLocaleString()}</b></div>
        <div className="flex items-center justify-between gap-3"><span>VAT %</span><input aria-label="VAT percentage" className="field h-8 w-28 text-right" type="number" min="0" max="100" step="0.01" value={vatRate} onChange={e => setVatRate(Number(e.target.value))}/></div>
        <div className="flex justify-between"><span>VAT ({normalizedVatRate}%)</span><b>Rs {vat.toLocaleString()}</b></div>
        <div className="flex justify-between border-t border-slate-200 pt-3 text-base"><span>Total</span><b className="text-brand-600">Rs {total.toLocaleString()}</b></div>
        <div className="flex justify-between"><span>Received now</span><b>Rs {receivedNow.toLocaleString()}</b></div>
        <div className="flex justify-between text-base"><span>Balance due</span><b>Rs {dueAfterOrder.toLocaleString()}</b></div>
        {(cashReceived>0||digitalReceived>0||chequeReceived>0)&&<p className="border-t border-slate-100 pt-2 text-xs text-slate-500">
          Cash Rs {cashReceived.toLocaleString()} · Digital Rs {digitalReceived.toLocaleString()} · Cheque Rs {chequeReceived.toLocaleString()}
        </p>}
      </div>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div><h3 className="text-sm font-bold text-slate-800">Payment received now</h3><p className="mt-1 text-xs text-slate-500">Split across cash, bank, wallet, card, or cheque as needed.</p></div>
          <button type="button" onClick={() => setPaymentLines(current => [...current, blankPayment()])} className="btn-secondary shrink-0 py-1.5"><Plus size={15}/> Add method</button>
        </div>
        {paymentLines.map((line, index) => <div key={index} className="mb-3 rounded-lg border border-slate-200 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="label">Method</span><select className="field" required value={line.method} onChange={event => updatePayment(index, 'method', event.target.value)}>
              <option value="">Select method</option>
              {PAYMENT_METHODS.map(method => <option key={method}>{method}</option>)}
            </select></label>
            <label><span className="label">Amount received</span><input className="field" type="number" min="0.01" step="0.01" max={Math.max(total - receivedNow + (Number(line.amount) || 0), 0)} required value={line.amount} onChange={event => updatePayment(index, 'amount', event.target.value)} placeholder="Rs 0.00"/></label>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input className="field min-w-0 flex-1" type="text" maxLength={100} value={line.reference} onChange={event => updatePayment(index, 'reference', event.target.value)} placeholder="Transaction / cheque reference (optional)"/>
            <button type="button" aria-label="Remove payment method" title="Remove payment method" onClick={() => setPaymentLines(current => current.filter((_, lineIndex) => lineIndex !== index))} className="btn-secondary h-10 w-10 shrink-0 p-0 text-red-600"><Trash2 size={16}/></button>
          </div>
        </div>)}
      </div>
      <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={isUdharo} onChange={e => setIsUdharo(e.target.checked)} className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"/>
        <span><b>Mark as Udharo</b><span className="mt-0.5 block text-xs text-slate-500">Only marked orders with a remaining balance appear in the Udharo ledger.</span></span>
      </label>
      <div className="mt-5 grid grid-cols-2 gap-2"><button disabled={saving} onClick={() => save()} className="btn-secondary">{saving ? 'Saving...' : 'Save'}</button><button disabled={saving} onClick={() => save(true)} className="btn-primary">Save & print</button></div>
      <button onClick={() => onNavigate('Orders')} className="mt-3 w-full text-sm font-semibold text-brand-600">View all orders</button>
    </div>
  </div>
}
