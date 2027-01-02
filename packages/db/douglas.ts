import { parse } from "csv-parse/sync"
import { createHash } from "node:crypto"
import type { Store } from "./store"

export const study = [
  { name: "MTurk", count: 500, high: 132, dollars: 575, rate: 26.40, perHigh: 4.36 },
  { name: "CloudResearch", count: 505, high: 313, dollars: 625, rate: 61.98, perHigh: 2.00 },
  { name: "Prolific", count: 496, high: 337, dollars: 640, rate: 67.94, perHigh: 1.90 },
  { name: "Qualtrics", count: 575, high: 306, dollars: 2500, rate: 53.22, perHigh: 8.17 },
]
export const digest = "63d4d1d210473bffb98d94804464044dda5807ef8e6a5ec328566fec01e1df79"

type Row = Record<string, string>
export function quality(row: Row, timePass = row.time_under === "1") {
  const checks = ["strongly_agree", "arithmetic", "consent_correct", "text_box_fail", "colorblindness_check"]
  const required = ["id_repeat_r", "ip_repeat_r", "geo_repeat_r", "meaningless_response", "low_quality"]
  for (const key of [...checks, ...required, "time_under"]) {
    if (!["0", "1"].includes(row[key])) throw Error("Invalid quality field " + key)
  }
  return timePass && checks.filter(k => row[k] === "1").length >= 4 && required.every(k => row[k] === "1")
}

export function extract(csv: string) {
  const rows: Row[] = parse(csv, { columns: true, bom: true, skip_empty_lines: true })
  return rows.flatMap((row, index) => {
    if (row.platform_condition === "5") return []
    const platform = study[Number(row.platform_condition) - 1]
    const seconds = Number(row.duration_in_seconds)
    if (!platform || row.finished !== "1" || !Number.isSafeInteger(seconds) || seconds < 1)
      throw Error("Invalid paid response at row " + (index + 2))
    const high = quality(row)
    if (String(Number(high)) !== row.suspicious_respondent) throw Error("Quality mismatch at row " + (index + 2))
    return [{
      id: index + 1, platform: platform.name, high, completed: true, seconds,
      started: row.start_date, ended: row.end_date, recorded: row.recorded_date,
    }]
  })
}

export async function ingest(db: Store, csv: string) {
  if (createHash("sha256").update(csv).digest("hex") !== digest) throw Error("Unexpected Douglas CSV checksum")
  const rows = extract(csv)
  const report = study.map(p => {
    const selected = rows.filter(r => r.platform === p.name)
    const high = selected.filter(r => r.high).length
    const count = selected.length
    if (count !== p.count || high !== p.high || Number((100 * high / count).toFixed(2)) !== p.rate ||
        Number((p.dollars / high).toFixed(2)) !== p.perHigh) throw Error("Table 2 mismatch for " + p.name)
    return { platform: p.name, count, high, rate: p.rate, perHigh: p.perHigh, cents: Math.round(100 * p.dollars / count) }
  })
  await db.transaction(async q => {
    await q("DELETE FROM benchmark_responses")
    await q(`INSERT INTO benchmark_responses
      SELECT id,platform,high,completed,seconds,started,ended,recorded
      FROM jsonb_to_recordset($1::jsonb) AS r(id int,platform text,high boolean,completed boolean,seconds int,
        started timestamp,ended timestamp,recorded timestamp)`, [JSON.stringify(rows)])
  })
  return report
}
