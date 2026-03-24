-- Rate limiting table for per-user request throttling
-- Tracks timestamps of actions to enforce limits (e.g., 3 try-ons/min, 20/hour)
CREATE TABLE IF NOT EXISTS public.rate_limits (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL DEFAULT 'tryon',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for fast lookups: user + action + time range
CREATE INDEX idx_rate_limits_user_action_time 
  ON public.rate_limits(user_id, action, created_at DESC);

-- Auto-cleanup: delete entries older than 24 hours (run via pg_cron or manually)
-- This keeps the table small even with high traffic
CREATE OR REPLACE FUNCTION cleanup_old_rate_limits()
RETURNS void AS $$
BEGIN
  DELETE FROM public.rate_limits WHERE created_at < now() - interval '24 hours';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RLS: Service role only (Edge Functions use service role key)
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Rate check function: returns remaining count and whether request is allowed
CREATE OR REPLACE FUNCTION check_rate_limit(
  p_user_id UUID,
  p_action TEXT DEFAULT 'tryon',
  p_limit INTEGER DEFAULT 3,
  p_window_seconds INTEGER DEFAULT 60
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, retry_after_seconds INTEGER) AS $$
DECLARE
  v_count INTEGER;
  v_oldest TIMESTAMPTZ;
  v_window INTERVAL;
BEGIN
  v_window := (p_window_seconds || ' seconds')::INTERVAL;
  
  -- Count requests in current window
  SELECT COUNT(*), MIN(created_at)
  INTO v_count, v_oldest
  FROM public.rate_limits
  WHERE user_id = p_user_id
    AND action = p_action
    AND created_at > now() - v_window;
  
  IF v_count < p_limit THEN
    -- Allowed: record this request
    INSERT INTO public.rate_limits (user_id, action) VALUES (p_user_id, p_action);
    RETURN QUERY SELECT 
      true::BOOLEAN,
      (p_limit - v_count - 1)::INTEGER,
      0::INTEGER;
  ELSE
    -- Denied: calculate retry_after
    RETURN QUERY SELECT 
      false::BOOLEAN,
      0::INTEGER,
      GREATEST(1, EXTRACT(EPOCH FROM (v_oldest + v_window - now()))::INTEGER);
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
