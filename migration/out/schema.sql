-- 基督教葡萄園福音教會主日打卡：搬家用的資料庫匯出
-- 來源站：01a1462b-263a-7bc3-988b-62e584cdc4e9
-- 匯出時間：2026-11-21
-- 密碼雜湊、推播金鑰、會友密碼、同工代碼這些機密刻意沒有放進來。
-- 到了新的主機：設定頁重新打一次密碼、推播那頁重新產生金鑰、會友密碼請大家重設。
SET standard_conforming_strings = on;

CREATE TABLE members (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  active boolean NOT NULL,
  created_at timestamp with time zone NOT NULL,
  guardian_id uuid,
  pending boolean,
  category text,
  role text,
  pass_enc text,
  pass_set_at text,
  gender text,
  baptized boolean
);

CREATE INDEX members_created_at_idx ON members (created_at);
CREATE INDEX members_guardian_id_idx ON members (guardian_id);
CREATE UNIQUE INDEX members_name_key ON members (name);
-- members.name 全站唯一（members_name_key），註冊時靠它認人。

CREATE TABLE checkins (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL,
  member_name text NOT NULL,
  service_date text NOT NULL,
  checked_in_at timestamp with time zone NOT NULL,
  distance_m integer NOT NULL
);

CREATE INDEX checkins_member_id_idx ON checkins (member_id);
CREATE INDEX checkins_member_service_idx ON checkins (member_id, service_date);
CREATE INDEX checkins_service_date_idx ON checkins (service_date);

CREATE TABLE votes (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  options jsonb NOT NULL,
  opens_at text NOT NULL,
  closes_at text NOT NULL,
  closed boolean NOT NULL,
  created_at timestamp with time zone NOT NULL,
  inputs jsonb,
  multiple boolean,
  description text,
  held boolean
);

CREATE INDEX votes_created_at_idx ON votes (created_at);

CREATE TABLE ballots (
  id uuid PRIMARY KEY,
  vote_id uuid NOT NULL,
  member_id uuid NOT NULL,
  choice integer NOT NULL,
  cast_at timestamp with time zone NOT NULL,
  entry text
);

CREATE INDEX ballots_member_id_idx ON ballots (member_id);
CREATE INDEX ballots_vote_id_idx ON ballots (vote_id);
-- ballots.vote_id 對應 votes.id

CREATE TABLE notices (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  kind text,
  author text,
  pinned boolean,
  important boolean,
  event_date text,
  ended boolean,
  published boolean,
  created_at timestamp with time zone NOT NULL,
  updated_at timestamp with time zone NOT NULL
);

CREATE INDEX notices_created_at_idx ON notices (created_at);
CREATE INDEX notices_published_idx ON notices (published);

CREATE TABLE prayers (
  id uuid PRIMARY KEY,
  member_id uuid,
  author_name text NOT NULL,
  body text NOT NULL,
  published boolean NOT NULL,
  created_at timestamp with time zone NOT NULL,
  updated_at timestamp with time zone NOT NULL,
  title text,
  category text
);

CREATE INDEX prayers_created_at_idx ON prayers (created_at);
CREATE INDEX prayers_published_idx ON prayers (published);

CREATE TABLE notification_reads (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL,
  notice_key text NOT NULL,
  read_at timestamp with time zone NOT NULL
);

CREATE INDEX notification_reads_member_id_idx ON notification_reads (member_id);

CREATE TABLE reading_plans (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  start_date text NOT NULL,
  end_date text NOT NULL,
  start_book text NOT NULL,
  start_chapter integer NOT NULL,
  chapters_per_day integer NOT NULL,
  audience text NOT NULL,
  status text NOT NULL,
  revision integer NOT NULL,
  reminder_time text,
  created_at text NOT NULL,
  updated_at text NOT NULL,
  updated_by text
);

CREATE TABLE plan_days (
  id uuid PRIMARY KEY,
  plan_id uuid NOT NULL,
  member_id uuid NOT NULL,
  plan_date text NOT NULL,
  revision integer NOT NULL,
  items jsonb NOT NULL,
  chapters integer NOT NULL,
  done_at text NOT NULL
);

CREATE INDEX plan_days_member_id_idx ON plan_days (member_id);
CREATE INDEX plan_days_plan_id_idx ON plan_days (plan_id);
-- plan_days.plan_id 對應 reading_plans.id

CREATE TABLE plan_members (
  id uuid PRIMARY KEY,
  plan_id uuid NOT NULL,
  member_id uuid NOT NULL,
  joined_at text NOT NULL
);

CREATE INDEX plan_members_plan_id_idx ON plan_members (plan_id);
-- plan_members.plan_id 對應 reading_plans.id

CREATE TABLE plan_listen (
  id uuid PRIMARY KEY,
  plan_id uuid NOT NULL,
  member_id uuid NOT NULL,
  plan_date text NOT NULL,
  revision integer NOT NULL,
  book text NOT NULL,
  chapter integer NOT NULL,
  verse integer NOT NULL,
  verses integer NOT NULL,
  chars integer NOT NULL,
  ms integer NOT NULL,
  rate integer NOT NULL,
  ended boolean NOT NULL,
  first_at text NOT NULL,
  updated_at text NOT NULL
);

CREATE INDEX plan_listen_member_id_idx ON plan_listen (member_id);
CREATE INDEX plan_listen_plan_id_idx ON plan_listen (plan_id);
-- plan_listen.plan_id 對應 reading_plans.id

CREATE TABLE home_slides (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  description text,
  link_url text,
  object_path text NOT NULL,
  content_type text NOT NULL,
  sort_order integer NOT NULL,
  created_at timestamp with time zone NOT NULL
);

CREATE INDEX home_slides_created_at_idx ON home_slides (created_at);
CREATE INDEX home_slides_sort_order_idx ON home_slides (sort_order);

CREATE TABLE staff_accounts (
  id uuid PRIMARY KEY,
  label text NOT NULL,
  code_digest text NOT NULL,
  capabilities text NOT NULL,
  active boolean NOT NULL,
  created_at timestamp with time zone NOT NULL,
  updated_at timestamp with time zone NOT NULL,
  last_used_at timestamp with time zone
);

CREATE INDEX staff_accounts_active_idx ON staff_accounts (active);
CREATE INDEX staff_accounts_code_digest_idx ON staff_accounts (code_digest);

CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamp with time zone NOT NULL
);

CREATE TABLE church_events (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  body text,
  starts_at text NOT NULL,
  ends_at text NOT NULL,
  location text,
  signup text,
  created_at timestamp with time zone NOT NULL,
  updated_at timestamp with time zone NOT NULL
);

CREATE INDEX church_events_starts_at_idx ON church_events (starts_at);
CREATE INDEX church_events_ends_at_idx ON church_events (ends_at);

CREATE TABLE admin_logs (
  id uuid PRIMARY KEY,
  created_at timestamp with time zone NOT NULL,
  actor_id uuid,
  actor_name text,
  actor_role text,
  action text NOT NULL,
  target_id uuid,
  target_name text,
  detail text
);

CREATE INDEX admin_logs_created_at_idx ON admin_logs (created_at);
