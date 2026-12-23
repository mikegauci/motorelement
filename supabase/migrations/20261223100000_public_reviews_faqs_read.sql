alter policy "reviews_public_read" on public.reviews using (published);
alter policy "faq_items_public_read" on public.faq_items using (published);
