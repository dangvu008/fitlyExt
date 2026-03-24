/**
 * DEBUG AUTH SCRIPT — Paste vào Service Worker Console
 * chrome://extensions → Inspect views: service worker → Console
 * 
 * Copy toàn bộ nội dung file này, paste vào console, nhấn Enter
 */

(async function debugAuth() {
    console.log('========== 🔍 AUTH DEBUG START ==========');
    console.log('Timestamp:', new Date().toISOString());

    // STEP 1: Kiểm tra chrome.storage.local — session có tồn tại không?
    console.log('\n--- STEP 1: Chrome Storage ---');
    const storageData = await chrome.storage.local.get(['fitly-auth-token', 'fitly-auth-backup', 'user']);

    const rawSession = storageData['fitly-auth-token'];
    console.log('fitly-auth-token exists:', !!rawSession);
    console.log('fitly-auth-backup exists:', !!storageData['fitly-auth-backup']);
    console.log('user exists:', !!storageData['user']);
    console.log('user.id:', storageData['user']?.id || 'N/A');

    if (!rawSession) {
        console.error('❌ KHÔNG CÓ SESSION TRONG STORAGE → User chưa đăng nhập');
        console.log('========== 🔍 AUTH DEBUG END ==========');
        return;
    }

    // Parse session
    let session;
    try {
        session = typeof rawSession === 'string' ? JSON.parse(rawSession) : rawSession;
    } catch (e) {
        console.error('❌ Session không parse được:', e.message);
        console.log('Raw value type:', typeof rawSession);
        console.log('Raw value (first 200 chars):', String(rawSession).substring(0, 200));
        console.log('========== 🔍 AUTH DEBUG END ==========');
        return;
    }

    console.log('Session keys:', Object.keys(session));
    console.log('Has access_token:', !!session.access_token);
    console.log('Has refresh_token:', !!session.refresh_token);
    console.log('access_token length:', session.access_token?.length || 0);
    console.log('refresh_token length:', session.refresh_token?.length || 0);

    // STEP 2: Decode JWT
    console.log('\n--- STEP 2: JWT Decode ---');
    const token = session.access_token;
    if (!token) {
        console.error('❌ access_token rỗng!');
        console.log('========== 🔍 AUTH DEBUG END ==========');
        return;
    }

    const parts = token.split('.');
    console.log('JWT parts count:', parts.length);

    if (parts.length !== 3) {
        console.error('❌ Token KHÔNG phải JWT hợp lệ (phải có 3 phần)');
        console.log('Token (first 100 chars):', token.substring(0, 100));
        console.log('========== 🔍 AUTH DEBUG END ==========');
        return;
    }

    let payload;
    try {
        payload = JSON.parse(atob(parts[1]));
    } catch (e) {
        console.error('❌ Không decode được JWT payload:', e.message);
        console.log('========== 🔍 AUTH DEBUG END ==========');
        return;
    }

    const now = Math.floor(Date.now() / 1000);
    const ttl = (payload.exp || 0) - now;
    const issuedAge = now - (payload.iat || 0);

    console.log('JWT Payload:');
    console.log('  sub (user ID):', payload.sub);
    console.log('  role:', payload.role);
    console.log('  iss (issuer):', payload.iss);
    console.log('  aud (audience):', payload.aud);
    console.log('  exp (expires at):', payload.exp, '→', new Date((payload.exp || 0) * 1000).toISOString());
    console.log('  iat (issued at):', payload.iat, '→', new Date((payload.iat || 0) * 1000).toISOString());
    console.log('  now (current):', now, '→', new Date(now * 1000).toISOString());
    console.log('  TTL (seconds remaining):', ttl);
    console.log('  Token age (seconds since issued):', issuedAge);
    console.log('  ⚡ EXPIRED:', ttl <= 0 ? '❌ YES — TOKEN ĐÃ HẾT HẠN' : `✅ NO — còn ${ttl}s`);

    // Check session.expires_at vs JWT exp
    if (session.expires_at) {
        const sessionTtl = session.expires_at - now;
        console.log('\n  session.expires_at:', session.expires_at, '→', new Date(session.expires_at * 1000).toISOString());
        console.log('  session.expires_at TTL:', sessionTtl, 's');
        if (Math.abs(sessionTtl - ttl) > 10) {
            console.warn('  ⚠️ MISMATCH: session.expires_at và JWT exp KHÁC NHAU!');
            console.warn('  session says TTL:', sessionTtl, 's, JWT says TTL:', ttl, 's');
        }
    }

    // STEP 3: Test Edge Function call
    console.log('\n--- STEP 3: Test Edge Function ---');
    const SUPABASE_URL = 'https://lluidqwmyxuonvmcansp.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxsdWlkcXdteXh1b252bWNhbnNwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg5ODkxNjMsImV4cCI6MjA4NDU2NTE2M30.mXg9_pJ4igSn4LeVwcvT4tlEMoRFY54nSdNbEnzp734';

    console.log('Calling Edge Function with token (TTL:', ttl, 's)...');

    try {
        const testResponse = await fetch(`${SUPABASE_URL}/functions/v1/process-tryon`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json',
                'apikey': SUPABASE_ANON_KEY
            },
            body: JSON.stringify({ test: true }) // minimal body just to test auth
        });

        console.log('Response status:', testResponse.status);
        const responseText = await testResponse.text();
        console.log('Response body:', responseText.substring(0, 500));

        if (testResponse.status === 401) {
            console.error('❌ Edge Function trả 401 — Token bị reject');

            // Parse error to check exact message
            try {
                const errorJson = JSON.parse(responseText);
                console.log('Error code:', errorJson.code);
                console.log('Error message:', errorJson.message || errorJson.error);
                console.log('Error detail:', errorJson.detail || 'N/A');
            } catch (_) { }

            if (ttl > 0) {
                console.error('⚠️ QUAN TRỌNG: Token CHƯA hết hạn (TTL:', ttl, 's) nhưng vẫn bị 401!');
                console.error('→ Có thể: JWT secret đã thay đổi, hoặc token bị revoke, hoặc Supabase project issue');
            } else {
                console.error('→ Token đã hết hạn (TTL:', ttl, 's) — cần refresh');
            }
        } else if (testResponse.status === 400) {
            console.log('✅ AUTH OK! (400 = Edge Function nhận request nhưng thiếu data — auth hoạt động)');
        } else if (testResponse.status === 200) {
            console.log('✅ AUTH OK! Edge Function trả 200');
        } else {
            console.log('Response status khác:', testResponse.status);
        }
    } catch (fetchErr) {
        console.error('❌ Fetch failed:', fetchErr.message);
    }

    // STEP 4: Test refresh
    console.log('\n--- STEP 4: Test Refresh Token ---');
    console.log('Attempting supabase.auth.refreshSession()...');

    try {
        // Import supabase from config
        const { supabase } = await import('./extension/config.js');

        // Check current session in memory
        const { data: currentSession } = await supabase.auth.getSession();
        console.log('Supabase memory session exists:', !!currentSession.session);
        if (currentSession.session) {
            const memTtl = (currentSession.session.expires_at || 0) - Math.floor(Date.now() / 1000);
            console.log('Memory session TTL:', memTtl, 's');
        }

        // Try refresh
        const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError) {
            console.error('❌ refreshSession failed:', refreshError.message);
            console.error('Error name:', refreshError.name);
            console.error('Error status:', refreshError.status);
        } else if (refreshData.session) {
            const newTtl = (refreshData.session.expires_at || 0) - Math.floor(Date.now() / 1000);
            console.log('✅ refreshSession succeeded!');
            console.log('New token TTL:', newTtl, 's');
            console.log('New token prefix:', refreshData.session.access_token.substring(0, 30) + '...');

            // Test Edge Function with new token
            console.log('\nTesting Edge Function with NEW token...');
            const testResponse2 = await fetch(`${SUPABASE_URL}/functions/v1/process-tryon`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${refreshData.session.access_token}`,
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_ANON_KEY
                },
                body: JSON.stringify({ test: true })
            });
            console.log('New token → Response status:', testResponse2.status);
            if (testResponse2.status === 401) {
                console.error('❌ MỚI REFRESH VẪN BỊ 401! → Vấn đề KHÔNG phải token expired');
                console.error('→ Kiểm tra: JWT secret trên Supabase Dashboard có bị thay đổi không?');
            } else {
                console.log('✅ New token works! The issue was token expiry.');
            }
        } else {
            console.error('❌ refreshSession returned no session and no error');
        }
    } catch (importErr) {
        console.error('❌ Cannot import supabase:', importErr.message);
        console.log('Trying manual refresh with refresh_token...');

        // Manual refresh via REST API
        try {
            const refreshResponse = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_ANON_KEY
                },
                body: JSON.stringify({ refresh_token: session.refresh_token })
            });
            console.log('Manual refresh status:', refreshResponse.status);
            const refreshBody = await refreshResponse.text();
            console.log('Manual refresh response:', refreshBody.substring(0, 500));
        } catch (manualErr) {
            console.error('Manual refresh failed:', manualErr.message);
        }
    }

    console.log('\n========== 🔍 AUTH DEBUG END ==========');
})();
