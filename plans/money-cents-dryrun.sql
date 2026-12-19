-- Dry run: money in whole cents (20261219195146_money_cents.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: bigint cents columns beside each money column, check constraints,
--   private.money_pair, private.align_money, private.sync_money_cents,
--   before-row sync triggers, record_invoice_payment(bigint) ,
--   compute_instructor_pay_cents, member_hourly_rate_cents.
--   package_catalog_desk gains price_cents.
-- Replaces: the dollar RPCs (they become wrappers), svc_qbo_apply_entity,
--   svc_qbo_mark_deleted, svc_qbo_claim_jobs, join_school_with_code.
-- Drops: nothing. Dollar columns stay until plans/b05-contract-later.sql.
-- Grants: execute on the new RPCs to authenticated. anon and public stay revoked.
--   Table select on school_members is revoked from authenticated and re-granted
--   on every column except hourly_rate and hourly_rate_cents.

begin;

-- Money in whole cents (B05, expand). Dollar columns stay until F09.
-- A before-row trigger copies either side onto the other. Cents win when both change.
-- student_packages has no price column, so it gets no price_cents column.
-- distance_miles, instructor_multiplier, hours, and quantity are not money.

create type private.money_pair as (dollar numeric, cents bigint);

-- p_nullable: hourly_rate may be null. Other money columns are not.
create or replace function private.align_money(
  p_op text,
  p_dollar numeric,
  p_cents bigint,
  p_old_dollar numeric,
  p_old_cents bigint,
  p_nullable boolean
) returns private.money_pair
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_dollar numeric := p_dollar;
  v_cents bigint := p_cents;
begin
  if p_op = 'INSERT' then
    if p_nullable and p_cents is null and p_dollar is null then
      return row(null, null)::private.money_pair;
    elsif p_cents is null
       or (not p_nullable and p_cents = 0 and p_dollar is not null and p_dollar is distinct from 0) then
      v_cents := round(coalesce(p_dollar, 0) * 100)::bigint;
    else
      v_cents := p_cents;
    end if;
    v_dollar := v_cents::numeric / 100;
  elsif v_cents is distinct from p_old_cents and v_dollar is not distinct from p_old_dollar then
    v_dollar := case when v_cents is null then null else v_cents::numeric / 100 end;
  elsif v_dollar is distinct from p_old_dollar and v_cents is not distinct from p_old_cents then
    v_cents := case when v_dollar is null then null else round(v_dollar * 100)::bigint end;
    v_dollar := case when v_cents is null then null else v_cents::numeric / 100 end;
  elsif v_cents is distinct from p_old_cents and v_dollar is distinct from p_old_dollar then
    v_dollar := case when v_cents is null then null else v_cents::numeric / 100 end;
  end if;
  return row(v_dollar, v_cents)::private.money_pair;
end;
$$;

revoke all on function private.align_money(text, numeric, bigint, numeric, bigint, boolean)
  from public, anon, authenticated;

create or replace function private.sync_money_cents()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pair private.money_pair;
begin
  if tg_table_name = 'students' then
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.balance, new.balance_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.balance, new.balance_cents, old.balance, old.balance_cents, false);
    end if;
    new.balance := pair.dollar;
    new.balance_cents := pair.cents;

  elsif tg_table_name = 'package_catalog' then
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.price, new.price_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.price, new.price_cents, old.price, old.price_cents, false);
    end if;
    new.price := pair.dollar;
    new.price_cents := pair.cents;

  elsif tg_table_name = 'school_members' then
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.hourly_rate, new.hourly_rate_cents, null, null, true);
    else
      pair := private.align_money(tg_op, new.hourly_rate, new.hourly_rate_cents, old.hourly_rate, old.hourly_rate_cents, true);
    end if;
    new.hourly_rate := pair.dollar;
    new.hourly_rate_cents := pair.cents;

  elsif tg_table_name = 'invoices' then
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.subtotal, new.subtotal_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.subtotal, new.subtotal_cents, old.subtotal, old.subtotal_cents, false);
    end if;
    new.subtotal := pair.dollar;
    new.subtotal_cents := pair.cents;
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.tax, new.tax_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.tax, new.tax_cents, old.tax, old.tax_cents, false);
    end if;
    new.tax := pair.dollar;
    new.tax_cents := pair.cents;
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.total, new.total_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.total, new.total_cents, old.total, old.total_cents, false);
    end if;
    new.total := pair.dollar;
    new.total_cents := pair.cents;
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.balance, new.balance_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.balance, new.balance_cents, old.balance, old.balance_cents, false);
    end if;
    new.balance := pair.dollar;
    new.balance_cents := pair.cents;

  elsif tg_table_name = 'invoice_lines' then
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.unit_price, new.unit_price_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.unit_price, new.unit_price_cents, old.unit_price, old.unit_price_cents, false);
    end if;
    new.unit_price := pair.dollar;
    new.unit_price_cents := pair.cents;
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.amount, new.amount_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.amount, new.amount_cents, old.amount, old.amount_cents, false);
    end if;
    new.amount := pair.dollar;
    new.amount_cents := pair.cents;

  elsif tg_table_name = 'payments' then
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.amount, new.amount_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.amount, new.amount_cents, old.amount, old.amount_cents, false);
    end if;
    new.amount := pair.dollar;
    new.amount_cents := pair.cents;

  elsif tg_table_name = 'instructor_pay_runs' then
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.rate, new.rate_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.rate, new.rate_cents, old.rate, old.rate_cents, false);
    end if;
    new.rate := pair.dollar;
    new.rate_cents := pair.cents;
    if tg_op = 'INSERT' then
      pair := private.align_money(tg_op, new.amount, new.amount_cents, null, null, false);
    else
      pair := private.align_money(tg_op, new.amount, new.amount_cents, old.amount, old.amount_cents, false);
    end if;
    new.amount := pair.dollar;
    new.amount_cents := pair.cents;
  end if;
  return new;
end;
$$;

revoke all on function private.sync_money_cents() from public, anon, authenticated;

alter table public.students add column balance_cents bigint;
alter table public.package_catalog add column price_cents bigint;
alter table public.school_members add column hourly_rate_cents bigint;
alter table public.invoices
  add column subtotal_cents bigint,
  add column tax_cents bigint,
  add column total_cents bigint,
  add column balance_cents bigint;
alter table public.invoice_lines
  add column unit_price_cents bigint,
  add column amount_cents bigint;
alter table public.payments add column amount_cents bigint;
alter table public.instructor_pay_runs
  add column rate_cents bigint,
  add column amount_cents bigint;

update public.students set balance_cents = round(balance * 100)::bigint;
update public.package_catalog set price_cents = round(price * 100)::bigint;
update public.school_members
   set hourly_rate_cents = round(hourly_rate * 100)::bigint
 where hourly_rate is not null;
update public.invoices
   set subtotal_cents = round(subtotal * 100)::bigint,
       tax_cents = round(tax * 100)::bigint,
       total_cents = round(total * 100)::bigint,
       balance_cents = round(balance * 100)::bigint;
update public.invoice_lines
   set unit_price_cents = round(unit_price * 100)::bigint,
       amount_cents = round(amount * 100)::bigint;
update public.payments set amount_cents = round(amount * 100)::bigint;
update public.instructor_pay_runs
   set rate_cents = round(rate * 100)::bigint,
       amount_cents = round(amount * 100)::bigint;

alter table public.students
  alter column balance_cents set not null,
  alter column balance_cents set default 0;
alter table public.package_catalog
  alter column price_cents set not null,
  alter column price_cents set default 0;
alter table public.invoices
  alter column subtotal_cents set not null,
  alter column subtotal_cents set default 0,
  alter column tax_cents set not null,
  alter column tax_cents set default 0,
  alter column total_cents set not null,
  alter column total_cents set default 0,
  alter column balance_cents set not null,
  alter column balance_cents set default 0;
alter table public.invoice_lines
  alter column unit_price_cents set not null,
  alter column unit_price_cents set default 0,
  alter column amount_cents set not null,
  alter column amount_cents set default 0;
alter table public.payments
  alter column amount_cents set not null,
  alter column amount_cents set default 0;
alter table public.instructor_pay_runs
  alter column rate_cents set not null,
  alter column rate_cents set default 0,
  alter column amount_cents set not null,
  alter column amount_cents set default 0;

alter table public.students
  add constraint students_balance_cents_nonneg check (balance_cents >= 0);
alter table public.package_catalog
  add constraint package_catalog_price_cents_nonneg check (price_cents >= 0);
alter table public.school_members
  add constraint school_members_hourly_rate_cents_nonneg
  check (hourly_rate_cents is null or hourly_rate_cents >= 0);
alter table public.invoices
  add constraint invoices_subtotal_cents_nonneg check (subtotal_cents >= 0),
  add constraint invoices_tax_cents_nonneg check (tax_cents >= 0),
  add constraint invoices_total_cents_nonneg check (total_cents >= 0),
  add constraint invoices_balance_cents_nonneg check (balance_cents >= 0),
  add constraint invoices_balance_cents_lte_total check (balance_cents <= total_cents);
alter table public.invoice_lines
  add constraint invoice_lines_unit_price_cents_nonneg check (unit_price_cents >= 0),
  add constraint invoice_lines_amount_cents_nonneg check (amount_cents >= 0);
alter table public.payments
  add constraint payments_amount_cents_pos check (amount_cents > 0);
alter table public.instructor_pay_runs
  add constraint instructor_pay_runs_rate_cents_nonneg check (rate_cents >= 0),
  add constraint instructor_pay_runs_amount_cents_nonneg check (amount_cents >= 0);

comment on column public.students.balance_cents is 'Whole cents. Kept equal to balance until F09.';
comment on column public.package_catalog.price_cents is 'Whole cents. Kept equal to price until F09.';
comment on column public.school_members.hourly_rate_cents is 'Whole cents. Null when hourly_rate is null.';
comment on column public.invoices.subtotal_cents is 'Whole cents. Kept equal to subtotal until F09.';
comment on column public.invoices.tax_cents is 'Whole cents. Kept equal to tax until F09.';
comment on column public.invoices.total_cents is 'Whole cents. Kept equal to total until F09.';
comment on column public.invoices.balance_cents is 'Whole cents. Kept equal to balance until F09.';
comment on column public.invoice_lines.unit_price_cents is 'Whole cents. Kept equal to unit_price until F09.';
comment on column public.invoice_lines.amount_cents is 'Whole cents. Kept equal to amount until F09.';
comment on column public.payments.amount_cents is 'Whole cents. Kept equal to amount until F09.';
comment on column public.instructor_pay_runs.rate_cents is 'Whole cents per hour. Kept equal to rate until F09.';
comment on column public.instructor_pay_runs.amount_cents is 'Whole cents. Kept equal to amount until F09.';

create trigger students_sync_cents
  before insert or update on public.students
  for each row execute function private.sync_money_cents();
create trigger package_catalog_sync_cents
  before insert or update on public.package_catalog
  for each row execute function private.sync_money_cents();
create trigger school_members_sync_cents
  before insert or update on public.school_members
  for each row execute function private.sync_money_cents();
create trigger invoices_sync_cents
  before insert or update on public.invoices
  for each row execute function private.sync_money_cents();
create trigger invoice_lines_sync_cents
  before insert or update on public.invoice_lines
  for each row execute function private.sync_money_cents();
create trigger payments_sync_cents
  before insert or update on public.payments
  for each row execute function private.sync_money_cents();
create trigger instructor_pay_runs_sync_cents
  before insert or update on public.instructor_pay_runs
  for each row execute function private.sync_money_cents();

-- A column revoke cannot undo the table select from 20261019175634_schools.sql.
-- Take the table grant back and return every column except the two rates.
-- Pay callers read the rate through the definer RPCs below.
revoke select on table public.school_members from authenticated;
grant select (
  school_id,
  user_id,
  role,
  access,
  color,
  license_expires,
  created_at
) on table public.school_members to authenticated;
grant select (hourly_rate_cents) on table public.school_members to service_role;

create or replace view public.package_catalog_desk
with (security_invoker = true)
as
select
  c.id,
  c.school_id,
  c.name,
  c.hours,
  case
    when c.school_id in (select private.pay_school_ids()) then c.price
    else null::numeric
  end as price,
  c.kind,
  c.active,
  case
    when c.school_id in (select private.pay_school_ids()) then c.price_cents
    else null::bigint
  end as price_cents
from public.package_catalog c;

comment on view public.package_catalog_desk is
  'Desk-safe package catalog; price and price_cents only when the caller has pay access.';

-- Payment in whole cents. The numeric overload below is the deprecated dollar wrapper.
create or replace function public.record_invoice_payment(
  p_school_id uuid,
  p_customer_id uuid,
  p_invoice_id uuid,
  p_student_id uuid,
  p_amount_cents bigint,
  p_method text default 'cash',
  p_reference text default '',
  p_received_on date default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_left bigint;
begin
  if p_school_id not in (select private.pay_school_ids()) then
    raise exception 'Not allowed';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Amount required';
  end if;
  insert into public.payments (
    school_id, customer_id, invoice_id, student_id, amount_cents, method, reference, received_on
  ) values (
    p_school_id, p_customer_id, p_invoice_id, p_student_id, p_amount_cents,
    coalesce(nullif(trim(p_method), ''), 'cash'),
    coalesce(p_reference, ''),
    coalesce(p_received_on, current_date)
  ) returning id into v_id;

  if p_invoice_id is not null then
    update public.invoices i
      set balance_cents = greatest(0, i.balance_cents - p_amount_cents),
          status = case
            when greatest(0, i.balance_cents - p_amount_cents) = 0 then 'paid'
            when greatest(0, i.balance_cents - p_amount_cents) < i.total_cents then 'partially_paid'
            else i.status
          end,
          sync_status = case when i.sync_status = 'synced' then 'pending' else i.sync_status end
      where i.id = p_invoice_id and i.school_id = p_school_id
      returning balance_cents into v_left;
  end if;
  return v_id;
end;
$$;

revoke all on function public.record_invoice_payment(uuid, uuid, uuid, uuid, bigint, text, text, date)
  from public, anon;
grant execute on function public.record_invoice_payment(uuid, uuid, uuid, uuid, bigint, text, text, date)
  to authenticated;

comment on function public.record_invoice_payment(uuid, uuid, uuid, uuid, bigint, text, text, date) is
  'Records a payment in whole cents and reduces the invoice balance by the same number of cents.';

create or replace function public.record_invoice_payment(
  p_school_id uuid,
  p_customer_id uuid,
  p_invoice_id uuid,
  p_student_id uuid,
  p_amount numeric,
  p_method text default 'cash',
  p_reference text default '',
  p_received_on date default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.record_invoice_payment(
    p_school_id, p_customer_id, p_invoice_id, p_student_id,
    round(p_amount * 100)::bigint,
    p_method, p_reference, p_received_on
  );
end;
$$;

comment on function public.record_invoice_payment(uuid, uuid, uuid, uuid, numeric, text, text, date) is
  'Deprecated. Dollars in, converted to cents. The desk uses this until F09. Use the bigint p_amount_cents overload.';

create or replace function public.compute_instructor_pay_cents(
  p_school_id uuid,
  p_period_start date,
  p_period_end date
) returns table (
  instructor_id uuid,
  hours numeric,
  rate_cents bigint,
  amount_cents bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_school_id not in (select private.pay_school_ids()) then
    raise exception 'Not allowed';
  end if;
  return query
  select
    l.instructor_id,
    round((sum(extract(epoch from (l.end_at - l.start_at)) / 3600.0))::numeric, 2) as hours,
    coalesce(m.hourly_rate_cents, 0) as rate_cents,
    round(
      (sum(extract(epoch from (l.end_at - l.start_at)) / 3600.0) * coalesce(m.hourly_rate_cents, 0))::numeric
    )::bigint as amount_cents
  from public.lessons l
  join public.school_members m
    on m.school_id = l.school_id and m.user_id = l.instructor_id
  where l.school_id = p_school_id
    and l.status = 'taught'
    and l.start_at::date >= p_period_start
    and l.start_at::date <= p_period_end
  group by l.instructor_id, m.hourly_rate_cents;
end;
$$;

revoke all on function public.compute_instructor_pay_cents(uuid, date, date) from public, anon;
grant execute on function public.compute_instructor_pay_cents(uuid, date, date) to authenticated;

comment on function public.compute_instructor_pay_cents(uuid, date, date) is
  'Taught hours times hourly_rate_cents. Hours stay numeric. Rate and amount are whole cents.';

create or replace function public.compute_instructor_pay(
  p_school_id uuid,
  p_period_start date,
  p_period_end date
) returns table (
  instructor_id uuid,
  hours numeric,
  rate numeric,
  amount numeric
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  select
    c.instructor_id,
    c.hours,
    (c.rate_cents::numeric / 100),
    (c.amount_cents::numeric / 100)
  from public.compute_instructor_pay_cents(p_school_id, p_period_start, p_period_end) c;
end;
$$;

comment on function public.compute_instructor_pay(uuid, date, date) is
  'Deprecated. Returns dollars converted from compute_instructor_pay_cents. Removed after F09.';

create or replace function public.member_hourly_rate_cents(p_school_id uuid, p_user_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  c bigint;
begin
  if p_school_id not in (select private.pay_school_ids()) then
    return null;
  end if;
  select m.hourly_rate_cents into c
    from public.school_members m
   where m.school_id = p_school_id and m.user_id = p_user_id;
  return c;
end;
$$;

revoke all on function public.member_hourly_rate_cents(uuid, uuid) from public, anon;
grant execute on function public.member_hourly_rate_cents(uuid, uuid) to authenticated;

comment on function public.member_hourly_rate_cents(uuid, uuid) is
  'Hourly rate in whole cents for a pay caller. Null without pay access, or when no rate is set.';

create or replace function public.member_hourly_rate(p_school_id uuid, p_user_id uuid)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  c bigint;
begin
  c := public.member_hourly_rate_cents(p_school_id, p_user_id);
  if c is null then
    return null;
  end if;
  return c::numeric / 100;
end;
$$;

comment on function public.member_hourly_rate(uuid, uuid) is
  'Deprecated. Returns dollars converted from member_hourly_rate_cents. Removed after F09.';

-- assign_student_package and add_student copy hours, not a price.
-- student_packages is not priced, so those RPCs have no cents argument.

-- QuickBooks pull: TotalAmt, Balance, and TotalTax are already whole cents.
-- qbo-sync and qbo-webhook convert dollars before calling this.
create or replace function public.svc_qbo_apply_entity(p_school_id uuid, p_entity text, p_obj jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  qid text := p_obj ->> 'Id';
  tok text := p_obj ->> 'SyncToken';
  upd timestamptz := nullif(p_obj #>> '{MetaData,LastUpdatedTime}', '')::timestamptz;
  cust uuid;
  out_id uuid;
  inv uuid;
  v_total bigint;
  v_balance bigint;
  v_tax bigint;
  v_paid bigint;
begin
  if qid is null then raise exception 'QuickBooks object has no Id'; end if;

  if p_entity = 'customer' then
    insert into public.billing_customers (school_id, display_name, email, phone, active, qbo_customer_id,
                                          qbo_sync_token, qbo_updated_at, sync_status)
    values (p_school_id, left(coalesce(p_obj ->> 'DisplayName', 'Customer ' || qid), 100),
            coalesce(p_obj #>> '{PrimaryEmailAddr,Address}', ''), coalesce(p_obj #>> '{PrimaryPhone,FreeFormNumber}', ''),
            coalesce((p_obj ->> 'Active')::boolean, true), qid, tok, upd, 'synced')
    on conflict (school_id, qbo_customer_id) do update set
      display_name = excluded.display_name, email = excluded.email, phone = excluded.phone, active = excluded.active,
      qbo_sync_token = excluded.qbo_sync_token, qbo_updated_at = excluded.qbo_updated_at, sync_status = 'synced', sync_error = null
      where public.billing_customers.qbo_updated_at is null or excluded.qbo_updated_at >= public.billing_customers.qbo_updated_at
    returning id into out_id;

  elsif p_entity = 'invoice' then
    v_total := coalesce(nullif(p_obj ->> 'TotalAmt', '')::bigint, 0);
    v_balance := coalesce(nullif(p_obj ->> 'Balance', '')::bigint, 0);
    v_tax := coalesce(nullif(p_obj #>> '{TxnTaxDetail,TotalTax}', '')::bigint, 0);
    select id into cust from public.billing_customers
     where school_id = p_school_id and qbo_customer_id = p_obj #>> '{CustomerRef,value}';
    if cust is null then
      insert into public.billing_customers (school_id, display_name, qbo_customer_id, sync_status)
      values (p_school_id, left(coalesce(p_obj #>> '{CustomerRef,name}', 'Customer'), 100), p_obj #>> '{CustomerRef,value}', 'synced')
      returning id into cust;
    end if;
    insert into public.invoices (school_id, customer_id, student_id, doc_number, txn_date, due_date, currency,
                                 total_cents, balance_cents, tax_cents, subtotal_cents, status,
                                 qbo_invoice_id, qbo_sync_token, qbo_updated_at, sync_status)
    values (p_school_id, cust, (select student_id from public.billing_customers where id = cust),
            p_obj ->> 'DocNumber', coalesce((p_obj ->> 'TxnDate')::date, current_date), (p_obj ->> 'DueDate')::date,
            coalesce(p_obj #>> '{CurrencyRef,value}', 'USD'),
            v_total, v_balance, v_tax, v_total - v_tax,
            case when v_balance = 0 then 'paid'
                 when v_balance < v_total then 'partially_paid'
                 else 'open' end,
            qid, tok, upd, 'synced')
    on conflict (school_id, qbo_invoice_id) do update set
      customer_id = excluded.customer_id, doc_number = excluded.doc_number, txn_date = excluded.txn_date,
      due_date = excluded.due_date, total_cents = excluded.total_cents, balance_cents = excluded.balance_cents,
      tax_cents = excluded.tax_cents, subtotal_cents = excluded.subtotal_cents,
      status = case when public.invoices.status = 'void' then 'void' else excluded.status end,
      qbo_sync_token = excluded.qbo_sync_token, qbo_updated_at = excluded.qbo_updated_at, sync_status = 'synced', sync_error = null
      where public.invoices.qbo_updated_at is null or excluded.qbo_updated_at >= public.invoices.qbo_updated_at
    returning id into out_id;

  elsif p_entity = 'payment' then
    v_paid := greatest(coalesce(nullif(p_obj ->> 'TotalAmt', '')::bigint, 0), 1);
    select id into cust from public.billing_customers
     where school_id = p_school_id and qbo_customer_id = p_obj #>> '{CustomerRef,value}';
    if cust is null then
      insert into public.billing_customers (school_id, display_name, qbo_customer_id, sync_status)
      values (p_school_id, left(coalesce(p_obj #>> '{CustomerRef,name}', 'Customer'), 100), p_obj #>> '{CustomerRef,value}', 'synced')
      returning id into cust;
    end if;
    select i.id into inv from public.invoices i
     where i.school_id = p_school_id
       and i.qbo_invoice_id = (select l #>> '{LinkedTxn,0,TxnId}' from jsonb_array_elements(coalesce(p_obj -> 'Line', '[]'::jsonb)) l
                                where l #>> '{LinkedTxn,0,TxnType}' = 'Invoice' limit 1);
    insert into public.payments (school_id, customer_id, invoice_id, student_id, amount_cents, received_on, reference,
                                 qbo_payment_id, qbo_sync_token, qbo_updated_at, sync_status)
    values (p_school_id, cust, inv, (select student_id from public.billing_customers where id = cust),
            v_paid,
            coalesce((p_obj ->> 'TxnDate')::date, current_date), left(coalesce(p_obj ->> 'PaymentRefNum', ''), 100),
            qid, tok, upd, 'synced')
    on conflict (school_id, qbo_payment_id) do update set
      customer_id = excluded.customer_id, invoice_id = excluded.invoice_id, amount_cents = excluded.amount_cents,
      received_on = excluded.received_on, reference = excluded.reference,
      qbo_sync_token = excluded.qbo_sync_token, qbo_updated_at = excluded.qbo_updated_at, sync_status = 'synced', sync_error = null
      where public.payments.qbo_updated_at is null or excluded.qbo_updated_at >= public.payments.qbo_updated_at
    returning id into out_id;
  else
    raise exception 'Unknown entity %', p_entity;
  end if;
  return out_id;
end;
$$;

comment on function public.svc_qbo_apply_entity(uuid, text, jsonb) is
  'Applies a QuickBooks entity whose money fields are already whole cents.';

create or replace function public.svc_qbo_mark_deleted(p_school_id uuid, p_entity text, p_qbo_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_entity = 'invoice' then
    update public.invoices set status = 'void', balance_cents = 0
     where school_id = p_school_id and qbo_invoice_id = p_qbo_id;
  elsif p_entity = 'customer' then
    update public.billing_customers set active = false where school_id = p_school_id and qbo_customer_id = p_qbo_id;
  elsif p_entity = 'payment' then
    delete from public.payments where school_id = p_school_id and qbo_payment_id = p_qbo_id;
  end if;
end;
$$;

-- Push payloads expose cents only. The edge divides by 100 for QuickBooks.
create or replace function public.svc_qbo_claim_jobs(p_limit int default 20)
returns table (id uuid, school_id uuid, direction text, entity text, local_id uuid, qbo_id text, attempts int, payload jsonb)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with due as (
    select j.id from private.qbo_sync_jobs j
     where j.status in ('queued', 'failed') and j.next_attempt_at <= now()
        or (j.status = 'running' and j.locked_until < now())
     order by j.next_attempt_at
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
     for update skip locked
  ), upd as (
    update private.qbo_sync_jobs j
       set status = 'running', attempts = j.attempts + 1, locked_until = now() + interval '5 minutes', updated_at = now()
      from due where j.id = due.id
    returning j.*
  )
  select u.id, u.school_id, u.direction, u.entity, u.local_id, u.qbo_id, u.attempts,
         case when u.direction = 'push' and u.entity = 'customer' then
                (select to_jsonb(c) from public.billing_customers c where c.id = u.local_id)
              when u.direction = 'push' and u.entity = 'invoice' then
                (select (to_jsonb(i) - 'subtotal' - 'tax' - 'total' - 'balance') || jsonb_build_object(
                          'lines', coalesce((select jsonb_agg((to_jsonb(l) - 'unit_price' - 'amount') order by l.line_no)
                                               from public.invoice_lines l where l.invoice_id = i.id), '[]'::jsonb),
                          'customer_qbo_id', (select c.qbo_customer_id from public.billing_customers c where c.id = i.customer_id))
                   from public.invoices i where i.id = u.local_id)
              when u.direction = 'push' and u.entity = 'payment' then
                (select (to_jsonb(p) - 'amount') || jsonb_build_object(
                          'customer_qbo_id', (select c.qbo_customer_id from public.billing_customers c where c.id = p.customer_id),
                          'invoice_qbo_id', (select i.qbo_invoice_id from public.invoices i where i.id = p.invoice_id))
                   from public.payments p where p.id = u.local_id)
         end
    from upd u;
end;
$$;

-- Copy the school's balance in cents. The sync trigger fills the dollar column.
create or replace function public.join_school_with_code(p_student_id uuid, p_join_code text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  me public.students;
  ph public.students;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  if not private.is_student_or_family(p_student_id) then
    raise exception 'Student not found' using errcode = 'P0002';
  end if;
  if private.too_many_attempts('student_join') then return jsonb_build_object('status', 'rate_limited'); end if;

  select * into me from public.students where id = p_student_id for update;
  select * into ph from public.students
   where join_code = upper(regexp_replace(coalesce(p_join_code, ''), '[^A-Za-z0-9]', '', 'g'))
   for update;

  if ph.id is null or ph.school_id is null or ph.user_id is not null or ph.id = me.id then
    insert into private.code_attempts (user_id, kind, ok) values (uid, 'student_join', false);
    return jsonb_build_object('status', 'invalid');
  end if;
  insert into private.code_attempts (user_id, kind, ok) values (uid, 'student_join', true);
  if me.school_id is not distinct from ph.school_id then
    return jsonb_build_object('status', 'already_linked', 'school_id', me.school_id);
  end if;
  if exists (select 1 from public.drives where student_id = ph.id) then
    return jsonb_build_object('status', 'needs_school_link', 'your_code', me.join_code);
  end if;

  if exists (select 1 from public.student_packages where student_id = ph.id and status = 'active') then
    update public.student_packages set status = 'expired' where student_id = me.id and status = 'active';
  end if;
  update public.student_contacts  set student_id = me.id where student_id = ph.id;
  update public.student_packages  set student_id = me.id where student_id = ph.id;
  update public.student_checklist c set student_id = me.id
   where c.student_id = ph.id
     and not exists (select 1 from public.student_checklist x where x.student_id = me.id and x.item_key = c.item_key);
  update public.lessons           set student_id = me.id where student_id = ph.id;
  update public.billing_customers set student_id = me.id where student_id = ph.id;
  update public.invoices          set student_id = me.id where student_id = ph.id;
  update public.payments          set student_id = me.id where student_id = ph.id;
  update public.family_invites    set student_id = me.id where student_id = ph.id;
  update public.family_links f    set student_id = me.id
   where f.student_id = ph.id and not exists (select 1 from public.family_links x where x.student_id = me.id and x.user_id = f.user_id);
  update public.supervisors sp    set student_id = me.id
   where sp.student_id = ph.id
     and (sp.user_id is null or not exists (select 1 from public.supervisors x where x.student_id = me.id and x.user_id = sp.user_id));

  delete from public.students where id = ph.id;

  perform set_config('ll.join_via', 'school_code', true);
  update public.students set
    school_id = ph.school_id,
    instructor_id = ph.instructor_id,
    seat = ph.seat,
    permit_on = coalesce(me.permit_on, ph.permit_on),
    hour_goal = ph.hour_goal, night_goal = ph.night_goal,
    phone = case when me.phone = '' then ph.phone else me.phone end,
    pickup_address = case when me.pickup_address = '' then ph.pickup_address else me.pickup_address end,
    notes = ph.notes, balance_cents = ph.balance_cents,
    birthday = coalesce(me.birthday, ph.birthday),
    updated_at = now()
  where id = me.id;
  perform set_config('ll.join_via', '', true);

  return jsonb_build_object('status', 'ok', 'student_id', me.id, 'school_id', ph.school_id,
                            'school_name', (select name from public.schools where id = ph.school_id));
end;
$$;

-- Cents columns that this migration added.
select table_name, column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and column_name like '%\_cents' escape '\'
 order by table_name, column_name;

-- Dollar wrappers and the cents functions, side by side.
select p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in (
     'record_invoice_payment',
     'compute_instructor_pay',
     'compute_instructor_pay_cents',
     'member_hourly_rate',
     'member_hourly_rate_cents'
   )
 order by p.proname, args;

rollback;
