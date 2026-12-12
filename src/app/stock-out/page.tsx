import { redirect } from 'next/navigation';

export default async function StockOutRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ variantId?: string }>;
}) {
  const sp = await searchParams;
  const qs = sp.variantId ? `?mode=out&variantId=${sp.variantId}` : '?mode=out';
  redirect(`/movement${qs}`);
}
