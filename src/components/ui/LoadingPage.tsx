import { getT } from '@/lib/i18n';
import { PageSkeleton, type PageSkeletonKind } from './Skeleton';

/** Laadscherm van een route: het skelet in de vorm van het scherm, met de melding voor schermlezers in de juiste taal. */
export default async function LoadingPage({ kind, tabs }: { kind: PageSkeletonKind; tabs?: number }) {
  const { l } = await getT();
  return <PageSkeleton kind={kind} tabs={tabs} label={l === 'nl' ? 'Laden' : 'Loading'} />;
}
