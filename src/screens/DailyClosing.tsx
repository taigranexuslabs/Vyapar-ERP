import { useEffect, useState } from 'react'
import { api, type DailyClosingData } from '../api'

function formatMoney(value: number) {
  return `Rs ${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

export default function DailyClosing() {
  const [data, setData] = useState<DailyClosingData | null>(null)
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const result = await api.dailyClosing()
      setData(result)
      if (result.closing) {
        setCounted(String(result.closing.countedCash))
        setNote(result.closing.note)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load daily closing')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  async function close() {
    if (counted.trim() === '' || !Number.isFinite(Number(counted)) || Number(counted) < 0) {
      setError('Enter a valid non-negative cash count')
      return
    }
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const result = await api.closeDay({ countedCash: Number(counted), note })
      setData(result)
      setMessage('Day closed. Payment changes are locked until the next business day.')
    } catch (e) {
      const closeError = e instanceof Error ? e.message : 'Unable to close day'
      setError(closeError)
      try {
        const latest = await api.dailyClosing()
        setData(latest)
      } catch (refreshError) {
        const refreshMessage = refreshError instanceof Error ? refreshError.message : 'Unable to refresh closing status'
        setError(`${closeError}. ${refreshMessage}`)
      }
    } finally {
      setSaving(false)
    }
  }

  const locked = Boolean(data?.closing)
  const countedAmount = counted.trim() === '' ? null : Number(counted)
  const difference = data && countedAmount !== null && Number.isFinite(countedAmount)
    ? countedAmount - data.expectedCash
    : null
  const methodTotals = Object.entries(data?.byMethod || {}).sort(([first], [second]) =>
    first === 'Cash' ? -1 : second === 'Cash' ? 1 : first.localeCompare(second),
  )

  return <div className="space-y-5">
    {message && <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">{message}</p>}
    {error && <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
      <p>{error}</p>
      {!data && <button type="button" onClick={load} className="mt-2 font-semibold underline">Retry</button>}
    </div>}

    {loading
      ? <div className="card p-5 text-sm text-slate-500">Loading today&apos;s payment totals...</div>
      : data && <>
        <div className="card p-5">
          <div className="mb-5">
            <h2 className="font-bold text-slate-900">Payment totals for {data.date}</h2>
            <p className="mt-1 text-xs text-slate-500">Calculated from today&apos;s saved payment records (Kathmandu business date).</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {methodTotals.map(([method, amount]) => <div key={method} className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">{method}</p>
              <p className="mt-1 text-lg font-bold text-slate-900">{formatMoney(amount)}</p>
            </div>)}
          </div>
          <div className="mt-4 flex justify-between border-t border-slate-100 pt-4 text-sm">
            <span className="font-semibold text-slate-700">Expected cash in drawer</span>
            <strong className="text-slate-900">{formatMoney(data.expectedCash)}</strong>
          </div>
          <p className="mt-3 text-xs text-amber-700">
            Cash expectation includes saved Cash payments only; opening float, expenses, refunds, and other drawer movements are not tracked here.
          </p>
        </div>

        <div className="card p-5">
          <div className="mb-5">
            <h2 className="font-bold text-slate-900">{locked ? 'Day closed' : 'Count cash and close day'}</h2>
            {locked && <p className="mt-1 text-xs text-slate-500">Closed {new Date(data.closing!.closedAt).toLocaleString()} by user #{data.closing!.closedBy}</p>}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <label className="label" htmlFor="daily-closing-counted">Cash counted in drawer</label>
              <input
                id="daily-closing-counted"
                className="field"
                type="number"
                min="0"
                step="0.01"
                value={counted}
                onChange={event => setCounted(event.target.value)}
                disabled={locked || saving}
                placeholder="Enter counted cash"
              />
              <label className="label mt-4" htmlFor="daily-closing-note">Difference note</label>
              <textarea
                id="daily-closing-note"
                className="field"
                rows={3}
                maxLength={500}
                value={note}
                onChange={event => setNote(event.target.value)}
                disabled={locked || saving}
                placeholder="Optional explanation for a surplus or shortage"
              />
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-sm text-slate-500">Expected cash</p>
              <p className="text-xl font-bold text-slate-900">{formatMoney(data.expectedCash)}</p>
              <p className="mt-4 text-sm text-slate-500">Difference</p>
              {locked
                ? <p className={`text-xl font-bold ${data.closing!.difference < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                  {data.closing!.difference > 0 ? '+' : ''}{formatMoney(data.closing!.difference)}
                </p>
                : difference === null
                  ? <p className="text-sm text-slate-400">Enter the counted amount to calculate the difference.</p>
                  : <p className={`text-xl font-bold ${difference < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                    {difference > 0 ? '+' : ''}{formatMoney(difference)}
                  </p>}
              {locked && <p className="mt-3 text-sm text-slate-600">Difference note: {data.closing!.note || '—'}</p>}
            </div>
          </div>
          {!locked && <button type="button" onClick={close} disabled={saving} className="btn-primary mt-5 w-full sm:w-auto">
            {saving ? 'Closing day...' : 'Close day'}
          </button>}
        </div>
      </>}
  </div>
}
