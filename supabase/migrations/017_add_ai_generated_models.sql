/**
 * File: 017_add_ai_generated_models.sql
 * Purpose: Thêm các ảnh người mẫu đa dạng được tạo bằng AI vào danh sách public models.
 *          Dùng image_url dạng local asset để ứng dụng có thể load nhanh mà không cần fetch từ Storage.
 * Layer: Database
 * 
 * Flow:
 * 1. Insert 8 dòng thông tin vào bảng `user_models` với `user_id IS NULL`.
 * 2. Các URL có dạng `/assets/models/ai_generated/...` sẽ được frontend xử lý và lấy từ local extension build.
 */

-- ============================================================================
-- STEP 1: INSERT NEW LOCAL AI MODELS
-- ============================================================================

INSERT INTO user_models (id, user_id, image_url, label, is_default, gender, display_order, created_at)
VALUES 
  -- Nam
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_male.png', 'Nam - Asian', false, 'male', 10, now()),
  -- Nữ
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_female.png', 'Nữ - Asian', false, 'female', 11, now()),
  -- Nữ - Cao gầy
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_tall_thin.png', 'Nữ - Cao & Gầy', false, 'female', 12, now()),
  -- Nữ - Béo / Mũm mĩm
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_plus_size.png', 'Nữ - Curvy / Béo', false, 'female', 13, now()),
  -- Trẻ em
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_child.png', 'Trẻ em', false, 'unisex', 14, now()),
  -- Nam - Trung niên
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_middle_aged.png', 'Nam - Trung niên', false, 'male', 15, now()),
  -- Châu Âu
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_european.png', 'Nữ - Châu Âu', false, 'female', 16, now()),
  -- Châu Phi
  (gen_random_uuid(), NULL, '/assets/models/ai_generated/ai_african.png', 'Nữ - Châu Phi', false, 'female', 17, now());
