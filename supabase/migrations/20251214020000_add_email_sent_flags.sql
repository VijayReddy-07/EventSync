-- Add email_sent to certificates and winning_certificates
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'certificates' AND column_name = 'email_sent'
  ) THEN
    ALTER TABLE certificates ADD COLUMN email_sent boolean DEFAULT false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'winning_certificates' AND column_name = 'email_sent'
  ) THEN
    ALTER TABLE winning_certificates ADD COLUMN email_sent boolean DEFAULT false;
  END IF;
END $$;
