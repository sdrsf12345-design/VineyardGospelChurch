// 這一支是產生出來的，不要手改：改 migration/manifest.json 之後跑 node dev/cloudflare-build.mjs。
// Worker 讀不到專案裡的檔案，所以表結構要在部署前寫進來（規則同自架版，兩邊共用 migration/manifest.json）。
export const GENERATED_AT = "2026-11-21";
export const tables = [
 {
  "name": "members",
  "exact_count": 47,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "name",
    "type": "text",
    "nullable": false
   },
   {
    "name": "active",
    "type": "boolean",
    "nullable": false
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "guardian_id",
    "type": "uuid",
    "nullable": true
   },
   {
    "name": "pending",
    "type": "boolean",
    "nullable": true
   },
   {
    "name": "category",
    "type": "text",
    "nullable": true
   },
   {
    "name": "role",
    "type": "text",
    "nullable": true
   },
   {
    "name": "pass_enc",
    "type": "text",
    "nullable": true,
    "export": false
   },
   {
    "name": "pass_set_at",
    "type": "text",
    "nullable": true,
    "export": false
   },
   {
    "name": "gender",
    "type": "text",
    "nullable": true,
    "added": "2026-11-25 個人頁（線上 ALTER 跑完之前，匯出檔裡還沒有這兩個欄位）"
   },
   {
    "name": "baptized",
    "type": "boolean",
    "nullable": true,
    "added": "2026-11-25 個人頁（同上）"
   }
  ],
  "indexes": [
   {
    "name": "members_created_at_idx",
    "columns": [
     "created_at"
    ]
   },
   {
    "name": "members_guardian_id_idx",
    "columns": [
     "guardian_id"
    ]
   },
   {
    "name": "members_name_key",
    "columns": [
     "name"
    ],
    "unique": true
   }
  ]
 },
 {
  "name": "checkins",
  "exact_count": 203,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "member_name",
    "type": "text",
    "nullable": false,
    "export": false
   },
   {
    "name": "service_date",
    "type": "text",
    "nullable": false
   },
   {
    "name": "checked_in_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "distance_m",
    "type": "integer",
    "nullable": false
   }
  ],
  "derived": {
   "member_name": {
    "key": "member_id",
    "from": "members",
    "from_key": "id",
    "field": "name"
   }
  },
  "indexes": [
   {
    "name": "checkins_member_id_idx",
    "columns": [
     "member_id"
    ]
   },
   {
    "name": "checkins_member_service_idx",
    "columns": [
     "member_id",
     "service_date"
    ]
   },
   {
    "name": "checkins_service_date_idx",
    "columns": [
     "service_date"
    ]
   }
  ]
 },
 {
  "name": "votes",
  "exact_count": 2,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "title",
    "type": "text",
    "nullable": false
   },
   {
    "name": "options",
    "type": "jsonb",
    "nullable": false
   },
   {
    "name": "opens_at",
    "type": "text",
    "nullable": false
   },
   {
    "name": "closes_at",
    "type": "text",
    "nullable": false
   },
   {
    "name": "closed",
    "type": "boolean",
    "nullable": false
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "inputs",
    "type": "jsonb",
    "nullable": true
   },
   {
    "name": "multiple",
    "type": "boolean",
    "nullable": true
   },
   {
    "name": "description",
    "type": "text",
    "nullable": true
   },
   {
    "name": "held",
    "type": "boolean",
    "nullable": true
   }
  ],
  "indexes": [
   {
    "name": "votes_created_at_idx",
    "columns": [
     "created_at"
    ]
   }
  ]
 },
 {
  "name": "ballots",
  "exact_count": 20,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "vote_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "choice",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "cast_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "entry",
    "type": "text",
    "nullable": true
   }
  ],
  "indexes": [
   {
    "name": "ballots_member_id_idx",
    "columns": [
     "member_id"
    ]
   },
   {
    "name": "ballots_vote_id_idx",
    "columns": [
     "vote_id"
    ]
   }
  ]
 },
 {
  "name": "notices",
  "exact_count": 3,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "title",
    "type": "text",
    "nullable": false
   },
   {
    "name": "body",
    "type": "text",
    "nullable": false
   },
   {
    "name": "kind",
    "type": "text",
    "nullable": true
   },
   {
    "name": "author",
    "type": "text",
    "nullable": true
   },
   {
    "name": "pinned",
    "type": "boolean",
    "nullable": true
   },
   {
    "name": "important",
    "type": "boolean",
    "nullable": true
   },
   {
    "name": "event_date",
    "type": "text",
    "nullable": true
   },
   {
    "name": "ended",
    "type": "boolean",
    "nullable": true
   },
   {
    "name": "published",
    "type": "boolean",
    "nullable": true
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "timestamp with time zone",
    "nullable": false
   }
  ],
  "indexes": [
   {
    "name": "notices_created_at_idx",
    "columns": [
     "created_at"
    ]
   },
   {
    "name": "notices_published_idx",
    "columns": [
     "published"
    ]
   }
  ]
 },
 {
  "name": "prayers",
  "exact_count": 1,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": true
   },
   {
    "name": "author_name",
    "type": "text",
    "nullable": false
   },
   {
    "name": "body",
    "type": "text",
    "nullable": false
   },
   {
    "name": "published",
    "type": "boolean",
    "nullable": false
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "title",
    "type": "text",
    "nullable": true
   },
   {
    "name": "category",
    "type": "text",
    "nullable": true
   }
  ],
  "indexes": [
   {
    "name": "prayers_created_at_idx",
    "columns": [
     "created_at"
    ]
   },
   {
    "name": "prayers_published_idx",
    "columns": [
     "published"
    ]
   }
  ]
 },
 {
  "name": "notification_reads",
  "exact_count": 17,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "notice_key",
    "type": "text",
    "nullable": false
   },
   {
    "name": "read_at",
    "type": "timestamp with time zone",
    "nullable": false
   }
  ],
  "indexes": [
   {
    "name": "notification_reads_member_id_idx",
    "columns": [
     "member_id"
    ]
   }
  ]
 },
 {
  "name": "reading_plans",
  "exact_count": 1,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "name",
    "type": "text",
    "nullable": false
   },
   {
    "name": "start_date",
    "type": "text",
    "nullable": false
   },
   {
    "name": "end_date",
    "type": "text",
    "nullable": false
   },
   {
    "name": "start_book",
    "type": "text",
    "nullable": false
   },
   {
    "name": "start_chapter",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "chapters_per_day",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "audience",
    "type": "text",
    "nullable": false
   },
   {
    "name": "status",
    "type": "text",
    "nullable": false
   },
   {
    "name": "revision",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "reminder_time",
    "type": "text",
    "nullable": true
   },
   {
    "name": "created_at",
    "type": "text",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "text",
    "nullable": false
   },
   {
    "name": "updated_by",
    "type": "text",
    "nullable": true
   }
  ],
  "indexes": []
 },
 {
  "name": "plan_days",
  "exact_count": 0,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "plan_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "plan_date",
    "type": "text",
    "nullable": false
   },
   {
    "name": "revision",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "items",
    "type": "jsonb",
    "nullable": false
   },
   {
    "name": "chapters",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "done_at",
    "type": "text",
    "nullable": false
   }
  ],
  "indexes": [
   {
    "name": "plan_days_member_id_idx",
    "columns": [
     "member_id"
    ]
   },
   {
    "name": "plan_days_plan_id_idx",
    "columns": [
     "plan_id"
    ]
   }
  ]
 },
 {
  "name": "plan_members",
  "exact_count": 0,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "plan_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "joined_at",
    "type": "text",
    "nullable": false
   }
  ],
  "indexes": [
   {
    "name": "plan_members_plan_id_idx",
    "columns": [
     "plan_id"
    ]
   }
  ]
 },
 {
  "name": "plan_listen",
  "exact_count": 2,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "plan_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "plan_date",
    "type": "text",
    "nullable": false
   },
   {
    "name": "revision",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "book",
    "type": "text",
    "nullable": false
   },
   {
    "name": "chapter",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "verse",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "verses",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "chars",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "ms",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "rate",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "ended",
    "type": "boolean",
    "nullable": false
   },
   {
    "name": "first_at",
    "type": "text",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "text",
    "nullable": false
   }
  ],
  "indexes": [
   {
    "name": "plan_listen_member_id_idx",
    "columns": [
     "member_id"
    ]
   },
   {
    "name": "plan_listen_plan_id_idx",
    "columns": [
     "plan_id"
    ]
   }
  ]
 },
 {
  "name": "home_slides",
  "exact_count": 2,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "title",
    "type": "text",
    "nullable": false
   },
   {
    "name": "description",
    "type": "text",
    "nullable": true
   },
   {
    "name": "link_url",
    "type": "text",
    "nullable": true
   },
   {
    "name": "object_path",
    "type": "text",
    "nullable": false
   },
   {
    "name": "content_type",
    "type": "text",
    "nullable": false
   },
   {
    "name": "sort_order",
    "type": "integer",
    "nullable": false
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   }
  ],
  "indexes": [
   {
    "name": "home_slides_created_at_idx",
    "columns": [
     "created_at"
    ]
   },
   {
    "name": "home_slides_sort_order_idx",
    "columns": [
     "sort_order"
    ]
   }
  ]
 },
 {
  "name": "staff_accounts",
  "exact_count": 2,
  "no_insert_reason": "同工代碼（code_digest）屬於機密，沒有匯出。到新的主機請在後台重新建立這 2 個帳號",
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "label",
    "type": "text",
    "nullable": false
   },
   {
    "name": "code_digest",
    "type": "text",
    "nullable": false,
    "export": false
   },
   {
    "name": "capabilities",
    "type": "text",
    "nullable": false
   },
   {
    "name": "active",
    "type": "boolean",
    "nullable": false
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "last_used_at",
    "type": "timestamp with time zone",
    "nullable": true
   }
  ],
  "indexes": [
   {
    "name": "staff_accounts_active_idx",
    "columns": [
     "active"
    ]
   },
   {
    "name": "staff_accounts_code_digest_idx",
    "columns": [
     "code_digest"
    ]
   }
  ]
 },
 {
  "name": "settings",
  "exact_count": 21,
  "exported_count": 14,
  "columns": [
   {
    "name": "key",
    "type": "text",
    "nullable": false,
    "primary": true
   },
   {
    "name": "value",
    "type": "jsonb",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "timestamp with time zone",
    "nullable": false
   }
  ],
  "indexes": []
 },
 {
  "name": "church_events",
  "exact_count": 0,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "title",
    "type": "text",
    "nullable": false
   },
   {
    "name": "body",
    "type": "text",
    "nullable": true
   },
   {
    "name": "starts_at",
    "type": "text",
    "nullable": false
   },
   {
    "name": "ends_at",
    "type": "text",
    "nullable": false
   },
   {
    "name": "location",
    "type": "text",
    "nullable": true
   },
   {
    "name": "signup",
    "type": "text",
    "nullable": true
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "timestamp with time zone",
    "nullable": false
   }
  ],
  "indexes": [
   {
    "name": "church_events_starts_at_idx",
    "columns": [
     "starts_at"
    ]
   },
   {
    "name": "church_events_ends_at_idx",
    "columns": [
     "ends_at"
    ]
   }
  ]
 },
 {
  "name": "admin_logs",
  "exact_count": 0,
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "actor_id",
    "type": "uuid",
    "nullable": true
   },
   {
    "name": "actor_name",
    "type": "text",
    "nullable": true
   },
   {
    "name": "actor_role",
    "type": "text",
    "nullable": true
   },
   {
    "name": "action",
    "type": "text",
    "nullable": false
   },
   {
    "name": "target_id",
    "type": "uuid",
    "nullable": true
   },
   {
    "name": "target_name",
    "type": "text",
    "nullable": true
   },
   {
    "name": "detail",
    "type": "text",
    "nullable": true
   }
  ],
  "indexes": [
   {
    "name": "admin_logs_created_at_idx",
    "columns": [
     "created_at"
    ]
   }
  ]
 },
 {
  "name": "push_devices",
  "exact_count": null,
  "skip_reason": "這一張存的是會友手機的推播憑證，讀取要另外授權；而且換了網域之後舊憑證本來就作廢，會友重開 App 會自動重新訂閱",
  "columns": [
   {
    "name": "id",
    "type": "uuid",
    "nullable": false,
    "primary": true
   },
   {
    "name": "member_id",
    "type": "uuid",
    "nullable": false
   },
   {
    "name": "device_key",
    "type": "text",
    "nullable": false
   },
   {
    "name": "endpoint",
    "type": "text",
    "nullable": true
   },
   {
    "name": "permission",
    "type": "text",
    "nullable": false
   },
   {
    "name": "subscribed",
    "type": "boolean",
    "nullable": false
   },
   {
    "name": "asked_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "created_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "updated_at",
    "type": "timestamp with time zone",
    "nullable": false
   },
   {
    "name": "last_sent_at",
    "type": "timestamp with time zone",
    "nullable": true
   },
   {
    "name": "last_result",
    "type": "text",
    "nullable": true
   }
  ],
  "indexes": [
   {
    "name": "push_devices_subscribed_idx",
    "columns": [
     "subscribed"
    ]
   }
  ]
 }
];
