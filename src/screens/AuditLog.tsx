import { useEffect, useState } from 'react'
import { api, type AuditRecord } from '../api'

function detailValue(value: unknown) {
  if (value === undefined || value === null) return '—'
  return typeof value === 'string' ? value : JSON.stringify(value)
}

export default function AuditLog() {
  const [records, setRecords] = useState<AuditRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api.audit()
      .then(setRecords)
      .catch(e => setError(e instanceof Error ? e.message : 'Unable to load audit log'))
      .finally(() => setLoading(false))
  }, [])

  return <section className="card overflow-x-auto">
    <div className="border-b border-slate-100 p-5">
      <h2 className="font-bold text-slate-900">Audit Log</h2>
      <p className="text-xs text-slate-500">Recent recorded account and business activity</p>
    </div>
    {error && <div role="alert" className="bg-red-50 px-5 py-3 text-sm text-red-700">{error}</div>}
    <table className="w-full min-w-[900px] border-separate border-spacing-0">
      <thead className="table-head"><tr>{['Time', 'User', 'Action', 'Entity', 'Before', 'After'].map(column =>
        <th key={column} className="whitespace-nowrap px-4 py-3">{column}</th>,
      )}</tr></thead>
      <tbody>
        {loading
          ? <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">Loading audit records...</td></tr>
          : records.length === 0
            ? <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">No audit records found.</td></tr>
            : records.map(record => <tr key={record.id} className="border-t border-slate-100">
              <td className="whitespace-nowrap px-4 py-3 text-sm">{new Date(record.at).toLocaleString()}</td>
              <td className="px-4 py-3 text-sm">{record.user_id === null ? 'System' : `User #${record.user_id}`}</td>
              <td className="px-4 py-3 text-sm">{record.action}</td>
              <td className="px-4 py-3 text-sm">{[record.entity, record.entity_id].filter(Boolean).join(' #') || '—'}</td>
              <td className="max-w-xs truncate px-4 py-3 text-sm" title={detailValue(record.details?.before ?? record.details?.from)}>{detailValue(record.details?.before ?? record.details?.from)}</td>
              <td className="max-w-xs truncate px-4 py-3 text-sm" title={detailValue(record.details?.after ?? record.details?.to ?? record.details?.values)}>{detailValue(record.details?.after ?? record.details?.to ?? record.details?.values)}</td>
            </tr>)}
      </tbody>
    </table>
  </section>
}
