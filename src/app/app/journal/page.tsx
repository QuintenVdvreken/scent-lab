import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { MEDIA_BUCKET } from '@/lib/media/paths';
import JournalBoard, { NewJournalButton, type JournalEntry } from '@/components/journal/JournalBoard';
import NoseTabs from '@/components/modules/NoseTabs';
import { PageHeader } from '@/components/ui';

export const generateMetadata = titled('journal');

export default async function JournalPage() {
  const { l } = await getT();
  const nl = l === 'nl';
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('scent_journal')
    .select('id,title,body,place,moods,smelled_on,photo_path,formula_id')
    .order('smelled_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(300);
  const rows = (error ? [] : (data ?? [])) as { id: string; title: string; body: string; place: string | null; moods: string[] | null; smelled_on: string; photo_path: string | null; formula_id: string | null }[];

  /* Foto's staan privé; een tijdelijke link (een uur) volstaat om ze te tonen. */
  const paths = rows.map((row) => row.photo_path).filter((path): path is string => Boolean(path));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(paths, 3600);
    for (const item of signed ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }

  const entries: JournalEntry[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body ?? '',
    place: row.place,
    moods: row.moods ?? [],
    smelled_on: row.smelled_on,
    photo_url: row.photo_path ? (urls.get(row.photo_path) ?? null) : null,
    formula_id: row.formula_id,
  }));

  return (
    <NoseTabs
      header={
        <PageHeader
          title={nl ? 'Geurdagboek' : 'Scent journal'}
          sub={nl ? 'Geuren uit het echte leven, voor je ze vergeet. Elke notitie kan het begin van een idee worden.' : 'Scents from real life, before you forget them. Every note can become the start of an idea.'}
          actions={entries.length ? <NewJournalButton nl={nl} /> : undefined}
        />
      }
    >
      <JournalBoard entries={entries} nl={nl} />
    </NoseTabs>
  );
}
