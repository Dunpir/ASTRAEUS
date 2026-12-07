import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookmarkCheck, FileDown, GitCompare, Search, Tag, Trash2 } from 'lucide-react'
import {
  deleteSavedMission,
  fetchSavedMissions,
  generateReportPayload,
  updateSavedMission,
} from '../api/client'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { downloadMissionSafetyPdf } from '../lib/pdfReport'
import { useAppStore } from '../store/useAppStore'

export function MissionsPage() {
  const queryClient = useQueryClient()
  const { catalog } = useOrbitalData()
  const units = useAppStore((s) => s.units)

  const [search, setSearch] = useState('')
  const [selectedTag, setSelectedTag] = useState('')
  const [compareIds, setCompareIds] = useState<number[]>([])
  const [editingTagsId, setEditingTagsId] = useState<number | null>(null)
  const [tagDraft, setTagDraft] = useState('')

  const missionsQuery = useQuery({
    queryKey: ['saved-missions', search],
    queryFn: () => fetchSavedMissions(search || undefined),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteSavedMission,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-missions'] }),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, tags }: { id: number; tags: string }) => updateSavedMission(id, { tags }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['saved-missions'] })
      setEditingTagsId(null)
    },
  })

  const pdfMutation = useMutation({
    mutationFn: generateReportPayload,
    onSuccess: (payload) => downloadMissionSafetyPdf(payload, units),
  })

  const missions = useMemo(() => missionsQuery.data ?? [], [missionsQuery.data])

  const allTags = useMemo(() => {
    const s = new Set<string>()
    missions.forEach((m) =>
      m.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((t) => s.add(t))
    )
    return Array.from(s)
  }, [missions])

  const filtered = useMemo(() => {
    if (!selectedTag) return missions
    return missions.filter((m) =>
      m.tags
        .split(',')
        .map((t) => t.trim())
        .includes(selectedTag)
    )
  }, [missions, selectedTag])

  const compared = useMemo(
    () => missions.filter((m) => compareIds.includes(m.id)).slice(0, 3),
    [missions, compareIds]
  )

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!missionsQuery.isError}>
      <div className="h-full w-full space-y-4 overflow-y-auto bg-black p-5">
        {/* Header */}
        <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded p-4">
          <div>
            <h1 className="flex items-center gap-2 text-base font-bold text-ink-primary">
              <BookmarkCheck className="h-5 w-5 text-[#e4002b]" />
              Saved Missions &amp; Safety Reports
            </h1>
            <p className="text-xs text-ink-muted">
              SQLite-persisted mission plans, tag filtering, side-by-side comparison, and one-click
              PDF reports
            </p>
          </div>

          <button
            type="button"
            disabled={pdfMutation.isPending}
            onClick={() =>
              pdfMutation.mutate({
                mission_name: 'AstraGuard Pathfinder',
                orbit_type: 'SSO',
                altitude_km: 560,
                inclination_deg: 97.6,
                launch_site: 'VSFB',
              })
            }
            className="inline-flex items-center gap-2 rounded-sm bg-[#e4002b] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#c40025] disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" />
            {pdfMutation.isPending ? 'Generating PDF...' : 'Export Pathfinder Safety PDF'}
          </button>
        </div>

        {/* Search & Tags */}
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded p-3.5">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search missions, orbit, site..."
              className="w-full rounded-sm border border-white/10 bg-black py-1.5 pl-9 pr-3 text-xs text-ink-primary"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTag('')}
              className={`rounded-full border px-2.5 py-1 text-[11px] ${
                selectedTag === ''
                  ? 'neon-border-active bg-[#0b3d91]/60 text-white'
                  : 'border-white/10 bg-white/5 text-ink-muted'
              }`}
            >
              All ({missions.length})
            </button>
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTag(t === selectedTag ? '' : t)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] ${
                  selectedTag === t
                    ? 'neon-border-active bg-[#0b3d91]/60 text-white'
                    : 'border-white/10 bg-white/5 text-ink-muted'
                }`}
              >
                <Tag className="h-3 w-3" />
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Mission Cards */}
        {filtered.length === 0 ? (
          <div className="glass-panel rounded p-10 text-center text-xs text-ink-muted">
            No saved missions match your filter. Visit Mission Planner (/planner) to optimize and
            save a mission, or export the Pathfinder Safety PDF above.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((m) => {
              const isCompared = compareIds.includes(m.id)
              return (
                <div
                  key={m.id}
                  className={`glass-panel flex flex-col justify-between gap-3 rounded p-4 ${
                    isCompared ? 'neon-border-active' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-ink-primary">{m.name}</h2>
                        <div className="font-mono-telemetry text-[11px] text-ink-muted">
                          {m.orbit_type} • {m.launch_site} • {m.altitude_km} km /{' '}
                          {m.inclination_deg}°
                        </div>
                      </div>
                      <span className="rounded-full border border-white/20 bg-[#0b3d91]/30 px-2 py-0.5 font-mono-telemetry text-[10px] text-white">
                        Risk {m.risk_score}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 font-mono-telemetry text-[11px]">
                      <div className="rounded-sm bg-black/60 px-2 py-1.5">
                        <div className="font-sans text-[9px] text-ink-muted">Delta-V</div>
                        {m.delta_v_ms} m/s
                      </div>
                      <div className="rounded-sm bg-black/60 px-2 py-1.5">
                        <div className="font-sans text-[9px] text-ink-muted">Coverage</div>
                        {m.coverage_pct}%
                      </div>
                      <div className="rounded-sm bg-black/60 px-2 py-1.5">
                        <div className="font-sans text-[9px] text-ink-muted">25-Yr Rule</div>
                        {m.deorbit_compliant_25yr ? 'PASS' : 'BURN'}
                      </div>
                    </div>

                    {/* Tags */}
                    <div className="mt-3">
                      {editingTagsId === m.id ? (
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={tagDraft}
                            onChange={(e) => setTagDraft(e.target.value)}
                            placeholder="comma,separated,tags"
                            className="flex-1 rounded border border-white/15 bg-black px-2 py-1 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => updateMutation.mutate({ id: m.id, tags: tagDraft })}
                            className="rounded bg-[#0b3d91] px-2 py-1 text-[11px] text-white"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTagsId(m.id)
                            setTagDraft(m.tags)
                          }}
                          className="text-[11px] text-ink-muted hover:text-white"
                        >
                          Tags: {m.tags || 'Click to add tags'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() =>
                        setCompareIds((prev) =>
                          prev.includes(m.id)
                            ? prev.filter((x) => x !== m.id)
                            : [...prev.slice(-2), m.id]
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-[11px] ${
                        isCompared
                          ? 'border-[#1c64f2] bg-[#0b3d91]/60 text-white'
                          : 'border-white/10 bg-white/5 text-ink-muted hover:text-ink-primary'
                      }`}
                    >
                      <GitCompare className="h-3.5 w-3.5" />
                      {isCompared ? 'Comparing' : 'Compare'}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => pdfMutation.mutate({ mission_id: m.id })}
                        className="inline-flex items-center gap-1 rounded-sm border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] text-white hover:bg-[#0b3d91]"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        PDF
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${m.name}`}
                        onClick={() => deleteMutation.mutate(m.id)}
                        className="rounded-sm border border-white/10 bg-white/5 p-1.5 text-ink-muted hover:border-red-400/40 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Side-by-Side Comparison Matrix */}
        {compared.length >= 2 && (
          <div className="glass-elevated overflow-hidden rounded">
            <div className="border-b border-white/10 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-white">
              Side-by-Side Mission Comparison ({compared.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[10px] uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-2">Attribute</th>
                  {compared.map((m) => (
                    <th key={m.id} className="px-4 py-2 text-ink-primary">
                      {m.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono-telemetry text-[11px]">
                <tr>
                  <td className="px-4 py-2 font-sans text-ink-muted">Orbit / Site</td>
                  {compared.map((m) => (
                    <td key={m.id} className="px-4 py-2">
                      {m.orbit_type} • {m.launch_site}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2 font-sans text-ink-muted">Altitude / Inc</td>
                  {compared.map((m) => (
                    <td key={m.id} className="px-4 py-2">
                      {m.altitude_km} km / {m.inclination_deg}°
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2 font-sans text-ink-muted">Risk / Cost</td>
                  {compared.map((m) => (
                    <td key={m.id} className="px-4 py-2">
                      {m.risk_score} / ${m.cost_million_usd}M
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2 font-sans text-ink-muted">Delta-V / Deorbit Burn</td>
                  {compared.map((m) => (
                    <td key={m.id} className="px-4 py-2">
                      {m.delta_v_ms} m/s ({m.deorbit_burn_ms} m/s EOL)
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  )
}
