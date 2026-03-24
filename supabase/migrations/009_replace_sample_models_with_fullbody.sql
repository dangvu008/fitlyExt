/**
 * File: 009_replace_sample_models_with_fullbody.sql
 * Purpose: Xoá các ảnh mẫu cũ (chỉ có khuôn mặt) và thay thế bằng các ảnh mẫu toàn thân chuẩn
 * Layer: Database
 * 
 * Flow:
 * 1. Xoá toàn bộ các ảnh mẫu công khai hiện tại (user_id IS NULL).
 * 2. Thêm mới các ảnh mẫu toàn thân (Full-body) từ Unsplash.
 */

-- ============================================================================
-- STEP 1: DELETE EXISTING PUBLIC SAMPLE MODELS
-- ============================================================================
-- Xoá toàn bộ các ảnh mẫu công khai (user_id IS NULL)
DELETE FROM user_models WHERE user_id IS NULL;

-- ============================================================================
-- STEP 2: INSERT NEW FULL-BODY SAMPLE MODELS
-- ============================================================================
-- Thêm các ảnh người mẫu toàn thân chuẩn để user test thử ứng dụng
INSERT INTO user_models (id, user_id, image_url, label, is_default, gender, display_order, created_at)
VALUES 
  -- Nữ toàn thân (Casual)
  (gen_random_uuid(), NULL, 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800', 'Nữ - Casual', false, 'female', 1, now()),
  -- Nữ toàn thân (Streetwear)
  (gen_random_uuid(), NULL, 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800', 'Nữ - Streetwear', false, 'female', 2, now()),
  -- Nữ toàn thân (Váy)
  (gen_random_uuid(), NULL, 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=800', 'Nữ - Váy', false, 'female', 3, now()),
  
  -- Nam toàn thân (Suit)
  (gen_random_uuid(), NULL, 'https://images.unsplash.com/photo-1617137984095-74e4e5e3613f?w=800', 'Nam - Suit', false, 'male', 4, now()),
  -- Nam toàn thân (Chỉnh tề)
  (gen_random_uuid(), NULL, 'https://images.unsplash.com/photo-1516826957136-225eb80ee9b1?w=800', 'Nam - Casual', false, 'male', 5, now()),
  -- Nam toàn thân (Basic)
  (gen_random_uuid(), NULL, 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=800', 'Nam - Basic', false, 'male', 6, now());
