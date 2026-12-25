-- Buyers choose a date and time in their own time zone. The time zone is only used to show it back.
-- deliver_on stays so that checkouts opened before the new version is live still work.
alter table public.gift_card_purchases
  add column deliver_at timestamptz,
  add column deliver_timezone text check (char_length(deliver_timezone) between 1 and 64),
  add constraint gift_card_purchases_deliver_at check ((deliver_at is null) = (deliver_timezone is null));

create or replace function public.complete_gift_card_purchase(p_purchase_id uuid, p_gift_card_id uuid,
  p_payment_id text, p_buyer_email text, p_customer_id uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare p public.gift_card_purchases;
begin
  p := private.lock_gift_card_purchase(p_purchase_id);
  if p.status <> 'pending' then return false; end if;
  if p_gift_card_id is null and p.amount_refunded < p.amount then raise exception 'gift_card_required'; end if;
  if p.deliver_at is null and p.deliver_on is not null then
    p.deliver_at := (p.deliver_on + time '09:00') at time zone 'America/New_York';
    p.deliver_timezone := 'America/New_York';
  end if;
  update public.gift_card_purchases set
      status = case when p_gift_card_id is null then 'refunded' else 'paid' end,
      gift_card_id = p_gift_card_id, stripe_payment_id = p_payment_id,
      buyer_email = p_buyer_email, customer_id = p_customer_id, paid_at = now(),
      deliver_at = p.deliver_at, deliver_timezone = p.deliver_timezone
    where id = p.id;
  if p_gift_card_id is null then return true; end if;
  insert into public.gift_card_emails(purchase_id, kind, recipient, send_after) values
    (p.id, 'delivery', p.recipient_email, greatest(now(), p.deliver_at));
  if p_buyer_email is not null then
    insert into public.gift_card_emails(purchase_id, kind, recipient) values (p.id, 'receipt', p_buyer_email);
  end if;
  perform private.apply_gift_card_refund(p.id);
  return true;
end $$;
