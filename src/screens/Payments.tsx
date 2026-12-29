import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { api } from '../api'
import { PAYMENT_METHODS } from '../paymentMethods'
import Billing from './Billing'
import Udharo from './Udharo'
import Sales from './Sales'
import type { Screen } from './types'

type PaymentRecord = { id:number; values:string[]; created_at:string }
type PaymentTab = 'receipts' | 'billing' | 'udharo' | 'sales'

function tabFromLocation(): PaymentTab {
  const tab = new URLSearchParams(window.location.search).get('tab')
  if (tab === 'billing' || tab === 'udharo' || tab === 'sales') return tab
  const path = window.location.pathname.replace(/^\/|\/$/g, '').toLowerCase()
  if (path === 'billing') return 'billing'
  if (path === 'udharo') return 'udharo'
  if (path === 'sales') return 'sales'
  return 'receipts'
}

function amount(value:string|undefined) {
  const parsed=Number((value||'').replace(/[^\d.-]/g,''))
  return Number.isFinite(parsed)?parsed:0
}

function money(value:number) {
  return `Rs ${value.toLocaleString('en-IN',{maximumFractionDigits:2})}`
}

export default function Payments({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  const [records,setRecords]=useState<PaymentRecord[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [query,setQuery]=useState('')
  const [methodFilter,setMethodFilter]=useState('All')
  const [activeTab,setActiveTab]=useState<PaymentTab>(tabFromLocation)

  useEffect(()=>{
    const syncTab=()=>setActiveTab(tabFromLocation())
    window.addEventListener('popstate',syncTab)
    return ()=>window.removeEventListener('popstate',syncTab)
  },[])

  function selectTab(tab: PaymentTab) {
    setActiveTab(tab)
    const url = tab === 'receipts' ? '/payments' : `/payments?tab=${tab}`
    window.history.pushState({}, '', url)
  }

  async function load() {
    setLoading(true)
    setError('')
    try {
      setRecords(await api.listEntity('payments'))
    } catch(e) {
      setError(e instanceof Error?e.message:'Unable to load payment receipts')
    } finally {
      setLoading(false)
    }
  }

  useEffect(()=>{void load()},[])

  const totals=useMemo(()=>records.reduce<Record<string,number>>((result,record)=>{
    const method=record.values[2]||'Other'
    result[method]=(result[method]||0)+amount(record.values[3])
    return result
  },{}),[records])
  const cash=totals.Cash||0
  const digital=PAYMENT_METHODS.filter(method=>['Bank Transfer','eSewa','Khalti','Card'].includes(method))
    .reduce((sum,method)=>sum+(totals[method]||0),0)
  const allTimeTotal=Object.values(totals).reduce((sum,value)=>sum+value,0)
  const needle=query.trim().toLocaleLowerCase()
  const filtered=records.filter(record=>{
    const values=record.values
    const matchesMethod=methodFilter==='All'||values[2]===methodFilter
    const matchesQuery=!needle||values.some(value=>value.toLocaleLowerCase().includes(needle))
    return matchesMethod&&matchesQuery
  }).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)
  const methods=[...new Set([...PAYMENT_METHODS,...Object.keys(totals)])]

  const tabs: {id: PaymentTab; label: string}[] = [
    {id:'receipts',label:'Payment Receipts'},
    {id:'billing',label:'Billing / Invoices'},
    {id:'udharo',label:'Udharo'},
    {id:'sales',label:'Sales'},
  ]

  return <div className="space-y-5">
    <div className="card overflow-x-auto p-2">
      <div className="flex min-w-max gap-1">
        {tabs.map(tab=><button key={tab.id} type="button" onClick={()=>selectTab(tab.id)} className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${activeTab===tab.id?'bg-brand-600 text-white':'text-slate-600 hover:bg-slate-100'}`}>{tab.label}</button>)}
      </div>
    </div>
    {activeTab==='billing'&&<Billing />}
    {activeTab==='udharo'&&<Udharo onNavigate={onNavigate} />}
    {activeTab==='sales'&&<Sales />}
    {activeTab==='receipts'&&<div className="space-y-4">
    {error&&<div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}<button type="button" className="ml-2 font-semibold underline" onClick={load}>Retry</button></div>}
    <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
      Record collections from <b>New Order</b> or <b>Orders → Record payment</b>. Receipts are linked to their order and invoice and cannot be edited or deleted.
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="card p-4"><p className="text-sm text-slate-500">All recorded collections</p><p className="mt-1 text-xl font-bold text-slate-900">{money(allTimeTotal)}</p><p className="mt-1 text-xs text-slate-500">Across {records.length} receipts</p></div>
      <div className="card p-4"><p className="text-sm text-slate-500">Cash collected</p><p className="mt-1 text-xl font-bold text-slate-900">{money(cash)}</p></div>
      <div className="card p-4"><p className="text-sm text-slate-500">Digital collected</p><p className="mt-1 text-xl font-bold text-slate-900">{money(digital)}</p><p className="mt-1 text-xs text-slate-500">Bank transfer, eSewa, Khalti, and card</p></div>
      <div className="card p-4"><p className="text-sm text-slate-500">Cheque collected</p><p className="mt-1 text-xl font-bold text-slate-900">{money(totals.Cheque||0)}</p><p className="mt-1 text-xs text-slate-500">Track clearance with your bank</p></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries(totals).sort(([a],[b])=>a.localeCompare(b)).map(([method,value])=><div key={method} className="card flex items-center justify-between gap-3 px-4 py-3">
        <span className="text-sm text-slate-600">{method}</span><b className="text-sm text-slate-900">{money(value)}</b>
      </div>)}
    </div>
    <div className="card overflow-hidden">
      <div className="border-b border-slate-100 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-bold text-slate-900">Payment receipts</h2><p className="mt-1 text-xs text-slate-500">{filtered.length} receipts shown · totals above include all saved receipts</p></div>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search receipts</span><Search className="absolute left-3 top-2.5 text-slate-400" size={16}/>
            <input type="search" className="field w-full pl-9" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search customer, receipt, order, or reference"/>
          </label>
          <label><span className="sr-only">Filter by payment method</span><select className="field w-44" value={methodFilter} onChange={event=>setMethodFilter(event.target.value)} aria-label="Filter by payment method">
            <option>All</option>{methods.map(method=><option key={method}>{method}</option>)}
          </select></label>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1050px] border-separate border-spacing-0">
          <thead className="table-head"><tr>{['Receipt','Customer','Order / Invoice','Method','Amount','Received by','Recorded at','Reference'].map(column=><th key={column} className="whitespace-nowrap px-4 py-3 text-left">{column}</th>)}</tr></thead>
          <tbody>
            {loading?<tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">Loading payment receipts...</td></tr>
              :filtered.length===0?<tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">{records.length?'No receipts match your search.':'No payment receipts have been recorded yet.'}</td></tr>
                :filtered.map(record=>{
                  const [receipt='',customer='',method='',value='',receivedBy='',time='',order='',invoice='',reference='']=record.values
                  const recordedAt=record.created_at?new Date(record.created_at).toLocaleString():time||'—'
                  return <tr key={record.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-3 text-sm font-medium">{receipt||`Payment ${record.id}`}</td>
                    <td className="px-4 py-3 text-sm">{customer||'—'}</td>
                    <td className="px-4 py-3 text-sm">{order?<><span>{order}</span><span className="block text-xs text-slate-500">{invoice}</span></>:'Unlinked legacy record'}</td>
                    <td className="px-4 py-3 text-sm">{method||'—'}</td><td className="px-4 py-3 text-sm font-semibold">{money(amount(value))}</td>
                    <td className="px-4 py-3 text-sm">{receivedBy||'—'}</td><td className="px-4 py-3 text-sm">{recordedAt}</td><td className="px-4 py-3 text-sm">{reference||'—'}</td>
                  </tr>
                })}
          </tbody>
        </table>
      </div>
    </div>
    </div>}
  </div>
}
