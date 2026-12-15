import { redirect } from 'next/navigation';

/* De oude formulepagina leeft verder als The Lab op de ideepagina; oude links komen daar uit. */
export default async function LegacyFormulaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params;
  const { v } = await searchParams;
  const version = Number(v);
  redirect(`/app/atelier/${encodeURIComponent(id)}?tab=lab${Number.isInteger(version) && version > 0 ? `&v=${version}` : ''}`);
}
