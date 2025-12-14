-- Create email_logs table to record email send attempts
create extension if not exists pgcrypto;

create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  to_email text not null,
  subject text,
  body text,
  status text not null default 'pending',
  error_text text,
  attempts int4 not null default 0,
  payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function trigger_set_timestamp()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger set_timestamp
before update on public.email_logs
for each row
execute function trigger_set_timestamp();
