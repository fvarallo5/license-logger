-- DO NOT APPLY until F09 is merged and the live project already has
-- 20261219195146_money_cents.sql (the expand).
--
-- This drops the dollar columns, the deprecated dollar wrappers, and the
-- sync triggers. It is not a migration. Nothing in supabase/migrations runs it.
--
-- Creates: a replacement package_catalog_desk without the dollar price.
-- Drops: dollar money columns, their checks, the sync triggers,
--   private.sync_money_cents(), private.align_money(...), private.money_pair,
--   the numeric record_invoice_payment overload, compute_instructor_pay(uuid, date, date),
--   and member_hourly_rate(uuid, uuid).
-- Patches: private.attention_rows so the overdue balance still reads as dollars
--   (cents / 100) after the dollar column is gone. The desk keeps seeing 200.00,
--   not 20000, until it switches to cents itself.
--
-- Run it as one transaction when the time comes. Do not run it in this build.

do $$
declare
  def text;
begin
  def := pg_get_functiondef('private.attention_rows(uuid)'::regprocedure);
  def := replace(def, 'i.balance', '(i.balance_cents::numeric / 100)');
  if def ~ 'i\.balance([^_]|$)' then
    raise exception 'attention_rows still reads invoices.balance';
  end if;
  execute def;
end $$;

drop view public.package_catalog_desk;
create view public.package_catalog_desk
with (security_invoker = true)
as
select
  c.id,
  c.school_id,
  c.name,
  c.hours,
  case
    when c.school_id in (select private.pay_school_ids()) then c.price_cents
    else null::bigint
  end as price_cents,
  c.kind,
  c.active
from public.package_catalog c;

revoke all on public.package_catalog_desk from public, anon;
grant select on public.package_catalog_desk to authenticated;
comment on view public.package_catalog_desk is
  'Desk-safe package catalog; price_cents only when the caller has pay access.';

drop trigger if exists students_sync_cents on public.students;
drop trigger if exists package_catalog_sync_cents on public.package_catalog;
drop trigger if exists school_members_sync_cents on public.school_members;
drop trigger if exists invoices_sync_cents on public.invoices;
drop trigger if exists invoice_lines_sync_cents on public.invoice_lines;
drop trigger if exists payments_sync_cents on public.payments;
drop trigger if exists instructor_pay_runs_sync_cents on public.instructor_pay_runs;

drop function private.sync_money_cents();
drop function private.align_money(text, numeric, bigint, numeric, bigint, boolean);
drop type private.money_pair;

drop function public.record_invoice_payment(uuid, uuid, uuid, uuid, numeric, text, text, date);
drop function public.compute_instructor_pay(uuid, date, date);
drop function public.member_hourly_rate(uuid, uuid);

alter table public.invoices drop constraint if exists invoices_check;
alter table public.invoices drop constraint if exists invoices_total_check;
alter table public.invoices drop constraint if exists invoices_balance_check;
alter table public.payments drop constraint if exists payments_amount_check;

alter table public.students drop column balance;
alter table public.package_catalog drop column price;
alter table public.school_members drop column hourly_rate;
alter table public.invoices
  drop column subtotal,
  drop column tax,
  drop column total,
  drop column balance;
alter table public.invoice_lines
  drop column unit_price,
  drop column amount;
alter table public.payments drop column amount;
alter table public.instructor_pay_runs
  drop column rate,
  drop column amount;
