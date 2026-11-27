-- 基督教葡萄園福音教會主日打卡：Cloudflare D1 建表檔
-- 來源站：01a1462b-263a-7bc3-988b-62e584cdc4e9（匯出時間 2026-11-21）
-- 表與欄位的規格就是 migration/manifest.json，和自架版同一份定義。
-- 機密欄（密碼雜湊、推播金鑰、會友密碼、同工代碼）在這裡只有欄位，值一律留空；
-- 到新主機後：後台重新設定密碼、推播那頁重新產生金鑰、會友密碼請大家重設。

CREATE TABLE IF NOT EXISTS "members" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "active" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL,
  "guardian_id" TEXT,
  "pending" INTEGER,
  "category" TEXT,
  "role" TEXT,
  "pass_enc" TEXT,
  "pass_set_at" TEXT,
  "gender" TEXT,
  "baptized" INTEGER
);
CREATE INDEX IF NOT EXISTS "members_created_at_idx" ON "members" ("created_at");
CREATE INDEX IF NOT EXISTS "members_guardian_id_idx" ON "members" ("guardian_id");
CREATE UNIQUE INDEX IF NOT EXISTS "members_name_key" ON "members" ("name");

CREATE TABLE IF NOT EXISTS "checkins" (
  "id" TEXT PRIMARY KEY,
  "member_id" TEXT NOT NULL,
  "member_name" TEXT NOT NULL,
  "service_date" TEXT NOT NULL,
  "checked_in_at" TEXT NOT NULL,
  "distance_m" INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS "checkins_member_id_idx" ON "checkins" ("member_id");
CREATE INDEX IF NOT EXISTS "checkins_member_service_idx" ON "checkins" ("member_id", "service_date");
CREATE INDEX IF NOT EXISTS "checkins_service_date_idx" ON "checkins" ("service_date");

CREATE TABLE IF NOT EXISTS "votes" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "options" TEXT NOT NULL,
  "opens_at" TEXT NOT NULL,
  "closes_at" TEXT NOT NULL,
  "closed" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL,
  "inputs" TEXT,
  "multiple" INTEGER,
  "description" TEXT,
  "held" INTEGER
);
CREATE INDEX IF NOT EXISTS "votes_created_at_idx" ON "votes" ("created_at");

CREATE TABLE IF NOT EXISTS "ballots" (
  "id" TEXT PRIMARY KEY,
  "vote_id" TEXT NOT NULL,
  "member_id" TEXT NOT NULL,
  "choice" INTEGER NOT NULL,
  "cast_at" TEXT NOT NULL,
  "entry" TEXT
);
CREATE INDEX IF NOT EXISTS "ballots_member_id_idx" ON "ballots" ("member_id");
CREATE INDEX IF NOT EXISTS "ballots_vote_id_idx" ON "ballots" ("vote_id");

CREATE TABLE IF NOT EXISTS "notices" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "kind" TEXT,
  "author" TEXT,
  "pinned" INTEGER,
  "important" INTEGER,
  "event_date" TEXT,
  "ended" INTEGER,
  "published" INTEGER,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "notices_created_at_idx" ON "notices" ("created_at");
CREATE INDEX IF NOT EXISTS "notices_published_idx" ON "notices" ("published");

CREATE TABLE IF NOT EXISTS "prayers" (
  "id" TEXT PRIMARY KEY,
  "member_id" TEXT,
  "author_name" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "published" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "title" TEXT,
  "category" TEXT
);
CREATE INDEX IF NOT EXISTS "prayers_created_at_idx" ON "prayers" ("created_at");
CREATE INDEX IF NOT EXISTS "prayers_published_idx" ON "prayers" ("published");

CREATE TABLE IF NOT EXISTS "notification_reads" (
  "id" TEXT PRIMARY KEY,
  "member_id" TEXT NOT NULL,
  "notice_key" TEXT NOT NULL,
  "read_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "notification_reads_member_id_idx" ON "notification_reads" ("member_id");

CREATE TABLE IF NOT EXISTS "reading_plans" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "start_date" TEXT NOT NULL,
  "end_date" TEXT NOT NULL,
  "start_book" TEXT NOT NULL,
  "start_chapter" INTEGER NOT NULL,
  "chapters_per_day" INTEGER NOT NULL,
  "audience" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "reminder_time" TEXT,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "updated_by" TEXT
);

CREATE TABLE IF NOT EXISTS "plan_days" (
  "id" TEXT PRIMARY KEY,
  "plan_id" TEXT NOT NULL,
  "member_id" TEXT NOT NULL,
  "plan_date" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "items" TEXT NOT NULL,
  "chapters" INTEGER NOT NULL,
  "done_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "plan_days_member_id_idx" ON "plan_days" ("member_id");
CREATE INDEX IF NOT EXISTS "plan_days_plan_id_idx" ON "plan_days" ("plan_id");

CREATE TABLE IF NOT EXISTS "plan_members" (
  "id" TEXT PRIMARY KEY,
  "plan_id" TEXT NOT NULL,
  "member_id" TEXT NOT NULL,
  "joined_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "plan_members_plan_id_idx" ON "plan_members" ("plan_id");

CREATE TABLE IF NOT EXISTS "plan_listen" (
  "id" TEXT PRIMARY KEY,
  "plan_id" TEXT NOT NULL,
  "member_id" TEXT NOT NULL,
  "plan_date" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "book" TEXT NOT NULL,
  "chapter" INTEGER NOT NULL,
  "verse" INTEGER NOT NULL,
  "verses" INTEGER NOT NULL,
  "chars" INTEGER NOT NULL,
  "ms" INTEGER NOT NULL,
  "rate" INTEGER NOT NULL,
  "ended" INTEGER NOT NULL,
  "first_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "plan_listen_member_id_idx" ON "plan_listen" ("member_id");
CREATE INDEX IF NOT EXISTS "plan_listen_plan_id_idx" ON "plan_listen" ("plan_id");

CREATE TABLE IF NOT EXISTS "home_slides" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "link_url" TEXT,
  "object_path" TEXT NOT NULL,
  "content_type" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "home_slides_created_at_idx" ON "home_slides" ("created_at");
CREATE INDEX IF NOT EXISTS "home_slides_sort_order_idx" ON "home_slides" ("sort_order");

CREATE TABLE IF NOT EXISTS "staff_accounts" (
  "id" TEXT PRIMARY KEY,
  "label" TEXT NOT NULL,
  "code_digest" TEXT NOT NULL,
  "capabilities" TEXT NOT NULL,
  "active" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "last_used_at" TEXT
);
CREATE INDEX IF NOT EXISTS "staff_accounts_active_idx" ON "staff_accounts" ("active");
CREATE INDEX IF NOT EXISTS "staff_accounts_code_digest_idx" ON "staff_accounts" ("code_digest");

CREATE TABLE IF NOT EXISTS "settings" (
  "key" TEXT PRIMARY KEY,
  "value" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "church_events" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "body" TEXT,
  "starts_at" TEXT NOT NULL,
  "ends_at" TEXT NOT NULL,
  "location" TEXT,
  "signup" TEXT,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "church_events_starts_at_idx" ON "church_events" ("starts_at");
CREATE INDEX IF NOT EXISTS "church_events_ends_at_idx" ON "church_events" ("ends_at");

CREATE TABLE IF NOT EXISTS "admin_logs" (
  "id" TEXT PRIMARY KEY,
  "created_at" TEXT NOT NULL,
  "actor_id" TEXT,
  "actor_name" TEXT,
  "actor_role" TEXT,
  "action" TEXT NOT NULL,
  "target_id" TEXT,
  "target_name" TEXT,
  "detail" TEXT
);
CREATE INDEX IF NOT EXISTS "admin_logs_created_at_idx" ON "admin_logs" ("created_at");

CREATE TABLE IF NOT EXISTS "push_devices" (
  "id" TEXT PRIMARY KEY,
  "member_id" TEXT NOT NULL,
  "device_key" TEXT NOT NULL,
  "endpoint" TEXT,
  "permission" TEXT NOT NULL,
  "subscribed" INTEGER NOT NULL,
  "asked_at" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "last_sent_at" TEXT,
  "last_result" TEXT
);
CREATE INDEX IF NOT EXISTS "push_devices_subscribed_idx" ON "push_devices" ("subscribed");

-- 檔案（輪播圖與聖經檔）：放進資料庫而不是 R2，這樣就不用綁信用卡。
CREATE TABLE IF NOT EXISTS "files" (
  "path" TEXT PRIMARY KEY,
  "body" TEXT,
  "content_type" TEXT,
  "bytes" INTEGER NOT NULL,
  "removed" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TEXT NOT NULL
);
