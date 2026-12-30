import { useEffect, useMemo, useState } from 'react'
import { Eye, MessageCircle, Pencil, Printer, Search, X } from 'lucide-react'
import { api } from '../api'
import defaultLogoUrl from '../../Logo2.png'

type BillingRecord = { id:number; values:string[]; created_at?:string }
type Details = Awaited<ReturnType<typeof api.orderDetails>>
type Company = { name:string; phone:string; address:string; pan:string; vat:string; logo:string }
const emptyCompany: Company = { name:'OM Digital Media', phone:'', address:'', pan:'', vat:'', logo:'' }
const money=(value:string|number)=>{const n=Number(String(value).replace(/[^\d.-]/g,''));return Number.isFinite(n)?n:0}
const format=(value:number)=>`Rs ${value.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`
const invoiceNo=(id:number)=>`INV-${String(id).padStart(6,'0')}`
const orderIdFromInvoice=(invoice:string)=>{const match=invoice.match(/^INV-(\d+)$/i);return match?Number(match[1]):null}
const whatsappPhone=(value:string)=>{const d=value.replace(/\D/g,'');if(!d)return '';if(d.startsWith('977'))return d;if(d.startsWith('0'))return `977${d.slice(1)}`;if(d.length===10)return `977${d}`;return d}

export default function Billing(){
  const [records,setRecords]=useState<BillingRecord[]>([])
  const [company,setCompany]=useState<Company>(emptyCompany)
  const [selected,setSelected]=useState<number|null>(null)
  const [details,setDetails]=useState<Details|null>(null)
  const [query,setQuery]=useState('')
  const [loaded,setLoaded]=useState(false)
  const [loadingDetails,setLoadingDetails]=useState(false)
  const [previewOpen,setPreviewOpen]=useState(false)
  const [statusEdit,setStatusEdit]=useState<BillingRecord|null>(null)
  const [status,setStatus]=useState('Issued')
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')

  useEffect(()=>{
    Promise.all([api.listEntity('billing'),api.settings()])
      .then(([billing,settings])=>{
        setRecords(billing as BillingRecord[])
        const saved=settings.company&&typeof settings.company==='object'?settings.company as Partial<Company>:{}
        setCompany({...emptyCompany,...saved})
      })
      .catch(e=>setError(e instanceof Error?e.message:'Unable to load invoices'))
      .finally(()=>setLoaded(true))
  },[])

  useEffect(()=>{
    if(!selected){setDetails(null);return}
    setLoadingDetails(true)
    api.orderDetails(selected).then(setDetails).catch(e=>setError(e instanceof Error?e.message:'Unable to load invoice')).finally(()=>setLoadingDetails(false))
  },[selected])

  const filtered=useMemo(()=>{
    const needle=query.trim().toLowerCase()
    return [...records].sort((a,b)=>b.id-a.id).filter(r=>!needle||r.values.join(' ').toLowerCase().includes(needle))
  },[records,query])
  const selectedRecord=records.find(r=>orderIdFromInvoice(r.values[0])===selected)
  const tax=details?.tax
  const subtotal=tax?.subtotal??money(details?.total||0)
  const discount=tax?.discount??0
  const taxable=tax?.taxable??subtotal-discount
  const vatRate=tax?.vatRate??0
  const vat=tax?.vat??0
  const grandTotal=tax?.grandTotal??money(details?.total||0)
  const paid=money(details?.paid||0)
  const due=money(details?.due||0)
  const invoiceDate=selectedRecord?.values[2]||details?.deliveryDate||''

  function openInvoice(record:BillingRecord){
    const id=orderIdFromInvoice(record.values[0])
    if(!id){setError('This invoice has no linked order');return}
    setError('')
    setSelected(id)
    setPreviewOpen(true)
  }
  function printInvoice(){window.print()}
  function pdfAndWhatsApp(){
    if(!details)return
    const popup=window.open('about:blank','_blank')
    window.print()
    const phone=whatsappPhone(details.phone)
    const message=`Namaste ${details.customer||'Customer'}, your invoice ${invoiceNo(details.id)} is ready. Grand total: ${format(grandTotal)}. Balance due: ${format(due)}. Please attach the saved PDF to this chat.`
    const url=phone?`https://wa.me/${phone}?text=${encodeURIComponent(message)}`:`https://wa.me/?text=${encodeURIComponent(message)}`
    if(popup)popup.location.href=url
    else window.open(url,'_blank','noopener,noreferrer')
  }
  async function saveStatus(){
    if(!statusEdit)return
    setError('');setMessage('')
    try{
      const values=[...statusEdit.values]
      values[6]=status
      await api.updateEntity('billing',statusEdit.id,values)
      setRecords(current=>current.map(r=>r.id===statusEdit.id?{...r,values}:r))
      setStatusEdit(null)
      setMessage(`Invoice ${values[0]} status updated`)
    }catch(e){setError(e instanceof Error?e.message:'Unable to update invoice status')}
  }

  return <div className="space-y-5">
    <style>{`@media print{body{background:#fff!important}body *{visibility:hidden!important}.no-print{display:none!important}#billing-invoice,#billing-invoice *{visibility:visible!important}#billing-invoice{position:absolute;left:0;top:0;width:100%;border:0!important;box-shadow:none!important;padding:0!important}}`}</style>
    {error&&<div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div>}
    {message&&<div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}
    <div className="card overflow-hidden">
      <div className="border-b border-slate-100 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Billing / Invoices</h2><p className="text-xs text-slate-500">{filtered.length} records found</p></div></div>
        <div className="mt-4"><label className="relative block w-full sm:max-w-xl"><span className="sr-only">Search invoices</span><Search className="absolute left-3 top-2.5 text-slate-400" size={16}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} className="field pl-9" placeholder="Search invoices..."/></label></div>
      </div>
      <div className="overflow-x-auto"><table className="min-w-[1050px] w-full border-separate border-spacing-0">
        <thead className="table-head"><tr>{['Invoice','Customer','Date','Amount','Paid','Due','Status','Actions'].map(c=> <th key={c} className={`whitespace-nowrap px-4 py-3 ${c==='Actions'?'sticky right-0 z-30 border-l border-slate-200 bg-slate-50 text-center':''}`}>{c}</th>)}</tr></thead>
        <tbody>{!loaded?<tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">Loading invoices...</td></tr>:filtered.length===0?<tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">No invoices found.</td></tr>:filtered.map(record=> <tr key={record.id} className="border-t border-slate-100 hover:bg-slate-50">
          {record.values.slice(0,7).map((cell,index)=> <td key={index} className="whitespace-nowrap px-4 py-3 text-sm">{index===6?<span className={`status ${cell==='Paid'?'bg-emerald-50 text-emerald-700':cell==='Void'?'bg-red-50 text-red-700':'bg-blue-50 text-blue-700'}`}>{cell}</span>:cell||'—'}</td>)}
          <td className="sticky right-0 z-10 whitespace-nowrap border-l border-slate-100 bg-white px-3 py-2.5"><div className="flex justify-end gap-1.5">
            <button aria-label="Change invoice status" title="Change invoice status" className="btn-secondary h-8 w-8 p-0" onClick={()=>{setStatusEdit(record);setStatus(record.values[6]||'Issued')}}><Pencil size={15}/></button>
            <button aria-label="Print invoice" title="Print invoice" className="btn-primary h-8 w-8 p-0" onClick={()=>openInvoice(record)}><Printer size={15}/></button>
            <button aria-label="View invoice" title="View invoice" className="btn-secondary h-8 w-8 p-0" onClick={()=>openInvoice(record)}><Eye size={15}/></button>
          </div></td>
        </tr>)}</tbody>
      </table></div>
    </div>

    {previewOpen&&<div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4 sm:p-8" onMouseDown={()=>setPreviewOpen(false)}>
      <div className="mx-auto max-w-[940px]" onMouseDown={e=>e.stopPropagation()}>
        <div className="no-print mb-3 flex flex-wrap justify-between gap-2 rounded-xl bg-white p-3"><div className="flex gap-2"><button onClick={printInvoice} className="btn-secondary"><Printer size={17}/>Print / Save PDF</button><button onClick={pdfAndWhatsApp} className="btn-primary"><MessageCircle size={17}/>PDF + WhatsApp</button></div><button onClick={()=>setPreviewOpen(false)} className="btn-secondary h-10 w-10 p-0"><X size={18}/></button></div>
        {loadingDetails?<div className="card p-10 text-center text-sm text-slate-400">Loading invoice...</div>:details&&<article id="billing-invoice" className="card bg-white p-8 text-slate-800 print:p-0">
          <div className="flex flex-wrap justify-between gap-6 border-b-2 border-slate-900 pb-5"><div className="flex items-start gap-4"><img src={company.logo||defaultLogoUrl} alt={`${company.name||'Company'} logo`} className="h-20 w-20 object-contain"/><div><h2 className="text-2xl font-black uppercase text-slate-950">{company.name||'Company name'}</h2><p className="mt-2 max-w-sm whitespace-pre-line text-sm text-slate-600">{company.address||'Address not set'}{company.phone?`\n${company.phone}`:''}</p></div></div><div className="text-right"><p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">Tax Invoice</p><h3 className="mt-2 text-xl font-bold">{invoiceNo(details.id)}</h3><p className="mt-1 text-sm text-slate-500">Invoice date: {invoiceDate||'—'}</p></div></div>
          <div className="grid gap-5 border-b border-slate-200 py-5 sm:grid-cols-2"><div><p className="text-[10px] font-bold uppercase text-slate-400">Bill to</p><p className="mt-2 text-base font-bold">{details.customer||'Customer'}</p><p className="mt-1 text-sm text-slate-600">{details.phone||'Phone not available'}</p></div><div className="sm:text-right"><p className="text-[10px] font-bold uppercase text-slate-400">Supplier registration</p><p className="mt-2 text-sm"><b>PAN:</b> {company.pan||'Not set'}</p><p className="mt-1 text-sm"><b>VAT No:</b> {company.vat||'Not VAT registered'}</p><p className="mt-1 text-sm"><b>Order:</b> {details.orderNo}</p></div></div>
          <div className="overflow-x-auto py-5"><table className="w-full text-left text-sm"><thead><tr className="border-y border-slate-300 text-[10px] uppercase text-slate-500"><th className="py-2 pr-3">Description</th><th className="py-2 px-2 text-right">Qty</th><th className="py-2 px-2 text-right">Rate</th><th className="py-2 pl-2 text-right">Amount</th></tr></thead><tbody>{details.items.map((item,index)=><tr key={index} className="border-b border-slate-100"><td className="py-3 pr-3"><b>{item.name}</b>{item.sku&&<span className="ml-2 text-xs text-slate-400">{item.sku}</span>}{item.size&&<span className="block text-xs text-slate-500">{item.size}</span>}</td><td className="py-3 px-2 text-right">{item.qty} {item.unit}</td><td className="py-3 px-2 text-right">{format(item.rate)}</td><td className="py-3 pl-2 text-right font-semibold">{format(item.qty*item.rate)}</td></tr>)}</tbody></table></div>
          <div className="grid gap-6 sm:grid-cols-[1fr_300px]"><div className="text-xs text-slate-500"><p className="font-bold uppercase text-slate-400">Terms</p><p className="mt-2">Goods/services once supplied are not returnable except where required by law.</p>{!tax&&<p className="mt-3 font-semibold text-amber-700">Legacy order — tax was not captured at creation.</p>}</div><div className="space-y-2 text-sm"><div className="flex justify-between"><span>Subtotal</span><b>{format(subtotal)}</b></div><div className="flex justify-between"><span>Discount</span><b>- {format(discount)}</b></div><div className="flex justify-between"><span>Taxable amount</span><b>{format(taxable)}</b></div><div className="flex justify-between"><span>VAT ({vatRate}%)</span><b>{format(vat)}</b></div><div className="flex justify-between border-t-2 border-slate-900 pt-3 text-base"><span className="font-bold">Grand total</span><b>{format(grandTotal)}</b></div><div className="flex justify-between text-emerald-700"><span>Amount paid</span><b>{format(paid)}</b></div><div className="flex justify-between text-red-700"><span>Balance due</span><b>{format(due)}</b></div></div></div>
          <div className="mt-8 border-t border-slate-200 pt-4 text-center text-xs text-slate-400"><p>Thank you for your business.</p><p className="mt-1">This invoice is generated by Vyapar ERP.</p></div>
        </article>}
      </div>
    </div>}

    {statusEdit&&<div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"><div className="w-full max-w-sm rounded-2xl bg-white p-5"><div className="mb-4 flex justify-between"><h2 className="font-bold">Change invoice status</h2><button onClick={()=>setStatusEdit(null)}><X size={18}/></button></div><label><span className="label">Status</span><select className="field" value={status} onChange={e=>setStatus(e.target.value)}><option>Issued</option><option>Paid</option><option>Void</option></select></label><button onClick={saveStatus} className="btn-primary mt-5 w-full">Update status</button></div></div>}
  </div>
}
