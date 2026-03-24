---
description: Browser paths & launch configurations for debugging
---

# Browser Configuration

## Browser Paths (macOS)

| Browser | Executable Path |
|---------|----------------|
| **Google Chrome** | `/Users/Shared/Previously Relocated Items 3/Security/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` |
| **Brave Browser** | `/Users/Shared/Previously Relocated Items 3/Security/Applications/Brave Browser.app/Contents/MacOS/Brave Browser` |

## Quick Launch Commands

### Chrome — Debug Mode (load unpacked extension)

```bash
"/Users/Shared/Previously Relocated Items 3/Security/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --auto-open-devtools-for-tabs \
  --disable-extensions-except="$(pwd)" \
  --load-extension="$(pwd)" \
  --user-data-dir="/tmp/chrome-debug-profile"
```

### Brave — Debug Mode (load unpacked extension)

```bash
"/Users/Shared/Previously Relocated Items 3/Security/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" \
  --auto-open-devtools-for-tabs \
  --disable-extensions-except="$(pwd)" \
  --load-extension="$(pwd)" \
  --user-data-dir="/tmp/brave-debug-profile"
```

### Chrome — Inspect Service Worker

```bash
# Mở chrome://extensions → bật Developer mode → Inspect Service Worker
"/Users/Shared/Previously Relocated Items 3/Security/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --load-extension="$(pwd)" \
  chrome://extensions
```

### Chrome — Open Specific URL with Extension

```bash
"/Users/Shared/Previously Relocated Items 3/Security/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --load-extension="$(pwd)" \
  --user-data-dir="/tmp/chrome-debug-profile" \
  "https://example.com"
```

## Environment Variables (optional)

```bash
# Thêm vào ~/.zshrc để dùng nhanh
export CHROME_PATH="/Users/Shared/Previously Relocated Items 3/Security/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
export BRAVE_PATH="/Users/Shared/Previously Relocated Items 3/Security/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"

# Alias tiện dùng
alias chrome-debug='$CHROME_PATH --auto-open-devtools-for-tabs --user-data-dir="/tmp/chrome-debug-profile"'
alias brave-debug='$BRAVE_PATH --auto-open-devtools-for-tabs --user-data-dir="/tmp/brave-debug-profile"'
```

## Notes

- Cả hai browser nằm ở `/Users/Shared/Previously Relocated Items 3/Security/Applications/` (đã được macOS relocate)
- Khi debug extension cần dùng `--user-data-dir` riêng để tránh conflict với profile chính
- `--auto-open-devtools-for-tabs` tự mở DevTools cho mỗi tab mới
- `--disable-extensions-except` vô hiệu hoá tất cả extension khác khi debug
