import { jsPDF } from 'jspdf'
import type { ReportPayloadResponse } from '../api/types'

export function downloadMissionSafetyPdf(report: ReportPayloadResponse, unit: 'km' | 'mi' = 'km') {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const pageW = doc.internal.pageSize.getWidth()
  const distFactor = unit === 'mi' ? 0.621371 : 1

  // --- PAGE 1: COVER & MISSION SUMMARY ---
  doc.setFillColor(5, 7, 13)
  doc.rect(0, 0, pageW, 145, 'F')

  doc.setFillColor(34, 211, 238)
  doc.rect(0, 142, pageW, 3, 'F')

  doc.setTextColor(34, 211, 238)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text('ASTRAEUS // ASTRAGUARD MISSION CONTROL', 44, 46)

  doc.setTextColor(230, 237, 247)
  doc.setFontSize(22)
  doc.text('MISSION SAFETY & RISK REPORT', 44, 78)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(139, 151, 179)
  doc.text(`Mission: ${report.mission_name} (${report.orbit_type})`, 44, 104)
  doc.text(`Report ID: ${report.report_id}   |   Generated: ${report.generated_at_utc}`, 44, 122)

  let y = 178

  // Executive Summary
  doc.setTextColor(17, 24, 51)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('1. Executive Summary', 44, y)
  y += 16

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(45, 55, 72)
  const summaryLines = doc.splitTextToSize(report.executive_summary, pageW - 88)
  doc.text(summaryLines, 44, y)
  y += summaryLines.length * 14 + 18

  // Orbit Parameters KPI Grid
  doc.setTextColor(17, 24, 51)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('2. Orbit & Mission Parameters', 44, y)
  y += 14

  const cards = [
    ['Target Altitude', `${(report.altitude_km * distFactor).toFixed(1)} ${unit}`],
    ['Inclination', `${report.inclination_deg.toFixed(2)} deg`],
    ['Composite Risk', `${report.risk_score.toFixed(1)} / 100`],
    ['Total Delta-V', `${report.delta_v_ms.toFixed(0)} m/s`],
    ['Ground Coverage', `${report.coverage_pct.toFixed(1)}%`],
    ['Launch Site', report.launch_site.slice(0, 24)],
  ]

  const boxW = (pageW - 88 - 20) / 3
  cards.forEach(([k, v], i) => {
    const col = i % 3
    const row = Math.floor(i / 3)
    const bx = 44 + col * (boxW + 10)
    const by = y + row * 52
    doc.setFillColor(244, 247, 252)
    doc.setDrawColor(215, 222, 235)
    doc.roundedRect(bx, by, boxW, 42, 4, 4, 'FD')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(100, 116, 139)
    doc.text(k.toUpperCase(), bx + 10, by + 15)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(15, 23, 42)
    doc.text(v, bx + 10, by + 32)
  })
  y += 126

  // Sustainability Assessment
  doc.setTextColor(17, 24, 51)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('3. End-of-Life Sustainability Assessment', 44, y)
  y += 14

  const sust = report.sustainability
  doc.setFillColor(
    sust.satisfies_25yr_guideline ? 236 : 254,
    sust.satisfies_25yr_guideline ? 253 : 242,
    sust.satisfies_25yr_guideline ? 245 : 242
  )
  doc.setDrawColor(
    sust.satisfies_25yr_guideline ? 52 : 239,
    sust.satisfies_25yr_guideline ? 211 : 68,
    sust.satisfies_25yr_guideline ? 153 : 68
  )
  doc.roundedRect(44, y, pageW - 88, 66, 5, 5, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(15, 23, 42)
  doc.text(
    sust.satisfies_25yr_guideline
      ? 'IADC 25-YEAR DEORBIT GUIDELINE: COMPLIANT'
      : 'IADC 25-YEAR DEORBIT GUIDELINE: ACTIVE DISPOSAL BURN REQUIRED',
    56,
    y + 20
  )
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(51, 65, 85)
  doc.text(
    `Estimated Natural Decay: ${sust.post_mission_lifetime_years} yr  |  Deorbit Burn: ${sust.recommended_deorbit_burn_ms} m/s  |  Propellant: ${sust.deorbit_propellant_kg} kg`,
    56,
    y + 38
  )
  doc.text(`Strategy: ${sust.disposal_strategy}`, 56, y + 54)

  // --- PAGE 2: SHAP RISK DRIVERS, CONJUNCTIONS & MANEUVERS ---
  doc.addPage()
  y = 48

  doc.setTextColor(17, 24, 51)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('4. Risk Score Drivers (SHAP Attribution Breakdown)', 44, y)
  y += 18

  const maxContrib = Math.max(10, ...report.shap_drivers.map((d) => d.contribution))
  report.shap_drivers.forEach((drv) => {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(30, 41, 59)
    doc.text(drv.label, 44, y + 10)

    const barX = 215
    const maxBarW = 250
    const barW = Math.max(4, (drv.contribution / maxContrib) * maxBarW)
    doc.setFillColor(226, 232, 240)
    doc.roundedRect(barX, y + 2, maxBarW, 10, 2, 2, 'F')
    doc.setFillColor(34, 211, 238)
    doc.roundedRect(barX, y + 2, barW, 10, 2, 2, 'F')

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(71, 85, 105)
    doc.text(`${drv.contribution.toFixed(1)} pts`, barX + maxBarW + 12, y + 10)
    y += 22
  })

  y += 16
  doc.setTextColor(17, 24, 51)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('5. Top Screened Conjunctions (12-Hour KD-Tree Window)', 44, y)
  y += 14

  // Table header
  doc.setFillColor(17, 24, 51)
  doc.rect(44, y, pageW - 88, 20, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(255, 255, 255)
  doc.text('Primary Object', 52, y + 13)
  doc.text('Secondary Object', 180, y + 13)
  doc.text(`Miss (${unit})`, 325, y + 13)
  doc.text('Rel-V', 395, y + 13)
  doc.text('P(collision)', 460, y + 13)
  y += 20

  report.top_conjunctions.slice(0, 5).forEach((ev, idx) => {
    doc.setFillColor(
      idx % 2 === 0 ? 248 : 255,
      idx % 2 === 0 ? 250 : 255,
      idx % 2 === 0 ? 252 : 255
    )
    doc.rect(44, y, pageW - 88, 19, 'F')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(30, 41, 59)
    doc.text(ev.primary_name.slice(0, 22), 52, y + 13)
    doc.text(ev.secondary_name.slice(0, 24), 180, y + 13)
    doc.text((ev.miss_distance_km * distFactor).toFixed(2), 325, y + 13)
    doc.text(`${ev.relative_velocity_kms.toFixed(2)} km/s`, 395, y + 13)
    doc.text(ev.collision_probability.toExponential(2), 460, y + 13)
    y += 19
  })

  y += 24
  doc.setTextColor(17, 24, 51)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('6. Recommended Avoidance Maneuvers (Classical vs PPO RL)', 44, y)
  y += 16

  const maneuvers = [
    ['Classical Minimum-Delta-V Solver', report.classical_maneuver],
    ['PPO Reinforcement Learning Agent', report.rl_maneuver],
  ] as const

  maneuvers.forEach(([title, m]) => {
    doc.setFillColor(244, 247, 252)
    doc.setDrawColor(215, 222, 235)
    doc.roundedRect(44, y, pageW - 88, 54, 4, 4, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(15, 23, 42)
    doc.text(`${title} — ${m.burn_direction}`, 54, y + 18)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(51, 65, 85)
    doc.text(
      `Delta-V: ${m.delta_v_ms.toFixed(3)} m/s  |  Fuel: ${m.fuel_kg.toFixed(3)} kg  |  Final Miss: ${(m.final_miss_km * distFactor).toFixed(2)} ${unit}  |  Residual Pc: ${m.residual_pc.toExponential(2)}`,
      54,
      y + 38
    )
    y += 64
  })

  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text(
    'ASTRAEUS // AstraGuard Academic Simulation Platform — Synthetic Debris & Simplified SGP4/CW Models',
    44,
    doc.internal.pageSize.getHeight() - 30
  )

  const slug = report.mission_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  doc.save(`astraeus-safety-report-${slug || 'mission'}.pdf`)
}
