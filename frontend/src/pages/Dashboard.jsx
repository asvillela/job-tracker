import { useState, useEffect, useMemo, useCallback, useRef } from 'react'

const API = 'http://localhost:8000'

const STATUS_OPTIONS = [
  { value: '',                            label: 'Set status…' },
  { value: 'not_interested',              label: 'Not Interested' },
  { value: 'interested',                  label: 'Interested' },
  { value: 'applied',                     label: 'Applied' },
  { value: 'online_assessment',           label: 'Online Assessment' },
  { value: 'no_longer_under_consideration', label: 'No Longer Under Consideration' },
  { value: 'role_closed',                  label: 'Role Closed' },
  { value: 'invited_for_interview',       label: 'Invited for Interview' },
  { value: 'interviewed',                 label: 'Interviewed' },
  { value: 'received_offer',              label: 'Received Offer' },
]

const REFERRAL_OPTIONS = [
  { value: '',        label: 'Set referral…' },
  { value: 'none',    label: 'No Referral' },
  { value: 'asked',   label: 'Asked' },
  { value: 'granted', label: 'Granted' },
]

const STATUS_ORDER = {
  interested: 0,
  received_offer: 1,
  interviewed: 2,
  invited_for_interview: 3,
  applied: 4,
  online_assessment: 5,
  not_interested: 6,
  no_longer_under_consideration: 7,
  role_closed: 8,
}

function sortJobs(jobs) {
  return [...jobs].sort((a, b) => {
    if (a.newly_found !== b.newly_found) return a.newly_found ? -1 : 1
    const aOrder = a.status ? (STATUS_ORDER[a.status] ?? 4) : -1
    const bOrder = b.status ? (STATUS_ORDER[b.status] ?? 4) : -1
    return aOrder - bOrder
  })
}

function groupByCompany(jobs) {
  const map = new Map()
  for (const job of jobs) {
    const key = job.company_name.toLowerCase()
    if (!map.has(key)) {
      map.set(key, {
        name: job.company_name,
        logo: job.company_logo,
        jobs: [],
      })
    }
    const entry = map.get(key)
    if (!entry.logo && job.company_logo) entry.logo = job.company_logo
    entry.jobs.push(job)
  }
  const groups = [...map.values()]
  groups.forEach(g => { g.jobs = sortJobs(g.jobs) })
  return groups
}

function cardBorder(status) {
  switch (status) {
    case 'received_offer':              return 'border-l-amber-500'
    case 'interviewed':                 return 'border-l-purple-500'
    case 'invited_for_interview':       return 'border-l-indigo-400'
    case 'applied':                     return 'border-l-green-500'
    case 'online_assessment':           return 'border-l-orange-400'
    case 'interested':                  return 'border-l-blue-500'
    case 'not_interested':
    case 'no_longer_under_consideration': return 'border-l-gray-300'
    case 'role_closed':                   return 'border-l-red-300'
    default:                            return 'border-l-gray-200'
  }
}

function isFaded(status) {
  return status === 'not_interested' || status === 'no_longer_under_consideration' || status === 'role_closed'
}

function formatDate(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    if (isNaN(d)) return iso
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  } catch { return iso }
}

// ─── Job Card ────────────────────────────────────────────────────────────────

function JobCard({ job, onPatch, onDelete, profile }) {
  const [contact, setContact] = useState(job.referral_contact || '')
  const prevContact = useRef(job.referral_contact || '')
  const [dateApplied, setDateApplied] = useState(job.date_applied || '')
  const prevDateApplied = useRef(job.date_applied || '')

  const [copied, setCopied] = useState(false)

  async function handleCopyPrompt() {
    const jobDetails = [
      `Title: ${job.title}`,
      `Company: ${job.company_name}`,
      job.location && `Location: ${job.location}`,
      job.team && `Team: ${job.team}`,
      job.base_pay && `Base Pay: ${job.base_pay}`,
      job.role_type && `Role Type: ${job.role_type === 'people_manager' ? 'People Manager' : 'Individual Contributor'}`,
    ].filter(Boolean).join('\n')

    const descriptionSection = job.description ? `\n\n## Job Description\n${job.description}` : ''

    const prompt = `## Job\n${jobDetails}${descriptionSection}\n\nPlease evaluate my fit for this role, identify any gaps between my background and the requirements, suggest how I should position my experience in my CV and cover letter, and recommend whether I should prioritize this application.`

    await navigator.clipboard.writeText(prompt)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  useEffect(() => {
    setContact(job.referral_contact || '')
    prevContact.current = job.referral_contact || ''
  }, [job.referral_contact])

  useEffect(() => {
    setDateApplied(job.date_applied || '')
    prevDateApplied.current = job.date_applied || ''
  }, [job.date_applied])

  function handleStatusChange(e) {
    const newStatus = e.target.value
    const patch = { status: newStatus || null }
    if (newStatus) patch.newly_found = false
    if (newStatus === 'applied' && !dateApplied) {
      const today = new Date().toISOString().split('T')[0]
      setDateApplied(today)
      prevDateApplied.current = today
      patch.date_applied = today
    }
    onPatch(job.id, patch)
  }

  function handleReferralChange(e) {
    const newReferral = e.target.value
    const patch = { referral_status: newReferral || null }
    if (newReferral && newReferral !== 'none') patch.newly_found = false
    if (!newReferral || newReferral === 'none') {
      patch.referral_contact = null
      setContact('')
      prevContact.current = ''
    }
    onPatch(job.id, patch)
  }

  function handleContactBlur() {
    if (contact !== prevContact.current) {
      prevContact.current = contact
      onPatch(job.id, { referral_contact: contact })
    }
  }

  function handleDateAppliedChange(e) {
    const val = e.target.value
    setDateApplied(val)
    prevDateApplied.current = val
    onPatch(job.id, { date_applied: val || null })
  }

  const showContact = job.referral_status === 'asked' || job.referral_status === 'granted'
  const showDateApplied = ['applied', 'online_assessment', 'invited_for_interview', 'interviewed', 'received_offer'].includes(job.status)
  const faded = isFaded(job.status)
  const bg = (job.newly_found || job.status === 'interested') ? 'bg-yellow-50' : 'bg-white'

  const selectCls = 'text-xs border border-gray-200 rounded px-1.5 py-1 bg-white text-gray-600 focus:outline-none focus:ring-1 focus:ring-blue-400 cursor-pointer'

  return (
    <div className={`border-l-4 ${cardBorder(job.status)} ${bg} ${faded ? 'opacity-50' : ''} px-4 py-2`}>
      {/* Row 1: title · job-id · link · delete */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {job.newly_found && (
            <span className="shrink-0 text-[10px] font-bold px-1 py-px bg-yellow-300 text-yellow-900 rounded uppercase tracking-wide">New</span>
          )}
          {job.role_type === 'people_manager' && (
            <span className="shrink-0 text-[10px] font-semibold px-1 py-px bg-blue-100 text-blue-700 rounded uppercase tracking-wide">PM</span>
          )}
          {job.role_type === 'individual_contributor' && (
            <span className="shrink-0 text-[10px] font-semibold px-1 py-px bg-gray-100 text-gray-500 rounded uppercase tracking-wide">IC</span>
          )}
          <span className="text-sm font-medium text-gray-900 truncate">{job.title}</span>
        </div>
        <span className="font-mono text-gray-300 text-[11px] shrink-0">
          {job.external_job_id || `#${job.job_id}`}
        </span>
        {job.url && (
          <a href={job.url} target="_blank" rel="noreferrer"
            className="text-xs text-blue-400 hover:text-blue-600 shrink-0">→</a>
        )}
        <button
          onClick={() => {
            if (window.confirm('Delete this position? It will reappear on the next scan.')) onDelete(job.id)
          }}
          className="text-gray-300 hover:text-red-400 transition-colors text-xs leading-none shrink-0"
          title="Delete position"
        >✕</button>
      </div>

      {/* Row 2: meta · copy prompt */}
      <div className="flex items-center gap-1.5 text-xs text-gray-400 mt-0.5">
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          {job.location && <span className="truncate">{job.location}</span>}
          {job.date_posted && <><span>·</span><span className="shrink-0">{formatDate(job.date_posted)}</span></>}
          {job.base_pay && <><span>·</span><span className="text-gray-500 shrink-0">{job.base_pay}</span></>}
        </div>
        <button onClick={handleCopyPrompt}
          className="text-[11px] text-gray-300 hover:text-blue-400 transition-colors shrink-0">
          {copied ? 'Copied!' : 'Copy Analysis Prompt'}
        </button>
      </div>

      {/* Row 3: dropdowns */}
      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
        <select value={job.status || ''} onChange={handleStatusChange} className={selectCls}>
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {showDateApplied && (
          <input
            type="date"
            value={dateApplied}
            onChange={handleDateAppliedChange}
            className="text-xs border border-gray-200 rounded px-1.5 py-1 text-gray-600 focus:outline-none focus:ring-1 focus:ring-blue-400 cursor-pointer"
          />
        )}
        <select value={job.referral_status || ''} onChange={handleReferralChange} className={selectCls}>
          {REFERRAL_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {showContact && (
          <input
            type="text"
            value={contact}
            onChange={e => setContact(e.target.value)}
            onBlur={handleContactBlur}
            placeholder={job.referral_status === 'asked' ? 'Contact…' : 'Granted by…'}
            className="text-xs border border-gray-200 rounded px-1.5 py-1 text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-400 w-28"
          />
        )}
      </div>
    </div>
  )
}

// ─── Toast ───────────────────────────────────────────────────────────────────

function Toast({ message, onDismiss }) {
  return (
    <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-gray-900 text-white text-sm px-4 py-3 rounded-xl shadow-xl">
      <span>{message}</span>
      <button onClick={onDismiss} className="text-gray-400 hover:text-white leading-none">✕</button>
    </div>
  )
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

// ─── Add Job Modal ────────────────────────────────────────────────────────────

function AddJobModal({ companies, onClose, onJobAdded }) {
  const today = new Date().toISOString().split('T')[0]
  const [mode, setMode] = useState('url') // 'url' | 'fetching' | 'assign' | 'manual'
  const [linkedinUrl, setLinkedinUrl] = useState('')
  const [fetchError, setFetchError] = useState(null)
  const [fetched, setFetched] = useState(null)
  const [companyId, setCompanyId] = useState('')
  const [newCompanyName, setNewCompanyName] = useState('')
  const [manual, setManual] = useState({
    title: '', location: '', team: '', job_id: '', url: '', date_posted: today, description: '',
  })
  const [saving, setSaving] = useState(false)

  async function handleFetch() {
    if (!linkedinUrl.trim()) return
    setMode('fetching')
    setFetchError(null)
    try {
      const res = await fetch(`${API}/api/jobs/fetch-linkedin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: linkedinUrl.trim() }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail || 'Fetch failed')
      }
      const data = await res.json()
      setFetched(data)
      const match = companies.find(c =>
        (data.company_name || '').toLowerCase().includes(c.name.toLowerCase()) ||
        c.name.toLowerCase().includes((data.company_name || '').toLowerCase())
      )
      setCompanyId(match ? String(match.id) : '')
      setMode('assign')
    } catch (err) {
      setFetchError(err.message || 'Could not fetch job details')
      setManual(p => ({ ...p, url: linkedinUrl.trim() }))
      setMode('manual')
    }
  }

  async function handleSave(jobData) {
    setSaving(true)
    try {
      const payload = {
        ...jobData,
        ...(companyId && companyId !== 'new'
          ? { company_id: Number(companyId) }
          : { company_name: newCompanyName.trim() }),
      }
      const res = await fetch(`${API}/api/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error()
      onJobAdded(await res.json())
      onClose()
    } catch {
      alert('Failed to save job.')
    } finally {
      setSaving(false)
    }
  }

  const canSave = companyId && (companyId !== 'new' || newCompanyName.trim())
  const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400'

  const companySelector = (
    <div>
      <label className="block text-xs font-medium text-gray-500 mb-1">Company *</label>
      <select
        value={companyId}
        onChange={e => setCompanyId(e.target.value)}
        className={inputCls}
      >
        <option value="">Select a company…</option>
        {companies.map(c => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
        <option value="new">+ New company…</option>
      </select>
      {companyId === 'new' && (
        <input
          type="text"
          value={newCompanyName}
          onChange={e => setNewCompanyName(e.target.value)}
          placeholder="Company name"
          className={`mt-2 ${inputCls}`}
        />
      )}
    </div>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-800">Add Job</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 leading-none text-lg">✕</button>
        </div>

        <div className="px-6 py-5 space-y-4">

          {/* Step 1 — URL input */}
          {mode === 'url' && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">LinkedIn Job URL</label>
                <input
                  type="url"
                  value={linkedinUrl}
                  onChange={e => setLinkedinUrl(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleFetch()}
                  placeholder="https://www.linkedin.com/jobs/view/…"
                  className={inputCls}
                  autoFocus
                />
              </div>
              <button
                onClick={handleFetch}
                disabled={!linkedinUrl.trim()}
                className="w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
              >
                Fetch Job Details
              </button>
              <p className="text-center">
                <button
                  onClick={() => setMode('manual')}
                  className="text-xs text-gray-400 hover:text-blue-500 transition-colors"
                >
                  Add manually instead →
                </button>
              </p>
            </>
          )}

          {/* Step 1.5 — Fetching */}
          {mode === 'fetching' && (
            <div className="flex flex-col items-center py-10 gap-3">
              <Spinner />
              <p className="text-sm text-gray-500">Fetching job details from LinkedIn…</p>
              <p className="text-xs text-gray-400">This can take up to 60 seconds</p>
              <button onClick={onClose} className="text-xs text-gray-400 hover:text-gray-600 mt-2">Cancel</button>
            </div>
          )}

          {/* Step 2 — Assign company */}
          {mode === 'assign' && fetched && (
            <>
              <div className="bg-gray-50 rounded-xl p-4 space-y-1">
                <p className="text-sm font-semibold text-gray-800">{fetched.title}</p>
                {fetched.company_name && <p className="text-xs text-gray-500">{fetched.company_name}</p>}
                {fetched.location && <p className="text-xs text-gray-400">{fetched.location}</p>}
                {fetched.base_pay && <p className="text-xs text-gray-400">{fetched.base_pay}</p>}
              </div>
              {companySelector}
              <div className="flex gap-3">
                <button
                  onClick={() => handleSave(fetched)}
                  disabled={!canSave || saving}
                  className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {saving ? 'Saving…' : 'Add Job'}
                </button>
                <button
                  onClick={() => {
                    setManual({
                      title: fetched.title || '',
                      location: fetched.location || '',
                      team: fetched.team || '',
                      job_id: fetched.job_id || '',
                      url: fetched.url || linkedinUrl,
                      date_posted: fetched.date_posted || today,
                      description: fetched.description || '',
                    })
                    setMode('manual')
                  }}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-medium rounded-lg transition-colors"
                >
                  Edit details
                </button>
              </div>
            </>
          )}

          {/* Manual form */}
          {mode === 'manual' && (
            <>
              {fetchError && (
                <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Could not fetch from LinkedIn — fill in the details below.
                </div>
              )}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Job Title *</label>
                  <input type="text" value={manual.title}
                    onChange={e => setManual(p => ({ ...p, title: e.target.value }))}
                    placeholder="Senior Finance Manager" className={inputCls} autoFocus />
                </div>
                {companySelector}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Location</label>
                  <input type="text" value={manual.location}
                    onChange={e => setManual(p => ({ ...p, location: e.target.value }))}
                    placeholder="Seattle, WA" className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Team</label>
                    <input type="text" value={manual.team}
                      onChange={e => setManual(p => ({ ...p, team: e.target.value }))}
                      placeholder="Finance" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Job ID / Reference</label>
                    <input type="text" value={manual.job_id}
                      onChange={e => setManual(p => ({ ...p, job_id: e.target.value }))}
                      placeholder="A3192563" className={inputCls} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">URL / Link</label>
                    <input type="url" value={manual.url}
                      onChange={e => setManual(p => ({ ...p, url: e.target.value }))}
                      placeholder="https://…" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Date Posted</label>
                    <input type="date" value={manual.date_posted}
                      onChange={e => setManual(p => ({ ...p, date_posted: e.target.value }))}
                      className={inputCls} />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Job Description</label>
                  <textarea value={manual.description}
                    onChange={e => setManual(p => ({ ...p, description: e.target.value }))}
                    rows={4} placeholder="Paste the job description here…"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-y" />
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => handleSave(manual)}
                  disabled={!manual.title.trim() || !canSave || saving}
                  className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {saving ? 'Saving…' : 'Add Job'}
                </button>
                {!fetchError && (
                  <button
                    onClick={() => setMode('url')}
                    className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-medium rounded-lg transition-colors"
                  >
                    ← Back
                  </button>
                )}
              </div>
            </>
          )}

        </div>
      </div>
    </div>
  )
}

// ─── Company Block ────────────────────────────────────────────────────────────

function CompanyBlock({ name, logo, companyJobs, onPatch, onDelete, profile }) {
  return (
    <section>
      <div className="flex items-center gap-2 mb-2">
        {logo && (
          <img
            src={logo}
            alt=""
            className="w-6 h-6 rounded object-contain shrink-0"
            onError={e => { e.currentTarget.style.display = 'none' }}
          />
        )}
        <h2 className="text-base font-semibold text-gray-700">{name}</h2>
        <span className="text-xs text-gray-400">
          {companyJobs.length} job{companyJobs.length !== 1 ? 's' : ''}
        </span>
      </div>
      <div className="border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-100">
        {companyJobs.map(job => (
          <JobCard key={job.id} job={job} onPatch={onPatch} onDelete={onDelete} profile={profile} />
        ))}
      </div>
    </section>
  )
}

// ─── Dashboard ───────────────────────────────────────────────────────────────

export default function Dashboard() {
  const [jobs, setJobs] = useState([])
  const [profile, setProfile] = useState(null)
  const [companies, setCompanies] = useState([])
  const [scanning, setScanning] = useState(false)
  const [inactiveOpen, setInactiveOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [showAddModal, setShowAddModal] = useState(false)

  const INACTIVE_STATUSES = new Set(['not_interested', 'no_longer_under_consideration', 'role_closed'])
  const activeCompanies = useMemo(() => groupByCompany(jobs.filter(j => !INACTIVE_STATUSES.has(j.status))), [jobs])
  const inactiveCompanies = useMemo(() => groupByCompany(jobs.filter(j => INACTIVE_STATUSES.has(j.status))), [jobs])

  async function fetchJobs() {
    try {
      const res = await fetch(`${API}/api/jobs`)
      if (!res.ok) return
      setJobs(await res.json())
    } catch {}
  }

  useEffect(() => {
    fetchJobs()
    fetch(`${API}/api/profile`).then(r => r.json()).then(setProfile).catch(() => {})
    fetch(`${API}/api/companies`).then(r => r.json()).then(setCompanies).catch(() => {})
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  async function handleReviewJobs(jobList) {
    if (!jobList.length) return

    const positionBlocks = jobList.map((job, i) => [
      `## Position ${i + 1}: ${job.title} — ${job.company_name}`,
      job.location && `Location: ${job.location}`,
      job.team && `Team: ${job.team}`,
      job.base_pay && `Salary: ${job.base_pay}`,
      job.description && `\n${job.description}`,
    ].filter(Boolean).join('\n')).join('\n\n')

    const section2 = `SECTION 2 — NEW POSITIONS TO REVIEW\n\n${positionBlocks}`

    const section3 = `SECTION 3 — INSTRUCTIONS

You are a senior career advisor. Based on the candidate background above, evaluate each position and classify it as one of:

- NO BRAINER SKIP: Poor match, not worth the candidate's time
- NO BRAINER APPLY: Strong match, candidate should prioritize this
- MAYBE: Unclear fit, worth a deeper look

For each position provide:
1. Classification (one of the three above)
2. Two-sentence justification

After the classifications, tell me:
- Which positions you classified as NO BRAINER APPLY, and what the single strongest reason is for each
- Which positions you classified as MAYBE, and what the key uncertainty is for each

Format your response so it's easy to scan. Use the position number and title as headers.

After I read your response, I may ask follow-up questions for specific positions, such as:
- CV and cover letter adjustments to maximize fit
- Total compensation range to target when asked
- How to answer 'What specific elements of this role align with your career goals?' (max 200 characters — punchy and specific, not a full paragraph)
- For MAYBE positions: deeper argument for or against applying
Please be ready to go deep on any of these.`

    const prompt = [section2, section3].join('\n\n---\n\n')
    await navigator.clipboard.writeText(prompt)
    setToast(`Copied ${jobList.length} position${jobList.length !== 1 ? 's' : ''} for review`)
  }

  async function handleScan() {
    setScanning(true)
    try {
      const res = await fetch(`${API}/api/scrape`, { method: 'POST' })
      if (!res.ok) throw new Error()
      const { new_jobs } = await res.json()
      await fetchJobs()
      setToast(`Scan complete — ${new_jobs} new job${new_jobs === 1 ? '' : 's'} found`)
    } catch {
      setToast('Scan failed. Make sure the backend is running.')
    } finally {
      setScanning(false)
    }
  }

  const handlePatch = useCallback(async (id, changes) => {
    try {
      const res = await fetch(`${API}/api/jobs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      })
      if (!res.ok) return
      const updated = await res.json()
      setJobs(prev => prev.map(j => j.id === id ? updated : j))
    } catch {}
  }, [])

  const handleDelete = useCallback(async (id) => {
    try {
      await fetch(`${API}/api/jobs/${id}`, { method: 'DELETE' })
      setJobs(prev => prev.filter(j => j.id !== id))
    } catch {}
  }, [])

  const totalNew = jobs.filter(j => j.newly_found).length
  const totalInterested = jobs.filter(j => j.status === 'interested').length
  const totalApplied = jobs.filter(j => ['applied', 'online_assessment', 'invited_for_interview', 'interviewed', 'received_offer'].includes(j.status)).length
  const totalCompanies = activeCompanies.length
  const totalAssessment = jobs.filter(j => ['online_assessment', 'invited_for_interview', 'interviewed'].includes(j.status)).length
  const totalOffer = jobs.filter(j => j.status === 'received_offer').length
  const totalNoLonger = jobs.filter(j => j.status === 'no_longer_under_consideration').length

  return (
    <div className="max-w-4xl mx-auto py-8 px-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Dashboard</h1>
        <div className="flex items-center gap-2">
          {totalInterested > 0 && (
            <button
              onClick={() => handleReviewJobs(jobs.filter(j => j.status === 'interested'))}
              className="px-4 py-2 bg-yellow-100 hover:bg-yellow-200 text-yellow-800 text-sm font-medium rounded-lg transition-colors shadow-sm"
            >
              Review {totalInterested} Interested
            </button>
          )}
          {totalNew > 0 && (
            <button
              onClick={() => handleReviewJobs(jobs.filter(j => j.newly_found))}
              className="px-4 py-2 bg-yellow-400 hover:bg-yellow-500 text-yellow-900 text-sm font-medium rounded-lg transition-colors shadow-sm"
            >
              Review {totalNew} New
            </button>
          )}
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 text-sm font-medium rounded-lg transition-colors shadow-sm"
          >
            + Add Job
          </button>
          <button
            onClick={handleScan}
            disabled={scanning}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors shadow-sm"
          >
            {scanning && <Spinner />}
            {scanning ? 'Scanning…' : 'Scan for New Jobs'}
          </button>
        </div>
      </div>

      {/* Summary */}
      {(totalNew + totalInterested + totalApplied + totalAssessment + totalOffer + totalNoLonger) > 0 && (
        <div className="flex gap-4 mb-8">
          {totalNew > 0 && (
            <div className="flex flex-col items-center px-5 py-3 bg-yellow-50 border border-yellow-200 rounded-xl">
              <span className="text-2xl font-bold text-yellow-700">{totalNew}</span>
              <span className="text-xs text-yellow-600 mt-0.5">New</span>
            </div>
          )}
          {totalInterested > 0 && (
            <div className="flex flex-col items-center px-5 py-3 bg-yellow-50 border border-yellow-200 rounded-xl">
              <span className="text-2xl font-bold text-yellow-700">{totalInterested}</span>
              <span className="text-xs text-yellow-600 mt-0.5">Interested</span>
            </div>
          )}
          {totalApplied > 0 && (
            <div className="flex flex-col items-center px-5 py-3 bg-green-50 border border-green-200 rounded-xl">
              <span className="text-2xl font-bold text-green-700">{totalApplied}</span>
              <span className="text-xs text-green-600 mt-0.5">Applied</span>
            </div>
          )}
          {totalAssessment > 0 && (
            <div className="flex flex-col items-center px-5 py-3 bg-orange-50 border border-orange-200 rounded-xl">
              <span className="text-2xl font-bold text-orange-600">{totalAssessment}</span>
              <span className="text-xs text-orange-500 mt-0.5">Assessment</span>
            </div>
          )}
          {totalOffer > 0 && (
            <div className="flex flex-col items-center px-5 py-3 bg-amber-50 border border-amber-300 rounded-xl">
              <span className="text-2xl font-bold text-amber-600">{totalOffer}</span>
              <span className="text-xs text-amber-500 mt-0.5">Offer</span>
            </div>
          )}
          {totalCompanies > 0 && (
            <div className="flex flex-col items-center px-5 py-3 bg-blue-50 border border-blue-200 rounded-xl">
              <span className="text-2xl font-bold text-blue-700">{totalCompanies}</span>
              <span className="text-xs text-blue-600 mt-0.5">Companies</span>
            </div>
          )}
          {totalNoLonger > 0 && (
            <div className="flex flex-col items-center px-5 py-3 bg-gray-50 border border-gray-200 rounded-xl">
              <span className="text-2xl font-bold text-gray-500">{totalNoLonger}</span>
              <span className="text-xs text-gray-400 mt-0.5">No Longer</span>
            </div>
          )}
        </div>
      )}

      {/* Content */}
      {activeCompanies.length === 0 && inactiveCompanies.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-gray-400 text-sm">No jobs yet.</p>
          <p className="text-gray-400 text-sm mt-1">
            Add companies in <a href="/interests" className="text-blue-500 hover:underline">Interests</a> and run a scan.
          </p>
        </div>
      ) : (
        <div className="space-y-16">
          {/* Active */}
          {activeCompanies.length > 0 && (
            <div className="space-y-8">
              {activeCompanies.map(({ name, logo, jobs: companyJobs }) => (
                <CompanyBlock key={name} name={name} logo={logo} companyJobs={companyJobs}
                  onPatch={handlePatch} onDelete={handleDelete} profile={profile} />
              ))}
            </div>
          )}

          {/* Inactive */}
          {inactiveCompanies.length > 0 && (
            <div>
              <button
                onClick={() => setInactiveOpen(o => !o)}
                className="flex items-center gap-3 w-full text-left group"
              >
                <span className="text-sm font-mono text-gray-400 group-hover:text-gray-600 transition-colors w-4">
                  {inactiveOpen ? '−' : '+'}
                </span>
                <h2 className="text-lg font-semibold text-gray-400 group-hover:text-gray-600 transition-colors">Inactive</h2>
                <div className="flex-1 border-t border-gray-200" />
                <span className="text-xs text-gray-400">
                  {inactiveCompanies.reduce((n, c) => n + c.jobs.length, 0)} position{inactiveCompanies.reduce((n, c) => n + c.jobs.length, 0) !== 1 ? 's' : ''}
                </span>
              </button>
              {inactiveOpen && (
                <div className="space-y-8 mt-6">
                  {inactiveCompanies.map(({ name, logo, jobs: companyJobs }) => (
                    <CompanyBlock key={name} name={name} logo={logo} companyJobs={companyJobs}
                      onPatch={handlePatch} onDelete={handleDelete} profile={profile} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}

      {showAddModal && (
        <AddJobModal
          companies={companies}
          onClose={() => setShowAddModal(false)}
          onJobAdded={job => {
            setJobs(prev => [...prev, job])
            fetch(`${API}/api/companies`).then(r => r.json()).then(setCompanies).catch(() => {})
          }}
        />
      )}
    </div>
  )
}
