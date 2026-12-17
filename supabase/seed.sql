-- Development & Demo Structural Seed (No hardcoded plaintext passwords)
-- Use the application's First-Run Admin Claim screen or Edge Functions to provision hashed user identities.

INSERT INTO public.system_settings (key, value_json)
VALUES ('default_timezone', '{"tz":"Asia/Dhaka","currency":"BDT"}'::jsonb)
ON CONFLICT (key) DO NOTHING;
