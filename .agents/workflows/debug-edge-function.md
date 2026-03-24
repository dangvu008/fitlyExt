---
description: Debug Supabase Edge Function errors (500, timeout, wrong output)
---

# Debug Edge Function Workflow

> Kích hoạt khi: "Edge Function error", "500", "timeout", "replicate error", "kết quả sai"

// turbo-all

## Bước 1: Check Edge Function logs

```bash
npx -y supabase functions logs process-tryon --project-ref lluidqwmyxuonvmcansp --limit 50 2>&1 | tail -100
```

## Bước 2: Check deployment status

```bash
npx -y supabase functions list --project-ref lluidqwmyxuonvmcansp 2>&1
```

## Bước 3: Verify environment variables

```bash
# Check nếu REPLICATE_API_KEY đã được set (không show value)
npx -y supabase secrets list --project-ref lluidqwmyxuonvmcansp 2>&1
```

## Bước 4: Test Edge Function directly

```bash
ANON_KEY=$(grep -o 'eyJ[A-Za-z0-9_=-]*\.[A-Za-z0-9_=-]*\.[A-Za-z0-9_=-]*' apps/extension/background/ENVIRONMENT_CONFIG.js | head -1)
curl -s -w "\nHTTP: %{http_code}\nTIME: %{time_total}s" \
  -X POST "https://lluidqwmyxuonvmcansp.supabase.co/functions/v1/process-tryon" \
  -H "Content-Type: application/json" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $ANON_KEY" \
  -d '{"test":true}'
```

## Bước 5: Redeploy

```bash
npx -y supabase functions deploy process-tryon --no-verify-jwt --project-ref lluidqwmyxuonvmcansp
```

## Error Patterns

| Log message | Nguyên nhân | Fix |
|---|---|---|
| `AI service not configured` | Missing REPLICATE_API_KEY | `supabase secrets set REPLICATE_API_KEY=...` |
| `Prediction failed` | Replicate API error | Check model version, input format |
| `Upload error` | Storage permission | Check RLS policies |
| `Auth failed` | User token invalid | See `/debug-auth` workflow |
| `CORS error` (browser) | Missing header in CORS | Add to `corsHeaders` in index.ts |
| `timeout` | Replicate processing too long | Increase EDGE_TIMEOUT_MS |
