/*
  Insert default departments
  Adds CSE, IT, ECE, EEE, DIDS, AIML
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'CSE') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('CSE', 'Computer Science and Engineering', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'IT') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('IT', 'Information Technology', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'ECE') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('ECE', 'Electronics and Communication Engineering', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'EEE') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('EEE', 'Electrical and Electronics Engineering', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'DIDS') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('DIDS', 'Data and Intelligent Systems', now());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE name = 'AIML') THEN
    INSERT INTO departments (name, description, created_at) VALUES ('AIML', 'Artificial Intelligence & Machine Learning', now());
  END IF;
END $$;
