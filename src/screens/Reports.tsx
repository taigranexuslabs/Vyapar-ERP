import { useMemo, useState } from 'react'
import { Download, FileSpreadsheet, Printer } from 'lucide-react'
import { api } from '../api'

type ReportType = 'Sales' | 'Payment Collection' | 'Expense' | 'Customer Due / Udharo' | 'Inventory / Stock' | 'Profit Summary'
type ReportRecord = { id: number; values: string[]; created_at: string; phone?: string }
type ReportResult = { title: string; columns: string[]; rows: string[][]; summary: { label: string; value: string }[]; note: string }

const reportTypes: ReportType[] = ['Sales', 'Payment Collection', 'Expense', 'Customer Due / Udharo', 'Inventory / Stock', 'Profit Summary']

function amount(value?: string) {
  const parsed = Number((value || '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function money(value: number) {
  return `Rs ${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

function kathmanduDate(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: string) => parts.find(item => item.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function monthStart() {
  const now = new Date()
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now)
  const year = date.find(item => item.type === 'year')?.value || ''
  const month = date.find(item => item.type === 'month')?.value || ''
  return `${year}-${month}-01`
}

function today() {
  return kathmanduDate(new Date())
}

function inRange(date: string, start: string, end: string) {
  return Boolean(date && (!start || date >= start) && (!end || date <= end))
}

function csvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`
}

function emptyResult(type: ReportType): ReportResult {
  return {
    title: `${type} Report`,
    columns: [],
    rows: [],
    summary: [],
    note: 'No data was found for this report.',
  }
}

export default function Reports() {
  const [type, setType] = useState<ReportType>('Sales')
  const [start, setStart] = useState(monthStart)
  const [end, setEnd] = useState(today)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ReportResult | null>(null)

  const periodLabel = useMemo(() => {
    if (!start && !end) return 'All dates'
    if (start && end) return `${start} to ${end}`
    return start ? `From ${start}` : `Until ${end}`
  }, [start, end])

  async function generate() {
    setLoading(true)
    setError('')
    try {
      if (start && end && start > end) throw new Error('Start date cannot be after end date')
      let next: ReportResult

      if (type === 'Sales') {
        const data = await api.sales()
        const sales = data.sales.filter(sale => inRange(kathmanduDate(sale.completedAt), start, end))
        const total = sales.reduce((sum, sale) => sum + sale.total, 0)
        const paid = sales.reduce((sum, sale) => sum + sale.paid, 0)
        const due = sales.reduce((sum, sale) => sum + sale.due, 0)
        next = {
          title: 'Sales Report',
          columns: ['Invoice', 'Order', 'Customer', 'Completed', 'Status', 'Total', 'Paid', 'Due'],
          rows: sales.map(sale => [
            sale.invoiceNo, sale.orderNo, sale.customer || '—', kathmanduDate(sale.completedAt) || '—',
            sale.status, money(sale.total), money(sale.paid), money(sale.due),
          ]),
          summary: [
            { label: 'Completed orders', value: String(sales.length) },
            { label: 'Sales total', value: money(total) },
            { label: 'Paid', value: money(paid) },
            { label: 'Due', value: money(due) },
          ],
          note: 'Completed orders only: Delivered and Picked up.',
        }
      } else if (type === 'Payment Collection') {
        const records = await api.listEntity('payments') as ReportRecord[]
        const payments = records.filter(record => inRange(kathmanduDate(record.created_at), start, end))
        const byMethod = new Map<string, number>()
        payments.forEach(record => {
          const method = record.values[2] || 'Other'
          byMethod.set(method, (byMethod.get(method) || 0) + amount(record.values[3]))
        })
        const total = payments.reduce((sum, record) => sum + amount(record.values[3]), 0)
        next = {
          title: 'Payment Collection Report',
          columns: ['Receipt', 'Customer', 'Order / Invoice', 'Method', 'Amount', 'Received by', 'Recorded'],
          rows: payments.map(record => [
            record.values[0] || `Payment ${record.id}`, record.values[1] || '—',
            record.values[7] || record.values[6] || 'Legacy / unlinked', record.values[2] || '—',
            money(amount(record.values[3])), record.values[4] || '—', kathmanduDate(record.created_at) || '—',
          ]),
          summary: [
            { label: 'Receipts', value: String(payments.length) },
            { label: 'Collected', value: money(total) },
            ...[...byMethod.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([method, value]) => ({ label: method, value: money(value) })),
          ],
          note: 'Saved payment receipts only. Legacy/unlinked records are included when their method and amount are available.',
        }
      } else if (type === 'Expense') {
        const records = await api.listEntity('expenses') as ReportRecord[]
        const expenses = records.filter(record => inRange(record.values[4] || '', start, end))
        const total = expenses.reduce((sum, record) => sum + amount(record.values[2]), 0)
        const byCategory = new Map<string, number>()
        expenses.forEach(record => {
          const category = record.values[0] || 'Other'
          byCategory.set(category, (byCategory.get(category) || 0) + amount(record.values[2]))
        })
        next = {
          title: 'Expense Report',
          columns: ['Date', 'Category', 'Description', 'Amount', 'Paid from', 'Receipt'],
          rows: expenses.map(record => [
            record.values[4] || '—', record.values[0] || '—', record.values[1] || '—',
            money(amount(record.values[2])), record.values[3] || '—', record.values[5] || '—',
          ]),
          summary: [
            { label: 'Expense records', value: String(expenses.length) },
            { label: 'Total expenses', value: money(total) },
            ...[...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([category, value]) => ({ label: category, value: money(value) })),
          ],
          note: 'Saved expense records only.',
        }
      } else if (type === 'Customer Due / Udharo') {
        const orders = await api.listEntity('orders') as ReportRecord[]
        const byCustomer = new Map<string, { customer: string; phone: string; due: number; orders: number; udharo: number }>()
        orders.forEach(record => {
          const values = record.values
          const total = amount(values[6])
          const paid = amount(values[7])
          const due = Math.max(0, values[8] === undefined ? total - paid : amount(values[8]))
          if (due <= 0) return
          const customer = (values[1] || 'Unknown customer').trim() || 'Unknown customer'
          const phone = (record.phone || '').trim()
          const key = phone ? `phone:${phone.replace(/\D/g, '')}` : `name:${customer.toLocaleLowerCase()}`
          const entry = byCustomer.get(key) || { customer, phone, due: 0, orders: 0, udharo: 0 }
          entry.due += due
          entry.orders += 1
          if (values[9] === 'Yes') entry.udharo += due
          byCustomer.set(key, entry)
        })
        const customers = [...byCustomer.values()].sort((a, b) => b.due - a.due)
        const totalDue = customers.reduce((sum, entry) => sum + entry.due, 0)
        const udharoDue = customers.reduce((sum, entry) => sum + entry.udharo, 0)
        next = {
          title: 'Customer Due / Udharo Report',
          columns: ['Customer', 'Phone', 'Open orders', 'Total due', 'Udharo due', 'Other due'],
          rows: customers.map(entry => [
            entry.customer, entry.phone || '—', String(entry.orders), money(entry.due),
            money(entry.udharo), money(entry.due - entry.udharo),
          ]),
          summary: [
            { label: 'Customers with due', value: String(customers.length) },
            { label: 'Total due', value: money(totalDue) },
            { label: 'Udharo due', value: money(udharoDue) },
          ],
          note: 'Current outstanding balances from saved orders. Udharo due includes only orders marked Udharo: Yes.',
        }
      } else if (type === 'Inventory / Stock') {
        const [inventory, products] = await Promise.all([
          api.listEntity('inventory') as Promise<ReportRecord[]>,
          api.listEntity('products') as Promise<ReportRecord[]>,
        ])
        const rows = [
          ...inventory.map(record => [
            record.values[0] || '—', record.values[1] || '—', Number(record.values[2] || 0).toLocaleString(),
            money(amount(record.values[3])), record.values[5] || '—', 'Raw material',
          ]),
          ...products.filter(record => record.values[7] === 'Yes').map(record => [
            record.values[0] || '—', record.values[3] || '—', Number(record.values[8] || 0).toLocaleString(),
            '—', Number(record.values[8] || 0) > 0 ? 'OK' : 'Low stock', 'Finished product',
          ]),
        ]
        const inventoryValue = inventory.reduce((sum, record) => sum + amount(record.values[3]), 0)
        const lowStock = rows.filter(row => row[4] === 'Low stock').length
        next = {
          title: 'Inventory / Stock Report',
          columns: ['Item', 'Unit', 'On hand', 'Inventory value', 'Status', 'Type'],
          rows,
          summary: [
            { label: 'Stock items', value: String(rows.length) },
            { label: 'Raw material value', value: money(inventoryValue) },
            { label: 'Low stock rows', value: String(lowStock) },
          ],
          note: 'Current stock. Finished product value is not stored separately and is shown as —.',
        }
      } else {
        const profit = await api.profitReport(start, end)
        const revenue = profit.revenue
        const cost = profit.cost
        const expenseTotal = profit.expenses
        const grossProfit = profit.grossProfit
        const netProfit = profit.netProfit
        next = {
          title: 'Profit Summary',
          columns: ['Metric', 'Amount'],
          rows: [
            ['Sales revenue', money(revenue)],
            ['Catalog product cost', money(cost)],
            ['Gross profit', money(grossProfit)],
            ['Expenses', money(expenseTotal)],
            ['Net profit', money(netProfit)],
          ],
          summary: [
            { label: 'Sales revenue', value: money(revenue) },
            { label: 'Gross profit', value: money(grossProfit) },
            { label: 'Expenses', value: money(expenseTotal) },
            { label: 'Net profit', value: money(netProfit) },
          ],
          note: 'Gross profit uses catalog product cost from completed sales. Custom items have no stored cost and are excluded from catalog cost. Net profit subtracts saved expenses.',
        }
      }
      setResult(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to generate report')
    } finally {
      setLoading(false)
    }
  }

  function exportCsv() {
    if (!result) return
    const lines = [
      [result.title, periodLabel],
      result.summary.map(item => `${item.label}: ${item.value}`).join(' | '),
      result.columns.map(csvCell).join(','),
      ...result.rows.map(row => row.map(csvCell).join(',')),
      result.note,
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${result.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${start || 'all'}-${end || 'all'}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  function printReport() {
    if (!result) return
    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      setError('Please allow pop-ups to print the report')
      return
    }
    const table = `<table><thead><tr>${result.columns.map(column => `<th>${column}</th>`).join('')}</tr></thead><tbody>${result.rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    printWindow.document.write(`<html><head><title>${result.title}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}h1{font-size:22px;margin-bottom:4px}p{color:#64748b;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:11px}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left}th{background:#f1f5f9}.summary{display:flex;gap:12px;flex-wrap:wrap;margin-top:14px}.summary div{border:1px solid #e2e8f0;padding:10px;border-radius:8px}.summary b{display:block;margin-top:3px}</style></head><body><h1>${result.title}</h1><p>${periodLabel} · Generated ${new Date().toLocaleString()}</p><div class="summary">${result.summary.map(item => `<div>${item.label}<b>${item.value}</b></div>`).join('')}</div>${table}<p>${result.note}</p></body></html>`)
    printWindow.document.close()
    printWindow.focus()
    printWindow.print()
  }

  return <div className="space-y-5">
    <section className="card p-5">
      <h2 className="font-bold text-slate-900">Generate a report</h2>
      <p className="mt-1 text-sm text-slate-500">Reports are calculated from current saved ERP records. Choose a report and date range, then generate a preview.</p>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label><span className="label">Report type</span><select className="field" value={type} onChange={event => setType(event.target.value as ReportType)}>
          {reportTypes.map(report => <option key={report}>{report}</option>)}
        </select></label>
        <label><span className="label">Start date</span><input type="date" className="field" value={start} onChange={event => setStart(event.target.value)} /></label>
        <label><span className="label">End date</span><input type="date" className="field" value={end} onChange={event => setEnd(event.target.value)} /></label>
        <div className="flex items-end gap-2">
          <button type="button" className="btn-primary h-10" onClick={generate} disabled={loading}>{loading ? 'Generating...' : 'Generate'}</button>
          <button type="button" className="btn-secondary h-10" onClick={() => { setStart(monthStart()); setEnd(today()) }}>This month</button>
        </div>
      </div>
      {type === 'Customer Due / Udharo' && <p className="mt-3 text-xs text-slate-500">Due report uses current outstanding balances; date range is not applied.</p>}
      {type === 'Inventory / Stock' && <p className="mt-3 text-xs text-slate-500">Stock report uses current stock; date range is not applied.</p>}
    </section>

    {error && <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

    {result && <section className="card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{result.title}</h2>
          <p className="mt-1 text-xs text-slate-500">{periodLabel} · Generated {new Date().toLocaleString()}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={printReport}><Printer size={15}/> Print / PDF</button>
          <button type="button" className="btn-secondary" onClick={exportCsv}><FileSpreadsheet size={15}/> Excel CSV</button>
          <button type="button" className="btn-secondary" onClick={exportCsv}><Download size={15}/> CSV</button>
        </div>
      </div>
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {result.summary.map(item => <div key={item.label} className="rounded-lg bg-slate-50 p-4">
          <p className="text-sm text-slate-500">{item.label}</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{item.value}</p>
        </div>)}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-separate border-spacing-0">
          <thead className="table-head"><tr>{result.columns.map(column => <th key={column} className="whitespace-nowrap px-4 py-3 text-left">{column}</th>)}</tr></thead>
          <tbody>
            {result.rows.length === 0
              ? <tr><td colSpan={result.columns.length || 1} className="px-5 py-8 text-center text-sm text-slate-400">No rows found for this period.</td></tr>
              : result.rows.map((row, index) => <tr key={index} className="border-t border-slate-100 hover:bg-slate-50">
                {row.map((cell, cellIndex) => <td key={cellIndex} className="whitespace-nowrap px-4 py-3 text-sm">{cell}</td>)}
              </tr>)}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{result.note}</p>
    </section>}
  </div>
}
