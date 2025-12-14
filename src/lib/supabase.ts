import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type UserRole = 'student' | 'coordinator' | 'admin';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department: string | null;
  student_id: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Event {
  id: string;
  title: string;
  description: string | null;
  event_date: string;
  end_date: string | null;
  location: string;
  department_id: string | null;
  coordinator_id: string;
  capacity: number | null;
  registration_deadline: string | null;
  status: 'draft' | 'published' | 'ongoing' | 'completed' | 'cancelled';
  event_type: 'workshop' | 'seminar' | 'competition' | 'cultural' | 'technical' | 'sports' | 'other' | null;
  banner_url: string | null;
  requirements: string | null;
  created_at: string;
  updated_at: string;
}

export interface Registration {
  id: string;
  event_id: string;
  student_id: string;
  status: 'registered' | 'attended' | 'cancelled';
  registration_date: string;
  attendance_marked: boolean;
  notes: string | null;
}

export interface Certificate {
  id: string;
  event_id: string;
  student_id: string;
  certificate_url: string | null;
  issued_date: string;
  certificate_code: string | null;
}

export interface Announcement {
  id: string;
  event_id: string;
  title: string;
  content: string;
  created_by: string;
  created_at: string;
}

export interface Department {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}
