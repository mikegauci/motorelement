import { captureServerError } from "@/lib/observability/server";
import { accountSharedDesigns } from "@/lib/sharedDesigns/designs";
import { sharedDesignPath, sharedPicturePath } from "@/lib/sharedDesigns/path";
import { getStorefrontProductsByIds } from "@/lib/supabase/queries/products";
import { RemoveAccountLink } from "./RemoveAccountLink";

export async function AccountSharedLinks({ email }: { email: string }) {
  const links = await accountSharedDesigns(email).catch(async (error) => {
    await captureServerError(error, "shared_designs", { step: "account" });
    return [];
  });
  if (links.length === 0) return null;
  const productIds = Array.from(new Set(links.flatMap(({ product_id: id }) => (id ? [id] : []))));
  const { data: products } = await getStorefrontProductsByIds(productIds);
  const names = new Map((products ?? []).map(({ id, name }) => [id, name]));

  return (
    <div className="mt-8 border border-border bg-obsidian p-6">
      <h2 className="font-heading text-2xl text-white">YOUR SHARED ARTWORK</h2>
      <p className="mt-3 font-body text-sm text-muted">Anyone with a link can see its picture.</p>
      <ul className="mt-4 divide-y divide-border">
        {links.map(({ token, product_id: productId, created_at: createdAt }) => (
          <li key={token} className="flex gap-4 py-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={sharedPicturePath(token)}
              alt=""
              width={64}
              height={80}
              loading="lazy"
              className="h-20 w-16 shrink-0 border border-border object-cover"
            />
            <div className="min-w-0 font-body text-sm">
              <p className="text-white">{(productId && names.get(productId)) || "Artwork"}</p>
              <p className="mt-1 text-xs text-muted">Link made {new Date(createdAt).toLocaleDateString()}</p>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-muted">
                <a href={sharedDesignPath(token)} className="underline underline-offset-4 hover:text-white">
                  Open page
                </a>
                <RemoveAccountLink token={token} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
