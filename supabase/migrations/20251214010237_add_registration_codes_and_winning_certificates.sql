/*
  # Add Reference Codes and Winning Certificates

  ## Changes:
  1. Add reference_code column to registrations table
  2. Create winning_certificates table for award recipients
  3. Add QR code data URLs to certificates
  
  ## New Columns:
  - registrations.reference_code (text, unique)
  - registrations.email_sent (boolean, default false)
  
  ## New Table:
  - winning_certificates
    - id (uuid, primary key)
    - event_id (uuid, references events)
    - student_id (uuid, references profiles)
    - award_type (text) - 'first', 'second', 'third', 'winner'
    - certificate_url (text)
    - issued_date (timestamptz)
    - certificate_code (text, unique)
*/

-- Add columns to registrations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'registrations' AND column_name = 'reference_code'
  ) THEN
    ALTER TABLE registrations ADD COLUMN reference_code text UNIQUE;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'registrations' AND column_name = 'email_sent'
  ) THEN
    ALTER TABLE registrations ADD COLUMN email_sent boolean DEFAULT false;
  END IF;
END $$;

-- Create winning_certificates table
CREATE TABLE IF NOT EXISTS winning_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES events(id) ON DELETE CASCADE NOT NULL,
  student_id uuid REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  award_type text NOT NULL CHECK (award_type IN ('first', 'second', 'third', 'winner')),
  certificate_url text,
  issued_date timestamptz DEFAULT now(),
  certificate_code text UNIQUE,
  UNIQUE(event_id, student_id, award_type)
);

-- Enable RLS on winning_certificates
ALTER TABLE winning_certificates ENABLE ROW LEVEL SECURITY;

-- Winning Certificates Policies
CREATE POLICY "Students can view their winning certificates"
  ON winning_certificates FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM events
      WHERE events.id = winning_certificates.event_id
      AND events.coordinator_id = auth.uid()
    )
  );

CREATE POLICY "Coordinators can issue winning certificates for their events"
  ON winning_certificates FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM events
      WHERE events.id = winning_certificates.event_id
      AND events.coordinator_id = auth.uid()
    )
  );

CREATE POLICY "Coordinators can update winning certificates for their events"
  ON winning_certificates FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM events
      WHERE events.id = winning_certificates.event_id
      AND events.coordinator_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM events
      WHERE events.id = winning_certificates.event_id
      AND events.coordinator_id = auth.uid()
    )
  );

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_winning_certs_student ON winning_certificates(student_id);
CREATE INDEX IF NOT EXISTS idx_winning_certs_event ON winning_certificates(event_id);
CREATE INDEX IF NOT EXISTS idx_registrations_reference ON registrations(reference_code);
