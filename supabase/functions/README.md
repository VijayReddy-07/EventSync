Setting RESEND_API_KEY and testing functions

Why: The `send-registration-email` and `send-certificate-email` functions use Resend (https://resend.com) to send emails. If `RESEND_API_KEY` is not configured, the functions will return a 500 and will not attempt to send emails.

1) Configure the environment variable in Supabase
- Go to your Supabase project dashboard → Functions → Select a function → Settings (Environment variables)
- Add a variable named `RESEND_API_KEY` with your Resend API key value
- Save and redeploy the function(s)

2) Test the function with curl / PowerShell
- Registration example (replace `<URL>` with deployed function URL):

  curl -X POST <URL>/send-registration-email \
    -H "Content-Type: application/json" \
    -d '{"studentEmail":"you@example.com","studentName":"You","eventTitle":"My Event","eventDate":"2025-12-14","eventLocation":"Online","referenceCode":"ABC123"}'

- Certificate example:

  curl -X POST <URL>/send-certificate-email \
    -H "Content-Type: application/json" \
    -d '{"studentEmail":"you@example.com","studentName":"You","eventTitle":"My Event","eventDate":"2025-12-14","eventLocation":"Online","certificateCode":"CERT-1234","certificateUrl":"https://example.com/cert.pdf"}'

- PowerShell (Invoke-RestMethod) example:

  $body = @{
    studentEmail = "you@example.com"
    studentName = "You"
    eventTitle = "My Event"
    eventDate = "2025-12-14"
    eventLocation = "Online"
    referenceCode = "ABC123"
  } | ConvertTo-Json
  Invoke-RestMethod -Uri "<URL>/send-registration-email" -Method POST -Body $body -ContentType "application/json"

3) Check function logs
- In Supabase dashboard, open the function and view logs after invoking the endpoint.
- If sending fails, the function will now return a 502 with `details` containing the error returned by Resend.

5) Logging and resends
- This project adds an `email_logs` table (see migrations) which records send attempts and errors. To enable logging, set the following environment variables for your Functions:
  - `SUPABASE_URL` (your Supabase project URL, e.g., `https://<project>.supabase.co`)
  - `SUPABASE_SERVICE_ROLE_KEY` (your Supabase service role key; keep this secret)
- When enabled, the functions will insert a `pending` log before sending and update the entry to `sent` or `failed` after.
- Use the `resend-email` function to resend a logged email by id. Example:

  curl -X POST <URL>/resend-email \
    -H "Content-Type: application/json" \
    -d '{"id":"<log-uuid>"}'

6) Troubleshooting
- Ensure `RESEND_API_KEY` is correct and has send permissions.
- Check the Resend dashboard for events and errors.
- If emails appear in logs as sent but not received, check spam/junk and verify sending domain settings (SPF/DKIM) on Resend.

If you'd like, I can add a small PS/SH script in `scripts/` to automate testing and update project docs.