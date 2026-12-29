# Motor Element blog

## Launch

Apply [the migration](../supabase/migrations/20261226113323_blog_with_private_starter_drafts.sql) before deploying the app. It creates a private Studio bucket, adds the post table and adds four private starter drafts. Each stays private until a staff member publishes it or sets a release time. The public routes are /blog and /blog/{slug}. The editor is under Blog in /admin/blog and uses the existing verified staff session.

Set OPENAI_API_KEY only on the server to enable paid research. BLOG_MODEL defaults to gpt-6.1-terra and needs Responses API web search and structured output. Manual writing, thumbnail rendering and scheduling work without it. The generator sends the topic and public catalogue descriptions, so keep private customer details out of the prompt. It requests web search, returns editable source links and stops if there are no usable sources. The list may include pages consulted during research. Verify that each linked page supports the final text. Remove unused links and give each source a descriptive title.

1. Choose New post and pick a topic or write your own. Generate a draft or fill in the fields. Save it before leaving the editor. The first save fixes the slug.
2. Check names, model years, regional differences and quotes against primary sources. Add an observation or comparison from the shop. Separate paragraphs and section headings with blank lines. Start each heading with ## and a space.
3. Check the suggested cover and product. For a different car, open Motor Element Studio from the editor, use a cleared reference photo and upload the exported illustration under 4 MB. A wide image works best. Check alt text. The cover endpoint produces a 1200 × 630 WebP with no text or strip on it. Avoid implying that an example build is an original movie or race car.
4. Preview, test the product link, then publish or schedule. Choose a time in the browser’s displayed time zone. The database stores an instant and public reads check it at request time. No cron, timezone setting or open browser is needed. The scheduled list sorts by release. Reschedule with Schedule or cancel with Move to drafts. Scheduling a live story hides it until release. Update live post preserves its publication date. Deletion is limited to drafts.
5. Check the published URL, its cover and /sitemap.xml. Inspect the URL in Search Console. Review results monthly. A later change may take time to appear in search.

## AI featured images

The code is in `lib/blog/cover.ts`. BLOG_MODEL reads the article and plans the scene and alt text, then `gpt-image-2.6-sunburst` draws it at high quality. In the editor, Generate featured image makes one new image and the optional prompt is added to the article. Change this image edits the chosen image using the prompt. Each post keeps its latest 12 images, and nothing is kept until the post is saved.

Images are realistic photos of the story. Real car models are allowed. People must be unidentifiable. Logos, readable text and Motor Element products are left out. These are instructions to the model, so check every image, including that the car matches the article. Readers see no AI label. OpenAI may ask for organization verification before the image model works.

## Images inside the article

The code is in `lib/blog/figures.ts` and `lib/blog/commons.ts`. An article gets two images in its text, or three from 600 words, in addition to the featured image. BLOG_MODEL picks the sections and what to show. It then looks for a real photo on Wikimedia Commons, sending the site's contact page address so Wikimedia allows enough requests, and `gpt-image-2.6-sunburst` draws one only when no photo fits.

Only photos under CC0, public domain, CC BY or CC BY-SA are used, never non-commercial or no-derivatives licences or files with a restriction such as personality rights. The title, photographer, licence and source link are saved with the photo and shown under it. BLOG_MODEL looks at each candidate and rejects recognisable faces, wrong cars, drawings, scale models and watermarks. These checks can miss things, so open Check source before publishing. The photo is resized but not cropped or edited, because CC BY-SA has rules for changed versions. For that reason Change this image is only offered for AI images.

In the editor each image can be replaced by another real photo or a new AI image, with an optional prompt. It can also be moved to another section or removed, and earlier versions stay available (the latest eight). Readers see no AI label. A file is public at `/blog/{slug}/images/{file}` only while a published article uses it.

## From photo to print

The code is in `lib/blog/showcase.ts` and `lib/blog/artwork.ts`. The section at the end of an article shows a car photo, artwork drawn from it and one product. BLOG_MODEL picks the best whole-car picture from the featured image and the article images, and suggests a background, text and font. The car is drawn with the same fal.ai model and prompt as Motor Element Studio (`lib/generation/carArtwork.ts`), then placed on one of the shop's background presets or flags with text in the site's fonts. `gpt-image-2.6-sunburst` turns a flat mockup of the product into a lifestyle photo. If no picture shows a whole car, the article keeps the older example pair.

Weekly drafts rotate the five products, three apparel layouts (large back with the maker's badge, large back with a small car, large front only), colors and the kind of text. A maker without a badge gets the small car instead. In the editor you can choose the photo, redraw the car and change the product, color, layout, background, font and text. Changing those keeps the drawn car. Only one version is kept.

The mockup is an AI photo and can alter the car, lettering or print, so compare it with the artwork before publishing. A CC BY-SA photo is never used for artwork, because the drawing would then need the same licence. CC BY photos keep their credit with a note that they were changed.

Alt text names the exact car, the background and the product in a natural sentence. Edit it when the make, model or year is wrong.

## Creating your own full post

Under New post, type a topic and choose Create full post. It writes the article, then adds two featured images to choose from, the article images, the car artwork and one product mockup. The post is saved as a draft and is never published by itself. Write article only keeps the older way, where nothing is saved until you press Save.

The code is in `lib/blog/jobs.ts`. Each step is a separate request to `/api/cron/blog-post`, signed with CRON_SECRET, so the work continues when the page is closed. `blog_jobs` holds the step, and a step can only be claimed once. The percentage (`lib/blog/progress.ts`) is an estimate within each step, from typical times. If a step fails, or stops for 5.5 minutes, the bar stops and shows Continue, which repeats only that step and can be billed again. A draft is locked in the editor while it is being created.

It needs OPENAI_API_KEY, FAL_API_KEY and CRON_SECRET. On a protected Vercel preview the next step can't start, so use it on the live site. The limit is six posts an hour for each staff member.

## AI costs

`/admin/costs` shows AI costs by month, use, provider, type and blog post. The editor shows the total for each post. Every request is one row in `generation_jobs`, with `provider` and, for the blog, `blog_ref`, which matches `blog_posts.cost_ref`. The dashboard profit subtracts them.

OpenAI costs are calculated in `lib/blog/costs.ts` from the tokens and searches in each response. fal.ai costs use the list prices in `lib/generation/jobs.ts`. Update both when prices change, and `lib/blog/costs.ts` when BLOG_MODEL or the image model changes. They are estimates: a request that times out isn't counted, although the provider may bill it. OpenAI costs before 29 December 2026 weren't recorded.

## Editorial strategy

Review four drafts each week and publish the strongest pieces at your own pace. Alternate a shopping or photo decision with a story people will share in a car community. A [car gift discussion](https://www.reddit.com/r/askcarguys/comments/1rn1xu9/what_is_a_good_gift_for_a_car_guy/) shows the problem with buying technical parts for someone else and includes an owner-photo canvas example. A [competing photo guide](https://motosequel.com/pages/photo-guide) covers framing and file quality. Motor Element can show what changes when the same owner chooses a different view. These are qualitative leads. No search volume or ranking estimates were used.

The four launch posts test four intents. Senna and the NSX lead to the T-shirt, a photo comparison to the poster, a no-size gift guide to canvas and a Land Cruiser identification guide to the mug. Test the hoodie next.

### Suggested 2027 calendar

Dates are proposed publication dates. No future articles are queued automatically.

| Week of | Reader question and original angle | Primary destination | Starting material |
| --- | --- | --- | --- |
| Jan 4 | How do you turn a first road trip into a Valentine’s gift? Compare a place name with a date on the same layout. | Mug | Use the shop’s own preview and gift guide |
| Jan 11 | What made the AE86 in Initial D so easy to spot? Identify three details Toyota carried over. | Hoodie | [Toyota’s GT86 tribute](https://media.toyota.co.uk/toyota-creates-manga-inspired-gt86-initial-d-concept/) |
| Jan 18 | Can a scanned family photo become a car print? Test a scan, a phone photo and a screenshot with permission. | Poster | Record an actual Studio test |
| Jan 25 | What does a rally co-driver say? Walk through a fictional short stage and explain why crews differ. | T-shirt | [WRC guide](https://www.wrc.com/en/misc/about-wrc) |
| Feb 1 | How do NASCAR throwback colours work? Compare two Darlington tributes ahead of the Feb 21 Daytona 500. | T-shirt | [Hall of Fame](https://www.nascarhall.com/blog/nascar-darlington-throw-it-back) and [NASCAR dates](https://www.nascar.com/news-media/2026/08/26/2027-nascar-schedule-confirmed-dates-tracks-for-all-three-national-series/) |
| Feb 8 | Which poster size fits above a workbench? Show paper templates against a measured wall. | Poster | Check active dimensions in the catalogue |
| Feb 15 | Why does the Bullitt chase still feel so fast? Compare the driver’s view with a low roadside angle. | Mustang example on canvas | [The Henry Ford](https://www.thehenryford.org/collections/explore/articles/detail/articles/2018/01/22/report-from-the-2018-north-american-international-auto-show) |
| Feb 22 | Why did Lewis Hamilton pick 44? Connect a karting number to the reader’s own first race. | Hoodie | [Formula 1 driver numbers](https://www.formula1.com/en/latest/article/7-iconic-driver-numbers-in-f1-and-the-stories-behind-them.4cWWWbaV2QsVUMfphatvEw) |
| Mar 1 | What makes the three MR2 generations look different? Compare rooflines and side intakes. | Poster | [Toyota MR2 archive](https://media.toyota.co.uk/vehicles/mr2-archive/) |
| Mar 8 | How do you photograph a lifted truck with a roof tent? Compare packed and open views. | Mug | Use a real owner-approved trail setup |
| Mar 15 | Front or back print for a meet? Show one build at arm’s length and across a garage. | T-shirt | Photograph real samples |
| Mar 22 | Which detail should stay in a restoration portrait? Ask the owner about the first part they replaced. | Canvas | Secure owner approval before quoting |
| Apr 19 | How do you find a picture of Dad’s first car without spoiling the surprise? | Canvas | Link to the gift guide and check regional dates |
| May 10 | Why does the Indy 500 winner drink milk? Include a race-day breakfast tradition from a real fan. | Mug | [IndyCar history](https://www.indycar.com/news/2025/03/03-19-prairiefarms-milk-ic) and [May 30 race](https://www.indycar.com/~/media/Files/Current-Schedule) |
| Oct 4 | How early should you order a Christmas car gift? Explain proofing, production and transit separately. | Hoodie | Recheck shipping estimates by market before publishing |

## Search and sales checks

[Google’s AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) favours useful original information. Keep one URL per distinct question, answer it near the top and include specific evidence people can check. Refresh seasonal pages in place. The shop already allows search crawlers. Articles add canonical URLs, visible sources, BlogPosting and breadcrumb data, share images and sitemap links. None guarantees a citation.

Compare organic impressions and clicks by article in Search Console with blog_product_click events by article_slug and product_slug in the existing analytics tools. Divide visits with a product click by article visits using the same analytics source. Check whether those visitors later add to cart or purchase. Record AI referrals separately when the referrer is available. If a story gets impressions but few visits, revisit the headline. If it gets visits but few product clicks, test the example and product first. Review at four and eight weeks before increasing frequency.

## Verification

Run node --test tests/blog.cjs and npx tsc --noEmit. On staging, verify a signed-out request cannot read a draft, schedule a post a few minutes ahead, then confirm the index, permalink, cover and sitemap become available. Move it back to drafts and confirm the permalink returns 404. Verify a stale editor tab cannot overwrite a newer save.

## Vercel weekly generation

The production schedule calls /api/cron/blog-drafts at 08:00 UTC on Monday. Tuesday at the same time it checks for missing slots, including deleted drafts. The job uses CRON_SECRET and requires OPENAI_API_KEY in Production. Redeploy after adding or changing the key. Pause the blog-drafts schedule in Vercel to stop automated spending. Check run history for missing credentials or failed slots. The project sends up to 40 recent slugs for topic avoidance. Each missing slot can incur web search and model charges.

Once the drafts are saved, the same job adds two AI images to each one and picks the first as the cover. Choose between them in the editor. If images fail, the draft keeps its shop photo and Tuesday's run tries again. A run with missing images shows as failed in the run history.

Ten minutes later, `/api/cron/blog-images` adds the images inside each article, one version each. It skips drafts that already have some, including drafts where you removed them all. If only part of a set could be made, the run shows as failed and you can add the rest in the editor.

At 08:20 and 08:30 UTC, `/api/cron/blog-showcase` makes the From photo to print section. The first run draws the cars and the second makes the mockups. It needs FAL_API_KEY as well as OPENAI_API_KEY. It skips drafts where you removed the section. Drafts without a mockup are tried again on Tuesday.

This job creates drafts only. Each slot is unique for its Malta calendar week and existing posts are never overwritten. Review the suggested references, photo and product before manually publishing or scheduling. A 15-minute lock suppresses duplicate paid requests during retries. If both runs fail, the Vercel schedule can be run manually after correcting the cause.

## Manual fallback for an empty week

For four researched articles, use the batch importer from the repository root with the site's Supabase connection. Run `node scripts/blog-drafts.cjs` to check this week's slots and previous headlines. The week starts Monday in Malta. Skip the run if a batch already exists.

Prepare a temporary JSON array of four objects with `slug` and `content`. Use the fields and allowed values in [the article schema](../lib/blog/model.ts). Use distinct titles and slugs, include verified HTTPS sources, set `studio` to null and choose relevant existing images. Use Motor Element Studio in the editor for any new car illustration.

Run `node scripts/blog-drafts.cjs /path/to/batch.json` to validate and add `--insert` to save. This makes one insert with four private drafts, never an update. A week-and-slot uniqueness constraint prevents duplicate concurrent writes. The script does not use a paid model or schedule publication. Review drafts at [Blog admin](https://motorelement.com/admin/blog).

## Background recovery and image retention

Apply `20261229091634_blog_maintenance.sql` after the blog jobs migration and before deploying this version. The production schedules use the existing server-side CRON_SECRET.

- Every ten minutes, GET `/api/cron/blog-post` checks up to three jobs that have been running without an update for more than 330 seconds. Each step gets one automatic recovery. Explicit failures and a second timeout on the same step require Continue in Blog admin. An interrupted provider call may have incurred a charge before its result was saved.
- Continue requests only missing covers or article images. Saving a draft manually accepts the current set of article images. If an editor saves during generation the job stops before overwriting that edit.
- At 03:40 UTC, GET `/api/cron/blog-cleanup` records unused UUID-named WebP files in the private blog-studio bucket. An image must remain unused for 30 days after discovery before it is eligible. A reference anywhere in saved post content, including a draft, an old image version or a cutout, protects it. A browser tab with unsaved edits cannot protect an image indefinitely.
- The daily run retires up to 50 files and deletes them through the Storage API. A failed removal retries the next day. A late save cannot reattach a retired name. Re-upload the file to get a new name. Pause the blog-cleanup schedule to suspend retirement.

Run `npm run test:blog` and `node --test tests/blog-maintenance-db.cjs` with local disposable PostgreSQL for the maintenance checks.
