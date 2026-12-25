import { requireAdmin } from "@/lib/auth/admin";
import { getReminderSwitch } from "@/lib/giftReminders/settings";
import { getReminderStats } from "@/lib/supabase/queries/giftReminders";
import { GiftCardSwitchPanel } from "@/components/admin/giftCards/GiftCardSwitchPanel";
import { EraseRemindersForm } from "@/components/admin/giftReminders/EraseRemindersForm";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";

export const dynamic = "force-dynamic";

export default async function AdminGiftRemindersPage() {
  await requireAdmin();
  const [{ data: stats, error }, setting] = await Promise.all([
    getReminderStats(),
    getReminderSwitch().catch((failure: Error) => ({ error: failure.message })),
  ]);
  const figures = stats && [
    ["People signed up", stats.people],
    ["Confirmed dates", stats.confirmed],
    ["Dates waiting for confirmation", stats.waiting],
    ["Reminders sent in 30 days", stats.sent],
    ["Reminders failed in 30 days", stats.failed],
  ];

  return (
    <AdminPage title="Gift reminders" description="Yearly date reminders that people set up on the gift page.">
      {"error" in setting ? (
        <AdminError message={setting.error} />
      ) : (
        <GiftCardSwitchPanel name="reminders" setting={setting} />
      )}
      {error && (
        <div className="mt-6">
          <AdminError message={error} />
        </div>
      )}
      {figures && (
        <dl className="mt-6 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-5">
          {figures.map(([label, value]) => (
            <div key={label} className="bg-obsidian p-4">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="mt-2 font-mono text-2xl text-white">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <section className="mt-8">
        <h2 className="font-heading text-2xl text-white">Delete someone&apos;s reminders</h2>
        <p className="mb-4 mt-2 max-w-xl text-sm text-muted">
          Use this when someone asks you to stop or erase their reminders. It deletes the address and every date saved for
          it. Anonymising a customer does this too.
        </p>
        <EraseRemindersForm />
      </section>
    </AdminPage>
  );
}
