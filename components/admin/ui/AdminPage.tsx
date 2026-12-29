import type { ReactNode } from "react";

export function AdminPage({
  title,
  description,
  actions,
  stickyActions,
  children,
}: {
  title: string;
  description?: ReactNode;
  stickyActions?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-7 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 break-words">
          <h1 className="font-heading text-4xl uppercase text-white sm:text-5xl">
            {title}
          </h1>
          {description && (
            <p className="mt-2 font-body text-sm text-muted">{description}</p>
          )}
        </div>
        {actions && !stickyActions && <div className="me-page-actions flex flex-wrap gap-2">{actions}</div>}
      </div>
      {stickyActions && <div className="me-sticky-actions me-page-actions mt-3 flex flex-wrap gap-2">{actions}</div>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

export function AdminError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="border border-redline/40 bg-redline/10 px-4 py-3 font-body text-sm text-redline"
    >
      {message}
    </p>
  );
}
