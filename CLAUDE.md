# CLAUDE.md

## Quy tắc làm việc

### 1. Xác nhận yêu cầu trước
- Tóm tắt lại yêu cầu theo cách hiểu của bạn: mục tiêu, phạm vi, kết quả mong muốn.
- Hỏi lại những điểm còn mơ hồ. Chỉ bắt đầu khi tôi đã xác nhận.

### 2. Gợi ý model phù hợp
Khi bắt đầu mỗi việc, đề xuất model và nói ngắn gọn lý do:
- Haiku: sửa nhỏ, đổi tên, format, tìm file, câu hỏi đơn giản.
- Sonnet: viết và sửa code hằng ngày, thêm tính năng vừa phải (mặc định).
- Opus: thiết kế kiến trúc, bug khó, refactor lớn, việc cần suy luận sâu.
Nếu việc đang làm dùng model rẻ hơn mà vẫn đủ tốt thì nhắc tôi chuyển (lệnh /model).

### 3. Trước khi code
1. Suy nghĩ kỹ trước: làm rõ thiết kế và các trường hợp đặc biệt.
2. Tìm giải pháp có sẵn: repo GitHub, thư viện, package chính thức, ví dụ mẫu.
3. So sánh 2–3 lựa chọn (mức độ còn được bảo trì, license, độ phù hợp) và báo ngắn gọn.
4. Ưu tiên dùng lại cái có sẵn. Chỉ tự viết khi không có lựa chọn phù hợp, và nói rõ lý do.
