import Link from "next/link";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Section } from "@/components/admin/ui/Detail";
import {
  CtaBannerEditor,
  HeroEditor,
  HowItWorksEditor,
  TrustStripEditor,
} from "@/components/admin/content/HomepageEditors";
import { buttonClass } from "@/components/admin/ui/classes";
import { getAdminContent } from "@/lib/supabase/queries/content";

export const metadata = { title: "Homepage content — Admin" };

export default async function HomepageContentPage() {
  const [hero, howItWorks, trustStrip, ctaBanner] = await Promise.all([
    getAdminContent("hero"),
    getAdminContent("how_it_works"),
    getAdminContent("trust_strip"),
    getAdminContent("cta_banner"),
  ]);
  const error = hero.error ?? howItWorks.error ?? trustStrip.error ?? ctaBanner.error;

  return (
    <AdminPage
      title="Homepage"
      description="Each block saves and publishes on its own. The gallery comes from Customer's Corner; FAQ and reviews have their own tabs."
      actions={
        <Link href="/" target="_blank" className={buttonClass.secondary}>
          View homepage
        </Link>
      }
    >
      {error || !hero.data || !howItWorks.data || !trustStrip.data || !ctaBanner.data ? (
        <AdminError message={error ?? "Could not load homepage content."} />
      ) : (
        <div className="flex flex-col gap-10">
          <Section title="Hero">
            <HeroEditor initial={hero.data.data} />
          </Section>
          <Section title="How it works">
            <HowItWorksEditor initial={howItWorks.data.data} />
          </Section>
          <Section title="Trust strip">
            <TrustStripEditor initial={trustStrip.data.data} />
          </Section>
          <Section title="Final call to action">
            <CtaBannerEditor initial={ctaBanner.data.data} />
          </Section>
        </div>
      )}
    </AdminPage>
  );
}
