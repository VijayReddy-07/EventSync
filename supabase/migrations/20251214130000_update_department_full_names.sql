/*
  Update departments to full names if they exist, else insert
  Changes:
  - CSE -> Computer Science
  - IT -> Information Technology
  - ECE -> Electronics and Communication Engineering
  - EEE -> Electrical and Electronics Engineering
  - DIDS -> Data and Intelligent Systems
  - AIML -> Artificial Intelligence and Machine Learning
*/

DO $$
BEGIN
  -- Update existing abbreviations to full names
  UPDATE departments SET name = 'Computer Science' WHERE name = 'CSE';
  UPDATE departments SET name = 'Information Technology' WHERE name = 'IT';
  UPDATE departments SET name = 'Electronics and Communication Engineering' WHERE name = 'ECE';
  UPDATE departments SET name = 'Electrical and Electronics Engineering' WHERE name = 'EEE';
  UPDATE departments SET name = 'Data and Intelligent Systems' WHERE name = 'DIDS';
  UPDATE departments SET name = 'Artificial Intelligence and Machine Learning' WHERE name = 'AIML';

  -- Insert full names if they don't exist
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'Computer Science') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('Computer Science', 'Computer Science & Engineering', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'Information Technology') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('Information Technology', 'Information Technology', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'Electronics and Communication Engineering') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('Electronics and Communication Engineering', 'Electronics and Communication Engineering', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'Electrical and Electronics Engineering') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('Electrical and Electronics Engineering', 'Electrical and Electronics Engineering', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'Data and Intelligent Systems') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('Data and Intelligent Systems', 'Data and Intelligent Systems', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'Artificial Intelligence and Machine Learning') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('Artificial Intelligence and Machine Learning', 'Artificial Intelligence and Machine Learning', now());
  END IF;
END $$;
