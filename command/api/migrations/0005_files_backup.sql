-- Phase 4: file metadata and backup manifests.
CREATE SCHEMA IF NOT EXISTS files;

CREATE TABLE IF NOT EXISTS files.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sha256 text NOT NULL,
  size_bytes integer NOT NULL,
  stored_path text NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS files_objects_created_idx ON files.objects (created_at DESC);

CREATE TABLE IF NOT EXISTS files.backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  path text NOT NULL,
  sha256 text,
  size_bytes bigint,
  status text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
