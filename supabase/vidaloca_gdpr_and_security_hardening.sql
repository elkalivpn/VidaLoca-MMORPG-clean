-- 1. Align transaction_logs FK with prisma/schema.prisma for GDPR account deletion
ALTER TABLE public.transaction_logs
  DROP CONSTRAINT IF EXISTS "transaction_logs_playerId_fkey";
ALTER TABLE public.transaction_logs
  ADD CONSTRAINT "transaction_logs_playerId_fkey"
  FOREIGN KEY ("playerId") REFERENCES public.players(id)
  ON UPDATE CASCADE ON DELETE CASCADE;

-- 2. Fix Supabase Security Advisor lints (0011, 0028, 0029)
ALTER FUNCTION public.hook_mfa_verification_attempt(jsonb) SET search_path = '';
ALTER FUNCTION public.vidaloca_prevent_audit_mutation() SET search_path = '';
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
