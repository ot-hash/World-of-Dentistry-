DROP POLICY IF EXISTS "Dentists revoke own scoped blocks" ON public.user_blocks;
CREATE POLICY "Dentists revoke own scoped blocks" ON public.user_blocks
FOR UPDATE TO authenticated
USING (
  scope='dentist_patient'
  AND blocker_user_id=(SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.dentists d WHERE d.id=dentist_id AND d.user_id=(SELECT auth.uid()))
)
WITH CHECK (
  scope='dentist_patient'
  AND blocker_user_id=(SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.dentists d WHERE d.id=dentist_id AND d.user_id=(SELECT auth.uid()))
);