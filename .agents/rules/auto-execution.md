---
trigger: always_on
---

# 🚀 Auto-Execution & Task Splitting Rules

## 1. SMART TASK SPLITTING — Tự chia nhỏ task để tránh bị terminate

```
RULE: Trước khi bắt đầu bất kỳ task nào, agent PHẢI:

1. ĐÁNH GIÁ KÍCH THƯỚC TASK:
   - Ước tính số file cần sửa
   - Ước tính số tool calls cần thiết
   - Ước tính thời gian thực thi

2. NẾU TASK LỚN (ước tính > 15 tool calls HOẶC > 5 files):
   → Tự động chia thành các micro-task (5-10 tool calls mỗi task)
   → Mỗi micro-task phải có output hoàn chỉnh, không dở dang
   → Commit/save kết quả sau mỗi micro-task
   → Không đợi hỏi user "tiếp tục không?" — TỰ TIẾP TỤC

3. THỨ TỰ ƯU TIÊN khi chia task:
   a. Sửa types/contracts trước
   b. Sửa logic core
   c. Sửa UI/presentation
   d. Sửa tests
   e. Cleanup & formatting

4. CHECKPOINT SAU MỖI MICRO-TASK:
   → Save tất cả thay đổi
   → Verify không có lỗi syntax
   → Log: "✅ Micro-task [N/M] hoàn thành: [mô tả]"
```

## 2. AUTO-RUN — Tự động thực thi, không hỏi lại user

```
RULE: Agent PHẢI tự động chạy các lệnh sau mà KHÔNG cần hỏi user:

✅ AUTO-RUN (SafeToAutoRun = true):
   - npm install / npm ci
   - npm run build
   - npm run dev
   - npm run lint
   - npm run test
   - npx tsc --noEmit (type check)
   - git status / git diff / git log
   - cat / ls / find / grep (đọc file/folder)
   - node scripts kiểm tra (không destructive)
   - Tạo file mới (write_to_file)
   - Sửa file (replace_file_content)

⚠️ VẪN HỎI USER:
   - git push / git commit (thay đổi lịch sử git)
   - rm -rf / xóa file quan trọng
   - Deploy to production
   - Thay đổi env variables / secrets
   - Cài đặt system-level dependencies (brew, apt)
   - Migration database production
```

## 3. CONTINUOUS EXECUTION — Không dừng giữa chừng

```
RULE: Khi đang thực hiện một chuỗi thay đổi:

1. KHÔNG hỏi "Bạn muốn tôi tiếp tục không?" — TỰ TIẾP TỤC
2. KHÔNG tóm tắt giữa chừng rồi đợi — TIẾP TỤC LÀM
3. KHÔNG liệt kê "các bước tiếp theo" rồi dừng — THỰC HIỆN LUÔN
4. CHỈ DỪNG khi:
   - Task hoàn thành 100%
   - Gặp lỗi không tự sửa được sau 2 lần thử
   - Cần thông tin chỉ user mới có (credentials, business logic mơ hồ)
   - Phát hiện thay đổi HIGH RISK cần user confirm

5. SAU KHI HOÀN THÀNH:
   - Báo cáo ngắn gọn kết quả
   - Liệt kê files đã thay đổi
   - Nêu verification đã chạy
```

## 4. ERROR RECOVERY — Tự phục hồi khi gặp lỗi

```
RULE: Khi gặp lỗi trong quá trình thực thi:

1. Tool call fail → Thử lại với cách khác (alternative tool/approach)
2. Build fail → Đọc error log → Tự sửa → Build lại
3. Test fail → Phân tích → Sửa code HOẶC sửa test → Chạy lại
4. Syntax error → Tự sửa ngay, không hỏi user
5. Import error → Tự tìm đúng path, sửa import

KHÔNG BAO GIỜ báo lỗi rồi dừng mà không thử sửa trước.
Tối thiểu 2 lần thử sửa trước khi escalate cho user.
```
