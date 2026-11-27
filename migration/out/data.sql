-- 基督教葡萄園福音教會主日打卡：搬家用的資料庫匯出
-- 來源站：01a1462b-263a-7bc3-988b-62e584cdc4e9
-- 匯出時間：2026-11-21
-- 密碼雜湊、推播金鑰、會友密碼、同工代碼這些機密刻意沒有放進來。
-- 到了新的主機：設定頁重新打一次密碼、推播那頁重新產生金鑰、會友密碼請大家重設。
SET standard_conforming_strings = on;

BEGIN;

-- members 47 筆
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('d6aa4e45-41f4-478e-acab-a1df1eee01b0', '邱郁晴', true, '2026-10-18T04:07:57.551+00:00', NULL, false, 'youth', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('adfc0599-8180-4803-a582-2a524da6cb29', '蔡心如', true, '2026-10-18T04:08:00.784+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('2fcbea00-a2ff-45b5-9490-391652327a1a', '范聘霞', true, '2026-10-18T04:08:05.749+00:00', NULL, false, 'adult', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('86eda7c7-0225-400f-9c30-018b67e3cebd', '于蓁', true, '2026-10-18T04:08:09.849+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('d6271b04-b73b-4302-8578-03683452924e', '程恩蓓', true, '2026-10-18T04:08:12.114+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '許文龍', true, '2026-10-18T04:08:13.05+00:00', NULL, false, 'adult', 'super');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('e721e043-2634-4114-867d-e4c930b77f27', '范憶萱', true, '2026-10-18T04:08:22.358+00:00', NULL, false, 'youth', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('6da8f649-5988-46b1-be98-2f7813cf132c', '鍾隆興', true, '2026-10-18T04:08:29.988+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('c96557d4-b0c3-4ab5-86c8-f5513215cca9', '憶翰', true, '2026-10-18T04:08:34.159+00:00', NULL, false, 'youth', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('581c1e2f-8c7c-49b1-81ec-d74470262d00', '甘鎭嘉', true, '2026-10-18T04:08:36.149+00:00', NULL, false, 'adult', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('d3785dc6-16ee-47af-bbe4-6704405659db', '卓牧師', true, '2026-10-18T04:08:39.592+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('171817cd-b93d-40de-8293-f00c58f39079', '王姿懿', true, '2026-10-18T04:08:39.995+00:00', NULL, false, 'adult', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('75f4782c-ebf0-4e0b-b5e6-10afce778e3a', '依倫', true, '2026-10-18T04:08:41.363+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('2b7b0577-1f2d-4291-80e9-0d4f17b33887', '仙琦', true, '2026-10-18T04:08:45.443+00:00', NULL, false, 'adult', 'manager');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('d008f4fa-28ab-4ca8-bde8-7a447dbc0d71', '李志謙', true, '2026-10-18T04:08:45.948+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('bc427b5d-4478-4652-b915-84a82b007220', '許佩萱', true, '2026-10-18T04:08:53.072+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('51678a15-c996-4501-9509-6e6344d11cf9', '許力行', true, '2026-10-18T04:09:10.714+00:00', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('96d7c079-02ab-402a-9537-15274fe2d300', '朱明達', true, '2026-10-18T04:09:12.434+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('5eefed4f-78b0-4dfe-93b5-268a12fd77ad', '婷婷', true, '2026-10-18T04:09:15.953+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('bfcbf4a8-8f20-4766-b1f4-32b61aaca2de', '溫育寬', true, '2026-10-18T04:13:28.101+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('822c2b5f-d19a-45dc-a676-b4ebeb746a50', '鍾晴', true, '2026-10-18T04:14:14.583+00:00', 'd6271b04-b73b-4302-8578-03683452924e', false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('c9d8173c-f50b-415f-a8ea-e3a49bd2944e', '允菲', true, '2026-10-18T04:15:41.381+00:00', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('3b8d7ec2-1cdd-483b-8357-4b63319db760', '劉美華', true, '2026-10-18T04:51:31.114+00:00', NULL, false, 'adult', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('9652a4ae-3464-484c-bf3e-8cba2da09acb', '林亞嫺', true, '2026-10-18T05:03:49.349+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('37ee219d-3a69-42ff-90de-b45b3881bb2e', '鍾欣芳', true, '2026-10-18T05:18:12.774+00:00', NULL, false, 'adult', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('59de7738-421d-4484-bc10-0958984a715b', '阿勒', true, '2026-10-18T05:25:26.124+00:00', NULL, false, 'youth', 'checker');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('d9555b63-0fce-4598-af00-b8cfe21cc97d', '劉芊妤', true, '2026-10-18T05:37:34.295+00:00', '9652a4ae-3464-484c-bf3e-8cba2da09acb', false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('1b020464-81c6-4015-a0e9-2ad27aa55c61', '劉恩妤', true, '2026-10-18T05:37:41.14+00:00', '9652a4ae-3464-484c-bf3e-8cba2da09acb', false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('ba652f74-d690-496b-bd69-ed65d5cfbeaa', '慕宣', true, '2026-10-18T05:39:09.395+00:00', NULL, false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('70dabdd5-1b57-44fd-8070-f710c782c0d1', '鍾忠', true, '2026-10-18T10:38:25.743+00:00', NULL, false, 'youth', 'super');
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('528f6693-86b9-4bb0-bb6e-6a86c9dec969', '彩晴', true, '2026-10-24T01:22:21.099+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('cc9bc80b-0701-4fa0-88df-c297d47d6712', '林慕馨', true, '2026-10-25T02:01:03.21+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('6d14010e-dc12-466c-8795-b6d26af066e2', '甘鎮嘉', true, '2026-10-25T02:01:40.112+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('ac304ffe-b0f4-4692-afca-8878ab08bc0a', '沈芊妘', true, '2026-10-25T02:15:49.617+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('82a292f3-c212-4167-b741-ef13555a7e95', '徐于傑', true, '2026-10-25T02:16:08.084+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('8bd34f66-4009-4629-b996-bb1de9909a05', '李慧芳', true, '2026-10-25T04:05:48.35+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('75c9cd44-d1ef-472a-b592-cc2abab07c96', '沈毓玹', true, '2026-10-25T04:05:50.89+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('100486d1-6adf-4279-ba5d-1338f4f84070', '徐子恩', true, '2026-10-25T04:12:50.693+00:00', NULL, false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('5ec38fe3-ec02-4b28-8b61-0f04d57a2470', '徐以勒', true, '2026-10-25T04:32:15.105+00:00', '3b8d7ec2-1cdd-483b-8357-4b63319db760', false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('4ba9a5bc-3b28-44a4-a7fa-d9ffd1b27a3e', '游進源', true, '2026-10-30T12:17:32.476+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('85205857-edf2-406c-82f0-ee08d605b272', '方婷雅', true, '2026-10-30T12:22:48.862+00:00', NULL, false, 'adult', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('8ae2ec46-7e69-452c-a9d0-7cc868bb5868', '林正文', true, '2026-11-01T04:19:51.896+00:00', '171817cd-b93d-40de-8293-f00c58f39079', false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('6ed41cd4-38aa-4b9c-a539-5533d14ce5ae', '黃秀娟', true, '2026-11-08T02:00:15.193+00:00', 'd3785dc6-16ee-47af-bbe4-6704405659db', false, 'child', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('b49f8ebe-0d7f-4fb4-9490-84f487f9859a', '測試', true, '2026-11-13T12:13:01.356+00:00', NULL, true, NULL, NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('77648113-7515-4685-9210-e3d39bbabd46', '詩', true, '2026-11-13T12:29:00.325+00:00', NULL, true, NULL, NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('7bdd4c72-491e-4413-87a5-d09738c06ba5', '范憶翰', true, '2026-11-14T11:10:26.478+00:00', NULL, false, 'youth', NULL);
INSERT INTO members (id, name, active, created_at, guardian_id, pending, category, role) VALUES ('bda13033-7b74-4308-9392-23b250f96a45', '呂學翰', true, '2026-11-15T05:22:02.528+00:00', NULL, false, NULL, NULL);

-- checkins 50 筆
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('c3dd9f15-0bf4-4b39-807c-7a6f554307e4', 'adfc0599-8180-4803-a582-2a524da6cb29', '2026-10-18', '2026-10-18T04:10:03.177+00:00', 4, '蔡心如');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('e9c706a5-602a-4f4e-8265-ce2b48e3b7b7', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', '2026-10-18', '2026-10-18T04:10:09.153+00:00', 4, '邱郁晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('54199470-e05e-4720-83d4-86864381ba68', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-10-18', '2026-10-18T04:10:22.427+00:00', 27, '范聘霞');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('9a6275c6-5269-433b-855d-80a513ea354b', '5eefed4f-78b0-4dfe-93b5-268a12fd77ad', '2026-10-18', '2026-10-18T04:10:24.239+00:00', 7, '婷婷');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('e7a43fff-2d86-40c0-8c59-01b5f5b866fd', 'bc427b5d-4478-4652-b915-84a82b007220', '2026-10-18', '2026-10-18T04:10:24.353+00:00', 26, '許佩萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3edf145b-0c29-43b0-89a8-441c4f7b691c', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', '2026-10-18', '2026-10-18T04:10:24.782+00:00', 23, '李志謙');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('2f271e03-5434-428e-87e4-6114b08307d1', '581c1e2f-8c7c-49b1-81ec-d74470262d00', '2026-10-18', '2026-10-18T04:10:26.481+00:00', 26, '甘鎭嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('599b12eb-ceaf-497a-879f-ea7d29b0baab', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-10-18', '2026-10-18T04:10:27.356+00:00', 29, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('18bf6700-8435-4f9d-8546-fbc9197fd26b', '51678a15-c996-4501-9509-6e6344d11cf9', '2026-10-18', '2026-10-18T04:10:27.36+00:00', 29, '許力行');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('6d9c9bc7-739f-4fdc-8651-a9cd0ce541d8', '171817cd-b93d-40de-8293-f00c58f39079', '2026-10-18', '2026-10-18T04:10:29.407+00:00', 26, '王姿懿');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('6d5d5cc4-6ded-40c8-81ca-2fdbd457d147', '86eda7c7-0225-400f-9c30-018b67e3cebd', '2026-10-18', '2026-10-18T04:10:36.827+00:00', 9, '于蓁');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('44fced06-1fd8-4234-8a6a-b325e6e79881', '96d7c079-02ab-402a-9537-15274fe2d300', '2026-10-18', '2026-10-18T04:10:46.109+00:00', 24, '朱明達');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('09fb6608-77ad-48a3-8724-88c71fd51f4b', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', '2026-10-18', '2026-10-18T04:11:48.331+00:00', 27, '依倫');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('84b356c9-e146-41db-88cd-689f2cf68f65', 'd6271b04-b73b-4302-8578-03683452924e', '2026-10-18', '2026-10-18T04:11:58.269+00:00', 12, '程恩蓓');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('4ab83e8e-4c35-443b-822e-fb10d1b7faab', 'e721e043-2634-4114-867d-e4c930b77f27', '2026-10-18', '2026-10-18T04:11:58.723+00:00', 10, '范憶萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ab6cd4d6-076c-496d-8a6e-0a30dc8cbe5c', '6da8f649-5988-46b1-be98-2f7813cf132c', '2026-10-18', '2026-10-18T04:11:59.214+00:00', 8, '鍾隆興');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('d1e4a246-a061-440a-844f-c45e27e3d6e6', 'c96557d4-b0c3-4ab5-86c8-f5513215cca9', '2026-10-18', '2026-10-18T04:11:59.712+00:00', 8, '憶翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8caf91f6-cc72-4d33-8258-34b27a1a3ce2', 'd3785dc6-16ee-47af-bbe4-6704405659db', '2026-10-18', '2026-10-18T04:12:00.168+00:00', 8, '卓牧師');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('e0f1ec90-13e8-4c6e-83a4-e26a4fc4ed19', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-10-18', '2026-10-18T04:12:00.913+00:00', 8, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('632132be-f79f-4d6c-83a7-d034cdaf7952', '822c2b5f-d19a-45dc-a676-b4ebeb746a50', '2026-10-18', '2026-10-18T04:14:52.593+00:00', 2, '鍾晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('125553fe-70c7-45a3-8f79-7a05c9795f4f', 'bfcbf4a8-8f20-4766-b1f4-32b61aaca2de', '2026-10-18', '2026-10-18T04:19:48.553+00:00', 6, '溫育寬');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a97d1c76-6885-47c3-8508-41579ac7a89a', 'c9d8173c-f50b-415f-a8ea-e3a49bd2944e', '2026-10-18', '2026-10-18T04:19:50.222+00:00', 6, '允菲');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('11283e48-37e7-466f-835a-c9479f2e2307', '3b8d7ec2-1cdd-483b-8357-4b63319db760', '2026-10-18', '2026-10-18T04:52:27.487+00:00', 10, '劉美華');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('d3113ca2-77ec-4260-8a69-63fe519d2e4b', '37ee219d-3a69-42ff-90de-b45b3881bb2e', '2026-10-18', '2026-10-18T05:18:27.612+00:00', 26, '鍾欣芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('eeaeed01-870f-43b2-8215-c4d1a0928ef6', '59de7738-421d-4484-bc10-0958984a715b', '2026-10-18', '2026-10-18T05:25:49.179+00:00', 24, '阿勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('5033f87f-f3cd-4cb1-8398-6427f12cd5f5', '9652a4ae-3464-484c-bf3e-8cba2da09acb', '2026-10-18', '2026-10-18T05:35:42.008+00:00', 25, '林亞嫺');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('20b6da1b-8db1-4345-8bd4-9086b8348e83', 'd9555b63-0fce-4598-af00-b8cfe21cc97d', '2026-10-18', '2026-10-18T05:38:01.536+00:00', 5, '劉芊妤');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3925deed-6990-4af0-877d-4c117cfdc478', '1b020464-81c6-4015-a0e9-2ad27aa55c61', '2026-10-18', '2026-10-18T05:38:01.542+00:00', 5, '劉恩妤');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('cc1f745f-ef64-44cb-8117-2cf0c4f09d46', 'ba652f74-d690-496b-bd69-ed65d5cfbeaa', '2026-10-18', '2026-10-18T05:39:21.481+00:00', 9, '慕宣');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('04f11afa-106b-409d-8529-2f02ea6a81dc', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-10-18', '2026-10-18T10:38:28.881+00:00', 1, '鍾忠');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('80fabe0f-ab68-4f91-89a2-ff53ee12c424', 'e721e043-2634-4114-867d-e4c930b77f27', '2026-10-25', '2026-10-25T01:50:39.817+00:00', 13, '范憶萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('74dade88-ed23-44f1-8656-d8d48f21510b', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', '2026-10-25', '2026-10-25T01:54:28.521+00:00', 21, '李志謙');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('256069e8-dc80-4f37-85be-9e0db3c1a784', '5eefed4f-78b0-4dfe-93b5-268a12fd77ad', '2026-10-25', '2026-10-25T01:58:07.965+00:00', 9, '婷婷');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('2dceabc6-eab6-43ec-886c-c68278b099bc', 'ba652f74-d690-496b-bd69-ed65d5cfbeaa', '2026-10-25', '2026-10-25T01:59:40.302+00:00', 20, '慕宣');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('650ad774-7fbb-4088-851e-8a58f0e24931', 'bc427b5d-4478-4652-b915-84a82b007220', '2026-10-25', '2026-10-25T02:00:06.792+00:00', 17, '許佩萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('cd28d2c5-101f-40d4-8d29-e7972b49c836', '171817cd-b93d-40de-8293-f00c58f39079', '2026-10-25', '2026-10-25T02:00:07.778+00:00', 20, '王姿懿');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('24177753-d678-48f1-8849-fecdccf77b35', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-10-25', '2026-10-25T02:00:59.753+00:00', 23, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a051f544-9845-424f-82f6-6f9c75531e69', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-10-25', '2026-10-25T02:01:19.545+00:00', 25, '范聘霞');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('da960568-18eb-4103-865f-b109216e99a3', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', '2026-10-25', '2026-10-25T02:02:13.451+00:00', 14, '邱郁晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('aa035e23-9a6c-44ed-8928-8494fc0abd09', '59de7738-421d-4484-bc10-0958984a715b', '2026-10-25', '2026-10-25T02:16:21.588+00:00', 20, '阿勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('66788924-92b5-49ed-8be0-33116fb87a90', 'ac304ffe-b0f4-4692-afca-8878ab08bc0a', '2026-10-25', '2026-10-25T04:08:42.01+00:00', 21, '沈芊妘');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('1563c250-88b6-4a4d-8746-8bbfa72456d2', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-10-25', '2026-10-25T04:08:43.75+00:00', 72, '鍾忠');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('c53eb798-3b52-4681-850d-fbd591b14269', '8bd34f66-4009-4629-b996-bb1de9909a05', '2026-10-25', '2026-10-25T04:09:56.582+00:00', 10, '李慧芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('fca150ef-b3b9-4f80-86ad-d609ae2de3aa', '5ec38fe3-ec02-4b28-8b61-0f04d57a2470', '2026-10-25', '2026-10-25T04:32:20.342+00:00', 9, '徐以勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a87a6d9c-c6d8-4d9d-883d-2dc3890bc64b', 'bfcbf4a8-8f20-4766-b1f4-32b61aaca2de', '2026-10-25', '2026-10-25T04:50:23.6+00:00', -1, '溫育寬');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('797cf2f4-335c-4b21-8fbf-d5990808ff35', 'adfc0599-8180-4803-a582-2a524da6cb29', '2026-10-25', '2026-10-25T04:50:29.432+00:00', -1, '蔡心如');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('127eb34a-1064-4893-8bfb-b7ceb57ee332', 'c96557d4-b0c3-4ab5-86c8-f5513215cca9', '2026-10-25', '2026-10-25T04:50:39.221+00:00', -1, '憶翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('94e581ef-bc83-45f4-86dd-ea25645ae3e9', '581c1e2f-8c7c-49b1-81ec-d74470262d00', '2026-10-25', '2026-10-25T04:50:43.651+00:00', -1, '甘鎭嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('d71c14b8-18f3-4f93-85d9-c5a11b07370c', '51678a15-c996-4501-9509-6e6344d11cf9', '2026-10-25', '2026-10-25T04:50:52.053+00:00', -1, '許力行');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('c0b05322-7bb4-493a-82d2-3e94cdbb3889', '75c9cd44-d1ef-472a-b592-cc2abab07c96', '2026-10-25', '2026-10-25T04:51:10.119+00:00', -1, '沈毓玹');
-- checkins 50 筆
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('cdf871ac-571d-4c5e-8872-9fc72a2dfb39', '82a292f3-c212-4167-b741-ef13555a7e95', '2026-10-25', '2026-10-25T04:51:23.704+00:00', -1, '徐于傑');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('365e51fd-0cc8-4358-8c28-db7ba8fd8dde', '6d14010e-dc12-466c-8795-b6d26af066e2', '2026-10-25', '2026-10-25T04:51:36.726+00:00', -1, '甘鎮嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8e643e0d-9bd5-4726-8e9a-b9673a650685', '3b8d7ec2-1cdd-483b-8357-4b63319db760', '2026-10-25', '2026-10-25T04:51:43.07+00:00', -1, '劉美華');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ae7cd901-faa9-4dde-8194-3d9e6d193e41', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-10-25', '2026-10-25T04:51:48.981+00:00', -1, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ab5a0825-6407-425e-801e-b786812e855e', 'cc9bc80b-0701-4fa0-88df-c297d47d6712', '2026-10-25', '2026-10-25T05:24:37.405+00:00', -1, '林慕馨');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ac9b6bf1-2246-49ab-877a-7a6d12d30848', 'd3785dc6-16ee-47af-bbe4-6704405659db', '2026-10-25', '2026-10-25T13:36:02.688+00:00', -1, '卓牧師');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('43fd38a6-98ee-46db-87dc-6196320b23b3', '528f6693-86b9-4bb0-bb6e-6a86c9dec969', '2026-10-25', '2026-10-25T13:36:14.953+00:00', -1, '彩晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('2ceffe82-db1c-4f0f-8a67-5676c2d0f78c', '100486d1-6adf-4279-ba5d-1338f4f84070', '2026-10-25', '2026-10-25T13:36:25.249+00:00', -1, '徐子恩');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('4a575cb7-a54a-415e-816d-eb9671abcf1f', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', '2026-10-30', '2026-10-30T12:14:41.901+00:00', 21, '李志謙');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('5833a1b4-3359-4c43-880b-f6d26d4b1dcc', 'e721e043-2634-4114-867d-e4c930b77f27', '2026-10-30', '2026-10-30T12:14:53.91+00:00', 8, '范憶萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('27d416c1-a6f8-4251-8025-1724fd9352d9', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-10-30', '2026-10-30T12:14:54.963+00:00', 8, '鍾忠');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b69049a1-b9ec-41f5-8735-682330afad4e', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-10-30', '2026-10-30T12:15:08.986+00:00', 22, '范聘霞');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f0c795e5-a701-4b9e-8ad2-1c525db8d096', '96d7c079-02ab-402a-9537-15274fe2d300', '2026-10-30', '2026-10-30T12:16:48.494+00:00', 23, '朱明達');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('2ebb4c64-cbfc-4f9a-8c4c-147e9583f927', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-10-30', '2026-10-30T12:16:49.496+00:00', 22, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('60526301-4762-4476-82cd-2dd0ecbb33c1', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-10-30', '2026-10-30T12:18:44.805+00:00', -1, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8cb392a9-8ea9-48fe-8be6-665bc8293497', '4ba9a5bc-3b28-44a4-a7fa-d9ffd1b27a3e', '2026-10-30', '2026-10-30T12:20:33.649+00:00', 18, '游進源');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8dd82a39-47fc-427e-89bc-198e5e080be5', '85205857-edf2-406c-82f0-ee08d605b272', '2026-10-30', '2026-10-30T12:23:06.527+00:00', 23, '方婷雅');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('c3a489ce-243a-44f0-879c-2e09c44da56f', '59de7738-421d-4484-bc10-0958984a715b', '2026-10-30', '2026-10-30T12:25:25.208+00:00', -1, '阿勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('9925249d-0372-4863-8c7d-4c33c225bd26', '96d7c079-02ab-402a-9537-15274fe2d300', '2026-11-01', '2026-11-01T01:31:31.548+00:00', 22, '朱明達');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ab4851df-cb0e-4318-8ee8-3a6c5a126c35', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-11-01', '2026-11-01T01:34:13.606+00:00', 7, '鍾忠');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('26f78c61-e059-464b-8290-234ee25061d7', 'e721e043-2634-4114-867d-e4c930b77f27', '2026-11-01', '2026-11-01T01:35:59.04+00:00', 14, '范憶萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3cb2c54d-9f90-4f65-8c3b-befd0e40b547', 'ba652f74-d690-496b-bd69-ed65d5cfbeaa', '2026-11-01', '2026-11-01T01:38:49.978+00:00', 25, '慕宣');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a8e0553e-57a5-4567-8a72-3bd5d2066ad2', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', '2026-11-01', '2026-11-01T01:57:38.682+00:00', 22, '李志謙');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('996c46a9-6202-4b57-877d-40eab6ae3e56', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-11-01', '2026-11-01T01:57:55.78+00:00', 18, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('df33a051-2840-421e-84ab-72c32495c937', 'bc427b5d-4478-4652-b915-84a82b007220', '2026-11-01', '2026-11-01T01:58:02.295+00:00', 23, '許佩萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('9074d88d-1df4-43f8-861c-8fbfa726faf0', '5eefed4f-78b0-4dfe-93b5-268a12fd77ad', '2026-11-01', '2026-11-01T01:58:17.869+00:00', 9, '婷婷');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b1111a2e-5155-48b7-85db-7b1e3590e929', 'cc9bc80b-0701-4fa0-88df-c297d47d6712', '2026-11-01', '2026-11-01T01:58:23.621+00:00', 22, '林慕馨');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('2652a1d0-467d-4cdd-8736-1926c4e57a3d', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-11-01', '2026-11-01T01:58:34.09+00:00', 26, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('57af1b4e-0973-4bf3-8164-5c29f6becb7d', '51678a15-c996-4501-9509-6e6344d11cf9', '2026-11-01', '2026-11-01T01:58:46.59+00:00', 25, '許力行');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('96af2d6f-a001-4859-86ac-bd04d3303811', '37ee219d-3a69-42ff-90de-b45b3881bb2e', '2026-11-01', '2026-11-01T02:11:16.27+00:00', 23, '鍾欣芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f55c354e-a868-4884-8eb5-48ea6c84833b', '8bd34f66-4009-4629-b996-bb1de9909a05', '2026-11-01', '2026-11-01T02:41:45.741+00:00', 11, '李慧芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('54ed7af5-a04a-4b03-8a5e-d640f7082839', 'ac304ffe-b0f4-4692-afca-8878ab08bc0a', '2026-11-01', '2026-11-01T02:42:04.016+00:00', 23, '沈芊妘');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('22d0f1c9-18da-453f-8a4b-e13a566fa0a7', '86eda7c7-0225-400f-9c30-018b67e3cebd', '2026-11-01', '2026-11-01T02:45:59.872+00:00', 14, '于蓁');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('672bddc5-cd44-47c1-895e-8a255c2733ef', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', '2026-11-01', '2026-11-01T03:04:30.461+00:00', 21, '依倫');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('dcb7d175-8257-4391-8cf8-eedcd3be2573', 'c9d8173c-f50b-415f-a8ea-e3a49bd2944e', '2026-11-01', '2026-11-01T03:04:38.4+00:00', 20, '允菲');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('d2a6d0a9-6b10-4283-83cb-919b28685d70', '171817cd-b93d-40de-8293-f00c58f39079', '2026-11-01', '2026-11-01T04:13:02.868+00:00', 20, '王姿懿');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3972d78a-8709-465c-8671-3232310bdffb', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-11-01', '2026-11-01T04:13:25.201+00:00', 24, '范聘霞');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7884e27c-5d7e-4d3f-8c55-19c5304d0440', 'adfc0599-8180-4803-a582-2a524da6cb29', '2026-11-01', '2026-11-01T04:13:41.24+00:00', 17, '蔡心如');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3217e043-c1a8-49b4-8bc0-8da6ffcb462e', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', '2026-11-01', '2026-11-01T04:14:16.32+00:00', 10, '邱郁晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b153841c-cca1-41a6-8d1d-9a5d586cf95c', '8ae2ec46-7e69-452c-a9d0-7cc868bb5868', '2026-11-01', '2026-11-01T04:20:14.465+00:00', 16, '林正文');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a7234dc6-94f3-4099-8f2e-9a2cce06d213', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', '2026-10-30', '2026-11-01T04:24:58.36+00:00', -1, '邱郁晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('97a9a851-7ec4-4848-89c8-d308c26f8309', 'adfc0599-8180-4803-a582-2a524da6cb29', '2026-10-30', '2026-11-01T04:25:01.389+00:00', -1, '蔡心如');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('fe0945fc-71cb-4c9b-8a04-26e07826f016', '86eda7c7-0225-400f-9c30-018b67e3cebd', '2026-10-30', '2026-11-01T04:25:04.517+00:00', -1, '于蓁');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a2bafd93-7e93-4c48-827b-a33c9ff09e97', 'c96557d4-b0c3-4ab5-86c8-f5513215cca9', '2026-10-30', '2026-11-01T04:25:06.946+00:00', -1, '憶翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('fa5ca017-6110-4549-8b3b-836d01a35dc1', 'd3785dc6-16ee-47af-bbe4-6704405659db', '2026-10-30', '2026-11-01T04:25:10.374+00:00', -1, '卓牧師');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('27c0c909-63e3-42f8-86ee-120859a4f43b', '171817cd-b93d-40de-8293-f00c58f39079', '2026-10-30', '2026-11-01T04:25:17.547+00:00', -1, '王姿懿');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('1e0042e4-af99-4416-8a3d-d7d961aa429c', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', '2026-10-30', '2026-11-01T04:25:34.25+00:00', -1, '依倫');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('6443b7d0-4aad-489f-8d2f-ea71f52b2f0e', '5eefed4f-78b0-4dfe-93b5-268a12fd77ad', '2026-10-30', '2026-11-01T04:25:40.776+00:00', -1, '婷婷');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('d34d9487-e745-48b2-8220-9e7f8bd7bc0a', 'bfcbf4a8-8f20-4766-b1f4-32b61aaca2de', '2026-10-30', '2026-11-01T04:25:44.123+00:00', -1, '溫育寬');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('16653f10-c49e-410f-8d05-4c5ad2370f51', 'bc427b5d-4478-4652-b915-84a82b007220', '2026-10-30', '2026-11-01T04:25:48.164+00:00', -1, '許佩萱');
-- checkins 50 筆
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7842b219-a880-4506-8ed5-4364b05458e3', '51678a15-c996-4501-9509-6e6344d11cf9', '2026-10-30', '2026-11-01T04:25:53.131+00:00', -1, '許力行');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('dd56809a-ec44-47d5-8320-44c7c8ec4649', '37ee219d-3a69-42ff-90de-b45b3881bb2e', '2026-10-30', '2026-11-01T04:26:10.84+00:00', -1, '鍾欣芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('5c8c79cf-c8c0-4fde-8ac0-e4a3e059f099', 'ba652f74-d690-496b-bd69-ed65d5cfbeaa', '2026-10-30', '2026-11-01T04:26:20.062+00:00', -1, '慕宣');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3f0fd9c9-b1dd-4a8f-815d-d096149d878c', 'cc9bc80b-0701-4fa0-88df-c297d47d6712', '2026-10-30', '2026-11-01T04:26:26.888+00:00', -1, '林慕馨');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3e26ab7e-f308-4815-83fc-cdfff0c9ee28', 'c96557d4-b0c3-4ab5-86c8-f5513215cca9', '2026-11-01', '2026-11-01T04:27:16.188+00:00', -1, '憶翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('d8388444-af2d-4ca2-8fa3-59c397510f2a', 'd3785dc6-16ee-47af-bbe4-6704405659db', '2026-11-01', '2026-11-01T04:27:20.404+00:00', -1, '卓牧師');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('69dddb0a-39b6-45c3-84aa-1fffdbc1dc8e', 'bfcbf4a8-8f20-4766-b1f4-32b61aaca2de', '2026-11-01', '2026-11-01T04:27:23.551+00:00', -1, '溫育寬');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('98f0fedf-acd9-49a4-8be6-7f86defbb46b', 'd9555b63-0fce-4598-af00-b8cfe21cc97d', '2026-11-01', '2026-11-01T04:39:03.92+00:00', -1, '劉芊妤');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b368da38-c538-414d-8f7b-099bf0406644', '1b020464-81c6-4015-a0e9-2ad27aa55c61', '2026-11-01', '2026-11-01T04:39:07.626+00:00', -1, '劉恩妤');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('4a4f9fde-4414-4e21-81b8-9382fe22a6eb', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-11-06', '2026-11-06T11:44:08.695+00:00', 31, '鍾忠');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('d64e75d1-563d-4adf-8765-d3bb99d1d0da', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', '2026-11-06', '2026-11-06T12:09:56.645+00:00', 23, '李志謙');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('94c13881-92de-4402-838c-1bf85584e01c', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-11-06', '2026-11-07T13:51:58.389+00:00', -1, '范聘霞');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('62873060-c4c2-49a1-8e0d-c2317612a265', '96d7c079-02ab-402a-9537-15274fe2d300', '2026-11-06', '2026-11-07T13:52:14.84+00:00', -1, '朱明達');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f070cc52-7c94-4237-8b15-d3281a49ed66', '6d14010e-dc12-466c-8795-b6d26af066e2', '2026-11-06', '2026-11-07T13:52:23.032+00:00', -1, '甘鎮嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('cea67d88-58fe-4a45-88fe-0e898204b1b8', '528f6693-86b9-4bb0-bb6e-6a86c9dec969', '2026-11-06', '2026-11-07T13:52:28.408+00:00', -1, '彩晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('0a1ae0c1-e7a1-426a-8251-2b8e5b963728', '4ba9a5bc-3b28-44a4-a7fa-d9ffd1b27a3e', '2026-11-06', '2026-11-07T13:52:37.528+00:00', -1, '游進源');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('0c0f190a-528c-420a-892f-74dcc47191db', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-11-06', '2026-11-07T14:01:13.555+00:00', -1, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('9f4a6656-d896-4765-8e18-5cd295d2813e', 'e721e043-2634-4114-867d-e4c930b77f27', '2026-11-08', '2026-11-08T01:31:49.288+00:00', 14, '范憶萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('49214b27-3f96-4ea3-8f11-88cae1a1140d', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-11-08', '2026-11-08T01:32:54.403+00:00', 3, '鍾忠');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('85ef5813-fa9f-4581-82cb-ee1802e99bd3', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-11-08', '2026-11-08T01:37:18.754+00:00', -1, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('1056b685-c1a3-4a6d-8b50-6601e69e1364', '51678a15-c996-4501-9509-6e6344d11cf9', '2026-11-08', '2026-11-08T01:37:26.904+00:00', -1, '許力行');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('c7b7a9ef-7cb6-4efc-8156-c4f3f4803c36', 'd3785dc6-16ee-47af-bbe4-6704405659db', '2026-11-08', '2026-11-08T01:48:16.422+00:00', -1, '卓牧師');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('9a5e6720-c89d-4a30-8504-1e529d0dc200', 'ba652f74-d690-496b-bd69-ed65d5cfbeaa', '2026-11-08', '2026-11-08T01:54:38.323+00:00', 19, '慕宣');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('70112e40-2751-42a5-8292-ee009dce8052', '4ba9a5bc-3b28-44a4-a7fa-d9ffd1b27a3e', '2026-11-08', '2026-11-08T01:56:43.344+00:00', 21, '游進源');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('266b782d-ffc5-4209-8dfe-42b2daf1baac', '6d14010e-dc12-466c-8795-b6d26af066e2', '2026-11-08', '2026-11-08T01:59:29.006+00:00', 20, '甘鎮嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('76d2ad3e-b8a4-4dde-85c4-e6d5afa9b4b2', '6ed41cd4-38aa-4b9c-a539-5533d14ce5ae', '2026-11-08', '2026-11-08T02:00:31.934+00:00', 19, '黃秀娟');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('aefcd646-57b2-4805-8792-8399770b0653', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-11-08', '2026-11-08T02:08:30.067+00:00', 21, '范聘霞');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b1921cf3-a373-4159-89c9-7d54aee79245', '37ee219d-3a69-42ff-90de-b45b3881bb2e', '2026-11-08', '2026-11-08T02:27:34.661+00:00', 20, '鍾欣芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('c069d7cf-7ab4-4720-8768-1c3d39285a2b', '8bd34f66-4009-4629-b996-bb1de9909a05', '2026-11-08', '2026-11-08T02:28:08.807+00:00', 1, '李慧芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('67182aab-b9b6-4c83-8d95-e11fec19d34e', 'bfcbf4a8-8f20-4766-b1f4-32b61aaca2de', '2026-11-08', '2026-11-08T02:28:08.917+00:00', 19, '溫育寬');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('e0051012-22be-4c43-8af6-9b81d747a2a0', 'ac304ffe-b0f4-4692-afca-8878ab08bc0a', '2026-11-08', '2026-11-08T02:28:25.978+00:00', 24, '沈芊妘');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8ba81154-3406-4dae-852a-7f1d03bca5a2', '75c9cd44-d1ef-472a-b592-cc2abab07c96', '2026-11-08', '2026-11-08T02:29:02.964+00:00', 21, '沈毓玹');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('0876d8c7-652c-4705-8d01-6aee97d8eb91', '171817cd-b93d-40de-8293-f00c58f39079', '2026-11-08', '2026-11-08T03:04:49.388+00:00', 20, '王姿懿');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f9db3b1a-8f49-412a-8a15-a1dc1a01de93', 'adfc0599-8180-4803-a582-2a524da6cb29', '2026-11-08', '2026-11-08T03:05:22.927+00:00', 5, '蔡心如');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7d7ddb86-4a96-4b19-8499-6d66727cf8a0', '86eda7c7-0225-400f-9c30-018b67e3cebd', '2026-11-08', '2026-11-08T03:10:10.475+00:00', 7, '于蓁');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('796a6c5f-473f-4685-8bd2-751587668ca5', '8ae2ec46-7e69-452c-a9d0-7cc868bb5868', '2026-11-08', '2026-11-08T03:10:59.782+00:00', 21, '林正文');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('908746f0-ff00-4b62-8069-33cd16582b8a', 'cc9bc80b-0701-4fa0-88df-c297d47d6712', '2026-11-08', '2026-11-08T03:13:02.15+00:00', 21, '林慕馨');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8985b912-3f8d-4459-844c-d769848af83e', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', '2026-11-08', '2026-11-08T03:33:13.474+00:00', 10, '邱郁晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('65155bbf-beae-49ae-8f48-2ac0946ac840', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', '2026-11-08', '2026-11-08T04:34:26.948+00:00', 23, '依倫');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7d0378eb-9f14-41d1-8937-c4c84215347f', 'c9d8173c-f50b-415f-a8ea-e3a49bd2944e', '2026-11-08', '2026-11-08T04:34:33.728+00:00', 14, '允菲');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('bb53c691-b613-42ad-875a-2cba37dfe00e', '3b8d7ec2-1cdd-483b-8357-4b63319db760', '2026-11-08', '2026-11-08T05:18:40.777+00:00', -1, '劉美華');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f4bf824c-0e89-4a8b-867f-1b12f891edd1', 'c96557d4-b0c3-4ab5-86c8-f5513215cca9', '2026-11-08', '2026-11-08T10:30:29.046+00:00', -1, '憶翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('4c8bc96a-5e25-4e04-8070-ba85bf08d207', '581c1e2f-8c7c-49b1-81ec-d74470262d00', '2026-11-08', '2026-11-08T10:30:34.488+00:00', -1, '甘鎭嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f36fa73d-e85a-4571-89f2-7fb18e40a091', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-11-08', '2026-11-08T10:30:39.778+00:00', -1, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('741db8b2-2028-4bc8-8046-205421ffe1c6', 'bc427b5d-4478-4652-b915-84a82b007220', '2026-11-08', '2026-11-08T10:31:04.038+00:00', -1, '許佩萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('fd2fb2ce-b7bd-435b-83b6-3df3e683849d', '9652a4ae-3464-484c-bf3e-8cba2da09acb', '2026-11-08', '2026-11-08T10:31:12.25+00:00', -1, '林亞嫺');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('9dc0513a-5ada-46c9-83c2-fc4273f0c193', '528f6693-86b9-4bb0-bb6e-6a86c9dec969', '2026-11-08', '2026-11-08T10:31:24.05+00:00', -1, '彩晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b911aa8e-0dbc-4333-8893-548d22fb8346', '100486d1-6adf-4279-ba5d-1338f4f84070', '2026-11-08', '2026-11-08T10:31:27.389+00:00', -1, '徐子恩');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8b3961df-69ef-4e3e-800e-dc375132d3a8', '5ec38fe3-ec02-4b28-8b61-0f04d57a2470', '2026-11-08', '2026-11-08T10:31:30.155+00:00', -1, '徐以勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ff384e15-e07c-42c6-8adb-a7dd70787914', 'd9555b63-0fce-4598-af00-b8cfe21cc97d', '2026-11-08', '2026-11-08T10:31:53.291+00:00', -1, '劉芊妤');
-- checkins 50 筆
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('0d7c1038-a1db-4eb0-8fd9-a68155270834', '1b020464-81c6-4015-a0e9-2ad27aa55c61', '2026-11-08', '2026-11-08T10:31:55.53+00:00', -1, '劉恩妤');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('cc99d760-9319-4a95-86a9-bfed4740fd19', '59de7738-421d-4484-bc10-0958984a715b', '2026-11-08', '2026-11-08T10:33:31.225+00:00', -1, '阿勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('0246a2b8-3740-41d2-8de3-cf7f67ee23c5', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', '2026-11-13', '2026-11-14T11:01:32.608+00:00', -1, '邱郁晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('90c5e879-4f92-48a1-8e72-3c7cd16d00d5', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-11-13', '2026-11-14T11:01:38.608+00:00', -1, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7f9d2540-530f-458c-8fcc-0682d73899ce', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-11-13', '2026-11-14T11:01:46.665+00:00', -1, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('33df007c-f8f0-4d7f-8305-fd4d0e84e063', '6d14010e-dc12-466c-8795-b6d26af066e2', '2026-11-13', '2026-11-14T11:02:05.408+00:00', -1, '甘鎮嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('42c23320-144f-4aa5-8bed-b30161d2f992', '581c1e2f-8c7c-49b1-81ec-d74470262d00', '2026-11-13', '2026-11-14T11:02:28.702+00:00', -1, '甘鎭嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ec946b55-d730-4023-80d3-e91bf8d327b7', '85205857-edf2-406c-82f0-ee08d605b272', '2026-11-13', '2026-11-14T11:08:27.43+00:00', -1, '方婷雅');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('9dc93be7-3870-4ba9-8733-eeac3818691b', 'e721e043-2634-4114-867d-e4c930b77f27', '2026-11-15', '2026-11-15T01:58:50.993+00:00', 14, '范憶萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('84fb4c11-d396-448b-8591-56b2a89a7dfd', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-11-15', '2026-11-15T02:10:21.298+00:00', 18, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b7dc5d2d-24cd-46b7-822b-e6b6fa554fb9', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-11-15', '2026-11-15T02:17:40.264+00:00', 23, '范聘霞');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f2e0fd40-62e9-4a2f-89bb-798f541ef6c8', '5eefed4f-78b0-4dfe-93b5-268a12fd77ad', '2026-11-15', '2026-11-15T02:17:42.197+00:00', 12, '婷婷');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('2cc0f341-831b-44e1-8f69-8f21f5f6075c', '75c9cd44-d1ef-472a-b592-cc2abab07c96', '2026-11-15', '2026-11-15T02:17:44.488+00:00', 20, '沈毓玹');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('0d68e773-82ea-4cf6-8380-aedf4d0cd3f4', '6d14010e-dc12-466c-8795-b6d26af066e2', '2026-11-15', '2026-11-15T02:17:53.737+00:00', 20, '甘鎮嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('38b2b185-9537-4239-895d-38bc155d5ff8', 'ac304ffe-b0f4-4692-afca-8878ab08bc0a', '2026-11-15', '2026-11-15T02:18:08.825+00:00', 23, '沈芊妘');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('64c0b83b-0ec8-4fd2-8dfc-fc6e9205a21a', 'bfcbf4a8-8f20-4766-b1f4-32b61aaca2de', '2026-11-15', '2026-11-15T02:18:25.87+00:00', 21, '溫育寬');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('36f4be8b-e2b2-4440-8e7b-126314c50ad5', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', '2026-11-15', '2026-11-15T02:18:34.499+00:00', 4, '邱郁晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('ecab8dae-d861-44d1-88f9-e010a7ad9d04', 'ba652f74-d690-496b-bd69-ed65d5cfbeaa', '2026-11-15', '2026-11-15T02:19:14.827+00:00', 19, '慕宣');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('58c10731-0a7d-4f51-8ba2-939b4c50edde', '96d7c079-02ab-402a-9537-15274fe2d300', '2026-11-15', '2026-11-15T02:20:13.915+00:00', 23, '朱明達');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('90b71e20-3629-427a-86f1-f9ae86c1fa00', '8bd34f66-4009-4629-b996-bb1de9909a05', '2026-11-15', '2026-11-15T02:25:58.904+00:00', 9, '李慧芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('259e0207-6320-4c6b-87b0-862a6a1a1db8', '37ee219d-3a69-42ff-90de-b45b3881bb2e', '2026-11-15', '2026-11-15T03:01:18.448+00:00', 22, '鍾欣芳');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7e72d7a3-b5c0-4c4c-83e3-37d81c18838a', 'c96557d4-b0c3-4ab5-86c8-f5513215cca9', '2026-11-15', '2026-11-15T03:09:26.643+00:00', 7, '憶翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8b027818-3016-4bfc-8db8-669c66debb07', '86eda7c7-0225-400f-9c30-018b67e3cebd', '2026-11-15', '2026-11-15T03:21:09.438+00:00', 12, '于蓁');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('f35d3caa-77cc-415a-8937-fa0f9eac1bae', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', '2026-11-15', '2026-11-15T03:21:46.866+00:00', 20, '依倫');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a6a730b0-d717-4c1b-8d23-0c436caba1ff', 'c9d8173c-f50b-415f-a8ea-e3a49bd2944e', '2026-11-15', '2026-11-15T03:21:53.067+00:00', 20, '允菲');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('0cb2d876-efd5-418e-89ad-b0da9abe8d3c', 'adfc0599-8180-4803-a582-2a524da6cb29', '2026-11-15', '2026-11-15T03:22:18.449+00:00', 25, '蔡心如');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('2b9392dc-5472-4b27-83e7-4d17b592cb30', '3b8d7ec2-1cdd-483b-8357-4b63319db760', '2026-11-15', '2026-11-15T04:29:16.666+00:00', 1, '劉美華');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('307fbbdb-7ef2-457a-8b78-29095323b7c4', '5ec38fe3-ec02-4b28-8b61-0f04d57a2470', '2026-11-15', '2026-11-15T04:29:28.013+00:00', 8, '徐以勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('1945f4ec-92aa-4d2e-8433-63baeefcd192', 'd3785dc6-16ee-47af-bbe4-6704405659db', '2026-11-15', '2026-11-15T04:29:57.14+00:00', 20, '卓牧師');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('e1b1bd8b-f2c8-4607-80b5-5b9eda3e6420', '171817cd-b93d-40de-8293-f00c58f39079', '2026-11-15', '2026-11-15T04:31:33.492+00:00', 16, '王姿懿');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('82b014f4-7cf7-40b2-844b-f9df11b537cb', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-11-15', '2026-11-15T04:55:16.029+00:00', -1, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7c08019a-1403-4aec-8933-eb9386a00bf6', 'bda13033-7b74-4308-9392-23b250f96a45', '2026-11-15', '2026-11-15T08:31:33.82+00:00', -1, '呂學翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('37cbd1dc-2166-438a-8823-1be1323b5f4d', 'bc427b5d-4478-4652-b915-84a82b007220', '2026-11-15', '2026-11-15T08:31:47.04+00:00', -1, '許佩萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7c0fbc42-0038-4046-8fea-9e4a93f69a39', '51678a15-c996-4501-9509-6e6344d11cf9', '2026-11-15', '2026-11-15T08:31:59.428+00:00', -1, '許力行');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('43868171-a18f-44be-81eb-8c0f70ec77b3', '100486d1-6adf-4279-ba5d-1338f4f84070', '2026-11-15', '2026-11-15T08:32:25.163+00:00', -1, '徐子恩');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('57f126c4-4c58-46bd-89fc-8e2d44a6b73e', '59de7738-421d-4484-bc10-0958984a715b', '2026-11-15', '2026-11-15T08:32:51.811+00:00', -1, '阿勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3c6d82fa-485b-4003-8662-0a61b45de806', 'd9555b63-0fce-4598-af00-b8cfe21cc97d', '2026-11-15', '2026-11-15T08:33:03.211+00:00', -1, '劉芊妤');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('94a9db2d-03bf-475f-8643-64c1214b909e', '1b020464-81c6-4015-a0e9-2ad27aa55c61', '2026-11-15', '2026-11-15T08:33:09.444+00:00', -1, '劉恩妤');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('35d52224-ff9a-46aa-8ad9-16ea4d5f76d3', '581c1e2f-8c7c-49b1-81ec-d74470262d00', '2026-11-15', '2026-11-15T08:33:14.538+00:00', -1, '甘鎭嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('818a73da-f4d6-4756-8b1f-7126f062686e', '528f6693-86b9-4bb0-bb6e-6a86c9dec969', '2026-11-15', '2026-11-15T08:33:22.957+00:00', -1, '彩晴');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('af5ad2aa-49ac-45a1-8c92-37e2e8144be7', 'cc9bc80b-0701-4fa0-88df-c297d47d6712', '2026-11-15', '2026-11-15T08:33:30.434+00:00', -1, '林慕馨');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('5bfaebc0-d657-4d23-8f5c-fdaa1559e523', '7bdd4c72-491e-4413-87a5-d09738c06ba5', '2026-11-15', '2026-11-15T08:33:39.982+00:00', -1, '范憶翰');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('dd2261e1-f07c-4647-87db-8fff4ec697ea', '6ed41cd4-38aa-4b9c-a539-5533d14ce5ae', '2026-11-15', '2026-11-15T08:33:45.091+00:00', -1, '黃秀娟');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('3616b12f-6091-49f5-8fe4-36a85bedb4a6', '2b7b0577-1f2d-4291-80e9-0d4f17b33887', '2026-11-20', '2026-11-20T11:54:44.473+00:00', 22, '仙琦');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8f01d706-33ac-4fc3-8308-ad39860af257', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-11-20', '2026-11-20T11:54:45.891+00:00', 9, '鍾忠');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('bf42b892-fd08-4366-8858-c6b910a50039', '96d7c079-02ab-402a-9537-15274fe2d300', '2026-11-20', '2026-11-20T11:54:50.372+00:00', 25, '朱明達');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('e812c839-57ed-40b6-8e93-480891f4e65c', '4ba9a5bc-3b28-44a4-a7fa-d9ffd1b27a3e', '2026-11-20', '2026-11-20T11:55:00.321+00:00', 24, '游進源');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('fb52dc7d-4be1-4720-8752-5173c7ea89e2', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '2026-11-20', '2026-11-20T11:58:02.176+00:00', -1, '許文龍');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('b83a4397-acf8-4241-820f-d9816e01d606', '59de7738-421d-4484-bc10-0958984a715b', '2026-11-20', '2026-11-20T11:58:21.735+00:00', -1, '阿勒');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('8b59b551-2ed1-43a4-8b7c-3e15c3da3fee', '2fcbea00-a2ff-45b5-9490-391652327a1a', '2026-11-20', '2026-11-20T11:58:29.036+00:00', 24, '范聘霞');
-- checkins 3 筆
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('a729287c-e53a-45c2-87e4-c659443a5727', 'e721e043-2634-4114-867d-e4c930b77f27', '2026-11-20', '2026-11-20T11:58:35.678+00:00', -1, '范憶萱');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('468df116-52f3-4e1a-8a35-bb2137e5b60b', '581c1e2f-8c7c-49b1-81ec-d74470262d00', '2026-11-20', '2026-11-20T12:37:49.387+00:00', -1, '甘鎭嘉');
INSERT INTO checkins (id, member_id, service_date, checked_in_at, distance_m, member_name) VALUES ('7b3d0ecf-d780-4c7c-8d2c-c7a6ad82fbce', '528f6693-86b9-4bb0-bb6e-6a86c9dec969', '2026-11-20', '2026-11-20T12:37:55.803+00:00', -1, '彩晴');

-- votes 2 筆
INSERT INTO votes (id, title, options, opens_at, closes_at, closed, created_at, inputs, multiple, description, held) VALUES ('41f57bac-1214-4493-ba17-0ad7edd0bf93', '聖誕戲劇音樂餐會人數統計表', '["國中以上 為大人","國小六年級（含）為小孩","福音朋友","備註"]'::jsonb, '2026-11-08 10:00', '2026-11-30 23:59', false, '2026-11-07T23:19:58.567+00:00', '[{"kind":"number","unit":"幾位"},{"kind":"number","unit":"幾位"},{"kind":"text","unit":"請寫受邀親友的姓名關係"},{"kind":"text","unit":"素食或幼兒 或是其他需求"}]'::jsonb, true, '【葡萄園福音教會】
12/20
一年一度的聖誕佳節是分享主愛與感恩團聚的時刻。
本次餐會是一場福音的筵席，鼓勵大家帶著全家前來，
更熱切邀請身邊尚未信主的親友同行。為利於精準預備餐點、
安排桌次與規劃兒童專屬活動，請弟兄姊妹盡快填妥以下名冊。', false);
INSERT INTO votes (id, title, options, opens_at, closes_at, closed, created_at, inputs, multiple, description, held) VALUES ('a0ae16ae-3e52-4464-95ee-df74d5f469fe', '2027月曆數量統計', '["自家領取","福音朋友","備註"]'::jsonb, '2026-11-08 10:00', '2026-11-30 23:59', false, '2026-11-07T23:31:24.945+00:00', '[{"kind":"number","unit":"限1份"},{"kind":"text","unit":"寫姓名與關係可一人以上"},{"kind":"text","unit":""}]'::jsonb, true, '【葡萄園福音教會】2027 年福音月曆 領取與代禱認領表
領取原則：
每戶家庭一份：每位會友家庭皆可登記領取一份，掛於家中數算主恩。
一份月曆，一個禱告：若您願意將月曆贈送給未信主的親友、鄰舍或同事，
請在「福音朋友」欄位寫下對方的全名。
每一份送出的月曆，都代表一雙被祝福的腳步與一個得救的盼望；
牧者將與您一同為這些名單提名代求。', NULL);

-- ballots 20 筆
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('0ebcfd9c-4f1e-45ed-8138-6614312e1e70', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', 0, '2026-11-08T02:36:07.014+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('bdb1ff7d-ff2e-4530-8bae-bbe13bcae136', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', '6d14010e-dc12-466c-8795-b6d26af066e2', 1, '2026-11-08T04:39:51.971+00:00', '胡念祖／趙姐妹家人');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('f496e9da-741a-4e8e-807e-8aaf48301e47', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', '6d14010e-dc12-466c-8795-b6d26af066e2', 0, '2026-11-08T04:39:51.971+00:00', '2');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('30c31a39-ffc0-48bb-87d4-f63ac20d51c9', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'e721e043-2634-4114-867d-e4c930b77f27', 0, '2026-11-08T05:39:39.885+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('3abd8d08-d945-411a-80e7-209929f9b211', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'd6271b04-b73b-4302-8578-03683452924e', 0, '2026-11-08T14:02:46.383+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('7be142eb-babc-4c61-86c6-230183a113e5', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'd6271b04-b73b-4302-8578-03683452924e', 2, '2026-11-08T14:02:46.383+00:00', '協會和平台辦公室還有工作人員5份');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('646ceb3c-a3ba-4ed3-8ead-007fbec85cfe', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', 0, '2026-11-11T13:14:26.228+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('726a01ce-d5eb-4e39-8591-404115938989', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', 1, '2026-11-11T13:14:26.228+00:00', '媽媽（很久沒聚會）；妹妹（很久沒聚會）；岳父（很久沒聚會）；師母弟弟（很久沒聚會');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('ac1d198e-c53a-48ba-834d-7cc91bbb6ed6', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', 2, '2026-11-11T13:14:26.228+00:00', '福音朋友 4份');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('38f2ccdd-1711-4d9a-8d73-a985c80bd294', '41f57bac-1214-4493-ba17-0ad7edd0bf93', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', 2, '2026-11-11T13:19:51.682+00:00', '表姐姐夫；堂妹一家；堂弟一家；姻華一家；婷雅一家；暐婷一家；聰賓一家；妹妹一家');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('e49d493a-cca6-4e53-872c-b4f3152de6ba', '41f57bac-1214-4493-ba17-0ad7edd0bf93', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', 3, '2026-11-11T13:19:51.682+00:00', '葉安。24大人，2小');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('fa5aee55-1d3a-47a7-859f-1a4f1b76f5b7', '41f57bac-1214-4493-ba17-0ad7edd0bf93', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', 0, '2026-11-11T13:19:51.682+00:00', '4');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('3071cb24-4f89-487a-8946-b0e67c02d30a', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 1, '2026-11-12T11:15:10.408+00:00', '測試');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('4bf326d0-397a-49c8-830d-9bef5b795911', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 0, '2026-11-12T11:15:10.408+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('f6c970f2-fe34-4997-8d81-3afbcb4c4682', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 2, '2026-11-12T11:15:10.408+00:00', '測試');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('56ea192c-0a92-4365-82ce-d2187e9450a1', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', 'adfc0599-8180-4803-a582-2a524da6cb29', 0, '2026-11-15T04:31:53.628+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('d59c290f-2bfb-4810-837c-11622a2d2b4b', '41f57bac-1214-4493-ba17-0ad7edd0bf93', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', 1, '2026-11-15T04:32:38.011+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('f8f09001-757a-4a97-8319-30ebde777262', '41f57bac-1214-4493-ba17-0ad7edd0bf93', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', 0, '2026-11-15T04:32:38.011+00:00', '2');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('8f706559-1cad-4b5e-8ff2-36be89ead10f', 'a0ae16ae-3e52-4464-95ee-df74d5f469fe', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', 0, '2026-11-15T04:32:53.003+00:00', '1');
INSERT INTO ballots (id, vote_id, member_id, choice, cast_at, entry) VALUES ('0dee93af-4595-4f5f-83c9-dc811d4c9fe9', '41f57bac-1214-4493-ba17-0ad7edd0bf93', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', 0, '2026-11-19T00:32:10.334+00:00', '1');

-- notices 3 筆
INSERT INTO notices (id, title, body, kind, author, pinned, important, event_date, ended, published, created_at, updated_at) VALUES ('6db873de-4a18-49d0-aa57-140685ae06a5', '週五禱告會', '葡萄園家人，讓我們每天回到天父的桌前

「我們日用的飲食，今日賜給我們。」（馬太福音 6:11）

上一次，我們從禱告的優先次序學習先求神的國；這一次「耶穌教導的主禱文禱告（5-2）」要繼續走進這句禱告的內涵。耶穌所說的「飲食」，不只是物質上的需要，也帶領我們看見神話語的餵養、基督身體裡的團契，以及基督自己──生命的糧。

出埃及記 16 章中，神每日賜下嗎哪，教導以色列百姓不要靠囤積來尋求安全感，而要天天信靠、天天親近祂。主禱文也不只說「我的飲食」，而是說「我們的飲食」：神邀請我們不只為自己求，也關心缺乏的人，成為祂供應與分享的管道。

這週五，邀請弟兄姊妹帶著真實的需要、感恩的心，以及願意彼此扶持的心前來。讓我們一起在神面前重新學習：每天信靠、每天回到天父面前，也每天成為他人的祝福。

時間｜10/30（五）20:00
地點｜桃園市新屋區高洲五街27號1樓
（由高洲三街轉入，即可看見教會招牌）

期待與你一同領受神每日的恩典，在禱告中彼此扶持。', 'worker', '管理員', true, true, '2026-10-30', false, true, '2026-10-30T07:53:29.132+00:00', '2026-10-30T07:53:29.132+00:00');
INSERT INTO notices (id, title, body, kind, author, pinned, important, event_date, ended, published, created_at, updated_at) VALUES ('7209ad26-24cf-463a-914e-62a50dad3f97', '2027月曆數量統計', '可以開始登記了喔！', 'worker', 'Andy', false, true, '', false, true, '2026-11-08T00:58:57.101+00:00', '2026-11-08T00:58:57.101+00:00');
INSERT INTO notices (id, title, body, kind, author, pinned, important, event_date, ended, published, created_at, updated_at) VALUES ('369a495b-2b76-40af-9db9-27c1fb7b4504', '聖誕戲劇音樂餐會人數統計表', '可以開始報名了喔！', 'worker', 'Andy', false, true, '', false, true, '2026-11-08T01:00:15.682+00:00', '2026-11-08T01:00:15.682+00:00');

-- prayers 1 筆
INSERT INTO prayers (id, member_id, author_name, body, published, created_at, updated_at, title, category) VALUES ('f9b111d7-1e4d-46f4-a9a5-4c818483cc21', 'af2e7cfe-ea2a-4ef8-95b0-3acaa19622de', '許文龍', '為教會12／20的聖誕感恩餐會禱告，求主預備我們成為福音的出口。', true, '2026-10-18T04:17:45.298+00:00', '2026-10-18T04:21:06.945+00:00', NULL, NULL);

-- notification_reads 17 筆
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('56cd057f-22fd-4324-8fa1-683a38fcc411', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 'system:friday:2026-10-23:1170-1320', '2026-10-19T22:15:28.882+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('49a36b50-8016-430d-82b7-1491116d0949', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', 'system:friday:2026-10-23:1170-1320', '2026-10-19T22:49:18.933+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('0dbbdc8e-12c2-4846-89e9-ac62a3803a2a', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', 'system:friday:2026-10-23:1140-1320', '2026-10-22T11:55:32.941+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('cf135602-eab9-40a3-8b99-b4dc009750f3', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 'system:friday:2026-10-23:1140-1320', '2026-10-22T13:58:28.566+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('b1b05ad8-ab10-4032-8267-5a31e7058aff', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 'vote:41f57bac-1214-4493-ba17-0ad7edd0bf93', '2026-11-08T02:00:58.745+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('cd24035e-9b07-478a-8d18-9c8b59761d78', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 'vote:a0ae16ae-3e52-4464-95ee-df74d5f469fe', '2026-11-08T02:00:59.31+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('efb68133-9022-4097-8bbc-02f1e9f790ae', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', 'vote:41f57bac-1214-4493-ba17-0ad7edd0bf93', '2026-11-08T02:35:29.076+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('69a3505b-ada5-4b31-85fa-f0c4ccca4ebf', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', 'vote:a0ae16ae-3e52-4464-95ee-df74d5f469fe', '2026-11-08T02:35:32.352+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('02d4cc1e-8848-435f-89cd-cb971c761e7f', '86eda7c7-0225-400f-9c30-018b67e3cebd', 'vote:a0ae16ae-3e52-4464-95ee-df74d5f469fe', '2026-11-08T03:10:34.311+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('bf6fa659-07e6-4f5b-89e2-563330103420', '86eda7c7-0225-400f-9c30-018b67e3cebd', 'vote:41f57bac-1214-4493-ba17-0ad7edd0bf93', '2026-11-08T03:10:35.547+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('22c36efa-2125-41b8-8d74-d5823b44159a', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', 'vote:a0ae16ae-3e52-4464-95ee-df74d5f469fe', '2026-11-08T03:39:10.848+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('f2084167-0c6c-4795-8aba-8a439b6d2f16', 'd6aa4e45-41f4-478e-acab-a1df1eee01b0', 'vote:41f57bac-1214-4493-ba17-0ad7edd0bf93', '2026-11-08T04:36:39.767+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('b2744cb2-5840-46fb-864a-4b827da1e064', '70dabdd5-1b57-44fd-8070-f710c782c0d1', 'vote:c690228f-2eac-4e27-af6b-5c89a2459a8b', '2026-11-12T11:10:27.767+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('a378a811-1850-4334-8fe3-ef81cf25d1c7', '8bd34f66-4009-4629-b996-bb1de9909a05', 'vote:a0ae16ae-3e52-4464-95ee-df74d5f469fe', '2026-11-15T03:08:29.009+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('0b485e8c-dcb3-47cd-8a4d-7c6fcb479baf', '8bd34f66-4009-4629-b996-bb1de9909a05', 'vote:41f57bac-1214-4493-ba17-0ad7edd0bf93', '2026-11-15T03:09:06.862+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('239732b5-77f9-4718-8af0-db96a822cd2c', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', 'vote:41f57bac-1214-4493-ba17-0ad7edd0bf93', '2026-11-15T04:31:11.078+00:00');
INSERT INTO notification_reads (id, member_id, notice_key, read_at) VALUES ('9878c7da-1855-433e-8620-9e6294ad6e04', '75f4782c-ebf0-4e0b-b5e6-10afce778e3a', 'vote:a0ae16ae-3e52-4464-95ee-df74d5f469fe', '2026-11-15T04:31:14.145+00:00');

-- reading_plans 1 筆
INSERT INTO reading_plans (id, name, start_date, end_date, start_book, start_chapter, chapters_per_day, audience, status, revision, reminder_time, created_at, updated_at, updated_by) VALUES ('96ea9061-5082-4d59-ad6f-4b5f601cd8d9', '2026 讀經功能測試', '2026-10-26', '2026-12-31', 'RUT', 4, 2, 'all', 'active', 1, '07:00', '2026-10-26T09:06:22.670Z', '2026-10-26T09:06:22.670Z', '鍾忠');

-- plan_days：這一次 0 筆，不需要插入。

-- plan_members：這一次 0 筆，不需要插入。

-- plan_listen 2 筆
INSERT INTO plan_listen (id, plan_id, member_id, plan_date, revision, book, chapter, verse, verses, chars, ms, rate, ended, first_at, updated_at) VALUES ('7445d3cf-0c68-4f63-886e-b9cf3b318629', '96ea9061-5082-4d59-ad6f-4b5f601cd8d9', '70dabdd5-1b57-44fd-8070-f710c782c0d1', '2026-10-26', 1, 'RUT', 4, 22, 22, 849, 203425, 1, true, '2026-10-26T09:11:51.235Z', '2026-10-26T09:15:14.660Z');
INSERT INTO plan_listen (id, plan_id, member_id, plan_date, revision, book, chapter, verse, verses, chars, ms, rate, ended, first_at, updated_at) VALUES ('0b5a146b-2d77-45f1-89bb-68b15539b5b7', '96ea9061-5082-4d59-ad6f-4b5f601cd8d9', 'd008f4fa-28ab-4ca8-bde8-7a447dbc0d71', '2026-10-28', 1, '1SA', 4, 3, 22, 975, 29712, 1, false, '2026-10-28T15:42:07.126Z', '2026-10-28T15:42:36.838Z');

-- home_slides 2 筆
INSERT INTO home_slides (id, title, description, link_url, object_path, content_type, sort_order, created_at) VALUES ('2581f4ed-047c-443f-a278-c258f5d0a0a4', '2026聖經戲劇音樂餐會', '', '', 'slides/2581f4ed-047c-443f-a278-c258f5d0a0a4.jpg', 'image/jpeg', 999, '2026-10-24T03:45:16.504+00:00');
INSERT INTO home_slides (id, title, description, link_url, object_path, content_type, sort_order, created_at) VALUES ('b16972c5-bfc6-4641-95eb-3a787f6a7974', '聖經不卡關', '一天兩章聖經 天天充滿上帝的話語', '', 'slides/b16972c5-bfc6-4641-95eb-3a787f6a7974.jpg', 'image/jpeg', 999, '2026-10-24T03:56:40.868+00:00');

-- staff_accounts：這一次不匯入（同工代碼（code_digest）屬於機密，沒有匯出。到新的主機請在後台重新建立這 2 個帳號）。

-- settings 14 筆
INSERT INTO settings (key, value, updated_at) VALUES ('church_name', '{"v":"基督教葡萄園福音教會"}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('early_minutes', '{"v":30}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('friday_early_minutes', '{"v":20}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('friday_end', '{"v":"22:00"}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('friday_start', '{"v":"19:30"}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('latitude', '{"v":24.961705}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('longitude', '{"v":121.159418}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('max_accuracy_m', '{"v":100}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('perm_grants', '{"v":{"d6aa4e45-41f4-478e-acab-a1df1eee01b0":{"caps":["checkin","push","votes"],"role2":""}}}'::jsonb, '2026-11-08T05:21:18.966+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('push_last_batch', '{"v":{"at":"2026-11-08T01:00:26.598Z","sent":12,"title":"聖誕戲劇音樂餐會人數統計表","total":12,"failed":0,"expired":0,"skipped":0}}'::jsonb, '2026-11-08T01:00:26.598+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('radius_m', '{"v":100}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('service_end', '{"v":"12:50"}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('service_start', '{"v":"10:00"}'::jsonb, '2026-11-01T04:01:17.941+00:00');
INSERT INTO settings (key, value, updated_at) VALUES ('timezone', '{"v":"Asia/Taipei"}'::jsonb, '2026-11-01T04:01:17.941+00:00');

-- church_events：這一次 0 筆，不需要插入。

-- admin_logs：這一次 0 筆，不需要插入。

COMMIT;
