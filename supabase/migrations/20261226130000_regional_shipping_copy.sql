update public.site_content
set data = jsonb_set(
      replace(data::text, 'is a flat $5.99 per order, wherever we ship.', 'is a flat rate per order: $5.99 to the US, $8.99 to the UK, EU, Switzerland and Norway, $9.99 to Canada, and $10.99 to Australia and New Zealand.')::jsonb,
      '{updated}',
      '"26 December 2026"'
    ),
    updated_at = now()
where key = 'policy_shipping'
  and data::text like '%is a flat $5.99 per order, wherever we ship.%';

update public.faq_items
set answer = replace(answer, 'ships with standard shipping for a flat $5.99.', 'ships with standard shipping at a flat rate: $5.99 to the US, $8.99 to the UK, EU, Switzerland and Norway, $9.99 to Canada, and $10.99 to Australia and New Zealand.'),
    updated_at = now()
where answer like '%ships with standard shipping for a flat $5.99.%';
