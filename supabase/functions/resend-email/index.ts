import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { id } = await req.json();
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const resendApiKey = Deno.env.get('RESEND_API_KEY');

    if (!id) {
      return new Response(JSON.stringify({ success: false, message: 'Missing id' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (!supabaseUrl || !supabaseServiceRole) {
      return new Response(JSON.stringify({ success: false, message: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Look up the log entry
    const getResp = await fetch(`${supabaseUrl}/rest/v1/email_logs?id=eq.${id}&select=*`, {
      method: 'GET',
      headers: {
        apikey: supabaseServiceRole,
        Authorization: `Bearer ${supabaseServiceRole}`,
      },
    });

    if (!getResp.ok) {
      const txt = await getResp.text();
      console.error('Failed to fetch log entry:', txt);
      return new Response(JSON.stringify({ success: false, message: 'Failed to fetch log entry', details: txt }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const rows = await getResp.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      return new Response(JSON.stringify({ success: false, message: 'Log entry not found' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const log = rows[0];
    const { to_email: toEmail, subject, body } = log;

    if (!resendApiKey) {
      return new Response(JSON.stringify({ success: false, message: 'RESEND_API_KEY not configured; cannot resend' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: 'noreply@eventsync.com',
        to: toEmail,
        subject,
        html: body,
      }),
    });

    const respText = await response.text();
    if (!response.ok) {
      console.error('Failed to resend email:', respText);
      // update log to failed
      try {
        await fetch(`${supabaseUrl}/rest/v1/email_logs?id=eq.${id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseServiceRole,
            Authorization: `Bearer ${supabaseServiceRole}`,
            Prefer: 'return=representation',
          },
          body: JSON.stringify({ status: 'failed', error_text: respText, attempts: (log.attempts || 0) + 1 }),
        });
      } catch (e) {
        console.error('Failed to update email log after resend failure:', e);
      }
      return new Response(JSON.stringify({ success: false, message: 'Failed to resend email', details: respText }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // update log to sent
    try {
      await fetch(`${supabaseUrl}/rest/v1/email_logs?id=eq.${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseServiceRole,
          Authorization: `Bearer ${supabaseServiceRole}`,
          Prefer: 'return=representation',
        },
        body: JSON.stringify({ status: 'sent', attempts: (log.attempts || 0) + 1 }),
      });
    } catch (e) {
      console.error('Failed to update email log after resend success:', e);
    }

    return new Response(JSON.stringify({ success: true, message: 'Email resent' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('Error:', error);
    return new Response(JSON.stringify({ error: error.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
