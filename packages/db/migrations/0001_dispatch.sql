CREATE TABLE mutation_requests (
  key uuid PRIMARY KEY,
  fingerprint text NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE dispatch_queue (
  project_id uuid NOT NULL REFERENCES projects,
  task text NOT NULL CHECK (task IN ('assess', 'campaign')),
  generation integer NOT NULL,
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  run_id text,
  last_error text,
  PRIMARY KEY (project_id, task, generation)
);
CREATE INDEX jobs_by_due ON outreach_jobs(project_id,due);
CREATE INDEX dispatch_ready ON dispatch_queue(available_at) WHERE run_id IS NULL;
INSERT INTO dispatch_queue (project_id, task, generation)
SELECT p.id, CASE WHEN p.status = 'assessing' THEN 'assess' ELSE 'campaign' END, coalesce(c.generation, 0)
FROM projects p LEFT JOIN campaigns c ON c.project_id=p.id
WHERE p.status IN ('assessing','running');
