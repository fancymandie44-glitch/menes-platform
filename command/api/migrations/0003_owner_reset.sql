-- Owner email and one-time password reset codes.
ALTER TABLE auth.users
  ADD COLUMN IF NOT EXISTS email text;

CREATE UNIQUE INDEX IF NOT EXISTS auth_users_email_uidx
  ON auth.users (lower(email))
  WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS auth.password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_password_resets_user_idx
  ON auth.password_resets (user_id, created_at DESC);
