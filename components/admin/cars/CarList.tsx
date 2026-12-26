"use client";

import { useOptimistic, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { toast } from "sonner";
import { reorderCarsAction } from "@/app/(admin)/admin/cars/actions";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { carPath, publishProblems, staffCarImageUrl, type CarPage } from "@/lib/cars/model";

export function CarList({ cars }: { cars: CarPage[] }) {
  const [pending, startTransition] = useTransition();
  const [ordered, setOrdered] = useOptimistic(cars);

  const move = (index: number, step: -1 | 1) => {
    const next = [...ordered];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    startTransition(async () => {
      setOrdered(next);
      const result = await reorderCarsAction({ ids: next.map(({ id }) => id) }).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "Network error. Try again.");
    });
  };

  return (
    <ol className="flex flex-col gap-3">
      {ordered.map((car, index) => {
        const { after } = car.images;
        const missing = publishProblems(car).length;
        return (
          <li key={car.id} className="flex flex-wrap items-center gap-4 border border-border bg-obsidian p-3">
            <div className="relative aspect-[4/3] w-24 shrink-0 bg-carbon">
              {after && (
                <Image src={staffCarImageUrl(car, after.src)} alt="" fill sizes="96px" unoptimized className="object-cover" />
              )}
            </div>
            <div className="min-w-40 flex-1">
              <Link href={`/admin/cars/${car.id}`} className="font-body text-white underline underline-offset-4">
                {car.name}
              </Link>
              <p className="mt-1 break-all font-body text-xs text-muted">{carPath(car.slug)}</p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge tone={car.published_at ? "success" : "neutral"}>
                {car.published_at ? "Published" : "Draft"}
              </StatusBadge>
              {!car.published_at && (
                <span className="font-body text-xs text-muted">
                  {missing ? `${missing} ${missing === 1 ? "thing" : "things"} missing` : "Ready to publish"}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <a
                href={car.published_at ? carPath(car.slug) : `/cars/preview/${car.id}`}
                target="_blank"
                rel="noreferrer"
                className={buttonClass.ghost}
              >
                {car.published_at ? "View" : "Preview"}
              </a>
              <button
                type="button"
                aria-label={`Move ${car.name} up`}
                disabled={pending || index === 0}
                onClick={() => move(index, -1)}
                className={buttonClass.ghost}
              >
                <ArrowUp className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label={`Move ${car.name} down`}
                disabled={pending || index === ordered.length - 1}
                onClick={() => move(index, 1)}
                className={buttonClass.ghost}
              >
                <ArrowDown className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
