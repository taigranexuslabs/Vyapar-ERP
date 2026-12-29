import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Nfc, Radio, Search, Wifi, WifiOff } from 'lucide-react'
import { api } from '../api'

type EntityRecord = { id: number; values: string[]; created_at: string }
type StaffRecord = EntityRecord
type AttendanceRecord = EntityRecord

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function recordDateKey(record: EntityRecord) {
  const date = new Date(record.created_at)
  return Number.isNaN(date.getTime()) ? '' : localDateKey(date)
}

function timeNow() {
  const date = new Date()
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function monthLabel(date: Date) {
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

export default function Attendance() {
  const [staff, setStaff] = useState<StaffRecord[]>([])
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [currentMonth, setCurrentMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedDate, setSelectedDate] = useState(() => localDateKey(new Date()))
  const [staffFilter, setStaffFilter] = useState('')
  const [demoConnected, setDemoConnected] = useState(false)
  const [demoStaff, setDemoStaff] = useState('')
  const [demoUid, setDemoUid] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [staffResult, attendanceResult] = await Promise.all([api.listEntity('staff'), api.listEntity('attendance')])
      setStaff(staffResult)
      setAttendance(attendanceResult)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load attendance')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const staffOptions = useMemo(() => staff
    .map(record => ({ id: record.id, name: record.values[0] || '', uid: (record.values[8] || '').trim() }))
    .filter(item => item.name)
    .sort((left, right) => left.name.localeCompare(right.name)), [staff])

  const filteredAttendance = useMemo(() => attendance.filter(record => {
    const name = record.values[0] || ''
    return !staffFilter || name === staffFilter
  }), [attendance, staffFilter])

  const attendanceByDate = useMemo(() => {
    const grouped: Record<string, AttendanceRecord[]> = {}
    filteredAttendance.forEach(record => {
      const key = recordDateKey(record)
      if (key) (grouped[key] ||= []).push(record)
    })
    return grouped
  }, [filteredAttendance])

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const first = new Date(year, month, 1)
    const gridStart = new Date(year, month, 1 - first.getDay())
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart)
      date.setDate(gridStart.getDate() + index)
      return date
    })
  }, [currentMonth])

  const selectedRecords = attendanceByDate[selectedDate] || []
  const selectedStaff = staffOptions.find(item => item.id === Number(demoStaff))

  function changeMonth(offset: number) {
    setCurrentMonth(current => new Date(current.getFullYear(), current.getMonth() + offset, 1))
  }

  function selectDemoStaff(id: string) {
    setDemoStaff(id)
    const item = staffOptions.find(candidate => candidate.id === Number(id))
    setDemoUid(item?.uid || '')
  }

  async function fakeNfcScan() {
    setError('')
    setMessage('')
    if (!demoConnected) {
      setError('Connect the demo NFC device first')
      return
    }
    const staffMember = staffOptions.find(item => item.id === Number(demoStaff))
    if (!staffMember) {
      setError('Select a staff member for the demo scan')
      return
    }
    const uid = demoUid.trim().toUpperCase()
    if (!uid) {
      setError('This staff member has no NFC UID. Add one in Staff first.')
      return
    }
    if (staffMember.uid.toUpperCase() !== uid) {
      setError(`Demo UID ${uid} does not match ${staffMember.name}'s saved NFC UID`)
      return
    }
    const today = localDateKey(new Date())
    const existing = attendance.find(record => record.values[0] === staffMember.name && recordDateKey(record) === today)
    const now = timeNow()
    try {
      if (!existing) {
        await api.createEntity('attendance', [staffMember.name, now, '', 'Present', '0', 'Demo NFC scan'])
        setMessage(`${staffMember.name} checked in at ${now} from demo NFC scan`)
      } else if (!existing.values[2]) {
        const values = [...existing.values]
        values[2] = now
        values[3] = 'Checked out'
        values[5] = 'Demo NFC scan'
        await api.updateEntity('attendance', existing.id, values)
        setMessage(`${staffMember.name} checked out at ${now} from demo NFC scan`)
      } else {
        setError(`${staffMember.name} already completed attendance today`)
        return
      }
      await load()
      setSelectedDate(today)
      setCurrentMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Demo NFC scan failed')
    }
  }

  return (
    <div className="space-y-5">
      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">NFC Attendance Device</h2>
            <p className="mt-1 text-sm text-slate-500">Demo USB serial device status and fake NFC scan test. A real device adapter will replace this demo later.</p>
          </div>
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${demoConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
            {demoConnected ? <Wifi size={14} /> : <WifiOff size={14} />}{demoConnected ? 'Demo device connected' : 'Demo device disconnected'}
          </span>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className={`grid h-11 w-11 place-items-center rounded-xl ${demoConnected ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}><Radio size={21} /></div>
              <div><p className="font-semibold text-slate-900">Demo USB serial reader</p><p className="text-xs text-slate-500">COM port simulation · no physical hardware</p></div>
            </div>
            <button type="button" onClick={() => { setDemoConnected(current => !current); setMessage(''); setError('') }} className={demoConnected ? 'btn-secondary mt-4 w-full' : 'btn-primary mt-4 w-full'}>
              {demoConnected ? 'Disconnect demo device' : 'Connect demo device'}
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-3 flex items-center gap-2"><Nfc size={18} className="text-brand-600" /><h3 className="font-semibold text-slate-900">Test fake NFC scan</h3></div>
            <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
              <label><span className="label">Staff member</span><select className="field" value={demoStaff} onChange={e => selectDemoStaff(e.target.value)}><option value="">Select staff</option>{staffOptions.map(item => <option key={item.id} value={item.id}>{item.name}{item.uid ? ` · ${item.uid}` : ' · no UID'}</option>)}</select></label>
              <label><span className="label">Demo NFC UID</span><input className="field uppercase" value={demoUid} onChange={e => setDemoUid(e.target.value)} placeholder="e.g. A1B2C3D4" /></label>
            </div>
            <button type="button" onClick={() => void fakeNfcScan()} disabled={!demoConnected || !demoStaff} className="btn-primary mt-3 w-full disabled:cursor-not-allowed"><Nfc size={16} /> Simulate NFC scan</button>
            {selectedStaff && <p className="mt-2 text-xs text-slate-500">Saved UID: <b>{selectedStaff.uid || 'Not set'}</b>. Add/edit the NFC UID in Staff first.</p>}
          </div>
        </div>
        {error && <div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {message && <div role="status" className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div><h2 className="text-lg font-bold text-slate-900">Attendance Calendar</h2><p className="text-xs text-slate-500">Click a date to see check-in and check-out timestamps.</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <select className="field w-52 pl-9" value={staffFilter} onChange={e => setStaffFilter(e.target.value)}><option value="">All staff</option>{staffOptions.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
            </label>
            <button type="button" aria-label="Previous month" className="btn-secondary h-10 w-10 p-0" onClick={() => changeMonth(-1)}><ChevronLeft size={18} /></button>
            <b className="min-w-36 text-center text-sm text-slate-800">{monthLabel(currentMonth)}</b>
            <button type="button" aria-label="Next month" className="btn-secondary h-10 w-10 p-0" onClick={() => changeMonth(1)}><ChevronRight size={18} /></button>
          </div>
        </div>
        {loading ? <p className="p-8 text-center text-sm text-slate-400">Loading attendance...</p> : <div className="grid lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="overflow-x-auto border-r border-slate-100">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50">{weekdays.map(day => <div key={day} className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">{day}</div>)}</div>
              <div className="grid grid-cols-7">{calendarDays.map(date => {
                const key = localDateKey(date)
                const inMonth = date.getMonth() === currentMonth.getMonth()
                const isToday = key === localDateKey(new Date())
                const records = attendanceByDate[key] || []
                return <button key={key} type="button" onClick={() => setSelectedDate(key)} className={`min-h-28 border-b border-r border-slate-100 p-2 text-left transition hover:bg-brand-50 ${!inMonth ? 'bg-slate-50/60 text-slate-300' : 'bg-white'} ${selectedDate === key ? 'ring-2 ring-inset ring-brand-500' : ''}`}>
                  <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${isToday ? 'bg-brand-600 text-white' : 'text-slate-600'}`}>{date.getDate()}</span>
                  <div className="mt-1 space-y-1">{records.slice(0, 2).map(record => <div key={record.id} className="truncate rounded bg-emerald-50 px-1.5 py-1 text-[10px] font-medium text-emerald-700">{record.values[0]} · {record.values[1] || '--:--'}{record.values[2] ? `–${record.values[2]}` : ''}</div>)}
                    {records.length > 2 && <p className="text-[10px] font-medium text-slate-500">+{records.length - 2} more</p>}
                  </div>
                </button>
              })}</div>
            </div>
          </div>
          <aside className="p-5">
            <h3 className="font-semibold text-slate-900">{selectedDate ? new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Select a date'}</h3>
            <p className="mt-1 text-xs text-slate-500">{selectedRecords.length} attendance record{selectedRecords.length === 1 ? '' : 's'}</p>
            <div className="mt-4 space-y-3">{selectedRecords.length ? selectedRecords.map(record => <div key={record.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2"><b className="text-sm text-slate-900">{record.values[0] || 'Unknown staff'}</b><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${record.values[3] === 'Checked out' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-700'}`}>{record.values[3] || 'Present'}</span></div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-slate-50 p-2"><span className="block text-slate-400">Check in</span><b className="text-slate-700">{record.values[1] || '—'}</b></div><div className="rounded-lg bg-slate-50 p-2"><span className="block text-slate-400">Check out</span><b className="text-slate-700">{record.values[2] || '—'}</b></div></div>
              {record.values[5] && <p className="mt-2 text-[11px] text-slate-400">{record.values[5]}</p>}
            </div>) : <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-400">No attendance records for this date.</div>}</div>
          </aside>
        </div>}
      </section>
    </div>
  )
}
