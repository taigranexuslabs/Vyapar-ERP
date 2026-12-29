import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, CloudUpload, Download, FileSpreadsheet, RotateCcw, Upload, X } from 'lucide-react'
import * as XLSX from 'xlsx'
import { api } from '../api'

type ImportType='Customers'|'Products'|'Opening stock'|'Opening udharo'|'Opening vendor balances'|'Old tracker data'
type Row=Record<string,string|number|null>
type ErrorRow={row:number;error:string}
type History={id:number;values:string[]}
const types:ImportType[]=['Customers','Products','Opening stock','Opening udharo','Opening vendor balances','Old tracker data']
const fields:Record<ImportType,string[]>={
  Customers:['name','phone','optIn'],
  Products:['name','sku','category','unit','costPrice','sellingPrice','status','trackStock','stock'],
  'Opening stock':['item','unit','quantity','value','reorder','lengthPerRoll','lengthUnit'],
  'Opening udharo':['customer','phone','balance','date'],
  'Opening vendor balances':['vendor','phone','toPay','paid','lastBill'],
  'Old tracker data':['name','phone','optIn'],
}
const aliases:Record<string,string[]>={
  name:['name','customer name','customer','full name'],phone:['phone','mobile','mobile number','phone number','contact'],optIn:['opt in','optin','whatsapp opt in'],
  customer:['customer','customer name','name','party'],vendor:['vendor','vendor name','supplier','name'],toPay:['to pay','balance','opening balance','amount','due'],paid:['paid','paid amount'],lastBill:['last bill','bill date'],
  item:['item','item name','inventory item','product'],unit:['unit','measurement'],quantity:['quantity','qty','on hand','opening stock'],value:['value','inventory value','total value'],reorder:['reorder','reorder level','minimum stock'],
  lengthPerRoll:['length per roll','roll length'],lengthUnit:['length unit','roll length unit'],sku:['sku','code','product code'],category:['category','type'],costPrice:['cost price','cost','unit cost'],sellingPrice:['selling price','selling','rate','price'],status:['status','active status'],trackStock:['track stock','tracked','stock tracking'],stock:['stock','stock on hand','opening stock'],balance:['balance','opening balance','amount','due'],date:['date','balance date','opening date'],
}
const normalize=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,'')
const fieldLabel=(field:string)=>field.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase())
const displayDate=(value:string)=>{const d=Date.parse(value);return Number.isFinite(d)?new Date(d).toLocaleDateString():value||'—'}

export default function Import(){
  const [type,setType]=useState<ImportType>('Customers')
  const [fileName,setFileName]=useState('')
  const [dragActive,setDragActive]=useState(false)
  const fileInputRef=useRef<HTMLInputElement>(null)
  const [headers,setHeaders]=useState<string[]>([])
  const [rawRows,setRawRows]=useState<Row[]>([])
  const [mapping,setMapping]=useState<Record<string,string>>({})
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const [committing,setCommitting]=useState(false)
  const [history,setHistory]=useState<History[]>([])
  const [historyLoaded,setHistoryLoaded]=useState(false)
  const [serverErrors,setServerErrors]=useState<ErrorRow[]>([])

  useEffect(()=>{api.listEntity('import').then(r=>setHistory(r as History[])).catch(e=>setError(e instanceof Error?e.message:'Unable to load import history')).finally(()=>setHistoryLoaded(true))},[])
  const targetFields=fields[type]
  const mappedRows=useMemo(()=>rawRows.map(row=>{
    const output:Row={}
    targetFields.forEach(field=>{
      const header=mapping[field]
      output[field]=header?row[header]??'':''
    })
    return output
  }),[rawRows,mapping,type])
  const validation=useMemo(()=>{
    const errors:ErrorRow[]=[]
    mappedRows.forEach((row,index)=>{
      const text=(key:string)=>String(row[key]??'').trim()
      const num=(key:string)=>Number(String(row[key]??'').replace(/[^\d.-]/g,''))
      if(type==='Customers'||type==='Old tracker data'){
        if(text('name').length<2||text('phone').replace(/\D/g,'').length<7) errors.push({row:index+1,error:'Name and valid phone are required'})
      }else if(type==='Products'){
        if(text('name').length<2||!Number.isFinite(num('sellingPrice'))||num('sellingPrice')<0) errors.push({row:index+1,error:'Product name and valid selling price are required'})
      }else if(type==='Opening stock'){
        if(text('item').length<2||!Number.isFinite(num('quantity'))||num('quantity')<0||!Number.isFinite(num('value'))||num('value')<0) errors.push({row:index+1,error:'Item, quantity and value are required'})
      }else if(type==='Opening udharo'){
        if(text('customer').length<2||text('phone').replace(/\D/g,'').length<7||!Number.isFinite(num('balance'))||num('balance')<=0) errors.push({row:index+1,error:'Customer, phone and positive balance are required'})
      }else{
        if(text('vendor').length<2||!Number.isFinite(num('toPay'))||num('toPay')<0) errors.push({row:index+1,error:'Vendor and valid opening balance are required'})
      }
    })
    return errors
  },[mappedRows,type])
  const previewErrors=[...validation,...serverErrors]

  function autoMapping(nextHeaders:string[],nextType:ImportType){
    const next:Record<string,string>={}
    fields[nextType].forEach(field=>{
      const candidates=aliases[field]||[fieldLabel(field)]
      const match=nextHeaders.find(header=>candidates.some(candidate=>normalize(header)===normalize(candidate)))
      if(match)next[field]=match
    })
    setMapping(next)
  }
  async function readFile(file?:File){
    if(!file)return
    const extension=file.name.split('.').pop()?.toLowerCase()
    if(!extension||!['csv','xlsx','xls'].includes(extension)){
      setError('Choose a CSV, XLS, or XLSX file')
      return
    }
    if(file.size>10*1024*1024){
      setError('File must be 10 MB or smaller')
      return
    }
    setError('');setMessage('');setServerErrors([]);setFileName(file.name)
    try{
      const buffer=await file.arrayBuffer()
      const workbook=XLSX.read(buffer,{type:'array',cellDates:true})
      const sheet=workbook.Sheets[workbook.SheetNames[0]]
      const rows=XLSX.utils.sheet_to_json<Row>(sheet,{defval:'',raw:false})
      if(!rows.length)throw new Error('The selected sheet is empty')
      const nextHeaders=Object.keys(rows[0])
      setHeaders(nextHeaders);setRawRows(rows);autoMapping(nextHeaders,type)
    }catch(e){setError(e instanceof Error?e.message:'Unable to read the file');setHeaders([]);setRawRows([])}
  }
  function changeType(next:ImportType){
    setType(next);setServerErrors([]);setMessage('')
    autoMapping(headers,next)
  }
  function clearFile(){
    setFileName('')
    setHeaders([])
    setRawRows([])
    setMapping({})
    setServerErrors([])
    setError('')
    setMessage('')
    if(fileInputRef.current)fileInputRef.current.value=''
  }
  async function commit(){
    if(!rawRows.length){setError('Select a CSV or Excel file first');return}
    if(validation.length){setError('Fix validation errors before committing');return}
    setCommitting(true);setError('');setMessage('');setServerErrors([])
    try{
      const result=await api.commitImport(type,mappedRows)
      setMessage(`${result.imported} rows imported. ${result.errors.length} rows rejected.`)
      setServerErrors(result.errors)
      const records=await api.listEntity('import')
      setHistory(records as History[])
    }catch(e){setError(e instanceof Error?e.message:'Unable to commit import')}finally{setCommitting(false)}
  }
  async function undo(batch:string){
    if(!window.confirm(`Undo import ${batch}? Imported records from this batch will be removed.`))return
    setError('');setMessage('')
    try{
      const result=await api.undoImport(batch)
      setMessage(`${result.records} imported records removed`)
      setHistory(current=>current.filter(r=>r.values[0]!==batch))
    }catch(e){setError(e instanceof Error?e.message:'Unable to undo import')}
  }
  function template(){
    const ws=XLSX.utils.json_to_sheet([Object.fromEntries(targetFields.map(f=>[fieldLabel(f),'']))])
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Import template')
    XLSX.writeFile(wb,`${type.replace(/\s+/g,'-').toLowerCase()}-template.xlsx`)
  }
  function errorReport(){
    if(!previewErrors.length)return
    const ws=XLSX.utils.json_to_sheet(previewErrors.map(e=>({Row:e.row,Error:e.error})))
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Validation errors')
    XLSX.writeFile(wb,`${type.replace(/\s+/g,'-').toLowerCase()}-error-report.xlsx`)
  }

  return <div className="space-y-5">
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-bold text-slate-900">Import data</h2><p className="mt-1 text-xs text-slate-500">Choose a data type, upload a file, map columns, validate, then commit.</p></div><button onClick={template} className="btn-secondary"><Download size={16}/>Download template</button></div>
      <div className="p-5">
        <div className="mb-6 flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">1</span><div><h3 className="text-sm font-bold text-slate-900">Choose import type</h3><p className="text-[11px] text-slate-500">Select the destination for your spreadsheet data.</p></div></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">{types.map((item,index)=>{const active=item===type;return <button key={item} type="button" onClick={()=>changeType(item)} className={`rounded-xl border px-3 py-3 text-left transition ${active?'border-brand-500 bg-brand-50 shadow-sm':'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/30'}`}><span className={`mb-2 grid h-6 w-6 place-items-center rounded-lg text-[10px] font-bold ${active?'bg-brand-600 text-white':'bg-slate-100 text-slate-500'}`}>{index+1}</span><b className={`block text-xs ${active?'text-brand-700':'text-slate-700'}`}>{item}</b></button>})}</div>
        <div className="my-6 border-t border-slate-100"/>
        <div className="mb-4 flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">2</span><div><h3 className="text-sm font-bold text-slate-900">Upload CSV or Excel</h3><p className="text-[11px] text-slate-500">Drag a file here or browse from your computer.</p></div></div>
        <div>
          <input ref={fileInputRef} className="hidden" type="file" accept=".csv,.xlsx,.xls" onChange={e=>readFile(e.target.files?.[0])}/>
          {!fileName?<div
            onDragEnter={e=>{e.preventDefault();setDragActive(true)}}
            onDragOver={e=>{e.preventDefault();setDragActive(true)}}
            onDragLeave={e=>{e.preventDefault();setDragActive(false)}}
            onDrop={e=>{e.preventDefault();setDragActive(false);readFile(e.dataTransfer.files?.[0])}}
            className={`relative grid min-h-[190px] place-items-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition ${dragActive?'border-brand-500 bg-brand-50':'border-slate-300 bg-slate-50/60 hover:border-brand-400 hover:bg-brand-50/40'}`}
          ><div><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-100 text-brand-700"><CloudUpload size={28}/></span><p className="mt-4 text-base font-bold text-slate-800">{dragActive?'Drop the file here':'Drag & drop your spreadsheet here'}</p><p className="mt-1 text-xs text-slate-500">or choose a file from your computer</p><button type="button" onClick={()=>fileInputRef.current?.click()} className="btn-primary mt-4 py-2.5"><FileSpreadsheet size={16}/>Browse files</button><div className="mt-4 flex flex-wrap justify-center gap-2"><span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500 shadow-sm">CSV</span><span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500 shadow-sm">XLS</span><span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500 shadow-sm">XLSX</span><span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500 shadow-sm">MAX 10 MB</span></div></div></div>
          :<div className="flex min-h-[150px] items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-5 py-5"><div className="flex min-w-0 items-center gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700"><CheckCircle2 size={24}/></span><div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{fileName}</p><p className="mt-1 text-xs text-slate-500">{rawRows.length} rows loaded · ready for column mapping</p><button type="button" onClick={()=>fileInputRef.current?.click()} className="mt-2 text-xs font-semibold text-brand-600">Choose a different file</button></div></div><button type="button" aria-label="Remove selected file" title="Remove selected file" onClick={clearFile} className="btn-secondary h-9 w-9 shrink-0 p-0 text-red-600"><X size={17}/></button></div>}
        </div>
      </div>
      {error&&<div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {message&&<div className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}
    </div>
    {rawRows.length>0&&<div className="card p-5"><h3 className="font-bold text-slate-900">Column mapping</h3><p className="mt-1 text-xs text-slate-500">Auto-matched columns are selected. Change them if the source headers differ.</p><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{targetFields.map(field=><label key={field}><span className="label">{fieldLabel(field)}</span><select className="field" value={mapping[field]||''} onChange={e=>setMapping(current=>({...current,[field]:e.target.value}))}><option value="">Not mapped</option>{headers.map(h=><option key={h}>{h}</option>)}</select></label>)}</div></div>}
    {rawRows.length>0&&<div className="card overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5"><div><h3 className="font-bold text-slate-900">Validation preview</h3><p className="mt-1 text-xs text-slate-500">{mappedRows.length} rows · {previewErrors.length} errors</p></div><button disabled={committing||validation.length>0} onClick={commit} className="btn-primary"><Upload size={16}/>{committing?'Importing...':'Commit import'}</button></div>
      {previewErrors.length>0&&<div className="flex items-start justify-between gap-3 bg-red-50 px-5 py-3 text-sm text-red-700"><div className="max-h-48 overflow-y-auto">{previewErrors.slice(0,100).map((e,i)=><p key={i}>Row {e.row}: {e.error}</p>)}</div><button type="button" onClick={errorReport} className="btn-secondary shrink-0 py-1.5 text-xs"><Download size={14}/>Error report</button></div>}
      <div className="overflow-x-auto"><table className="min-w-[900px] w-full text-left text-sm"><thead className="table-head"><tr><th className="px-4 py-3">Row</th>{targetFields.map(f=><th key={f} className="px-4 py-3">{fieldLabel(f)}</th>)}</tr></thead><tbody>{mappedRows.slice(0,50).map((row,index)=><tr key={index} className="border-t border-slate-100">{[index+1,...targetFields.map(f=>String(row[f]??''))].map((v,i)=><td key={i} className="whitespace-nowrap px-4 py-3">{v||'—'}</td>)}</tr>)}</tbody></table></div>
    </div>}
    <div className="card overflow-hidden"><div className="border-b border-slate-100 p-5"><h3 className="font-bold text-slate-900">Import history</h3><p className="mt-1 text-xs text-slate-500">Completed batches can be undone.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="table-head"><tr>{['Batch','Type','Imported','Errors','Status','Date','Action'].map(h=><th key={h} className="px-4 py-3">{h}</th>)}</tr></thead><tbody>{!historyLoaded?<tr><td colSpan={7} className="px-5 py-8 text-center text-slate-400">Loading history...</td></tr>:history.length===0?<tr><td colSpan={7} className="px-5 py-8 text-center text-slate-400">No import history.</td></tr>:history.map(r=><tr key={r.id} className="border-t border-slate-100">{r.values.slice(0,6).map((v,i)=><td key={i} className="whitespace-nowrap px-4 py-3">{i===5?displayDate(v):v||'—'}</td>)}<td className="px-4 py-3"><button onClick={()=>undo(r.values[0])} className="btn-secondary py-1.5 text-xs"><RotateCcw size={14}/>Undo</button></td></tr>)}</tbody></table></div></div>
  </div>
}
