---
description: Debug authentication & JWT issues in the Fitly extension
---

# Debug Auth & JWT Workflow

> Kích hoạt khi: "Invalid JWT", "401", "hết phiên", "token", "auth error"

## Bước 1: Decode JWT Header (xác định algorithm)

// turbo
```bash
# Lấy anon key từ ENVIRONMENT_CONFIG.js
grep -o 'eyJ[A-Za-z0-9_-]*\.' apps/extension/background/ENVIRONMENT_CONFIG.js | head -1 | tr -d '.' | base64 -D 2>/dev/null; echo ""
```

So sánh `alg` của user token vs anon key. Nếu khác nhau (VD: ES256 vs HS256) → đó là root cause.

## Bước 2: Chạy DEBUG_AUTH handler tự động

Extension có sẵn `DEBUG_AUTH` handler trong `message_routing.js`. Kết quả log trong Service Worker console với prefix `[DEBUG_AUTH] STEP`.

Phân tích output:
- **Step 1**: Storage có session? Không → user chưa đăng nhập
- **Step 2**: Token length? Không → session corrupt
- **Step 3**: JWT claims (sub, role, iss, aud, exp, TTL) → token expired? alg đúng?
- **Step 4**: Edge Function + stored token → 401? → lỗi Gateway/signature
- **Step 5**: forceRefreshToken() → fail? → Supabase auth issue
- **Step 6**: Edge Function + fresh token → vẫn 401? → KHÔNG PHẢI expiry → check algorithm

## Bước 3: Xác định layer lỗi

| Error format | Layer | Fix ở đâu |
|---|---|---|
| `{"code":401,"message":"Invalid JWT"}` | Supabase Gateway | Edge Function deploy / header strategy |
| `{"error":"Unauthorized","detail":"..."}` | Edge Function code | `index.ts` auth logic |
| `{"error":"Missing authorization"}` | Edge Function code | Client headers |
| Network error / CORS | Browser/Network | CORS headers in Edge Function |

## Bước 4: Test bằng curl

// turbo
```bash
# Test CORS preflight
curl -s -w "\nHTTP: %{http_code}" -X OPTIONS "https://lluidqwmyxuonvmcansp.supabase.co/functions/v1/process-tryon" -H "Origin: chrome-extension://test" -H "Access-Control-Request-Method: POST"
```

// turbo
```bash
# Test với anon key (should get auth error, NOT "Invalid JWT")
ANON_KEY=$(grep -o 'eyJ[A-Za-z0-9_=-]*\.[A-Za-z0-9_=-]*\.[A-Za-z0-9_=-]*' apps/extension/background/ENVIRONMENT_CONFIG.js | head -1)
curl -s -w "\nHTTP: %{http_code}" -X POST "https://lluidqwmyxuonvmcansp.supabase.co/functions/v1/process-tryon" \
  -H "Content-Type: application/json" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $ANON_KEY" \
  -d '{"test":true}'
```

## Bước 5: Kiểm tra Edge Function deployment

// turbo
```bash
npx -y supabase functions list --project-ref lluidqwmyxuonvmcansp 2>&1 | head -20
```

## Bước 6: Redeploy nếu cần

```bash
npx -y supabase functions deploy process-tryon --no-verify-jwt --project-ref lluidqwmyxuonvmcansp
```

## Decision Tree

```
Token expired (TTL <= 0)?
  YES → Fix: forceRefreshToken trước khi gọi Edge Function
  NO → Fresh token vẫn 401?
    YES → Check JWT alg (ES256 vs HS256)?
      MATCH → Check apikey header, CORS
      MISMATCH → Fix: X-User-Token header bypass
    NO → Token cũ expired, refresh flow đang hoạt động → check TTL logic
```
