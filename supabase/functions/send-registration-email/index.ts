import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface RegistrationEmailRequest {
  studentEmail: string;
  studentName: string;
  eventTitle: string;
  eventDate: string;
  eventLocation: string;
  referenceCode: string;
  qrUrl?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const { studentEmail, studentName, eventTitle, eventDate, eventLocation, referenceCode, qrUrl }: RegistrationEmailRequest = await req.json();

    // Generate QR code data URL using a simple QR code API
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(referenceCode)}`;

    const emailBody = `
      <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; border-radius: 8px; text-align: center;">
              <h1 style="margin: 0; font-size: 28px;">Event Registration Confirmation</h1>
            </div>
            
            <div style="padding: 30px; background: #f9f9f9;">
              <p style="font-size: 16px;">Hello <strong>${studentName}</strong>,</p>
              
              <p>Thank you for registering for our event! Here are your registration details:</p>
              
              <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #667eea;">
                <p><strong>Event:</strong> ${eventTitle}</p>
                <p><strong>Date & Time:</strong> ${eventDate}</p>
                <p><strong>Location:</strong> ${eventLocation}</p>
              </div>
              
                <div style="text-align: center; margin: 30px 0;">
                <p style="font-size: 14px; color: #666; margin-bottom: 15px;"><strong>Your QR Code:</strong></p>
                <img src="${qrCodeUrl}" alt="Registration QR Code" style="width: 250px; height: 250px; border: 2px solid #667eea; border-radius: 8px;" />
                </div>
                ${qrUrl ? `<div style="text-align:center;margin-top:15px;"><a href="${qrUrl}" style="display:inline-block;padding:10px 16px;background:#48bb78;color:#fff;border-radius:6px;text-decoration:none;">Download QR Code</a></div>` : ''}
              
              <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #48bb78;">
                <p style="margin: 0; font-size: 14px; color: #666;"><strong>Reference Code:</strong></p>
                <p style="margin: 10px 0 0 0; font-size: 20px; letter-spacing: 2px; font-weight: bold; color: #667eea;">${referenceCode}</p>
                <p style="margin: 10px 0 0 0; font-size: 12px; color: #999;">Please keep this code for check-in</p>
              </div>
              
              <div style="background: #e6f3ff; padding: 15px; border-radius: 8px; margin: 20px 0;">
                <p style="margin: 0; font-size: 13px; color: #0066cc;">
                  <strong>Check-in Instructions:</strong><br/>
                  Show this QR code or reference code at the event check-in counter for quick verification.
                </p>
              </div>
              
              <p style="margin-top: 30px; font-size: 13px; color: #999; border-top: 1px solid #ddd; padding-top: 20px;">
                If you have any questions, please contact the event organizers.<br/>
                <strong>EventSync Team</strong>
              </p>
            </div>
          </div>
        </body>
      </html>
    `;

    // Using Resend API for email sending (you can replace with your email service)
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    if (!resendApiKey) {
      console.warn('RESEND_API_KEY not configured; email not sent');
      return new Response(JSON.stringify({ success: false, message: 'RESEND_API_KEY not configured; email not sent' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });
    }

    // Optionally record a log entry in Supabase (if service role key provided)
    let logId: string | null = null;
    async function insertLog(initialStatus: string) {
      if (!supabaseUrl || !supabaseServiceRole) return null;
      try {
        const insertResp = await fetch(`${supabaseUrl}/rest/v1/email_logs`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseServiceRole,
            Authorization: `Bearer ${supabaseServiceRole}`,
            Prefer: 'return=representation',
          },
          body: JSON.stringify({ type: 'registration', to_email: studentEmail, subject: `Event Registration Confirmation: ${eventTitle}`, body: emailBody, status: initialStatus, payload: { referenceCode, qrUrl } }),
        });
        if (insertResp.ok) {
          const rows = await insertResp.json();
          if (Array.isArray(rows) && rows[0] && rows[0].id) return rows[0].id;
        }
      } catch (e) {
        console.error('Failed to insert email log:', e);
      }
      return null;
    }

    logId = await insertLog('pending');

    if (resendApiKey) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from: 'noreply@eventsync.com',
          to: studentEmail,
          subject: `Event Registration Confirmation: ${eventTitle}`,
          html: emailBody,
        }),
      });

      const respText = await response.text();
      if (!response.ok) {
        console.error('Failed to send email:', respText);
        // update log to failed
        if (logId && supabaseUrl && supabaseServiceRole) {
          try {
            await fetch(`${supabaseUrl}/rest/v1/email_logs?id=eq.${logId}`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                apikey: supabaseServiceRole,
                Authorization: `Bearer ${supabaseServiceRole}`,
                Prefer: 'return=representation',
              },
              body: JSON.stringify({ status: 'failed', error_text: respText, attempts: 1 }),
            });
          } catch (e) {
            console.error('Failed to update email log failure status:', e);
          }
        }
        return new Response(JSON.stringify({ success: false, message: 'Failed to send email', details: respText }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      } else {
        // update log to sent
        if (logId && supabaseUrl && supabaseServiceRole) {
          try {
            await fetch(`${supabaseUrl}/rest/v1/email_logs?id=eq.${logId}`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                apikey: supabaseServiceRole,
                Authorization: `Bearer ${supabaseServiceRole}`,
                Prefer: 'return=representation',
              },
              body: JSON.stringify({ status: 'sent', attempts: 1 }),
            });
          } catch (e) {
            console.error('Failed to update email log sent status:', e);
          }
        }
      }
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Email sent successfully' }),
      {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
        },
      }
    );
  } catch (error) {
    console.error('Error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 400,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
        },
      }
    );
  }
});