-- Chat participants may read and send messages only; message edits/deletions
-- are not part of the current product workflow.
revoke update, delete on public.appointment_messages from authenticated;
