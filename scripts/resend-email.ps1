# Usage: .\resend-email.ps1 -FunctionBaseUrl "https://<project>.functions.supabase.co" -LogId "<uuid>"
param(
  [Parameter(Mandatory=$true)]
  [string]$FunctionBaseUrl,
  [Parameter(Mandatory=$true)]
  [string]$LogId
)

$body = @{ id = $LogId } | ConvertTo-Json
Invoke-RestMethod -Uri "$FunctionBaseUrl/resend-email" -Method POST -Body $body -ContentType "application/json" | ConvertTo-Json -Depth 5
