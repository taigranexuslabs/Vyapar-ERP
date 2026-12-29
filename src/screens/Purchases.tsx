import { useEffect, useState } from 'react'
import Inventory from './Inventory'
import TableScreen from './TableScreen'
import Vendors from './Vendors'

type ProcurementTab = 'bills' | 'vendors' | 'inventory'

function tabFromLocation(): ProcurementTab {
  const slug = window.location.pathname.replace(/^\/|\/$/g, '').toLowerCase()
  if (slug === 'vendors') return 'vendors'
  if (slug === 'inventory') return 'inventory'

  const tab = new URLSearchParams(window.location.search).get('tab')
  return tab === 'vendors' || tab === 'inventory' ? tab : 'bills'
}

export default function Purchases() {
  const [tab, setTab] = useState<ProcurementTab>(tabFromLocation)

  useEffect(() => {
    const syncTab = () => setTab(tabFromLocation())
    window.addEventListener('popstate', syncTab)
    return () => window.removeEventListener('popstate', syncTab)
  }, [])

  function selectTab(nextTab: ProcurementTab) {
    const url = nextTab === 'bills' ? '/purchases' : `/purchases?tab=${nextTab}`
    if (`${window.location.pathname}${window.location.search}` !== url) {
      window.history.pushState({}, '', url)
    }
    setTab(nextTab)
  }

  const tabs: { id: ProcurementTab; label: string }[] = [
    { id: 'bills', label: 'Purchase bills' },
    { id: 'vendors', label: 'Vendors' },
    { id: 'inventory', label: 'Inventory' },
  ]

  return <div className="space-y-5">
    <section className="card p-5">
      <h2 className="font-bold text-slate-900">Purchasing workspace</h2>
      <p className="mt-1 text-sm text-slate-500">Enter a supplier bill once to record the purchase and update Inventory stock and the vendor balance together.</p>
      <p className="mt-1 text-xs text-slate-400">Posted bills can be edited with stock and vendor balances reconciled together; edits are blocked after later stock activity.</p>
      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Purchasing sections">
        {tabs.map(({ id, label }) => <button
          key={id}
          id={`purchasing-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={tab === id}
          aria-controls={`purchasing-panel-${id}`}
          onClick={() => selectTab(id)}
          className={tab === id ? 'btn-primary' : 'btn-secondary'}
        >{label}</button>)}
      </div>
    </section>
    {tab !== 'bills' && <p className="text-sm text-slate-500">Vendor and stock records are view-only here. Add or update them through a supplier bill so the purchase, inventory, and vendor history stay linked.</p>}
    <div id={`purchasing-panel-${tab}`} role="tabpanel" aria-labelledby={`purchasing-tab-${tab}`}>
      {tab === 'bills' && <TableScreen
        title="Purchases"
        columns={['Bill', 'Vendor', 'Date', 'Amount', 'Paid', 'Status', 'Products']}
        rows={[]}
        formOnlyColumns={['Vendor phone', 'Discount']}
        inputTypes={{ Date: 'date', Amount: 'number', Paid: 'number', Discount: 'number', 'Vendor phone': 'tel' }}
      />}
      {tab === 'vendors' && <Vendors />}
      {tab === 'inventory' && <Inventory />}
    </div>
  </div>
}
