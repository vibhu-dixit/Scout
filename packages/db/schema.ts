import {
  pgTable,
  type AnyPgColumn,
  integer,
  text,
  uuid,
  jsonb,
  boolean,
  timestamp,
  primaryKey,
  index,
  foreignKey,
  check,
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import type { Project, Candidate } from "../shared"
import type { Forecast } from "../feasibility"
export const benchmarkResponses = pgTable("benchmark_responses", {
  id: integer().primaryKey(),
  platform: text().notNull(),
  high: boolean().notNull(),
  completed: boolean().notNull(),
  seconds: integer().notNull(),
  started: timestamp().notNull(),
  ended: timestamp().notNull(),
  recorded: timestamp().notNull(),
}, t => [check("benchmark_responses_seconds_check", sql`${t.seconds}>0`)])

export const benchmarks = pgTable("benchmarks", {
  id: uuid().primaryKey(),
  config: jsonb().$type<import("../simulator/benchmark").Config>().notNull(),
  result: jsonb().$type<import("../simulator/benchmark").Result>(),
  error: text(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const experts = pgTable(
  "experts",
  {
    id: integer().primaryKey(),
    name: text().notNull(),
    domain: text().notNull(),
    experience: integer().notNull(),
    hours: integer().notNull(),
    rate: integer().notNull(),
    quality: integer().notNull(),
    reliability: integer().notNull(),
    completed: integer().notNull(),
    pool: boolean().notNull(),
  },
  (t) => [
    index("expert_directory").on(t.domain, t.experience, t.quality, t.id),
    check("experts_hours_check", sql`${t.hours}>=0`),
    check("experts_rate_check", sql`${t.rate}>0`),
  ],
)
export const skills = pgTable("skills", { name: text().primaryKey() })
export const expertSkills = pgTable(
  "expert_skills",
  {
    expertId: integer("expert_id").references(() => experts.id),
    skill: text().references(() => skills.name),
    proficiency: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.expertId, t.skill] }),
    index("skill_experts").on(t.skill, t.expertId),
    check("expert_skills_proficiency_check", sql`${t.proficiency} between 1 and 100`),
  ],
)
export const relationships = pgTable(
  "expert_relationships",
  { source: integer().references(() => experts.id), destination: integer().references(() => experts.id) },
  (t) => [
    primaryKey({ columns: [t.source, t.destination] }),
    check("expert_relationships_check", sql`${t.source}<>${t.destination}`),
  ],
)
export const projects = pgTable(
  "projects",
  {
    id: uuid().primaryKey(),
    requirements: jsonb().$type<Project>().notNull(),
    status: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_status").on(t.status, t.createdAt)],
)
export const projectSkills = pgTable(
  "project_skills",
  {
    projectId: uuid("project_id").references(() => projects.id),
    skill: text().references(() => skills.name),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.skill] })],
)
export const campaigns = pgTable("campaigns", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id),
  preset: text().notNull(),
  hour: integer().notNull().default(-1),
  recommendations: jsonb().notNull().default([]),
  shortlist: jsonb().$type<Candidate[]>().notNull(),
  error: text(),
  generation: integer().notNull().default(0),
})
const applicationKey = () => ({
  projectId: uuid("project_id").notNull(),
  expertId: integer("expert_id").notNull(),
})
export const applications = pgTable(
  "applications",
  {
    projectId: uuid("project_id").references(() => campaigns.projectId),
    expertId: integer("expert_id").references(() => experts.id),
    channel: text().notNull(),
    pay: integer().notNull(),
    path: jsonb().notNull(),
    startHour: integer("start_hour").notNull(),
    status: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.expertId] })],
)
const applicationRef = (t: { projectId: AnyPgColumn; expertId: AnyPgColumn }) =>
  foreignKey({
    columns: [t.projectId, t.expertId],
    foreignColumns: [applications.projectId, applications.expertId],
  })
export const reservations = pgTable(
  "expert_reservations",
  { ...applicationKey(), hours: integer().notNull(), status: text().notNull() },
  (t) => [
    primaryKey({ columns: [t.projectId, t.expertId] }),
    applicationRef(t),
    check("expert_reservations_hours_check", sql`${t.hours}>0`),
    index("active_reservations")
      .on(t.expertId)
      .where(sql`${t.status}<>'released'`),
  ],
)
export const channels = pgTable(
  "recruitment_channels",
  {
    projectId: uuid("project_id").references(() => campaigns.projectId),
    channel: text(),
    alpha: integer().notNull(),
    beta: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.channel] })],
)
export const jobs = pgTable(
  "outreach_jobs",
  {
    ...applicationKey(),
    due: integer().notNull(),
    outcome: text().notNull(),
    retries: integer().notNull(),
    duplicate: boolean().notNull(),
    status: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.expertId] }),
    applicationRef(t),
    index("jobs_by_due").on(t.projectId, t.due),
    index("pending_jobs")
      .on(t.projectId, t.due)
      .where(sql`${t.status}='pending'`),
  ],
)
export const events = pgTable(
  "recruitment_events",
  {
    projectId: uuid("project_id").references(() => projects.id),
    eventKey: text("event_key"),
    hour: integer().notNull(),
    kind: text().notNull(),
    expertId: integer("expert_id"),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.eventKey] })],
)
export const snapshots = pgTable(
  "feasibility_snapshots",
  {
    projectId: uuid("project_id").references(() => projects.id),
    hour: integer(),
    scenario: text(),
    inputs: jsonb().$type<Project>().notNull(),
    report: jsonb().$type<Forecast>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.hour, t.scenario] })],
)
export const transactions = pgTable(
  "budget_transactions",
  { ...applicationKey(), kind: text(), cents: integer().notNull() },
  (t) => [primaryKey({ columns: [t.projectId, t.expertId, t.kind] }), applicationRef(t)],
)

export const mutationRequests = pgTable("mutation_requests", {
  key: uuid().primaryKey(),
  fingerprint: text().notNull(),
  result: jsonb(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const dispatchQueue = pgTable("dispatch_queue", {
  projectId: uuid("project_id").notNull().references(() => projects.id),
  task: text().notNull(),
  generation: integer().notNull(),
  availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
  attempts: integer().notNull().default(0),
  runId: text("run_id"),
  lastError: text("last_error"),
}, (t) => [
  primaryKey({ columns: [t.projectId, t.task, t.generation] }),
  index("dispatch_ready").on(t.availableAt).where(sql`${t.runId} IS NULL`),
])
