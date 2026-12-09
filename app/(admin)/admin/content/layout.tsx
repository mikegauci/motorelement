import { ContentNav } from "@/components/admin/content/ContentNav";

export default function ContentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <ContentNav />
      </div>
      {children}
    </>
  );
}
