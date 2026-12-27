CREATE TABLE experts (
 id integer PRIMARY KEY, name text NOT NULL, domain text NOT NULL, experience integer NOT NULL,
 hours integer NOT NULL CHECK(hours>=0), rate integer NOT NULL CHECK(rate>0), quality integer NOT NULL,
 reliability integer NOT NULL, completed integer NOT NULL, pool boolean NOT NULL
);
CREATE INDEX expert_directory ON experts(domain,experience,quality,id);
CREATE TABLE skills (name text PRIMARY KEY);
CREATE TABLE expert_skills (
 expert_id integer REFERENCES experts, skill text REFERENCES skills, proficiency integer NOT NULL CHECK(proficiency BETWEEN 1 AND 100),
 PRIMARY KEY(expert_id,skill)
);
CREATE INDEX skill_experts ON expert_skills(skill,expert_id);
CREATE TABLE expert_relationships (
 source integer REFERENCES experts, destination integer REFERENCES experts, PRIMARY KEY(source,destination), CHECK(source<>destination)
);
CREATE TABLE projects (
 id uuid PRIMARY KEY, requirements jsonb NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_status ON projects(status,created_at);
CREATE TABLE project_skills (project_id uuid REFERENCES projects,skill text REFERENCES skills,PRIMARY KEY(project_id,skill));
CREATE TABLE campaigns (
 project_id uuid PRIMARY KEY REFERENCES projects, preset text NOT NULL, hour integer NOT NULL DEFAULT -1,
 recommendations jsonb NOT NULL DEFAULT '[]', shortlist jsonb NOT NULL, error text, generation integer NOT NULL DEFAULT 0
);
CREATE TABLE applications (
 project_id uuid REFERENCES campaigns, expert_id integer REFERENCES experts, channel text NOT NULL,
 pay integer NOT NULL, path jsonb NOT NULL, start_hour integer NOT NULL, status text NOT NULL,
 PRIMARY KEY(project_id,expert_id)
);
CREATE TABLE expert_reservations (
 project_id uuid, expert_id integer, hours integer NOT NULL CHECK(hours>0), status text NOT NULL,
 PRIMARY KEY(project_id,expert_id), FOREIGN KEY(project_id,expert_id) REFERENCES applications
);
CREATE INDEX active_reservations ON expert_reservations(expert_id) WHERE status<>'released';
CREATE TABLE recruitment_channels (
 project_id uuid REFERENCES campaigns, channel text, alpha integer NOT NULL, beta integer NOT NULL,
 PRIMARY KEY(project_id,channel)
);
CREATE TABLE outreach_jobs (
 project_id uuid, expert_id integer, due integer NOT NULL, outcome text NOT NULL, retries integer NOT NULL,
 duplicate boolean NOT NULL, status text NOT NULL, PRIMARY KEY(project_id,expert_id),
 FOREIGN KEY(project_id,expert_id) REFERENCES applications
);
CREATE INDEX pending_jobs ON outreach_jobs(project_id,due) WHERE status='pending';
CREATE TABLE recruitment_events (
 project_id uuid REFERENCES projects, event_key text, hour integer NOT NULL, kind text NOT NULL, expert_id integer,
 PRIMARY KEY(project_id,event_key)
);
CREATE TABLE feasibility_snapshots (
 project_id uuid REFERENCES projects, hour integer, scenario text, inputs jsonb NOT NULL, report jsonb NOT NULL,
 PRIMARY KEY(project_id,hour,scenario)
);
CREATE TABLE budget_transactions (
 project_id uuid, expert_id integer, kind text, cents integer NOT NULL, PRIMARY KEY(project_id,expert_id,kind),
 FOREIGN KEY(project_id,expert_id) REFERENCES applications
);
