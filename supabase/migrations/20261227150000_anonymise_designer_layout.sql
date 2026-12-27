create or replace function public.anonymise_customer(p_customer_id uuid, p_admin text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_email text;
begin
  select email into v_email
  from public.customers
  where id = p_customer_id and anonymised_at is null
  for update;

  if v_email is null then
    raise exception 'Customer not found or already anonymised';
  end if;

  update public.order_items
  set customization = customization - 'customerNotes' - 'customerPhotoUrl' - 'requestedText' - 'designerLayout'
  where customization is not null
    and order_id in (
      select id from public.orders
      where customer_id = p_customer_id or lower(customer_email) = v_email
    );

  update public.order_emails
  set recipient = 'redacted'
  where order_id in (
    select id from public.orders
    where customer_id = p_customer_id or lower(customer_email) = v_email
  );

  update public.marketing_emails
  set email = 'redacted',
      recovery_url = null,
      status = case when status in ('scheduled', 'sending', 'failed') then 'cancelled' else status end,
      skip_reason = case when status in ('scheduled', 'sending', 'failed') then 'anonymised' else skip_reason end,
      updated_at = now()
  where email = v_email;

  delete from public.saved_designs where email = v_email or customer_id = p_customer_id;

  update public.orders
  set customer_email = null,
      customer_id = p_customer_id,
      shipping_address = case
        when shipping_address ? 'country'
          then jsonb_build_object('country', shipping_address -> 'country')
        else null
      end
  where customer_id = p_customer_id or lower(customer_email) = v_email;

  update public.contact_messages
  set name = 'Anonymised',
      email = 'redacted@invalid',
      subject = null,
      order_number = null,
      message = '[removed]',
      ip_hash = null,
      user_agent = null
  where lower(email) = v_email;

  delete from public.customer_events where customer_id = p_customer_id;

  update public.customers
  set email = 'anonymised+' || p_customer_id::text || '@invalid',
      name = '',
      tags = '{}',
      marketing_consent = false,
      marketing_consent_at = now(),
      marketing_consent_source = 'admin',
      anonymised_at = now()
  where id = p_customer_id;

  insert into public.customer_events (customer_id, type, message, data)
  values (p_customer_id, 'anonymised', 'Personal data erased', jsonb_build_object('admin', p_admin));
end;
$function$;
