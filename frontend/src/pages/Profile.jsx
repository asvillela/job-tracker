import { useState, useEffect, useRef } from 'react'

const API = 'http://localhost:8000'

export default function Profile() {
  const [cvStatus, setCvStatus] = useState(null)       // null | 'saving' | 'saved' | 'error'
  const [summaryStatus, setSummaryStatus] = useState(null) // null | 'saving' | 'error'
  const [summary, setSummary] = useState('')
  const [savedSummary, setSavedSummary] = useState(null) // what's currently in the DB
  const [savedCvFilename, setSavedCvFilename] = useState(null) // filename already in DB
  const [pendingFilename, setPendingFilename] = useState('') // file chosen but not yet uploaded
  const fileInputRef = useRef(null)

  useEffect(() => {
    fetch(`${API}/api/profile`)
      .then(r => r.json())
      .then(data => {
        const s = data.experience_summary || ''
        setSummary(s)
        setSavedSummary(s)
        setSavedCvFilename(data.cv_filename || null)
      })
      .catch(() => {})
  }, [])

  const summaryIsSaved = savedSummary !== null && summary === savedSummary

  async function handleCvUpload() {
    const file = fileInputRef.current?.files?.[0]
    if (!file) return
    setCvStatus('saving')
    const form = new FormData()
    form.append('file', file)
    try {
      const res = await fetch(`${API}/api/profile/upload`, { method: 'POST', body: form })
      if (!res.ok) throw new Error()
      setSavedCvFilename(pendingFilename)
      setPendingFilename('')
      fileInputRef.current.value = ''
      setCvStatus('saved')
    } catch {
      setCvStatus('error')
    }
  }

  async function handleSummarySave() {
    setSummaryStatus('saving')
    try {
      const res = await fetch(`${API}/api/profile/summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary }),
      })
      if (!res.ok) throw new Error()
      setSavedSummary(summary)
      setSummaryStatus(null)
    } catch {
      setSummaryStatus('error')
    }
  }

  return (
    <div className="max-w-2xl mx-auto py-10 px-4 space-y-10">
      <h1 className="text-2xl font-bold text-gray-800">Profile</h1>

      {/* CV Upload */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4 shadow-sm">
        <h2 className="text-lg font-semibold text-gray-700">Upload your CV</h2>

        {savedCvFilename && !cvStatus && (
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <span className="text-gray-400">Loaded:</span>
            <span className="font-medium text-gray-800">{savedCvFilename}</span>
          </div>
        )}

        <div className="flex items-center gap-3">
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg border border-gray-300 text-sm transition-colors">
            <span>{pendingFilename || 'Choose PDF…'}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={e => {
                setPendingFilename(e.target.files?.[0]?.name || '')
                setCvStatus(null)
              }}
            />
          </label>
          <button
            onClick={handleCvUpload}
            disabled={!pendingFilename || cvStatus === 'saving'}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
          >
            {cvStatus === 'saving' ? 'Uploading…' : 'Upload'}
          </button>
        </div>

        {cvStatus === 'saved' && (
          <p className="text-green-600 text-sm font-medium">CV saved.</p>
        )}
        {cvStatus === 'error' && (
          <p className="text-red-500 text-sm">Upload failed. Make sure the backend is running and the file is a PDF.</p>
        )}
      </section>

      {/* Experience Summary */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-gray-700">Your experience summary</h2>
          {summaryIsSaved && (
            <span className="px-2 py-0.5 text-xs font-medium bg-green-100 text-green-700 rounded-full">
              Saved
            </span>
          )}
        </div>
        <textarea
          value={summary}
          onChange={e => { setSummary(e.target.value); setSummaryStatus(null) }}
          rows={8}
          placeholder="Paste or type your background here…"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-y"
        />
        <div className="flex items-center gap-4">
          <button
            onClick={handleSummarySave}
            disabled={summaryStatus === 'saving' || summaryIsSaved}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
          >
            {summaryStatus === 'saving' ? 'Saving…' : 'Save'}
          </button>
          {summaryStatus === 'error' && (
            <p className="text-red-500 text-sm">Save failed.</p>
          )}
        </div>
      </section>
    </div>
  )
}
