const ENDPOINT = '/functions/v1/app';

export const MESSAGES = {
  invalid_name: '請填寫姓名。',
  invalid_member: '找不到你的會員資料，請重新註冊。',
  member_not_found: '找不到這位會友，請聯絡同工。',
  member_deactivated: '這個名字已被同工停用，請聯絡教會同工。',
  pending_approval: '同工還沒在後台按「確認」，確認後才能打卡。',
  member_required: '要先註冊成為本會會員才看得到，請先註冊。',
  bible_unavailable: '聖經檔案暫時讀不到，請稍後再試。',
  bible_book_not_found: '這一卷經文找不到，請回書名清單再選一次。',
  not_service_day: '今天不是主日敬拜或禱告會，沒有打卡按鈕；下一日看畫面日期。',
  not_service_date: '這日期不是主日也不是星期五，沒有這天的聚會紀錄。',
  invalid_service_date: '要選主日或星期五；在「要看哪一天」填日期，再按「幫他打卡」。',
  service_date_in_future: '這一場還沒到，不能提前打卡；請選已過的那一天。',
  member_not_registered_yet: '這位會友那天還沒註冊，不能補那天的卡。',
  invalid_service_kind: '聚會類別不正確，請重新選擇主日或禱告會。',
  too_early: '還沒到打卡時間，請稍後再試。',
  window_closed: '今天這一場的打卡已經截止。',
  location_denied: '還沒允許定位。iPhone：「aA」→網站設定→位置→允許；安卓：鎖頭→位置→允許。回這一頁再按「定位並打卡」。',
  location_unavailable: '讀不到位置，請確認手機 GPS 已開啟。',
  location_too_imprecise: '定位不夠精確，請到窗邊或戶外再試。',
  outside_church: '你不在教會範圍內，要在聚會地點才能打卡。',
  invalid_location: '定位資料有誤，請重新定位。',
  invalid_accuracy: '定位精度資料有誤，請重新定位。',
  guardian_is_child: '孩子身分不能幫別的孩子註冊，請用家長自己的帳號。',
  child_limit_reached: '一位家長最多只能註冊 20 位孩子。',
  name_taken: '這個名字有人用過了，請確認有沒有重複註冊。',
  child_needs_guardian: '孩子請由家長一併打卡。',
  proxy_not_allowed: '只能幫自己登記的孩子打卡。',
  nothing_to_check_in: '沒有人要打卡：孩子先在清單勾選，家長按藍色按鈕。',
  member_has_children: '這位會友名下還有孩子，確認後會一併刪除。',
  invalid_prayer: '代禱內容請寫 2 到 500 個字。',
  invalid_prayer_label: '代禱標題最多 60 個字；分類從選單裡選，或留空。',
  prayer_not_found: '這筆代禱已不存在，請重新整理這一頁。',
  invalid_vote_title: '投票主題不能留空，最多 1000 個字。',
  invalid_vote_note: '介紹最多 1000 個字，請刪短再送出；不寫就清空那一格。',
  invalid_options: '投票選項要 2 到 6 個，每一個最多 200 個字。',
  duplicate_option: '兩個選項不能寫一樣的字，請改其中一個。',
  invalid_vote_window: '投票時間沒選好；請把開始與結束的日期、時間各選一次。',
  vote_window_order: '投票結束時間要比開始時間晚。',
  vote_window_past: '結束時間已過，會友不能投也不能改票；請選還在進行的時間。',
  vote_not_found: '這一題投票已不存在，請下拉重新整理這一頁。',
  vote_not_open: '這一題還沒開始投票，請等開始時間到了再投。',
  vote_closed: '這一題已結束，不能再接新票，原本那一票也不能改了。',
  // 2026-11-12 起會友在截止之前可以一再收回重投，所以沒有「已經投過了」這種拒收了。
  vote_not_allowed: '只有青年和大人能投；兒童和待確認的不能投、也看不到結果。',
  // 收回來改（2026-11-08 起）。會友那一邊看到的是「同工正在調整」，同工那一邊看到的是
  // 還沒收回就不能直接改、以及已有人投票時那三項被鎖住的原因。
  vote_held: '同工正在調整這一題，暫時不能投也不能改票；放出後可再投，你的票還在。',
  vote_not_held: '這一題還沒收回；先按「收回來改」，編輯表單才會出現。',
  vote_locked_options: '已有人投票，現有選項不能刪除或減少；可改文字或在最後加新選項。',
  vote_locked_multiple: '已有人投票，單選和複選不能互改；要換請另開一題新的。',
  vote_locked_inputs: '已有人投票，現有選項的「要會友填什麼」不能改；新要求加在新選項。',
  invalid_choice: '請先選一個選項，再按下面那一顆按鈕。',
  // 選項設成「要填人數／要填文字」時的結果（2026-11-06 起）。
  entry_required: '你選的選項要多填一個數字或一段話；填好再按確定投票。',
  invalid_entry: '那一格不收：數字限 0 到 999 的整數，文字最多 500 個字；改一下再投。',
  invalid_inputs: '每項的「要會友填什麼」沒設好；選不用填／填人數／填文字，提示詞最多 12 個字。',
  invalid_picks: '至少勾一項，同一項不能勾兩次；要填數字或文字的也要各填好再投。',
  // 2026-11-27 起全站只剩兩組密碼：同工共用一組、最高管理員本人一組，都打同一欄。
  admin_unauthorized: '密碼不正確；同工與最高管理員各一組，都打這一欄。',
  // 2026-11-01 起，最高管理員可以對「這一個人」勾他能做什麼；下面這幾條是那張表的結果。
  grant_scope_required: '這一項沒幫你開放；請最高管理員在「人員與權限」多勾一項，再重新進入。',
  super_no_grant: '最高管理員本來就能用全部頁面，這一張表不讓他被勾。',
  role2_same: '第二個身分跟主職務一樣，不用重複設；改主職務用上面那張表。',
  invalid_caps: '勾選的內容讀不懂，請從畫面上那幾項裡選，不要自己寫。',
  invalid_role2: '第二個身分只能選「打卡同工」。從畫面上那顆勾選來設。',
  too_many_grants: '特別指定最多 80 位；請先把不需要的幾位改回「照職務預設」，再指定新的。',
  // 最高管理員制度：以下這些都是「誰能做這件事」的答案，由伺服器講，頁面只是翻譯成人話。
  same_as_super: '這組已經是最高管理員密碼了，不能再當同工密碼。',
  same_as_shared: '最高管理員密碼不能和同工密碼相同。請為他另外想一組。',
  super_role_required: '這一項只有最高管理員能做。要用他那一組密碼和他本人的名字登入。',
  super_already_configured: '已經指派過了；換人用下面的「移交」，多加一位用「設為最高管理員」。',
  super_use_add: '這一職要用下面「設為最高管理員」那顆給出去；這裡的選單只給另外兩級。',
  super_use_remove: '這一職要用那一列下面的「取消這一職」收回；「收回後台身分」動不到它。',
  super_limit: '最高管理員最多三位；要先請其中一位退下來，再加新的。',
  super_last_one: '至少要留一位最高管理員，否則沒人能在任命權限；先加另一位再退。',
  super_not_one: '這一位目前不是最高管理員，不需要取消。',
  super_bootstrap_first: '這制度還沒啟動；先在下面「指派第一位最高管理員」定下他和密碼。',
  super_protected: '最高管理員帳號不能停用或刪除；先在「人員與權限」交出這一職。',
  already_super: '這一位已經是最高管理員了。',
  identity_required: '這一台手機還沒記住你的名字；按「退出」，再用密碼加名字登入一次。',
  identity_not_found: '名單裡沒有這個名字；請打註冊時用的名字，或用「退出」重新登入。',
  role_unassigned: '這名字還沒擔任職務，進不了後台；請最高管理員在「人員與權限」指派。',
  super_role_mismatch: '這組是最高管理員密碼，只給擔任這個職務的名字用；請改用你自己的密碼。',
  role_managed_by_super: '這個帳號肩負職務，必須由最高管理員親自停用或刪除。',
  role_self_revoke: '不能把自己撤下來；要交出這一職，請用「取消這一職」或「移交」。',
  confirm_required: '為保護資料，這一步要再打一次你自己的密碼；在視窗輸入後按確定。',
  confirm_failed: '視窗那一欄是現在在用的密碼，不是新密碼；資料沒異動，請重打一次。',
  invalid_role: '請從最高管理員、同工、打卡同工之中選一個。',
  admin_not_configured: '這一臺主機還沒有後台密碼，請在這一頁先設一組。',
  admin_already_configured: '後台密碼已經設定過了，請直接用現在這組進入後台再更改。',
  invalid_passcode: '新密碼至少要有 8 個字元，建議用只有教會自己人知道的詞。',
  // 2026-11-13 會友自己的密碼：以下這幾條是伺服器 cleanMemberPass 講的話，頁面只翻成人話。
  invalid_member_pass: '密碼要 8 到 16 碼，不能太短或太長。',
  invalid_member_pass_chars: '密碼只能用英文、數字和符號，不要用中文字或空格。',
  invalid_member_pass_kinds: '要有大寫英文、小寫英文，也要有數字。',
  member_password_wrong: '這一位已經設過密碼了。密碼不對，再打一次看看。',
  member_password_current: '現在那一組密碼不對，所以沒有改。',
  member_password_window: '還沒開放設定密碼。請跟同工說一聲，由最高管理員按「開始開放設定密碼」。',
  // 2026-11-25 個人頁：下面幾條是伺服器的說法，頁面只翻成人話。
  invalid_gender: '性別請從男、女之中選一個，不要自己寫。',
  invalid_baptized: '受洗與否請從「已受洗」或「尚未受洗」裡選。',
  invalid_profile: '這一欄沒有選到東西，請先選一個再按儲存。',
  // 2026-11-25 這兩欄只能自己選一次；改由同工在後台動手，所以這裡只告訴人去哪裡改。
  gender_locked: '性別只能選一次，要改請找同工在後台改。',
  baptized_locked: '受洗與否只能選一次，要改請找同工。',
  delete_name_mismatch: '名字和名單上的不一樣，所以沒有刪掉任何資料。',
  delete_needs_password: '要刪帳號，請先打對你現在那組密碼。',
  member_has_children_self: '你名下還有孩子，刪帳號請找同工在後台處理。',
  too_many_attempts: '嘗試太多次，為保護資料已暫停一分鐘；請一分鐘後再試。',
  cross_origin: '請直接打開教會的網址操作，不要從其他網頁的連結送出。',
  database_request_failed: '暫時讀不到資料，請稍後再試。',
  database_write_failed: '暫時無法寫入資料，請稍後再試。',
  storage_unavailable: '圖片儲存服務暫時無法使用，請稍後再試。',
  image_upload_failed: '圖片上傳失敗；先重新載入清單確認，再決定要不要重新上傳。',
  image_too_large: '上傳圖片不可超過 2 MB，請選擇較小的圖片。',
  image_source_too_large: '原始圖片不可超過 10 MB，請先縮小圖片再選取。',
  invalid_image: '讀不到這張圖片；請選 JPEG、PNG 或 WebP，不支援 SVG。',
  invalid_content: '標題必填最多 60 個字，內文必填最多 500 個字。',
  invalid_link: '連結要完整網址，限 http 或 https 開頭；沒有要連結就留空。',
  invalid_timezone: '時區名稱不正確，請用例如 Asia/Taipei 這種寫法。',
  invalid_push_device: '這一台裝置的編號讀不到，請重新打開 App 再試。',
  invalid_push_permission: '通知權限讀不清楚，這一台先當還沒決定；請重新整理頁面再試。',
  invalid_push_endpoint: '手機給的推播位址不正確，沒有存進記錄；請重新打開 App 再試。',
  push_permission_not_granted: '手機還沒允許通知，這一步先停下；到「通知設定」按「同意接收」。',
  notice_not_published: '這一則還沒發布給會友，不能推播；請先完成發布再回來。',
  // 每日讀經計畫：這些都是伺服器那邊講的話，頁面只翻成易懂的中文。
  plan_not_found: '這份讀經計畫已經不存在，請重新整理這一頁。',
  plan_not_enrolled: '這份計畫不是你參加的那一份，看不到裡面的進度。',
  plan_paused: '這份計畫被同工暫停中，期間不記新的朗讀與完成；等恢復「進行中」再讀。',
  plan_ended: '這份計畫已結束，不再記錄新進度；過去讀過的紀錄仍然留著。',
  plan_day_future: '這一天還沒到，不能提前讀；到那天要讀的章節會自己出現在這一頁。',
  plan_date_out_of_range: '這一天不在這份計畫的起訖日期裡，所以沒有這一天的進度。',
  plan_item_mismatch: '這一章不在這天排定的清單上，所以不會被記錄。',
  plan_listen_jump: '朗讀要一節一節照順序播完，不能跳節；前面的播完才會記錄。',
  plan_day_finished: '這份計畫在這一天已沒有要讀的章節。',
  plan_change_needs_ack: '這改動會影響已開始或有人讀完的日子；先看預覽，再按「照新安排套用」。',
  plan_audience_all: '這份是給全站會友的，不用逐一點名；要點名請先換「參加對象」。',
  invalid_plan_name: '計畫名稱請填寫，最多 60 個字。',
  invalid_plan_dates: '開始日與結束日請用日期選擇器各選一次；結束日不能比開始日早。',
  invalid_plan_span: '一份讀經計畫最長 731 天（兩年），請縮短日期範圍。',
  invalid_plan_book: '起始書卷請從聖經 66 卷裡選一個。',
  invalid_plan_chapter: '起始章數要在這本書有的章數之內（詩篇最多 150 章）。',
  invalid_plan_per_day: '每日章數請填 1 到 5 之間；一般設 2 章。',
  invalid_plan_audience: '參加對象請從「全站會友」或「點名參加」裡選一個。',
  invalid_plan_status: '計畫狀態不正確，請重新選擇。',
  invalid_plan_reminder: '提醒時間請用 24 小時制的 HH:MM（例如 07:30），或留空。',
  method_not_allowed: '這個動作的送出不正確，請重新整理頁面再試。',
  invalid_event_window: '開始與結束的日期、時間要填；結束不能早於開始，用台北 24 小時制。',
  content_not_found: '這筆內容已經不存在，請重新載入清單。',
  not_found: '找不到這個功能。',
  invalid_date: '日期格式不正確。',
  invalid_month: '月份格式不正確。',
  invalid_range: '起訖日期不正確。',
  invalid_clock: '時間格式不正確，請用 HH:MM。',
  invalid_latitude: '緯度要在 -90 到 90 之間。',
  invalid_longitude: '經度要在 -180 到 180 之間。',
  invalid_radius: '半徑要在 20 到 2000 公尺之間。',
  invalid_early_minutes: '提前分鐘數要在 0 到 120 之間。',
  invalid_church_name: '教會名稱過長。',
  invalid_window_order: '結束時間要比開始時間晚。',
  invalid_active: '狀態不正確。',
  invalid_category: '請從兒童、青年、大人之中選一個身份。',
  invalid_period: '請填月份（例如 2026-10）或年份（例如 2026）。',
  period_not_started: '這一段期間還沒開始，算不出打卡率。',
  period_has_no_service_day: '這一段期間裡還沒有主日敬拜可以計算。',
  rate_sunday_only: '打卡率只算主日敬拜；禱告會只記來的人數，請到「聚會出席」看。',
  invalid_body: '送出的資料不正確。',
  invalid_json: '送出的資料不正確。',
  invalid_content_type: '送出的資料格式不正確。',
  network: '網路連線失敗，請檢查手機網路。',
  server: '伺服器暫時無法處理，請稍後再試。',
};

export function messageFor(code) {
  return MESSAGES[code] ?? MESSAGES.server;
}

// The three buckets the church counts people in. Values match the server, the
// labels are what members and staff read.
export const CATEGORIES = [
  { value: 'child', label: '兒童' },
  { value: 'youth', label: '青年' },
  { value: 'adult', label: '大人' },
];

export function categoryLabel(value) {
  return CATEGORIES.find((item) => item.value === value)?.label ?? '未選';
}

// 2026-11-25 性別與受洗：資料庫存的是 ascii 代碼（male／female、true／false），
// 中文叫法只寫在頁面這一邊，會友端與後台名單共用同一套說法。
export const GENDERS = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
];

export function genderLabel(value) {
  return GENDERS.find((item) => item.value === value)?.label ?? '未選';
}

export function baptizedLabel(value) {
  if (value === null || value === undefined) return '未選';
  return value ? '已受洗' : '尚未受洗';
}

// The two gatherings the church keeps apart. Values and labels match SERVICES in
// functions/handler.mjs; a row's service_kind is decided by its own weekday.
export const SERVICES = [
  { value: 'sunday', label: '主日敬拜', short: '主日', weekday: 0 },
  { value: 'friday', label: '星期五禱告會', short: '禱告會', weekday: 5 },
];

export function serviceOf(value) {
  return SERVICES.find((item) => item.value === value) ?? null;
}

export function serviceLabel(value) {
  return serviceOf(value)?.label ?? '聚會';
}

export function serviceShort(value) {
  return serviceOf(value)?.short ?? '聚會';
}

// 66 卷的書名與章數。後台要選「從哪一卷、從第幾章開始」時用得到這一份清單，
// 免得非要先有會員編號才能翻聖經索引。經文本身仍然只能經由函式、通過會員查核才讀得到，
// 排程與驗證一律以伺服器上的聖經索引為準（清單只是讓人打選擇，不是第二套真相）。
export const BIBLE_BOOKS = [
  { id: 'GEN', name: '創世記', chapters: 50 },
  { id: 'EXO', name: '出埃及記', chapters: 40 },
  { id: 'LEV', name: '利未記', chapters: 27 },
  { id: 'NUM', name: '民數記', chapters: 36 },
  { id: 'DEU', name: '申命記', chapters: 34 },
  { id: 'JOS', name: '約書亞記', chapters: 24 },
  { id: 'JDG', name: '士師記', chapters: 21 },
  { id: 'RUT', name: '路得記', chapters: 4 },
  { id: '1SA', name: '撒母耳記上', chapters: 31 },
  { id: '2SA', name: '撒母耳記下', chapters: 24 },
  { id: '1KI', name: '列王紀上', chapters: 22 },
  { id: '2KI', name: '列王紀下', chapters: 25 },
  { id: '1CH', name: '歷代志上', chapters: 29 },
  { id: '2CH', name: '歷代志下', chapters: 36 },
  { id: 'EZR', name: '以斯拉記', chapters: 10 },
  { id: 'NEH', name: '尼希米記', chapters: 13 },
  { id: 'EST', name: '以斯帖記', chapters: 10 },
  { id: 'JOB', name: '約伯記', chapters: 42 },
  { id: 'PSA', name: '詩篇', chapters: 150 },
  { id: 'PRO', name: '箴言', chapters: 31 },
  { id: 'ECC', name: '傳道書', chapters: 12 },
  { id: 'SNG', name: '雅歌', chapters: 8 },
  { id: 'ISA', name: '以賽亞書', chapters: 66 },
  { id: 'JER', name: '耶利米書', chapters: 52 },
  { id: 'LAM', name: '耶利米哀歌', chapters: 5 },
  { id: 'EZK', name: '以西結書', chapters: 48 },
  { id: 'DAN', name: '但以理書', chapters: 12 },
  { id: 'HOS', name: '何西阿書', chapters: 14 },
  { id: 'JOL', name: '約珥書', chapters: 3 },
  { id: 'AMO', name: '阿摩司書', chapters: 9 },
  { id: 'OBA', name: '俄巴底亞書', chapters: 1 },
  { id: 'JON', name: '約拿書', chapters: 4 },
  { id: 'MIC', name: '彌迦書', chapters: 7 },
  { id: 'NAM', name: '那鴻書', chapters: 3 },
  { id: 'HAB', name: '哈巴谷書', chapters: 3 },
  { id: 'ZEP', name: '西番雅書', chapters: 3 },
  { id: 'HAG', name: '哈該書', chapters: 2 },
  { id: 'ZEC', name: '撒迦利亞書', chapters: 14 },
  { id: 'MAL', name: '瑪拉基書', chapters: 4 },
  { id: 'MAT', name: '馬太福音', chapters: 28 },
  { id: 'MRK', name: '馬可福音', chapters: 16 },
  { id: 'LUK', name: '路加福音', chapters: 24 },
  { id: 'JHN', name: '約翰福音', chapters: 21 },
  { id: 'ACT', name: '使徒行傳', chapters: 28 },
  { id: 'ROM', name: '羅馬書', chapters: 16 },
  { id: '1CO', name: '哥林多前書', chapters: 16 },
  { id: '2CO', name: '哥林多後書', chapters: 13 },
  { id: 'GAL', name: '加拉太書', chapters: 6 },
  { id: 'EPH', name: '以弗所書', chapters: 6 },
  { id: 'PHP', name: '腓立比書', chapters: 4 },
  { id: 'COL', name: '歌羅西書', chapters: 4 },
  { id: '1TH', name: '帖撒羅尼迦前書', chapters: 5 },
  { id: '2TH', name: '帖撒羅尼迦後書', chapters: 3 },
  { id: '1TI', name: '提摩太前書', chapters: 6 },
  { id: '2TI', name: '提摩太後書', chapters: 4 },
  { id: 'TIT', name: '提多書', chapters: 3 },
  { id: 'PHM', name: '腓利門書', chapters: 1 },
  { id: 'HEB', name: '希伯來書', chapters: 13 },
  { id: 'JAS', name: '雅各書', chapters: 5 },
  { id: '1PE', name: '彼得前書', chapters: 5 },
  { id: '2PE', name: '彼得後書', chapters: 3 },
  { id: '1JN', name: '約翰壹書', chapters: 5 },
  { id: '2JN', name: '約翰貳書', chapters: 1 },
  { id: '3JN', name: '約翰參書', chapters: 1 },
  { id: 'JUD', name: '猶大書', chapters: 1 },
  { id: 'REV', name: '啟示錄', chapters: 22 },
];

export function bookName(id) {
  return BIBLE_BOOKS.find((book) => book.id === id)?.name ?? id;
}

async function parse(response) {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    throw Object.assign(new Error('not_json'), { code: 'server' });
  }
  const payload = await response.json();
  if (!response.ok || payload.ok !== true) {
    const code = typeof payload?.error === 'string' ? payload.error : 'server';
    throw Object.assign(new Error(code), { code });
  }
  return payload;
}

// 最高管理員制度：後台每一趟除了密碼還要報名字，名字綁的是資料庫裡的會友帳號。
// 存在這裡而不是散在每個呼叫裡，是因為下載 CSV、上傳圖片那些地方都各寫各的 fetch，
// 少帶一處就會在畫面上變成一個看不懂錯誤。標頭只能放 ascii，所以要編碼。
let adminIdentity = '';

export function setAdminIdentity(name) {
  adminIdentity = typeof name === 'string' ? name : '';
}

function identityHeader() {
  return adminIdentity ? { 'x-admin-identity': encodeURIComponent(adminIdentity) } : {};
}

export function api(action, { params, body, adminPasscode } = {}) {
  const search = new URLSearchParams({ action, ...params });
  const headers = { ...identityHeader() };
  if (adminPasscode) headers['x-admin-passcode'] = adminPasscode;
  const init = body === undefined
    ? { method: 'GET', headers }
    : { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) };
  return fetch(`${ENDPOINT}?${search}`, { credentials: 'same-origin', ...init })
    .then(parse, () => { throw Object.assign(new Error('network'), { code: 'network' }); });
}

export async function uploadSlide(image, { title, description = '', linkUrl = '', sortOrder = 0, adminPasscode } = {}) {
  if (!(image instanceof Blob) || !['image/jpeg', 'image/png', 'image/webp'].includes(image.type) || !image.size) {
    throw Object.assign(new Error('invalid_image'), { code: 'invalid_image' });
  }
  if (image.size > 2 * 1024 * 1024) {
    throw Object.assign(new Error('image_too_large'), { code: 'image_too_large' });
  }
  const search = new URLSearchParams({ action: 'admin/slide-upload', title, sortOrder: String(sortOrder) });
  if (description) search.set('description', description);
  if (linkUrl) search.set('linkUrl', linkUrl);
  return fetch(`${ENDPOINT}?${search}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'x-admin-passcode': adminPasscode, ...identityHeader(), 'content-type': image.type },
    body: image,
  }).then(parse, () => { throw Object.assign(new Error('network'), { code: 'network' }); });
}

async function saveCsv(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

export async function downloadCsv(adminPasscode, from, to, kind) {
  const search = new URLSearchParams({ action: 'admin/export.csv', from, to });
  if (kind) search.set('kind', kind);
  const response = await fetch(`${ENDPOINT}?${search}`, {
    credentials: 'same-origin',
    headers: { 'x-admin-passcode': adminPasscode, ...identityHeader() },
  });
  if (!response.ok) await parse(response);
  await saveCsv(await response.blob(), `attendance-${kind ?? 'sunday'}-${from}_${to}.csv`);
}

export async function downloadRateCsv(adminPasscode, period, kind) {
  const search = new URLSearchParams({ action: 'admin/rate.csv', period });
  if (kind) search.set('kind', kind);
  const response = await fetch(`${ENDPOINT}?${search}`, {
    credentials: 'same-origin',
    headers: { 'x-admin-passcode': adminPasscode, ...identityHeader() },
  });
  if (!response.ok) await parse(response);
  await saveCsv(await response.blob(), `attendance-rate-${kind ?? 'sunday'}-${period}.csv`);
}

// 投票結果的 CSV 由伺服器算（admin/vote-export.csv），不是在瀏覽器裡湊的：這樣下載到的
// 那一張表和螢幕上的計票出自同一份邏輯，兩邊不會對不上。
// 檔名用主題，但主題是同工自己打的，可能帶「/」「:」或換行那些不能當檔名的字元，
// 所以一律換成底線、只留 40 字，免得下載那一步莫名其妙失敗。
function csvFileName(title) {
  const cleaned = String(title ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\s]+/g, '_')
    .slice(0, 40)
    .replace(/^_+|_+$/g, '');
  return cleaned || '投票結果';
}

export async function downloadVoteCsv(adminPasscode, vote) {
  const search = new URLSearchParams({ action: 'admin/vote-export.csv', id: vote.id });
  const response = await fetch(`${ENDPOINT}?${search}`, {
    credentials: 'same-origin',
    headers: { 'x-admin-passcode': adminPasscode, ...identityHeader() },
  });
  if (!response.ok) await parse(response);
  const day = String(vote.closesAt ?? '').slice(0, 10).replace(/-/g, '');
  await saveCsv(await response.blob(), `${csvFileName(vote.title)}${day ? `-${day}` : ''}.csv`);
}

export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error('location_unavailable'), { code: 'location_unavailable' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy ?? null,
      }),
      (error) => {
        const code = error.code === error.PERMISSION_DENIED ? 'location_denied' : 'location_unavailable';
        reject(Object.assign(new Error(code), { code }));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

const WEEKDAYS = '日一二三四五六';

export function formatClock(iso) {
  return new Date(iso).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
}

// Content rows carry a full timestamp, gathering and activity dates are plain
// 'YYYY-MM-DD'. Take either and print the same Chinese date.
export function formatDate(value) {
  const [y, m, d] = (value.includes('T') ? localDate(value) : value).split('-');
  return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
}

// Rows carry a UTC timestamp; the church's calendar day is the member's own.
export function localDate(iso) {
  const stamp = new Date(iso);
  return `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(stamp.getDate()).padStart(2, '0')}`;
}

export function weekdayOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function formatServiceDate(date) {
  return `${formatDate(date)}（週${weekdayOf(date)}）`;
}

export function minutesToClock(total) {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// 選項的提示詞通常是問句（「幾位」「幾個」），要寫成「共 3 位」這種總數時
// 得把開頭的「幾」拿掉；沒有提示詞就用「位」。
export function voteUnitNoun(unit) {
  const stripped = String(unit ?? '').replace(/^幾/, '').trim();
  return stripped || '位';
}

export function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

// Home-screen apps have no reload button and iOS does not offer the browser's
// own pull-to-refresh, so the gesture lives here: pull down while the page is
// at the top, let go, and the caller refetches whatever it shows.
export function pullToRefresh(refresh) {
  const cap = el('div', 'pull');
  const label = el('span', null, '下拉可重新載入');
  cap.append(label);
  document.body.append(cap);

  const TRIGGER = 54;
  let startY = null;
  let busy = false;

  const hide = () => {
    startY = null;
    cap.classList.remove('ready');
    cap.style.transform = 'translateY(0)';
  };

  document.addEventListener('touchstart', (event) => {
    if (busy || event.touches.length !== 1 || window.scrollY > 0) return;
    if (event.target.closest('.ball-wrap')) return;
    startY = event.touches[0].clientY;
    cap.style.transition = 'none';
  }, { passive: true });

  document.addEventListener('touchmove', (event) => {
    if (startY === null) return;
    const pulled = Math.max(0, Math.min((event.touches[0].clientY - startY) * 0.5, 68));
    cap.style.transform = `translateY(${pulled}px)`;
    cap.classList.toggle('ready', pulled >= TRIGGER);
    label.textContent = pulled >= TRIGGER ? '放開即可重新載入' : '下拉可重新載入';
  }, { passive: true });

  const finish = async (go) => {
    const atTop = startY !== null;
    hide();
    if (!go || !atTop || busy) return;
    busy = true;
    cap.style.transition = '';
    cap.classList.add('ready');
    cap.style.transform = 'translateY(54px)';
    label.textContent = '重新載入中…';
    try {
      await refresh();
      label.textContent = '已更新';
    } catch {
      label.textContent = '更新失敗，請再試一次';
      cap.classList.remove('ready');
    }
    setTimeout(() => {
      cap.style.transition = '';
      hide();
      busy = false;
    }, 700);
  };

  document.addEventListener('touchend', (event) => {
    if (startY === null) return;
    const pulled = (event.changedTouches[0]?.clientY ?? startY) - startY;
    finish(pulled * 0.5 >= TRIGGER);
  }, { passive: true });
  document.addEventListener('touchcancel', () => hide(), { passive: true });
}
