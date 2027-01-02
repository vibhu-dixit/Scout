CREATE TABLE benchmark_responses (
  id integer PRIMARY KEY, platform text NOT NULL, high boolean NOT NULL, completed boolean NOT NULL,
  seconds integer NOT NULL CHECK(seconds > 0), started timestamp NOT NULL, ended timestamp NOT NULL, recorded timestamp NOT NULL
);
CREATE TABLE benchmarks (
  id uuid PRIMARY KEY, config jsonb NOT NULL, result jsonb, error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
