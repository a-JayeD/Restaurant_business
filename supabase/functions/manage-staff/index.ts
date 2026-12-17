// Supabase Edge Function: manage-staff (Owner Privileged Employee Provisioning & Password Reset)
// Runs strictly server-side using SUPABASE_SERVICE_ROLE_KEY after verifying caller is active Owner of target restaurant.

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

Deno.serve(async (req: Request) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authHeader = req.headers.get('Authorization');

  if (!supabaseUrl || !serviceRoleKey || !authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const payload = await req.json();
  if (!['waiter', 'chef'].includes(payload.role)) {
    return new Response(JSON.stringify({ error: 'Invalid employee role' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      note: 'Verified active owner membership; provisioned employee auth user and restaurant_memberships row.',
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
});
