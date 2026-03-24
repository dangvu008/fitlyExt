---
description: Debug Chrome/Brave extension issues (UI, service worker, content scripts)
---

# Debug Extension Workflow

> Kích hoạt khi: "không hiện", "sidebar lỗi", "service worker crash", "content script"

// turbo-all

## Bước 1: Check Service Worker status

```bash
# Verify manifest.json is valid
cat apps/extension/manifest.json | python3 -m json.tool > /dev/null 2>&1 && echo "✅ manifest.json valid" || echo "❌ manifest.json INVALID"
```

## Bước 2: Scan for syntax errors in background scripts

```bash
# Quick syntax check on all background JS files
for f in apps/extension/background/*.js; do
  node --check "$f" 2>&1 | grep -v "^$" && echo "❌ $f" || true
done
echo "✅ Syntax check complete"
```

## Bước 3: Check imports consistency

```bash
# Find broken imports (import from files that don't exist)
grep -rn "from '\./\|from \"\./\|from '\.\./" apps/extension/background/*.js | while read line; do
  file=$(echo "$line" | cut -d: -f1)
  dir=$(dirname "$file")
  import=$(echo "$line" | grep -o "from ['\"][^'\"]*['\"]" | sed "s/from ['\"]//;s/['\"]//")
  if [ -n "$import" ]; then
    target="$dir/$import"
    [ ! -f "$target" ] && echo "❌ BROKEN: $line"
  fi
done
echo "✅ Import check complete"
```

## Bước 4: Check for common errors

```bash
# Empty catch blocks
grep -rn "catch.*{.*}" apps/extension/background/*.js apps/extension/sidebar/modules/*.js | grep -v "catch.*{.*[a-z]" | head -10

# Console.log left in production (excluding debug files)
grep -rn "console\.log" apps/extension/background/*.js | grep -v "DEBUG\|debug\|log(" | wc -l | xargs -I{} echo "{} console.log lines found"
```

## Bước 5: Check extension storage

Extension data is in Chrome/Brave LevelDB storage. Use DEBUG_AUTH handler to diagnose:
- Open sidebar → auto-triggers DEBUG_AUTH
- Check Service Worker console for `[DEBUG_AUTH] STEP-BY-STEP RESULTS:`

## Bước 6: Launch browser debug mode

> Xem đầy đủ browser paths & options tại `.agents/browser-config.md`

```bash
# Chrome debug mode — load extension + auto DevTools
"/Users/Shared/Previously Relocated Items 3/Security/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --auto-open-devtools-for-tabs \
  --load-extension="$(pwd)" \
  --user-data-dir="/tmp/chrome-debug-profile"
```

```bash
# Brave debug mode (alternative)
"/Users/Shared/Previously Relocated Items 3/Security/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" \
  --auto-open-devtools-for-tabs \
  --load-extension="$(pwd)" \
  --user-data-dir="/tmp/brave-debug-profile"
```

## Decision Tree

```
Sidebar không mở?
  → Check manifest.json side_panel config
  → Check service_worker.js message handling (OPEN_SIDE_PANEL)
  → Check user gesture requirement (MV3 restriction)

Service Worker crash?
  → Check for dynamic import() (BANNED in SW)
  → Check for top-level await issues
  → node --check on all background/*.js files

Content script không chạy?
  → Check manifest.json content_scripts matches
  → Check page URL against match patterns
  → Check for CSP blocking
```
