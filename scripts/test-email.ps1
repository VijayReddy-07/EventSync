# PowerShell script to test Supabase email functions
# Usage: .\test-email.ps1 -FunctionBaseUrl "https://<project>.functions.supabase.co"
param(
  [Parameter(Mandatory=$true)]
  [string]$FunctionBaseUrl
)

$regBody = @{
  studentEmail = "you@example.com"
  studentName = "You"
  eventTitle = "Test Event"
  eventDate = "2025-12-14"
  eventLocation = "Online"
  referenceCode = "TEST-REF-123"
} | ConvertTo-Json

Write-Host "Posting registration test..."
Invoke-RestMethod -Uri "$FunctionBaseUrl/send-registration-email" -Method POST -Body $regBody -ContentType "application/json" | ConvertTo-Json -Depth 5

$certBody = @{
  studentEmail = "you@example.com"
  studentName = "You"
  eventTitle = "Test Event"
  eventDate = "2025-12-14"
  eventLocation = "Online"
  certificateCode = "CERT-TEST-123"
  certificateUrl = "https://example.com/cert.pdf"
} | ConvertTo-Json

Write-Host "Posting certificate test..."
Invoke-RestMethod -Uri "$FunctionBaseUrl/send-certificate-email" -Method POST -Body $certBody -ContentType "application/json" | ConvertTo-Json -Depth 5
