import { useEffect,useState,type FormEvent } from 'react'
import { CircleDollarSign,Eye,MessageCircle,Pencil,Search,Trash2,X } from 'lucide-react'
import { api } from '../api'
import { PAYMENT_METHODS, type OrderPaymentInput } from '../paymentMethods'

type OrderRecord = {id:number;values:string[];created_at?:string;phone?:string;paymentBreakdown?:Record<string,number>}
type OrderSort = 'newest'|'oldest'|'largest'|'smallest'
type OrderDetails = Awaited<ReturnType<typeof api.orderDetails>>
type PaymentDraft = {method:string;amount:string;reference:string}
const blankPayment = ():PaymentDraft => ({method:'',amount:'',reference:''})

function whatsappPhone(value:string) {
  const digits=value.replace(/\D/g,'')
  if (!digits) return ''
  if (digits.startsWith('977')) return digits
  if (digits.startsWith('0')) return `977${digits.slice(1)}`
  if (digits.length===10) return `977${digits}`
  return digits
}

function buildWhatsappTemplate(template:string,details:OrderDetails,language:'English'|'Nepali') {
  const customer=details.customer||'Customer'
  const order=details.orderNo
  if (language==='Nepali') {
    if (template==='Order ready') return `नमस्ते ${customer}, तपाईंको अर्डर ${order} तयार भएको छ। उठाउन तयार भएपछि OM Digital Media मा सम्पर्क गर्नुहोस्।`
    if (template==='Payment received') return `नमस्ते ${customer}, अर्डर ${order} को भुक्तानी प्राप्त भएको छ। भुक्तानी भएको रकम: ${details.paid}। बाँकी रकम: ${details.due}। धन्यवाद।`
    if (template==='Delivery update') return `नमस्ते ${customer}, अर्डर ${order} को हालको स्थिति ${details.status} छ। डेलिभरी मिति: ${details.deliveryDate||'पक्का हुन बाँकी'}। डेलिभरी प्रकार: ${details.fulfilment||'पक्का हुन बाँकी'}।`
  }
  if (template==='Order ready') return `Namaste ${customer}, your order ${order} is ready. Please contact OM Digital Media when you are ready to collect it.`
  if (template==='Payment received') return `Namaste ${customer}, we have received payment for order ${order}. Paid amount: ${details.paid}. Remaining due: ${details.due}. Thank you.`
  if (template==='Delivery update') return `Namaste ${customer}, order ${order} is currently ${details.status}. Delivery date: ${details.deliveryDate||'To be confirmed'}. Fulfilment: ${details.fulfilment||'To be confirmed'}.`
  return ''
}

function amountAt(row:string[],index:number) {
  const amount=Number((row[index]||'').replace(/[^\d.-]/g,''))
  return Number.isFinite(amount)?amount:null
}

export default function Orders() {
  const [filter,setFilter]=useState('All')
  const [query,setQuery]=useState('')
  const [deliveryDate,setDeliveryDate]=useState('')
  const [sortBy,setSortBy]=useState<OrderSort>('newest')
  const [minBalance,setMinBalance]=useState('')
  const [maxBalance,setMaxBalance]=useState('')
  const [fulfilment,setFulfilment]=useState('All')
  const [apiOrders,setApiOrders]=useState<OrderRecord[]>([])
  const [loaded,setLoaded]=useState(false)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const [editId,setEditId]=useState<number|null>(null)
  const [editForm,setEditForm]=useState<string[]>([])
  const [viewDetails,setViewDetails]=useState<OrderDetails|null>(null)
  const [loadingDetails,setLoadingDetails]=useState<number|null>(null)
  const [receivingPayment,setReceivingPayment]=useState(false)
  const [paymentDrafts,setPaymentDrafts]=useState<PaymentDraft[]>([])
  const [savingPayment,setSavingPayment]=useState(false)
  const [whatsappDetails,setWhatsappDetails]=useState<OrderDetails|null>(null)
  const [whatsappPhoneValue,setWhatsappPhoneValue]=useState('')
  const [whatsappTemplate,setWhatsappTemplate]=useState('Order ready')
  const [whatsappLanguage,setWhatsappLanguage]=useState<'English'|'Nepali'>('English')
  const [whatsappMessage,setWhatsappMessage]=useState('')

  useEffect(()=>{
    api.listEntity('orders')
      .then(result=>setApiOrders(result))
      .catch(e=>setError(e instanceof Error?e.message:'Unable to load orders'))
      .finally(()=>setLoaded(true))
  },[])

  function updateSort(value:string) {
    if (value==='newest'||value==='oldest'||value==='largest'||value==='smallest') setSortBy(value)
  }

  const sourceRows=loaded?apiOrders.map(record=>({row:record.values,record})):[]
  const filteredRows=sourceRows.filter(({row,record})=>{
    const matchesStatus=filter==='All'||row[5]===filter
    const needle=query.trim().toLowerCase()
    const phoneQuery=needle.replace(/\D/g,'')
    const phone=(record?.phone||'').replace(/\D/g,'')
    const matchesPhone=phoneQuery.length>0&&phone.includes(phoneQuery)
    const matchesQuery=!needle||row.some(cell=>cell.toLowerCase().includes(needle))||matchesPhone
    const rowDate=row[3]?.slice(0,10)
    const matchesDate=!deliveryDate||(/^\d{4}-\d{2}-\d{2}$/.test(rowDate)&&rowDate===deliveryDate)
    const amount=amountAt(row,8)
    const matchesBalance=(!minBalance||amount!==null&&amount>=Number(minBalance))
      &&(!maxBalance||amount!==null&&amount<=Number(maxBalance))
    const matchesFulfilment=fulfilment==='All'||row[4]===fulfilment
    return matchesStatus&&matchesQuery&&matchesDate&&matchesBalance&&matchesFulfilment
  })
  const sortedRows=[...filteredRows].sort((a,b)=>{
    if (sortBy==='largest'||sortBy==='smallest') {
      const amountA=amountAt(a.row,6)??0
      const amountB=amountAt(b.row,6)??0
      return sortBy==='largest'?amountB-amountA:amountA-amountB
    }
    const orderTime=(record:OrderRecord|undefined,row:string[])=>{
      const createdAt=record?.created_at?Date.parse(record.created_at):NaN
      return Number.isFinite(createdAt)?createdAt:Number(row[0].replace(/\D/g,''))||0
    }
    const timeA=orderTime(a.record,a.row)
    const timeB=orderTime(b.record,b.row)
    return sortBy==='newest'?timeB-timeA:timeA-timeB
  })

  async function deleteOrder(record:OrderRecord) {
    if (!window.confirm(`Delete order ${record.values[0]} permanently?`)) return
    setError('');setMessage('')
    try {
      await api.deleteEntity('orders',record.id)
      setApiOrders(current=>current.filter(r=>r.id!==record.id))
      setMessage(`Order ${record.values[0]} deleted`)
    } catch(e) {
      setError(e instanceof Error?e.message:'Unable to delete order')
    }
  }

  function openEdit(record:OrderRecord) {
    setEditId(record.id)
    setEditForm([...record.values])
  }

  async function openDetails(record:OrderRecord,startPayment=false) {
    setError('')
    setLoadingDetails(record.id)
    try {
      const details=await api.orderDetails(record.id)
      setViewDetails(details)
      setReceivingPayment(startPayment&&amountAt([details.due],0)!==0)
      setPaymentDrafts([blankPayment()])
    } catch(e) {
      setError(e instanceof Error?e.message:'Unable to load order details')
    } finally {
      setLoadingDetails(null)
    }
  }

  async function openWhatsApp(record:OrderRecord) {
    setError('')
    setLoadingDetails(record.id)
    try {
      const details=await api.orderDetails(record.id)
      setWhatsappDetails(details)
      setWhatsappPhoneValue(details.phone||record.phone||'')
      setWhatsappTemplate('Order ready')
      setWhatsappLanguage('English')
      setWhatsappMessage(buildWhatsappTemplate('Order ready',details,'English'))
    } catch(e) {
      setError(e instanceof Error?e.message:'Unable to load WhatsApp order details')
    } finally {
      setLoadingDetails(null)
    }
  }

  function changeWhatsappTemplate(value:string) {
    setWhatsappTemplate(value)
    if (whatsappDetails) setWhatsappMessage(value==='Custom'?'':buildWhatsappTemplate(value,whatsappDetails,whatsappLanguage))
  }

  function changeWhatsappLanguage(value:string) {
    if (value!=='English'&&value!=='Nepali') return
    setWhatsappLanguage(value)
    if (whatsappDetails) setWhatsappMessage(whatsappTemplate==='Custom'?'':buildWhatsappTemplate(whatsappTemplate,whatsappDetails,value))
  }

  function changePaymentDraft(index:number,field:keyof PaymentDraft,value:string) {
    setPaymentDrafts(current=>current.map((line,lineIndex)=>lineIndex===index?{...line,[field]:value}:line))
  }

  async function savePayments(e:FormEvent) {
    e.preventDefault()
    if (!viewDetails) return
    setError('');setMessage('')
    try {
      const payments:OrderPaymentInput[]=paymentDrafts.map(line=>{
        const method=PAYMENT_METHODS.find(candidate=>candidate===line.method)
        const amount=Number(line.amount)
        if (!method) throw new Error('Choose a payment method for each amount received')
        if (!Number.isFinite(amount)||amount<=0||Math.abs(amount*100-Math.round(amount*100))>0.000001) throw new Error('Each payment must be greater than zero and have no more than two decimal places')
        return {method,amount,reference:line.reference.trim()}
      })
      const paymentPaisa=payments.reduce((sum,payment)=>sum+Math.round(payment.amount*100),0)
      const duePaisa=Math.round((amountAt([viewDetails.due],0)||0)*100)
      if (paymentPaisa>duePaisa) throw new Error('Payment cannot exceed the remaining order balance')

      setSavingPayment(true)
      try {
        await api.receiveOrderPayments(viewDetails.id,payments)
      } catch(e) {
        setError(e instanceof Error?e.message:'Unable to record payment')
        return
      }
      setReceivingPayment(false)
      setPaymentDrafts([blankPayment()])
      setMessage(`Payment recorded for ${viewDetails.orderNo}`)
      try {
        const [updatedDetails,updatedOrders]=await Promise.all([
          api.orderDetails(viewDetails.id),
          api.listEntity('orders'),
        ])
        setViewDetails(updatedDetails)
        setApiOrders(updatedOrders)
      } catch(e) {
        setError(`Payment was recorded, but order details could not be refreshed: ${e instanceof Error?e.message:'refresh failed'}`)
      }
    } catch(e) {
      setError(e instanceof Error?e.message:'Unable to record payment')
    } finally {
      setSavingPayment(false)
    }
  }

  function changeEditValue(index:number,value:string) {
    setEditForm(current=>{
      const next=current.map((item,itemIndex)=>itemIndex===index?value:item)
      if (index===7) {
        const total=amountAt(current,6)??0
        const paid=Number(value)
        next[8]=`Rs ${Math.max(total-paid,0).toLocaleString()}`
      }
      return next
    })
  }

  async function saveEdit(e:FormEvent) {
    e.preventDefault()
    if (editId===null) return
    setError('');setMessage('')
    try {
      const total=amountAt(editForm,6)??0
      const paid=amountAt(editForm,7)??0
      if (paid>total) throw new Error('Paid amount cannot exceed the order total')
      const due=total-paid
      const values=editForm.map((value,index)=>[6,7,8].includes(index)?`Rs ${Number(index===6?total:index===7?paid:due).toLocaleString()}`:value)
      values[9]=values[9]==='Yes'?'Yes':'No'
      const result=await api.updateEntity('orders',editId,values)
      setApiOrders(current=>current.map(r=>r.id===editId?{...r,values:result.values}:r))
      setEditId(null)
      setMessage('Order updated successfully')
    } catch(e) {
      setError(e instanceof Error?e.message:'Unable to update order')
    }
  }

  const columns=['Order','Customer','Item','Delivery Date','Fulfilment','Status','Total','Paid','Due','Udharo']
  const detailsPayments=viewDetails?.payments||[]
  const detailMethodTotals=detailsPayments.reduce<Record<string,number>>((totals,payment)=>{
    totals[payment.method]=(totals[payment.method]||0)+payment.amount
    return totals
  },{})
  const detailRecordedTotal=detailsPayments.reduce((sum,payment)=>sum+payment.amount,0)
  const legacyPaid=viewDetails?Math.max((amountAt([viewDetails.paid],0)||0)-detailRecordedTotal,0):0
  const detailCashTotal=detailMethodTotals.Cash||0
  const detailDigitalTotal=['Bank Transfer','eSewa','Khalti','Card'].reduce((sum,method)=>sum+(detailMethodTotals[method]||0),0)
  const detailChequeTotal=detailMethodTotals.Cheque||0
  const detailCollectionGroups:[string,number][]=[['Cash',detailCashTotal],['Digital',detailDigitalTotal],['Cheque',detailChequeTotal]]
  const editedOrder=apiOrders.find(record=>record.id===editId)
  const editedStatus=editedOrder?.values[5]||''
  const stockAlreadyDeducted=['Ready','Delivered','Picked up'].includes(editedStatus)
  const editableStatuses=editedStatus==='Ready'
    ? ['Ready','Delivered','Picked up']
    : ['Delivered','Picked up'].includes(editedStatus)?[editedStatus]:['New','Design','Printing','Ready','On hold','Picked up','Delivered']
  return <div className="space-y-4">
    {error&&<div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {message&&<div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative flex-1"><Search className="absolute left-3 top-2.5 text-slate-400" size={17}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} className="field pl-10" placeholder="Search order, customer or item"/></div>
      <label className="sr-only" htmlFor="order-delivery-date-filter">Filter by delivery date</label><input id="order-delivery-date-filter" type="date" value={deliveryDate} onChange={e=>setDeliveryDate(e.target.value)} className="field w-auto" aria-label="Filter by delivery date"/>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1"><span className="block text-xs font-medium text-slate-500">Sort by</span><select className="field w-44" value={sortBy} onChange={e=>updateSort(e.target.value)} aria-label="Sort orders"><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="largest">Largest project</option><option value="smallest">Smallest project</option></select></label>
      <label className="space-y-1"><span className="block text-xs font-medium text-slate-500">Due range</span><input className="field w-32" type="number" min="0" value={minBalance} onChange={e=>setMinBalance(e.target.value)} placeholder="Min" aria-label="Minimum due"/></label>
      <label className="space-y-1"><span className="block text-xs font-medium text-slate-500">&nbsp;</span><input className="field w-32" type="number" min="0" value={maxBalance} onChange={e=>setMaxBalance(e.target.value)} placeholder="Max" aria-label="Maximum due"/></label>
      <label className="space-y-1"><span className="block text-xs font-medium text-slate-500">Fulfilment</span><select className="field w-36" value={fulfilment} onChange={e=>setFulfilment(e.target.value)} aria-label="Filter by fulfilment"><option>All</option><option>Pickup</option><option>Delivery</option></select></label>
      <label className="space-y-1"><span className="block text-xs font-medium text-slate-500">Order status</span><select className="field w-36" value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter by order status">{['All','New','Design','Printing','Ready','On hold','Picked up','Delivered'].map(status=><option key={status}>{status}</option>)}</select></label>
    </div>
    <div className="card overflow-x-auto">
        <table className="w-full min-w-[1550px] border-separate border-spacing-0">
          <thead className="table-head"><tr>{[...columns,'Action'].map(h=><th key={h} className={`sticky top-0 z-10 whitespace-nowrap px-5 py-3 ${h==='Action'?'right-0 z-30 w-px border-l border-slate-200 bg-slate-50 text-center shadow-[-8px_0_12px_-12px_rgba(15,23,42,.35)]':''}`}>{h}</th>)}</tr></thead>
        <tbody>{!loaded?<tr><td colSpan={columns.length+1} className="px-5 py-8 text-center text-sm text-slate-400">Loading orders...</td></tr>:sortedRows.length===0?<tr><td colSpan={columns.length+1} className="px-5 py-8 text-center text-sm text-slate-400">No orders found.</td></tr>:sortedRows.map(({row:order,record})=>{
          return <tr key={record?.id||order[0]} className="border-t border-slate-100 hover:bg-slate-50">
            {order.map((cell,j)=><td key={j} className="px-5 py-4 text-sm">{j===5?<span className={`status ${cell==='Ready'?'bg-emerald-50 text-emerald-700':cell==='Printing'?'bg-amber-50 text-amber-700':'bg-blue-50 text-blue-700'}`}>{cell}</span>:j===3&&/^\d{4}-\d{2}-\d{2}/.test(cell)?cell.slice(0,10):j===7?<div><span>{cell}</span>{record?.paymentBreakdown&&Object.keys(record.paymentBreakdown).length>0&&<span className="mt-1 block max-w-[190px] whitespace-normal text-[11px] leading-4 text-slate-500">{Object.entries(record.paymentBreakdown).map(([method,value])=>`${method} Rs ${value.toLocaleString()}`).join(' · ')}</span>}</div>:cell}</td>)}
              <td className="sticky right-0 z-10 w-px whitespace-nowrap border-l border-slate-100 bg-white px-3 py-2.5 shadow-[-8px_0_12px_-12px_rgba(15,23,42,.35)]"><div className="flex flex-nowrap items-center justify-end gap-1.5">
                <button aria-label="Edit order" title="Edit order" onClick={()=>openEdit(record)} className="btn-secondary h-8 w-8 shrink-0 p-0"><Pencil size={15}/></button>
                <button aria-label="View order details" title="View order details" disabled={loadingDetails===record.id} onClick={()=>openDetails(record)} className="btn-secondary h-8 w-8 shrink-0 p-0 disabled:opacity-50"><Eye size={15}/></button>
                <button aria-label="Open WhatsApp for order" title="WhatsApp customer" disabled={loadingDetails===record.id} onClick={()=>openWhatsApp(record)} className="btn-secondary h-8 w-8 shrink-0 p-0 text-emerald-600 disabled:opacity-50"><MessageCircle size={15}/></button>
                <button aria-label="Record payment for order" title="Record payment" disabled={loadingDetails===record.id||amountAt(record.values,8)===0} onClick={()=>openDetails(record,true)} className="btn-secondary h-8 w-8 shrink-0 p-0 disabled:opacity-40"><CircleDollarSign size={15}/></button>
                <button aria-label="Delete order" title={['Ready','Delivered','Picked up'].includes(record.values[5])?'Stock has already been deducted':'Delete order'} disabled={['Ready','Delivered','Picked up'].includes(record.values[5])} onClick={()=>deleteOrder(record)} className="btn-secondary h-8 w-8 shrink-0 p-0 text-red-600 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={15}/></button>
              </div></td>
          </tr>
        })}</tbody>
      </table>
    </div>
    {editId!==null&&<div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={()=>setEditId(null)}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={e=>e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">Edit order</h2><button onClick={()=>setEditId(null)}><X size={20}/></button></div>
        {stockAlreadyDeducted&&<div role="alert" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Stock is already deducted. Order details cannot be edited or moved backward.</div>}
        <form onSubmit={saveEdit}><div className="grid gap-4 sm:grid-cols-2">{columns.map((c,i)=><div key={c}><label className="label">{c}</label>
          {c==='Fulfilment'?<select className="field" disabled={stockAlreadyDeducted} required value={editForm[i]||''} onChange={e=>setEditForm(editForm.map((v,j)=>j===i?e.target.value:v))}><option value="" disabled>Select fulfilment</option><option>Pickup</option><option>Delivery</option></select>
          :c==='Status'?<select className="field" required value={editForm[i]||''} onChange={e=>setEditForm(editForm.map((v,j)=>j===i?e.target.value:v))}><option value="" disabled>Select status</option>{editableStatuses.map(status=><option key={status}>{status}</option>)}</select>
          :c==='Udharo'?<select className="field" disabled={stockAlreadyDeducted} required value={editForm[i]==='Yes'?'Yes':'No'} onChange={e=>setEditForm(editForm.map((v,j)=>j===i?e.target.value:v))}><option>No</option><option>Yes</option></select>
          :<input className="field" disabled={stockAlreadyDeducted} type={c==='Delivery Date'?'date':['Total','Paid','Due'].includes(c)?'number':'text'} min={['Total','Paid','Due'].includes(c)?0:undefined} max={c==='Paid'?amountAt(editForm,6)??undefined:undefined} step={['Total','Paid','Due'].includes(c)?'any':undefined} placeholder={c==='Order'?'Order number':c==='Customer'?'Customer name':undefined} readOnly={c==='Item'||c==='Total'||c==='Due'||c==='Paid'} required value={c==='Delivery Date'?editForm[i]?.slice(0,10):['Total','Paid','Due'].includes(c)?amountAt(editForm,i)??'':editForm[i]||''} onChange={e=>changeEditValue(i,e.target.value)}/>}
        </div>)}</div><button className="btn-primary mt-6 w-full">Update order</button></form>
      </div>
    </div>}
    {viewDetails&&<div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={()=>setViewDetails(null)}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={e=>e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">Order {viewDetails.orderNo}</h2><button aria-label="Close order details" onClick={()=>setViewDetails(null)}><X size={20}/></button></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <section className="rounded-xl bg-slate-50 p-4">
            <h3 className="mb-3 text-sm font-bold text-slate-800">Customer details</h3>
            <p className="text-sm"><span className="text-slate-500">Name: </span>{viewDetails.customer||'—'}</p>
            <p className="mt-2 text-sm"><span className="text-slate-500">Phone: </span>{viewDetails.phone||'—'}</p>
          </section>
          <section className="rounded-xl bg-slate-50 p-4">
            <h3 className="mb-3 text-sm font-bold text-slate-800">Order details</h3>
            <p className="text-sm"><span className="text-slate-500">Delivery date: </span>{viewDetails.deliveryDate||'—'}</p>
            <p className="mt-2 text-sm"><span className="text-slate-500">Fulfilment: </span>{viewDetails.fulfilment||'—'}</p>
            <p className="mt-2 text-sm"><span className="text-slate-500">Status: </span>{viewDetails.status||'—'}</p>
            <p className="mt-2 text-sm"><span className="text-slate-500">Udharo: </span>{viewDetails.isUdharo?'Yes':'No'}</p>
          </section>
        </div>
        <div className="mt-5 grid gap-3 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-3">
          <p>Total: <b>{viewDetails.total}</b></p><p>Paid: <b>{viewDetails.paid}</b></p><p>Due: <b>{viewDetails.due}</b></p>
        </div>
        <section className="mt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-bold text-slate-900">Payment breakdown</h3><p className="text-xs text-slate-500">Each receipt is linked to this order and its invoice.</p></div>
            {amountAt([viewDetails.due],0)!==0&&!receivingPayment&&<button type="button" className="btn-primary" onClick={()=>{setPaymentDrafts([blankPayment()]);setReceivingPayment(true)}}><CircleDollarSign size={16}/> Record payment</button>}
          </div>
          {detailsPayments.length>0&&<div className="mb-3 grid gap-2 sm:grid-cols-3">
            {detailCollectionGroups.map(([label,value])=><div key={label} className="rounded-lg border border-slate-100 px-3 py-2 text-xs">
              <span className="text-slate-500">{label}</span><b className="ml-2 text-slate-800">Rs {value.toLocaleString()}</b>
            </div>)}
          </div>}
          {Object.keys(detailMethodTotals).length>0&&<div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(detailMethodTotals).map(([method,value])=><div key={method} className="rounded-lg bg-slate-50 p-3 text-sm"><span className="text-slate-500">{method}</span><b className="ml-2 text-slate-900">Rs {value.toLocaleString()}</b></div>)}
          </div>}
          {legacyPaid>0&&<p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Rs {legacyPaid.toLocaleString()} was paid before method tracking; its payment method is not recorded.</p>}
          {detailsPayments.length>0?<div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="table-head"><tr>{['Receipt','Method','Amount','Received by','Date','Reference'].map(label=><th key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
              <tbody>{detailsPayments.map(payment=><tr key={payment.id} className="border-t border-slate-100">
                <td className="px-4 py-3">{payment.receipt}</td><td className="px-4 py-3">{payment.method}</td><td className="px-4 py-3 font-semibold">Rs {payment.amount.toLocaleString()}</td>
                <td className="px-4 py-3">{payment.receivedBy||'—'}</td><td className="px-4 py-3">{payment.receivedAt?new Date(payment.receivedAt).toLocaleString():'—'}</td><td className="px-4 py-3">{payment.reference||'—'}</td>
              </tr>)}</tbody>
            </table>
          </div>:legacyPaid===0&&<p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No payments have been recorded for this order yet.</p>}
        </section>
        {receivingPayment&&<form onSubmit={savePayments} className="mt-5 rounded-xl border border-brand-200 bg-brand-50/40 p-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div><h3 className="font-bold text-slate-900">Receive payment</h3><p className="text-xs text-slate-500">Remaining balance: Rs {(amountAt([viewDetails.due],0)||0).toLocaleString()}</p></div>
            <button type="button" aria-label="Cancel receiving payment" onClick={()=>setReceivingPayment(false)}><X size={18}/></button>
          </div>
          {paymentDrafts.map((line,index)=><div key={index} className="mb-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Method</span><select className="field" required value={line.method} onChange={event=>changePaymentDraft(index,'method',event.target.value)}>
                <option value="">Select method</option>{PAYMENT_METHODS.map(method=><option key={method}>{method}</option>)}
              </select></label>
              <label><span className="label">Amount received</span><input className="field" type="number" min="0.01" step="0.01" max={amountAt([viewDetails.due],0)||undefined} required value={line.amount} onChange={event=>changePaymentDraft(index,'amount',event.target.value)} placeholder="Rs 0.00"/></label>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input className="field min-w-0 flex-1" type="text" maxLength={100} value={line.reference} onChange={event=>changePaymentDraft(index,'reference',event.target.value)} placeholder="Transaction / cheque reference (optional)"/>
              <button type="button" aria-label="Remove payment method" title="Remove payment method" onClick={()=>setPaymentDrafts(current=>current.filter((_,lineIndex)=>lineIndex!==index))} className="btn-secondary h-10 w-10 shrink-0 p-0 text-red-600"><Trash2 size={16}/></button>
            </div>
          </div>)}
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className="btn-secondary" onClick={()=>setPaymentDrafts(current=>[...current,blankPayment()])}><CircleDollarSign size={15}/> Split payment</button>
            <button type="submit" className="btn-primary" disabled={savingPayment||paymentDrafts.length===0}>{savingPayment?'Recording...':'Save payment'}</button>
          </div>
        </form>}
        <h3 className="mb-3 mt-6 font-bold text-slate-900">Items</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="table-head"><tr>{['Item','SKU','Size / unit','Qty','Rate','Amount'].map(label=><th key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
            <tbody>{viewDetails.items.length?viewDetails.items.map((item,index)=><tr key={`${item.name}-${index}`} className="border-t border-slate-100">
              <td className="px-4 py-3">{item.name}</td><td className="px-4 py-3">{item.sku||'—'}</td>
              <td className="px-4 py-3">{[item.size,item.unit].filter(Boolean).join(' / ')||'—'}</td>
              <td className="px-4 py-3">{item.qty.toLocaleString()}</td><td className="px-4 py-3">Rs {item.rate.toLocaleString()}</td>
              <td className="px-4 py-3">Rs {(item.qty*item.rate).toLocaleString()}</td>
            </tr>):<tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">{viewDetails.itemSummary||'No item details available.'}</td></tr>}</tbody>
          </table>
        </div>
      </div>
    </div>}
    {whatsappDetails&&<div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={()=>setWhatsappDetails(null)}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={e=>e.stopPropagation()}>
        <div className="mb-5 flex items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold text-slate-900">WhatsApp order {whatsappDetails.orderNo}</h2><p className="mt-1 text-xs text-slate-500">Compose a message, then WhatsApp will open for you to review and send.</p></div>
          <button aria-label="Close WhatsApp composer" onClick={()=>setWhatsappDetails(null)}><X size={20}/></button>
        </div>
        <label className="label" htmlFor="whatsapp-phone">Customer phone</label>
        <input id="whatsapp-phone" className="field" type="tel" value={whatsappPhoneValue} onChange={e=>setWhatsappPhoneValue(e.target.value)} placeholder="98XXXXXXXX"/>
        <label className="label mt-4" htmlFor="whatsapp-template">Message template</label>
        <select id="whatsapp-template" className="field" value={whatsappTemplate} onChange={e=>changeWhatsappTemplate(e.target.value)}>
          <option>Order ready</option><option>Payment received</option><option>Delivery update</option><option>Custom</option>
        </select>
        <label className="label mt-4" htmlFor="whatsapp-language">Language</label>
        <select id="whatsapp-language" className="field" value={whatsappLanguage} onChange={e=>changeWhatsappLanguage(e.target.value)}>
          <option>English</option><option>Nepali</option>
        </select>
        <label className="label mt-4" htmlFor="whatsapp-message">Message</label>
        <textarea id="whatsapp-message" className="field min-h-32 resize-y" value={whatsappMessage} onChange={e=>setWhatsappMessage(e.target.value)} required/>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={()=>setWhatsappDetails(null)}>Cancel</button>
          <button type="button" className="btn-primary" disabled={whatsappPhone(whatsappPhoneValue).length<8||!whatsappMessage.trim()} onClick={()=>window.open(`https://wa.me/${whatsappPhone(whatsappPhoneValue)}?text=${encodeURIComponent(whatsappMessage)}`,'_blank','noopener,noreferrer')}><MessageCircle size={16}/> Open WhatsApp</button>
        </div>
      </div>
    </div>}
  </div>
}
