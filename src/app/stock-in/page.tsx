import { redirect } from 'next/navigation';

export default async function StockInRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ variantId?: string }>;
}) {
  const sp = await searchParams;
  const qs = sp.variantId ? `?mode=in&variantId=${sp.variantId}` : '?mode=in';
  redirect(`/movement${qs}`);
}
