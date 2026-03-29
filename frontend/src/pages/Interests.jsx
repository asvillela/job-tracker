import { useState, useEffect } from 'react'

const API = 'http://localhost:8000'

const EMPTY_FORM = { name: '', linkedin_keywords: '', location_filter: '', title_keywords: '', enabled: true, logo_url: '', max_results: 50 }

const MAX_RESULTS_OPTIONS = [50, 100, 200, 300]

export default function Interests() {
  const [companies, setCompanies] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch(`${API}/api/companies`)
      .then(r => r.json())
      .then(setCompanies)
      .catch(() => {})
  }, [])

  function handleChange(e) {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }))
  }

  async function handleSave() {
    if (!form.name.trim()) return
    setSaving(true)
    try {
      if (editingId !== null) {
        const res = await fetch(`${API}/api/companies/${editingId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })
        const updated = await res.json()
        setCompanies(prev => prev.map(c => c.id === editingId ? updated : c))
      } else {
        const res = await fetch(`${API}/api/companies`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })
        const created = await res.json()
        setCompanies(prev => [...prev, created])
      }
      setForm(EMPTY_FORM)
      setEditingId(null)
    } catch {
      // silent — user can retry
    } finally {
      setSaving(false)
    }
  }

  function handleEdit(company) {
    setEditingId(company.id)
    setForm({
      name: company.name,
      linkedin_keywords: company.linkedin_keywords,
      location_filter: company.location_filter,
      title_keywords: company.title_keywords,
      enabled: company.enabled,
      logo_url: company.logo_url || '',
      max_results: company.max_results || 50,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleCancelEdit() {
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this company?')) return
    await fetch(`${API}/api/companies/${id}`, { method: 'DELETE' })
    setCompanies(prev => prev.filter(c => c.id !== id))
    if (editingId === id) {
      setEditingId(null)
      setForm(EMPTY_FORM)
    }
  }

  async function handleToggleAll() {
    const allEnabled = companies.every(c => c.enabled)
    const newEnabled = !allEnabled
    await Promise.all(companies.map(company =>
      fetch(`${API}/api/companies/${company.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: newEnabled }),
      })
    ))
    setCompanies(prev => prev.map(c => ({ ...c, enabled: newEnabled })))
  }

  async function handleToggleEnabled(company) {
    const newEnabled = !company.enabled
    try {
      const res = await fetch(`${API}/api/companies/${company.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: newEnabled }),
      })
      const updated = await res.json()
      setCompanies(prev => prev.map(c => c.id === company.id ? updated : c))
    } catch {}
  }

  return (
    <div className="max-w-2xl mx-auto py-10 px-4 space-y-8">
      <h1 className="text-2xl font-bold text-gray-800">Interests</h1>

      {/* Form */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4 shadow-sm">
        <h2 className="text-lg font-semibold text-gray-700">
          {editingId !== null ? 'Edit Company' : 'Add Company'}
        </h2>

        <div className="space-y-3">
          <Field
            label="Company Name"
            name="name"
            value={form.name}
            onChange={handleChange}
            placeholder="Amazon"
          />
          <Field
            label="LinkedIn Keywords"
            name="linkedin_keywords"
            value={form.linkedin_keywords}
            onChange={handleChange}
            placeholder="Finance"
          />
          <Field
            label="Location Filter"
            name="location_filter"
            value={form.location_filter}
            onChange={handleChange}
            placeholder="Seattle"
          />
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Logo URL <span className="font-normal text-gray-400">(optional — auto-fetched from scan)</span></label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                name="logo_url"
                value={form.logo_url}
                onChange={handleChange}
                placeholder="https://…"
                className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
              {form.logo_url && (
                <img src={form.logo_url} alt="" className="w-8 h-8 rounded object-contain border border-gray-200 shrink-0" />
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Max Results per Scan</label>
            <select
              name="max_results"
              value={form.max_results}
              onChange={e => setForm(prev => ({ ...prev, max_results: Number(e.target.value) }))}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400"
            >
              {MAX_RESULTS_OPTIONS.map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Position Keywords
              <span className="font-normal text-gray-400 ml-1">— one set per line; all words must match (commas or spaces)</span>
            </label>
            <textarea
              name="title_keywords"
              value={form.title_keywords}
              onChange={handleChange}
              placeholder={"Senior,Finance,Manager\nSr,Finance,Manager\nSenior,Financial,Manager"}
              rows={4}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-y font-mono"
            />
          </div>
        </div>

        <div className="flex gap-3 pt-1">
          <button
            onClick={handleSave}
            disabled={!form.name.trim() || saving}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
          >
            {saving ? 'Saving…' : 'Save Company'}
          </button>
          {editingId !== null && (
            <button
              onClick={handleCancelEdit}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-medium rounded-lg transition-colors"
            >
              Cancel
            </button>
          )}
        </div>
      </section>

      {/* Company cards */}
      {companies.length > 0 && (
        <section className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={handleToggleAll}
              className="text-xs text-gray-500 hover:text-blue-600 transition-colors"
            >
              {companies.every(c => c.enabled) ? 'Disable all' : 'Enable all'}
            </button>
          </div>
          {companies.map(company => {
            const isEditing = editingId === company.id
            const isDisabled = !company.enabled
            return (
              <div
                key={company.id}
                className={`bg-white border rounded-xl p-5 shadow-sm space-y-2 transition-opacity
                  ${isEditing ? 'border-blue-400 ring-1 ring-blue-300' : 'border-gray-200'}
                  ${isDisabled ? 'opacity-50' : ''}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <Toggle enabled={company.enabled} onToggle={() => handleToggleEnabled(company)} />
                    <h3 className="font-semibold text-gray-800">{company.name}</h3>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => handleEdit(company)}
                      className="px-3 py-1 text-xs font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(company.id)}
                      className="px-3 py-1 text-xs font-medium bg-red-50 hover:bg-red-100 text-red-600 rounded-md transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <dl className="text-sm text-gray-600 space-y-1">
                  {company.linkedin_keywords && (
                    <Row label="LinkedIn keywords" value={company.linkedin_keywords} />
                  )}
                  {company.location_filter && (
                    <Row label="Location" value={company.location_filter} />
                  )}
                  {(company.max_results || 50) !== 50 && (
                    <Row label="Max results" value={company.max_results} />
                  )}
                  {company.title_keywords && (
                    <div className="flex gap-2">
                      <dt className="text-gray-400 shrink-0">Position keywords:</dt>
                      <dd className="text-gray-700 space-y-0.5">
                        {company.title_keywords.split('\n').filter(l => l.trim()).map((line, i) => (
                          <div key={i} className="font-mono text-xs bg-gray-50 rounded px-1.5 py-0.5">{line.trim()}</div>
                        ))}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            )
          })}
        </section>
      )}

      {companies.length === 0 && (
        <p className="text-gray-400 text-sm">No companies saved yet.</p>
      )}
    </div>
  )
}

function Toggle({ enabled, onToggle }) {
  return (
    <button
      onClick={onToggle}
      title={enabled ? 'Click to disable' : 'Click to enable'}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${enabled ? 'bg-blue-600' : 'bg-gray-300'}`}
    >
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  )
}

function Field({ label, name, value, onChange, placeholder }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
      <input
        type="text"
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400"
      />
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex gap-2">
      <dt className="text-gray-400 shrink-0">{label}:</dt>
      <dd className="text-gray-700">{value}</dd>
    </div>
  )
}
