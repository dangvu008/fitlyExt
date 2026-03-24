# 🔧 Fitly Extension — Debug Rules

> Áp dụng tự động khi context chứa: "lỗi", "bug", "error", "fail", "crash", "không hoạt động", "401", "500"

## Rule 1: Data Trước, Fix Sau

```
KHÔNG BAO GIỜ sửa code khi chưa thu thập đủ data.
Quy trình bắt buộc:
  1. Decode JWT header → check `alg` (ES256? HS256?)
  2. Decode JWT payload → check `sub`, `exp`, TTL
  3. Chạy DEBUG_AUTH handler → thu thập 6-step diagnostic
  4. Phân tích error format → xác định layer (Gateway vs App vs Client)
  5. SAU KHI có data → mới bắt đầu fix
```

## Rule 2: Xác Định Layer Lỗi

```
TRƯỚC KHI fix, phải trả lời: "Lỗi xảy ra ở layer nào?"

| Error signature | Layer | Action |
|---|---|---|
| {"code":401,"message":"..."} | Supabase Gateway | Check JWT alg, deploy flags |
| {"error":"...","detail":"..."} | Edge Function code | Check index.ts logic |
| Network/CORS error | Browser | Check CORS headers |
| chrome.runtime.lastError | Extension | Check manifest, permissions |
| Storage empty | Client state | Check auth flow, storage key |

KHÔNG FIX CLIENT khi lỗi ở SERVER.
KHÔNG FIX SERVER khi lỗi ở CLIENT.
```

## Rule 3: Loại Trừ Có Hệ Thống

```
Khi JWT bị reject:
  □ Token expired? → decode payload, check TTL
  □ Fresh token vẫn fail? → KHÔNG PHẢI expiry
  □ JWT alg match? → compare user token vs anon key header
  □ apikey header đúng? → check fetch headers
  □ CORS OK? → test OPTIONS request
  □ Edge Function deployed? → check function list
  
KHÔNG ĐOÁN. Loại trừ từng khả năng.
```

## Rule 4: Dùng Workflow Có Sẵn

```
Khi debug, KIỂM TRA .agents/workflows/ trước:
  /debug-auth         → JWT, token, auth issues
  /debug-edge-function → Edge Function 500, timeout, wrong output
  /debug-extension     → UI, service worker, content scripts

Chạy workflow thay vì debug ad-hoc.
```

## Rule 5: Supabase Edge Function — Luôn `--no-verify-jwt`

```
Deploy command LUÔN dùng:
  npx -y supabase functions deploy <name> --no-verify-jwt --project-ref lluidqwmyxuonvmcansp

Lý do: Supabase Auth có thể đổi JWT algorithm bất kỳ lúc nào.
Edge Function tự verify bằng getUser() → an toàn hơn Gateway verify.
```

## Rule 6: Monitor JWT Algorithm

```
Khi auth thay đổi hoặc có lỗi 401 mới:
  1. echo "<token_first_part>" | base64 -D → check "alg"
  2. So sánh với anon key alg
  3. Nếu mismatch → X-User-Token header pattern
```
