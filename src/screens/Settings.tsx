import { ChevronDown } from 'lucide-react'
import { useEffect,useState } from 'react'
import { api } from '../api'
import Import from './Import'
import Backup from './Backup'
import AuditLog from './AuditLog'
import SyncStatus from './SyncStatus'
import defaultLogoUrl from '../../Logo2.png'

type SettingsTab = 'profile' | 'system' | 'import' | 'backup' | 'audit-log' | 'sync-status'

function tabFromLocation(): SettingsTab {
  const path = window.location.pathname.replace(/^\/|\/$/g, '').toLowerCase()
  const queryTab = new URLSearchParams(window.location.search).get('tab')
  if (queryTab === 'import' || queryTab === 'backup' || queryTab === 'audit-log' || queryTab === 'sync-status' || queryTab === 'profile' || queryTab === 'system') return queryTab
  if (path === 'import') return 'import'
  if (path === 'backup') return 'backup'
  if (path === 'audit-log') return 'audit-log'
  if (path === 'sync-status') return 'sync-status'
  return 'profile'
}

export default function Settings(){
  const [company,setCompany]=useState({name:'OM Digital Media',phone:'+977 9800000000',address:'Pirdi Chowk, Janakpurdham',pan:'',vat:'',taxPercent:13,logo:''})
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const [activeTab,setActiveTab]=useState<SettingsTab>(tabFromLocation)
  const [updateStatus,setUpdateStatus]=useState('')

  useEffect(()=>{
    const syncTab=()=>setActiveTab(tabFromLocation())
    window.addEventListener('popstate',syncTab)
    return ()=>window.removeEventListener('popstate',syncTab)
  },[])

  function selectTab(tab: SettingsTab) {
    setActiveTab(tab)
    const url = tab === 'profile' || tab === 'system'
      ? '/settings'
      : `/settings?tab=${tab}`
    window.history.pushState({}, '', url)
  }

  useEffect(()=>{api.settings().then(s=>{if(s.company&&typeof s.company==='object')setCompany({...company,...s.company as object})}).catch(e=>setError(e instanceof Error?e.message:'Unable to load settings'))},[])
  async function save(){
    setError('');setMessage('')
    try{await api.saveSettings({company});setMessage('Settings saved successfully')}catch(e){setError(e instanceof Error?e.message:'Unable to save settings')}
  }
  async function checkForUpdates() {
    setUpdateStatus('')
    if (!window.electronAPI) {
      setUpdateStatus('Update checks are available only in the desktop application.')
      return
    }
    try {
      await window.electronAPI.checkForUpdates()
      setUpdateStatus('Update check started.')
    } catch (e) {
      setUpdateStatus(e instanceof Error ? e.message : 'Unable to check for updates')
    }
  }
  function uploadLogo(file?: File) {
    if (!file) return
    setError('')
    if (!file.type.startsWith('image/')) {
      setError('Logo must be an image file')
      return
    }
    if (file.size > 500 * 1024) {
      setError('Logo image must be 500 KB or smaller')
      return
    }
    const reader=new FileReader()
    reader.onload=()=>setCompany(current=>({...current,logo:typeof reader.result==='string'?reader.result:''}))
    reader.onerror=()=>setError('Unable to read the logo image')
    reader.readAsDataURL(file)
  }
  const tabs: {id: SettingsTab; label: string}[] = [
    {id:'profile',label:'Company Profile'},
    {id:'system',label:'System Preferences'},
    {id:'import',label:'Import'},
    {id:'backup',label:'Backup'},
    {id:'audit-log',label:'Audit Log'},
    {id:'sync-status',label:'Sync Status'},
  ]

  return <div className="space-y-5">
    <div className="card overflow-x-auto p-2">
      <div className="flex min-w-max gap-1">
        {tabs.map(tab=><button key={tab.id} type="button" onClick={()=>selectTab(tab.id)} className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${activeTab===tab.id?'bg-brand-600 text-white':'text-slate-600 hover:bg-slate-100'}`}>{tab.label}</button>)}
      </div>
    </div>
    {activeTab==='profile'&&<div className="grid gap-5 lg:grid-cols-2"><div className="card p-5"><h2 className="mb-5 font-bold text-slate-900">Company profile</h2>{error&&<p className="mb-3 text-sm text-red-600">{error}</p>} {message&&<p className="mb-3 text-sm text-emerald-600">{message}</p>}<div className="mb-5 rounded-xl border border-slate-200 p-4"><label className="label" htmlFor="company-logo">Company logo</label><div className="flex flex-wrap items-center gap-4"><div className="grid h-24 w-24 place-items-center rounded-xl border border-slate-200 bg-slate-50 p-2"><img src={company.logo||defaultLogoUrl} alt="Company logo preview" className="max-h-20 max-w-20 object-contain"/></div><div><input id="company-logo" type="file" accept="image/*" className="block text-sm text-slate-600" onChange={e=>uploadLogo(e.target.files?.[0])}/><p className="mt-2 text-[11px] text-slate-400">PNG, JPG, SVG or WebP. Maximum 500 KB. This logo prints on tax invoices.</p>{company.logo&&<button type="button" className="mt-2 text-xs font-semibold text-red-600" onClick={()=>setCompany(current=>({...current,logo:''}))}>Remove uploaded logo</button>}</div></div></div><div className="grid gap-4 sm:grid-cols-2">{(['name','phone','address','pan','vat','taxPercent'] as const).map(k=><div key={k} className={k==='address'?'sm:col-span-2':''}><label className="label">{k==='pan'?'PAN (Permanent Account Number)':k==='vat'?'VAT registration number':k==='taxPercent'?'Default tax / VAT percentage':k[0].toUpperCase()+k.slice(1)}</label><input className="field" type={k==='phone'?'tel':k==='taxPercent'?'number':'text'} min={k==='taxPercent'?0:undefined} max={k==='taxPercent'?100:undefined} step={k==='taxPercent'?0.01:undefined} value={company[k]} onChange={e=>setCompany({...company,[k]:k==='taxPercent'?Number(e.target.value):e.target.value})}/>{k==='pan'&&<p className="mt-1 text-[11px] text-slate-400">Printed on tax invoices as the company PAN.</p>}{k==='vat'&&<p className="mt-1 text-[11px] text-slate-400">Printed on VAT invoices. Leave blank if not VAT registered.</p>}{k==='taxPercent'&&<p className="mt-1 text-[11px] text-slate-400">Default VAT percentage used by New Order. Nepal standard VAT is 13%.</p>}</div>)}</div><button onClick={save} className="btn-primary mt-5">Save changes</button></div></div>}
    {activeTab==='system'&&<div className="card p-5"><h2 className="mb-5 font-bold text-slate-900">System preferences</h2>{['Language: English / Nepali','Date: AD with BS display','Session timeout: 10 minutes','Printer: A4 + Thermal','Offline sync: Enabled'].map(x=><div key={x} className="flex items-center justify-between border-b border-slate-100 py-3 text-sm last:border-0"><span>{x}</span><button className="text-brand-600"><ChevronDown size={18}/></button></div>)}<div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5"><div><h3 className="text-sm font-semibold text-slate-900">Application updates</h3><p className="mt-1 text-xs text-slate-500">Check GitHub for a newer Vyapar ERP version.</p>{updateStatus&&<p className="mt-2 text-xs text-slate-600">{updateStatus}</p>}</div><button type="button" onClick={checkForUpdates} className="btn-primary">Check for Updates</button></div></div>}
    {activeTab==='import'&&<Import />}
    {activeTab==='backup'&&<Backup />}
    {activeTab==='audit-log'&&<AuditLog />}
    {activeTab==='sync-status'&&<SyncStatus />}
  </div>
}
