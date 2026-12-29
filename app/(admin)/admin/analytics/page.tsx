import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import type { SearchParams } from "@/lib/admin/list";
import { parseMetricsRange } from "@/lib/supabase/queries/metrics";
import { getConversionAnalytics, getVisitorAnalytics, siteHost } from "@/lib/analytics/visitors";
import { getAudienceMetrics } from "@/lib/supabase/queries/audience";
import { GENERATION_KIND_LABELS } from "@/lib/generation/labels";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Section } from "@/components/admin/ui/Detail";
import { labelClass } from "@/components/admin/ui/classes";
import { RangePicker } from "@/components/admin/dashboard/RangePicker";
import { LiveVisitors } from "@/components/admin/analytics/LiveVisitors";
import { BarList } from "@/components/admin/analytics/BarList";
import { VisitorsChart } from "@/components/admin/analytics/VisitorsChart";
import { ConversionTable } from "@/components/admin/analytics/ConversionTable";
import { Funnel } from "@/components/admin/analytics/Funnel";
import { AnalyticsNotice } from "@/components/admin/analytics/AnalyticsNotice";

export const dynamic = "force-dynamic";

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="h-full border border-border bg-obsidian p-4 sm:p-5">
      <p className={labelClass}>{label}</p>
      <p className="me-stat mt-2 font-heading text-white">{value}</p>
      {note && <p className="mt-1 font-body text-xs text-muted">{note}</p>}
    </div>
  );
}

function Pair({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 [&>*]:min-w-0">{children}</div>;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className={`mb-2 ${labelClass}`}>{title}</p>
      {children}
    </div>
  );
}

export default async function AdminAnalyticsPage({ searchParams: pendingSearchParams }: { searchParams: Promise<SearchParams> }) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const range = parseMetricsRange(searchParams);
  const [result, conversion, audience] = await Promise.all([
    getVisitorAnalytics(range),
    getConversionAnalytics(range),
    getAudienceMetrics(range),
  ]);
  const host = siteHost();

  return (
    <AdminPage
      title="Analytics"
      description={`Storefront visitors on ${host || "this site"} · ${range.label}`}
    >
      <div className="flex flex-col gap-5">
        <Section title="Right now">
          <LiveVisitors variant="full" />
        </Section>

        <RangePicker
          basePath="/admin/analytics"
          active={range.preset}
          from={range.preset === "custom" ? range.from : null}
          to={range.preset === "custom" ? range.to : null}
        />

        {result.status !== "ok" ? (
          <AnalyticsNotice result={result} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
              <Stat label="Visitors" value={result.data.totals.visitors.toLocaleString()} note="Unique browsers" />
              <Stat label="Visits" value={result.data.totals.sessions.toLocaleString()} />
              <Stat label="Page views" value={result.data.totals.views.toLocaleString()} />
            </div>

            <Section title="Visitors per day">
              <VisitorsChart series={result.data.series} />
            </Section>

            <Pair>
              <Section title="Purchase funnel" description="Visitors who reached each step in this range, in order.">
                <Funnel steps={result.data.funnel} />
              </Section>
              <Section title="Traffic sources" description="Where each visit came from.">
                <BarList rows={result.data.referrers} unit="visits" />
              </Section>
            </Pair>

            {conversion.status !== "ok" ? (
              <AnalyticsNotice result={conversion} />
            ) : (
              <>
                <Section
                  title="Sales by source"
                  description="Each visitor counts under the first source seen in this range. Unknown means the first page was lost, for example after a reload without cookies."
                >
                  <ConversionTable heading="Source" rows={conversion.data.sources} />
                </Section>
                <Section
                  title="Campaign links"
                  description="Links that end in ?utm_source=instagram&utm_campaign=summer show up here."
                >
                  <ConversionTable
                    heading="Source / campaign"
                    rows={conversion.data.campaigns}
                    empty="No visits from campaign links in this range."
                  />
                </Section>
                <Pair>
                  <Section title="Sales by device">
                    <ConversionTable heading="Device" rows={conversion.data.devices} />
                  </Section>
                  <Section title="Sales by country">
                    <ConversionTable heading="Country" rows={conversion.data.countries} />
                  </Section>
                </Pair>
                <Section
                  title="New and returning"
                  description="Only visitors who accepted cookies, counted since this was added on 23 Dec 2026."
                >
                  <BarList
                    rows={
                      conversion.data.loyalty.fresh + conversion.data.loyalty.returning > 0
                        ? [
                            { label: "New", count: conversion.data.loyalty.fresh },
                            { label: "Returning", count: conversion.data.loyalty.returning },
                          ]
                        : []
                    }
                  />
                </Section>
              </>
            )}

            <Pair>
              <Section title="Top pages">
                <BarList rows={result.data.pages} showViews />
              </Section>
              <Section title="Entry pages" description="First page of each visit.">
                <BarList rows={result.data.entryPages} unit="visits" />
              </Section>
            </Pair>

            <Pair>
              <Section title="Location">
                <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
                  <Group title="Countries">
                    <BarList rows={result.data.countries} />
                  </Group>
                  <Group title="Cities">
                    <BarList rows={result.data.cities} />
                  </Group>
                </div>
              </Section>
              <Section title="Technology">
                <div className="grid gap-5 lg:grid-cols-3 [&>*]:min-w-0">
                  <Group title="Devices">
                    <BarList rows={result.data.devices} />
                  </Group>
                  <Group title="Browsers">
                    <BarList rows={result.data.browsers} />
                  </Group>
                  <Group title="Operating systems">
                    <BarList rows={result.data.systems} />
                  </Group>
                </div>
              </Section>
            </Pair>

            <p className="font-body text-xs text-muted">
              Visitors who don&apos;t accept cookies are counted without being remembered, so each of their
              visits counts as a new visitor. Browsers with tracker blocking may not be counted at all.
            </p>
          </>
        )}

        {audience.error && <AdminError message={audience.error} />}
        {audience.data && (
          <>
            {audience.data.truncated && (
              <AdminError message="This range has more rows than this page reads at once. Pick a shorter range for exact totals." />
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
              <Stat label="Car designs made" value={String(audience.data.designs)} note="By customers, not admins" />
              <Stat
                label="Never bought"
                value={String(audience.data.designs - audience.data.designsBought)}
                note={
                  audience.data.designs > 0
                    ? `${((audience.data.designsBought / audience.data.designs) * 100).toFixed(1)}% of designs were ordered`
                    : undefined
                }
              />
              <Stat
                label="Failed generations"
                value={String(audience.data.failures.reduce((sum, row) => sum + row.failed, 0))}
                note={`Of ${audience.data.failures.reduce((sum, row) => sum + row.jobs, 0)} customer generations`}
              />
            </div>

            <Section title="Cars customers design" description="Cars are sorted from the uploaded photo. Older designs may not be sorted.">
              <div className="grid gap-5 lg:grid-cols-3 [&>*]:min-w-0">
                <Group title="Era">
                  <BarList rows={audience.data.eras} unit="designs" />
                </Group>
                <Group title="Origin">
                  <BarList rows={audience.data.origins} unit="designs" />
                </Group>
                <Group title="Body type">
                  <BarList rows={audience.data.bodies} unit="designs" />
                </Group>
              </div>
            </Section>

            <Pair>
              <Section title="What sells" description="Units in paid orders, web and Etsy.">
                <div className="grid gap-5 lg:grid-cols-3 [&>*]:min-w-0">
                  <Group title="Products">
                    <BarList rows={audience.data.products} unit="units" />
                  </Group>
                  <Group title="Sizes">
                    <BarList rows={audience.data.sizes} unit="units" />
                  </Group>
                  <Group title="Colours">
                    <BarList rows={audience.data.colors} unit="units" />
                  </Group>
                </div>
              </Section>
              <Section title="Failed generations" description="Customer generations that failed or were cancelled, by type.">
                <BarList
                  rows={audience.data.failures
                    .filter((row) => row.failed > 0)
                    .map((row) => ({
                      label: `${GENERATION_KIND_LABELS[row.kind] ?? row.kind} (of ${row.jobs})`,
                      count: row.failed,
                    }))}
                  unit="failures"
                  empty="Nothing failed in this range."
                />
              </Section>
            </Pair>
          </>
        )}
      </div>
    </AdminPage>
  );
}
