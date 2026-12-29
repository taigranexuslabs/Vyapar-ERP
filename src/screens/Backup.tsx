import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, DatabaseBackup, Download, History, RotateCcw, Upload } from 'lucide-react'
import { api } from '../api'

type BackupRecord={id:number;values:string[];created_at?:string}
const displayDate=(value:string)=>{const d=Date.parse(value);return Number.isFinite(d)?new Date(d).toLocaleString():value||'—'}
const download=(filename:string,payload:unknown)=>{
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})
  const url=URL.createObjectURL(blob)
  const anchor=document.createElement('a')
  anchor.href=url;anchor.download=filename;anchor.click()
  URL.revokeObjectURL(url)
}

export default function Backup(){
  const [history,setHistory]=useState<BackupRecord[]>([])
  const [loading,setLoading]=useState(true)
  const [working,setWorking]=useState(false)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const [restoreFile,setRestoreFile]=useState<File|null>(null)
  const [restorePayload,setRestorePayload]=useState<unknown>(null)
  const [confirm,setConfirm]=useState('')
  const [confirmOpen,setConfirmOpen]=useState(false)
  const fileRef=useRef<HTMLInputElement>(null)

  async function load(){
    setLoading(true)
    try{setHistory(await api.listEntity('backup') as BackupRecord[])}
    catch(e){setError(e instanceof Error?e.message:'Unable to load backup history')}
    finally{setLoading(false)}
  }
  useEffect(()=>{load()},[])

  async function create(){
    setWorking(true);setError('');setMessage('')
    try{
      const result=await api.createBackup()
      download(result.filename,result.payload)
      setMessage(`Full backup created and downloaded (${(result.bytes/1024/1024).toFixed(2)} MB).`)
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Unable to create backup')}
    finally{setWorking(false)}
  }
  async function selectRestore(file?:File){
    if(!file)return
    setError('');setMessage('');setRestoreFile(file);setRestorePayload(null);setConfirm('')
    try{
      const parsed=JSON.parse(await file.text())
      if(!parsed?.tables||parsed.version!==1)throw new Error('This is not a supported Vyapar ERP full backup')
      setRestorePayload(parsed)
      setConfirmOpen(true)
    }catch(e){setError(e instanceof Error?e.message:'Unable to read backup file')}
  }
  async function restore(){
    if(!restoreFile||!restorePayload||confirm!=='RESTORE')return
    setWorking(true);setError('');setMessage('')
    try{
      const result=await api.restoreBackup(restoreFile.name,restorePayload)
      setConfirmOpen(false);setConfirm('');setRestoreFile(null);setRestorePayload(null)
      if(fileRef.current)fileRef.current.value=''
      setMessage(result.message)
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Unable to restore backup')}
    finally{setWorking(false)}
  }

  return <div className="space-y-5">
    {error&&<div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {message&&<div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card p-5"><div className="flex items-start gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700"><DatabaseBackup size={24}/></span><div><h2 className="font-bold text-slate-900">Create full backup</h2><p className="mt-1 text-sm text-slate-500">Download a complete JSON snapshot of users, entities, audit, settings, order details, and daily closings.</p></div></div><div className="mt-5 rounded-xl bg-slate-50 p-4 text-xs text-slate-500"><b className="text-slate-700">What is included:</b><p className="mt-1">Orders, invoices, payments, customers, products, inventory, purchases, expenses, vendors, staff, attendance, settings, users, audit, and closing records.</p></div><button disabled={working} onClick={create} className="btn-primary mt-5 w-full"><Download size={17}/>{working?'Creating backup...':'Create & download backup'}</button><p className="mt-2 text-center text-[11px] text-slate-400">CEO only · backup is downloaded to your computer</p></section>
      <section className="card p-5"><div className="flex items-start gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700"><RotateCcw size={24}/></span><div><h2 className="font-bold text-slate-900">Restore full backup</h2><p className="mt-1 text-sm text-slate-500">Upload a previously downloaded Vyapar ERP full backup. Restore replaces the current database snapshot.</p></div></div><div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800"><div className="flex gap-2"><AlertTriangle size={16} className="shrink-0"/><p><b>Destructive action.</b> Current records in all backed-up tables will be replaced. Create a new backup first.</p></div></div><input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={e=>selectRestore(e.target.files?.[0])}/><button disabled={working} onClick={()=>fileRef.current?.click()} className="btn-secondary mt-5 w-full"><Upload size={17}/>Choose backup JSON</button><p className="mt-2 text-center text-[11px] text-slate-400">CEO only · typed RESTORE confirmation required</p></section>
    </div>
    <section className="card overflow-hidden"><div className="flex items-center gap-3 border-b border-slate-100 p-5"><History size={19} className="text-brand-600"/><div><h2 className="font-bold text-slate-900">Backup & restore history</h2><p className="text-xs text-slate-500">Real backup and restore activity recorded by the server.</p></div></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="table-head"><tr>{['File','Type','Size','Status','Date'].map(h=><th key={h} className="px-4 py-3">{h}</th>)}</tr></thead><tbody>{loading?<tr><td colSpan={5} className="px-5 py-8 text-center text-slate-400">Loading history...</td></tr>:history.length===0?<tr><td colSpan={5} className="px-5 py-8 text-center text-slate-400">No backup history.</td></tr>:history.sort((a,b)=>b.id-a.id).map(r=><tr key={r.id} className="border-t border-slate-100">{r.values.slice(0,5).map((v,i)=><td key={i} className="whitespace-nowrap px-4 py-3">{i===4?displayDate(v):v||'—'}</td>)}</tr>)}</tbody></table></div></section>
    {confirmOpen&&<div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4"><div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-100 text-red-700"><AlertTriangle size={21}/></span><div><h2 className="font-bold text-slate-900">Restore this full backup?</h2><p className="mt-2 text-sm text-slate-500">This replaces current users, entities, audit, settings, order details, and daily closings. Type <b>RESTORE</b> to continue.</p></div></div><label className="mt-5 block"><span className="label">Confirmation</span><input className="field uppercase" value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="RESTORE"/></label><div className="mt-5 flex gap-2"><button disabled={working} onClick={()=>{setConfirmOpen(false);setConfirm('');setRestoreFile(null);setRestorePayload(null)}} className="btn-secondary flex-1">Cancel</button><button disabled={working||confirm!=='RESTORE'} onClick={restore} className="btn-primary flex-1 bg-red-600 hover:bg-red-700">{working?'Restoring...':'Restore backup'}</button></div></div></div>}
  </div>
}
