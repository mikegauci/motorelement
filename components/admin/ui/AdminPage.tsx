import type { ReactNode } from "react";

export function AdminPage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-4xl uppercase text-white sm:text-5xl">
            {title}
          </h1>
          {description && (
            <p className="mt-2 font-body text-sm text-muted">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="mt-8">{children}</div>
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
