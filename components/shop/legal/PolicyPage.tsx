import { LegalPage, LegalSection } from "@/components/shop/legal/LegalPage";
import { Markdown } from "@/components/shop/legal/Markdown";
import { getContent } from "@/lib/content/queries";
import { policyKey, type PolicySlug } from "@/lib/content/schemas";

export async function PolicyPage({ slug }: { slug: PolicySlug }) {
  const policy = await getContent(policyKey(slug));

  return (
    <LegalPage
      eyebrow={policy.eyebrow}
      title={policy.title}
      updated={policy.updated || undefined}
      intro={policy.intro ? <Markdown source={policy.intro} /> : undefined}
    >
      {policy.sections.map((section, index) => (
        <LegalSection key={index} id={section.anchor || undefined} title={section.title}>
          <Markdown source={section.body} />
        </LegalSection>
      ))}
    </LegalPage>
  );
}
