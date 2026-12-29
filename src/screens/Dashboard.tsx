import {
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  ClipboardList,
  Download,
  Receipt,
  Users,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type DashboardData } from '../api'
import type { Screen } from './types'

const statMeta: { color: string; icon: LucideIcon }[] = [
  { color: 'bg-blue-50 text-blue-600', icon: Receipt },
  { color: 'bg-emerald-50 text-emerald-600', icon: CircleDollarSign },
  { color: 'bg-violet-50 text-violet-600', icon: ClipboardList },
  { color: 'bg-amber-50 text-amber-600', icon: Clock3 },
  { color: 'bg-orange-50 text-orange-600', icon: Wallet },
  { color: 'bg-cyan-50 text-cyan-600', icon: Users },
]

function Stat({
  label,
  value,
  detail,
  meta,
}: {
  label: string
  value: string
  detail: string
  meta: (typeof statMeta)[number]
}) {
  const Icon = meta.icon
  return (
    <div className="group rounded-2xl border border-slate-200/80 bg-white p-4 transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-soft">
      <div className="flex items-start justify-between">
        <div className={`grid h-10 w-10 place-items-center rounded-xl ${meta.color}`}>
          <Icon size={19} />
        </div>
        <span className="max-w-[100px] text-right text-[10px] font-medium text-slate-400">{detail}</span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-slate-900">{value}</p>
        </div>
      </div>
    </div>
  )
}

function SalesChart({ trend }: { trend: DashboardData['salesTrend'] }) {
  const maxValue = Math.max(1, ...trend.current, ...trend.previous)
  const points = (values: number[]) => values.map((value, index) => {
    const x = trend.labels.length < 2 ? 267 : 22 + index * (490 / (trend.labels.length - 1))
    const y = 154 - (value / maxValue) * 120
    return `${x},${y}`
  }).join(' ')
  const currentPoints = points(trend.current)
  const previousPoints = points(trend.previous)
  const firstX = trend.labels.length < 2 ? 267 : 22
  const lastX = trend.labels.length < 2 ? 267 : 22 + (trend.labels.length - 1) * (490 / (trend.labels.length - 1))

  return (
    <div className="relative mt-6">
      <div className="absolute inset-0 flex flex-col justify-between pb-7">
        {[0, 1, 2, 3].map((line) => (
          <div key={line} className="border-t border-dashed border-slate-200" />
        ))}
      </div>
      <svg viewBox="0 0 530 180" className="relative h-[220px] w-full overflow-visible" aria-label="Sales trend chart">
        <defs>
          <linearGradient id="sales-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity=".18" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon
          points={`${firstX},154 ${currentPoints} ${lastX},154`}
          fill="url(#sales-fill)"
        />
        <polyline points={previousPoints} fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="5 6" />
        <polyline points={currentPoints} fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {trend.current.map((value, index) => (
          <circle key={index} cx={trend.labels.length < 2 ? 267 : 22 + index * (490 / (trend.labels.length - 1))} cy={154 - (value / maxValue) * 120} r="4" fill="white" stroke="#2563eb" strokeWidth="2" />
        ))}
      </svg>
      <div className="flex justify-between px-2 text-[10px] font-medium text-slate-400">
        {trend.labels.map((label) => <span key={label}>{label}</span>)}
      </div>
    </div>
  )
}

export default function Dashboard({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')
  const [period, setPeriod] = useState<'Today' | 'Week' | 'Month'>('Today')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    setData(null)
    setError('')
    api.dashboard(period)
      .then(result => { if (active) setData(result) })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Unable to load dashboard') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [period])

  const currency = (value: number) => `Rs ${Math.round(value).toLocaleString('en-IN')}`
  const maxMethodAmount = Math.max(1, ...(data?.paymentMethods.map(([, amount]) => amount) || []))
  const totalCollection = data?.paymentMethods.reduce((sum, [, amount]) => sum + amount, 0) || 0

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      <section className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Live business overview
          </div>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900">Business overview</h2>
          <p className="mt-1 text-sm text-slate-500">Live figures from your saved business records.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(['Today', 'Week', 'Month'] as const).map((item) => (
              <button
                key={item}
                onClick={() => setPeriod(item)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${period === item ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {item}
              </button>
            ))}
          </div>
          <button onClick={() => window.print()} className="btn-secondary px-3" title="Print dashboard">
            <Download size={16} />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>
      </section>

      {loading && <div className="card p-6 text-sm text-slate-500">Loading live business data...</div>}
      {data && <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {data.stats.map(({ label, value, detail }, index) => (
          <Stat key={label} label={label} value={value} detail={detail} meta={statMeta[index] || statMeta[0]} />
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="card p-5 sm:p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{period} performance</p>
              <h2 className="mt-1 text-lg font-bold text-slate-900">Sales trend</h2>
              <p className="mt-1 text-xs text-slate-500">Order value compared with the previous {period.toLowerCase()}</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold tracking-tight text-slate-900">{currency(data.salesTrend.currentTotal)}</p>
              <p className="mt-1 text-xs text-slate-500">previous: {currency(data.salesTrend.previousTotal)}</p>
            </div>
          </div>
          <SalesChart trend={data.salesTrend} />
          <div className="mt-4 flex items-center gap-5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-blue-600" /> Selected {period.toLowerCase()}</span>
            <span className="inline-flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-slate-300" /> Previous {period.toLowerCase()}</span>
          </div>
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{period} payments</p>
              <h2 className="mt-1 text-lg font-bold text-slate-900">Collection by method</h2>
            </div>
            <Zap size={20} className="text-amber-500" />
          </div>
          <div className="mt-6 space-y-4">
            {data.paymentMethods.length ? data.paymentMethods.map(([method, amount]) => (
              <div key={method}>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-slate-600">{method}</span>
                  <span className="font-semibold text-slate-800">{currency(amount)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(3, amount / maxMethodAmount * 100)}%` }} />
                </div>
              </div>
            )) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No payment records for this period.</p>}
          </div>
          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
            <span className="text-slate-500">Total collected</span>
            <strong className="text-slate-900">{currency(totalCollection)}</strong>
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className="card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{period}&apos;s order flow</h2>
              <p className="mt-1 text-xs text-slate-500">Orders created in this period, grouped by current status</p>
            </div>
            <button onClick={() => onNavigate('Orders')} className="btn-secondary px-3 py-1.5">
              View all <ArrowRight size={15} />
            </button>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {data.orderFlow.map(([name, value], index) => (
              <div key={name} className="relative overflow-hidden rounded-xl border border-slate-100 bg-slate-50 p-4">
                <span className={`absolute inset-x-0 top-0 h-1 ${['bg-blue-500', 'bg-violet-500', 'bg-amber-500', 'bg-emerald-500', 'bg-slate-500'][index]}`} />
                <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
                <p className="mt-1 text-xs font-medium text-slate-500">{name}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 flex items-center gap-3 rounded-xl bg-blue-50 px-4 py-3 text-xs text-blue-800">
            <CheckCircle2 size={16} />
            <span><strong>{data.orderFlow.find(([name]) => name === 'Delivered')?.[1] || 0} orders</strong> delivered or picked up this {period.toLowerCase()}.</span>
          </div>
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Needs attention</h2>
              <p className="mt-1 text-xs text-slate-500">Ready and on-hold orders</p>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">{data.attention.length} open</span>
          </div>
          <div className="mt-4 space-y-2">
            {data.attention.length ? data.attention.map(({ name, detail, time, status }) => (
              <button
                key={`${name}-${detail}`}
                onClick={() => onNavigate('Orders')}
                className="flex w-full items-center gap-3 rounded-xl border border-transparent p-3 text-left transition hover:border-slate-200 hover:bg-slate-50"
              >
                <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${status === 'Ready' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}><Clock3 size={18} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800">{name}</p>
                  <p className="truncate text-xs text-slate-500">{detail}</p>
                </div>
                <span className="text-[10px] font-semibold text-slate-400">{time}</span>
              </button>
            )) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No orders currently need attention.</p>}
          </div>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">System health</h2>
            <p className="mt-1 text-xs text-slate-500">Database connection, backup and pending activity</p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Database {data.health.database.toLowerCase()}
          </span>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            ['Database status', data.health.database],
            ['Pending changes', data.health.pending],
            ['Last backup', data.health.lastBackup],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
              <span className="text-sm text-slate-500">{label}</span>
              <span className="text-xs font-semibold text-slate-800">{value}</span>
            </div>
          ))}
        </div>
      </section>
      </>}
    </div>
  )
}
