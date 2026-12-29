import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { api, type SalesData } from '../api'

function kathmanduDate(date:Date) {
  const parts=new Intl.DateTimeFormat('en-US',{
    timeZone:'Asia/Kathmandu',
    year:'numeric',
    month:'2-digit',
    day:'2-digit',
  }).formatToParts(date)
  const part=(type:string)=>parts.find(value=>value.type===type)?.value||''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function money(value:number) {
  return `Rs ${value.toLocaleString('en-IN',{maximumFractionDigits:2})}`
}

function completedAtLabel(value:string) {
  const date=new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-NP',{
      timeZone:'Asia/Kathmandu',
      dateStyle:'medium',
      timeStyle:'short',
    }).format(date)
}

export default function Sales() {
  const [selectedDate,setSelectedDate]=useState('')
  const [data,setData]=useState<SalesData>({sales:[],products:[]})
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [query,setQuery]=useState('')
  const [retry,setRetry]=useState(0)

  useEffect(()=>{
    let active=true
    setLoading(true)
    setError('')
    api.sales(selectedDate)
      .then(result=>{
        if (active) setData(result)
      })
      .catch(e=>{
        if (!active) return
        setData({sales:[],products:[]})
        setError(e instanceof Error?e.message:'Unable to load sales')
      })
      .finally(()=>{
        if (active) setLoading(false)
      })
    return ()=>{active=false}
  },[selectedDate,retry])

  const filteredSales=useMemo(()=>{
    const needle=query.trim().toLocaleLowerCase()
    return data.sales.filter(sale=>!needle||[
      sale.invoiceNo,
      sale.orderNo,
      sale.customer,
      sale.itemSummary,
      sale.status,
    ].some(value=>value.toLocaleLowerCase().includes(needle)))
  },[data.sales,query])

  const totalSales=data.sales.reduce((sum,sale)=>sum+sale.total,0)
  const totalReceived=data.sales.reduce((sum,sale)=>sum+sale.paid,0)
  const totalDue=data.sales.reduce((sum,sale)=>sum+sale.due,0)

  return <div className="space-y-5">
    {error&&<div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
      {error}<button type="button" className="ml-2 font-semibold underline" onClick={()=>setRetry(value=>value+1)}>Retry</button>
    </div>}
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-5">
        <div>
          <h2 className="font-bold text-slate-900">Completed sales</h2>
          <p className="mt-1 text-xs text-slate-500">Automatically from Delivered and Picked up orders. Leave the date blank for all completed sales. Collections are recorded separately in Payments.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1">
            <span className="block text-xs font-medium text-slate-500">Completion date (optional)</span>
            <input type="date" className="field w-auto" value={selectedDate} onChange={event=>setSelectedDate(event.target.value)} />
          </label>
          <button type="button" className="btn-secondary h-10" onClick={()=>setSelectedDate(kathmanduDate(new Date()))}>Today</button>
          <button type="button" className="btn-secondary h-10" onClick={()=>setSelectedDate('')}>All dates</button>
        </div>
      </div>
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Sales total</p><p className="mt-1 text-xl font-bold text-slate-900">{money(totalSales)}</p></div>
        <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Completed orders</p><p className="mt-1 text-xl font-bold text-slate-900">{data.sales.length}</p></div>
        <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Paid on these orders</p><p className="mt-1 text-xl font-bold text-slate-900">{money(totalReceived)}</p></div>
        <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Still due</p><p className="mt-1 text-xl font-bold text-slate-900">{money(totalDue)}</p></div>
      </div>
      <div className="border-b border-slate-100 p-4">
        <label className="relative block max-w-xl">
          <span className="sr-only">Search completed sales</span>
          <Search className="absolute left-3 top-2.5 text-slate-400" size={16}/>
          <input type="search" className="field w-full pl-9" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search invoice, order, customer, or item"/>
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1050px] border-separate border-spacing-0">
          <thead className="table-head"><tr>{['Invoice','Order','Customer','Items','Completed at','Total','Paid','Due','Status'].map(column=><th key={column} className="whitespace-nowrap px-4 py-3 text-left">{column}</th>)}</tr></thead>
          <tbody>
            {loading
              ? <tr><td colSpan={9} className="px-5 py-8 text-center text-sm text-slate-400">Loading completed sales...</td></tr>
              : filteredSales.length===0
                ? <tr><td colSpan={9} className="px-5 py-8 text-center text-sm text-slate-400">{data.sales.length?'No sales match your search.':'No completed sales for this date.'}</td></tr>
                : filteredSales.map(sale=><tr key={sale.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3 text-sm font-medium">{sale.invoiceNo}</td>
                  <td className="px-4 py-3 text-sm">{sale.orderNo}</td>
                  <td className="px-4 py-3 text-sm">{sale.customer||'—'}</td>
                  <td className="max-w-[360px] whitespace-normal px-4 py-3 text-sm">{sale.itemSummary||'—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm">{completedAtLabel(sale.completedAt)}</td>
                  <td className="px-4 py-3 text-sm font-semibold">{money(sale.total)}</td>
                  <td className="px-4 py-3 text-sm">{money(sale.paid)}</td>
                  <td className="px-4 py-3 text-sm">{money(sale.due)}</td>
                  <td className="px-4 py-3 text-sm">{sale.status}</td>
                </tr>)}
          </tbody>
        </table>
      </div>
    </section>

    <section className="card overflow-hidden">
      <div className="border-b border-slate-100 p-5">
        <h2 className="font-bold text-slate-900">Catalog product sales</h2>
        <p className="text-xs text-slate-500">Product quantities, revenue, cost, and gross profit for the selected date, or all completed sales when no date is selected. Custom items appear in completed sales above.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] border-separate border-spacing-0">
          <thead className="table-head"><tr>{['Product','SKU','Quantity sold','Revenue','Cost','Gross profit'].map(column=><th key={column} className="whitespace-nowrap px-4 py-3 text-left">{column}</th>)}</tr></thead>
          <tbody>
            {loading
              ? <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">Loading product sales...</td></tr>
              : data.products.length===0
                ? <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">No catalog products were sold in completed orders on this date.</td></tr>
                : [...data.products].sort((a,b)=>b.revenue-a.revenue).map(product=><tr key={product.sku||product.product} className="border-t border-slate-100">
                  <td className="px-4 py-3 text-sm">{product.product}</td>
                  <td className="px-4 py-3 text-sm">{product.sku||'—'}</td>
                  <td className="px-4 py-3 text-sm">{product.quantity.toLocaleString()} {product.unit}</td>
                  <td className="px-4 py-3 text-sm">{money(product.revenue)}</td>
                  <td className="px-4 py-3 text-sm">{money(product.cost)}</td>
                  <td className="px-4 py-3 text-sm">{money(product.profit)}</td>
                </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  </div>
}
