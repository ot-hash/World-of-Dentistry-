CREATE OR REPLACE FUNCTION public.admin_set_user_suspension(p_user_id uuid,p_suspended boolean,p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_role text;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF p_user_id IS NULL OR p_user_id=(SELECT auth.uid()) THEN RAISE EXCEPTION 'Cannot suspend this account'; END IF;
  SELECT p.role INTO v_role FROM public.profiles p WHERE p.id=p_user_id FOR UPDATE;
  IF v_role IS NULL OR v_role NOT IN ('patient','dentist') THEN RAISE EXCEPTION 'Only patient or dentist accounts can be suspended'; END IF;
  IF p_suspended THEN
    IF p_reason IS NULL OR char_length(btrim(p_reason))<3 THEN RAISE EXCEPTION 'A suspension reason is required'; END IF;
    UPDATE public.profiles SET is_suspended=true,suspended_reason=btrim(p_reason),suspended_until=NULL,suspended_by=(SELECT auth.uid()) WHERE id=p_user_id;
    UPDATE public.user_blocks SET revoked_at=now(),revoked_by=(SELECT auth.uid())
      WHERE blocked_user_id=p_user_id AND scope='platform' AND revoked_at IS NULL;
    INSERT INTO public.user_blocks(blocker_user_id,blocked_user_id,scope,reason)
      VALUES((SELECT auth.uid()),p_user_id,'platform',btrim(p_reason));
  ELSE
    UPDATE public.profiles SET is_suspended=false,suspended_reason=NULL,suspended_until=NULL,suspended_by=NULL WHERE id=p_user_id;
    UPDATE public.user_blocks SET revoked_at=now(),revoked_by=(SELECT auth.uid())
      WHERE blocked_user_id=p_user_id AND scope='platform' AND revoked_at IS NULL;
  END IF;
  RETURN jsonb_build_object('success',true,'suspended',p_suspended,'user_id',p_user_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_set_user_suspension(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_suspension(uuid,boolean,text) TO authenticated;