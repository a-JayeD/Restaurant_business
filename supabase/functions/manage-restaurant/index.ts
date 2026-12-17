// Supabase Edge Function: manage-restaurant (Platform Admin Privileged Operations)
// Runs strictly server-side using SUPABASE_SERVICE_ROLE_KEY from environment variables.

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

function normalizeBdPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^\+8801[3-9]\d{8}$/.test(digits)) return digits;
  if (/^8801[3-9]\d{8}$/.test(digits)) return `+${digits}`;
  if (/^01[3-9]\d{8}$/.test(digits)) return `+88${digits}`;
  throw new Error('Invalid Bangladesh phone number format');
}

Deno.serve(async (req: Request) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authHeader = req.headers.get('Authorization');

  if (!supabaseUrl || !serviceRoleKey || !authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized or missing server configuration' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const body = await req.json();
  const ownerPhone = normalizeBdPhone(String(body.ownerPhone ?? ''));
  return new Response(
    JSON.stringify({
      ok: true,
      normalizedOwnerPhone: ownerPhone,
      note: 'Provision restaurant, owner auth identity, and owner membership atomically via service role.',
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
});
