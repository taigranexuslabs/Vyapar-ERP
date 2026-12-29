import { useEffect, useMemo, useState } from 'react'
import { Eye, Search, X } from 'lucide-react'
import { api } from '../api'
import type { Screen } from './types'

type OrderRecord = { id:number; values:string[]; created_at?:string; phone?:string }
type OpeningRecord = { id:number; values:string[]; created_at?:string }
type DueOrder = { id:number; orderNo:string; createdAt:string; total:number; paid:number; due:number; status:string }
type CustomerLedger = { key:string; customer:string; phone:string; balance:number; orders:DueOrder[] }

function amount(value:string|undefined) {
  const parsed=Number((value||'').replace(/[^\d.-]/g,''))
  return Number.isFinite(parsed)?parsed:0
}

function daysSince(value:string) {
  const parsed=Date.parse(value)
  if (!Number.isFinite(parsed)) return null
  const date=new Date(parsed)
  date.setHours(0,0,0,0)
  const today=new Date()
  today.setHours(0,0,0,0)
  return Math.max(0,Math.floor((today.getTime()-date.getTime())/86400000))
}

function agingLabel(days:number|null) {
  if (days===null) return 'Unknown'
  if (days<=7) return '0-7 days'
  if (days<=30) return '8-30 days'
  if (days<=60) return '31-60 days'
  return '60+ days'
}

function formatDate(value:string) {
  const parsed=Date.parse(value)
  return Number.isFinite(parsed)?new Date(parsed).toLocaleDateString():'Date unavailable'
}

export default function Udharo({onNavigate}:{onNavigate:(screen:Screen)=>void}) {
  const [orders,setOrders]=useState<OrderRecord[]>([])
  const [openings,setOpenings]=useState<OpeningRecord[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [query,setQuery]=useState('')
  const [selected,setSelected]=useState<CustomerLedger|null>(null)

  useEffect(()=>{
    Promise.all([api.listEntity('orders'),api.listEntity('udharo')])
      .then(([orderRows,openingRows])=>{setOrders(orderRows);setOpenings(openingRows)})
      .catch(e=>setError(e instanceof Error?e.message:'Unable to load order balances'))
      .finally(()=>setLoading(false))
  },[])

  const ledger=useMemo(()=>{
    const customers=new Map<string,CustomerLedger>()
    for (const order of orders) {
      const values=order.values
      if (values[9]!=='Yes') continue
      const total=amount(values[6])
      const paid=amount(values[7])
      const due=Math.max(0,values[8]===undefined?total-paid:amount(values[8]))
      if (due<=0) continue

      const customer=(values[1]||'Unknown customer').trim()||'Unknown customer'
      const phone=(order.phone||'').trim()
      const phoneDigits=phone.replace(/\D/g,'')
      const key=phoneDigits?`phone:${phoneDigits}`:`name:${customer.toLocaleLowerCase()}`
      const entry=customers.get(key)||{key,customer,phone,balance:0,orders:[]}
      if (!entry.phone&&phone) entry.phone=phone
      entry.balance+=due
      entry.orders.push({
        id:order.id,
        orderNo:values[0]||`Order ${order.id}`,
        createdAt:order.created_at||'',
        total,
        paid,
        due,
        status:values[5]||'',
      })
      customers.set(key,entry)
    }

    for(const opening of openings){
      const customer=(opening.values[0]||'Unknown customer').trim()
      const phone=(opening.values[1]||'').trim()
      const balance=amount(opening.values[2])
      if(balance<=0)continue
      const phoneDigits=phone.replace(/\D/g,'')
      const key=phoneDigits?`phone:${phoneDigits}`:`name:${customer.toLocaleLowerCase()}`
      const entry=customers.get(key)||{key,customer,phone,balance:0,orders:[]}
      entry.balance+=balance
      entry.orders.push({id:opening.id,orderNo:`Opening balance ${opening.id}`,createdAt:opening.values[3]||opening.created_at||'',total:balance,paid:0,due:balance,status:'Opening balance'})
      customers.set(key,entry)
    }
    return [...customers.values()]
      .map(entry=>({...entry,orders:entry.orders.sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))}))
      .sort((a,b)=>b.balance-a.balance)
  },[orders,openings])

  const normalizedQuery=query.trim().toLocaleLowerCase()
  const phoneQuery=normalizedQuery.replace(/\D/g,'')
  const filtered=ledger.filter(entry=>{
    const matchesText=entry.customer.toLocaleLowerCase().includes(normalizedQuery)
      ||entry.phone.toLocaleLowerCase().includes(normalizedQuery)
    const matchesPhone=phoneQuery.length>0&&entry.phone.replace(/\D/g,'').includes(phoneQuery)
    return !normalizedQuery||matchesText||matchesPhone
  })
  const totalDue=ledger.reduce((sum,entry)=>sum+entry.balance,0)
  const dueOrderCount=ledger.reduce((sum,entry)=>sum+entry.orders.length,0)

  return <div className="space-y-4">
    {error&&<div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="card p-4"><p className="text-sm text-slate-500">Outstanding balance</p><p className="mt-1 text-2xl font-bold text-slate-900">Rs {totalDue.toLocaleString()}</p></div>
      <div className="card p-4"><p className="text-sm text-slate-500">Customers with due</p><p className="mt-1 text-2xl font-bold text-slate-900">{ledger.length}<span className="ml-2 text-sm font-normal text-slate-500">across {dueOrderCount} orders</span></p></div>
    </div>
    <div className="card overflow-hidden">
      <div className="border-b border-slate-100 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-bold text-slate-900">Udharo Credit Ledger</h2><p className="text-xs text-slate-500">Only orders marked Udharo: Yes are included. Update payments or this choice in Orders.</p></div>
          <span className="text-xs text-slate-500">{filtered.length} customers found</span>
        </div>
        <label className="relative mt-4 block max-w-xl">
          <span className="sr-only">Search customers by name or phone</span>
          <Search className="absolute left-3 top-2.5 text-slate-400" size={16}/>
          <input type="search" value={query} onChange={e=>setQuery(e.target.value)} className="field w-full pl-9" placeholder="Search customer or phone number"/>
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[850px] border-separate border-spacing-0">
          <thead className="table-head"><tr>{['Customer','Phone','Open orders','Balance','Oldest due','Credit limit','Action'].map(column=><th key={column} className="whitespace-nowrap px-4 py-3 text-left">{column}</th>)}</tr></thead>
          <tbody>
            {loading?<tr><td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-400">Loading order balances...</td></tr>
              :filtered.length===0?<tr><td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-400">{ledger.length?'No customers match your search.':'No outstanding order balances.'}</td></tr>
              :filtered.map(entry=>{
                const oldest=entry.orders[0]
                const age=daysSince(oldest.createdAt)
                return <tr key={entry.key} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3 text-sm font-medium">{entry.customer}</td>
                  <td className="px-4 py-3 text-sm">{entry.phone||'—'}</td>
                  <td className="px-4 py-3 text-sm">{entry.orders.length}</td>
                  <td className="px-4 py-3 text-sm font-semibold">Rs {entry.balance.toLocaleString()}</td>
                  <td className="px-4 py-3 text-sm">{oldest?`${agingLabel(age)} · ${formatDate(oldest.createdAt)}`:'—'}</td>
                  <td className="px-4 py-3 text-sm text-slate-500">Not set</td>
                  <td className="px-4 py-3 text-sm"><button type="button" className="btn-secondary h-8 px-3" onClick={()=>setSelected(entry)}><Eye size={15}/>View</button></td>
                </tr>
              })}
          </tbody>
        </table>
      </div>
    </div>
    {selected&&<div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={()=>setSelected(null)}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={e=>e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold text-slate-900">{selected.customer}</h2><p className="text-sm text-slate-500">{selected.phone||'No phone on record'} · Balance due Rs {selected.balance.toLocaleString()}</p></div>
          <button type="button" aria-label="Close customer ledger details" onClick={()=>setSelected(null)}><X size={20}/></button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="table-head"><tr>{['Order','Date','Status','Total','Paid','Due','Age'].map(column=><th key={column} className="px-4 py-3">{column}</th>)}</tr></thead>
            <tbody>{selected.orders.map(order=><tr key={order.id} className="border-t border-slate-100">
              <td className="px-4 py-3">{order.orderNo}</td><td className="px-4 py-3">{formatDate(order.createdAt)}</td>
              <td className="px-4 py-3">{order.status||'—'}</td><td className="px-4 py-3">Rs {order.total.toLocaleString()}</td>
              <td className="px-4 py-3">Rs {order.paid.toLocaleString()}</td><td className="px-4 py-3 font-semibold">Rs {order.due.toLocaleString()}</td>
              <td className="px-4 py-3">{agingLabel(daysSince(order.createdAt))}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500">Paid and due amounts can only be changed from the Orders tab.</p>
          <button type="button" className="btn-primary" onClick={()=>onNavigate('Orders')}>Go to Orders</button>
        </div>
      </div>
    </div>}
  </div>
}
