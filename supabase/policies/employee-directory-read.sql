-- Read-only access for active permit users to select active collaborators.
-- This policy is required by the capataz request form employee selector.
grant select on table public.employee_directory to authenticated;

drop policy if exists "permit users read active employee directory" on public.employee_directory;

create policy "permit users read active employee directory"
on public.employee_directory
for select
to authenticated
using (
  is_active = true
  and (select private.current_permit_role()) in ('capataz', 'rrhh')
);
