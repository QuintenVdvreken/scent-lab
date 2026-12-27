import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { createClient, getUser } from '@/lib/db/server';
import { LEVEL_LABEL, isLevel } from '@/lib/experience';
import { modeForLevel, type TrainAnswer, type TrainMaterial } from '@/lib/training/pick';
import NoseTraining, { type TrainInfo } from '@/components/training/NoseTraining';
import NoseTabs from '@/components/modules/NoseTabs';
import { lText } from '@/lib/i18n/wp/l';
import { ButtonLink, Empty, PageHeader } from '@/components/ui';

export const generateMetadata = titled('dTraining');

export default async function TrainingPage() {
  const { l, t } = await getT();
  const nl = l === 'nl';
  const T = lText(nl);
  const [user, supabase] = await Promise.all([getUser(), createClient()]);
  const raw: unknown = user?.user_metadata?.experience;
  const level = isLevel(raw) ? raw : null;

  const [{ data: rows }, { data: answerRows }, { data: impressionRows }] = await Promise.all([
    supabase.from('materials').select('id,name,family,odor_desc,blind_code,parent_id,is_solvent').order('name'),
    supabase.from('nose_training').select('material_id,correct,created_at').order('created_at', { ascending: false }).limit(1000),
    supabase.from('material_impressions').select('material_id,words,created_at').order('created_at', { ascending: false }).limit(1000),
  ]);
  const all = ((rows ?? []) as { id: string; name: string; family: string | null; odor_desc: string | null; blind_code: string | null; parent_id: string | null; is_solvent: boolean }[]).filter(
    (row) => !row.parent_id && !row.is_solvent,
  );
  const materials: TrainMaterial[] = all.filter((row) => row.blind_code).map((row) => ({ id: row.id, name: row.name, family: row.family?.trim() || null, code: row.blind_code! }));

  /* Na je antwoord tonen we je eigen woorden over dat flesje, of anders de geurbeschrijving. */
  const info: Record<string, TrainInfo> = {};
  for (const row of all) info[row.id] = { words: row.odor_desc?.slice(0, 200) || null };
  for (const imp of ((impressionRows ?? []) as { material_id: string; words: string }[]).slice().reverse()) {
    if (imp.words?.trim() && info[imp.material_id]) info[imp.material_id] = { words: imp.words.slice(0, 200) };
  }

  return (
    <NoseTabs
      header={
        <PageHeader
          title={nl ? 'Neustraining' : 'Nose training'}
          sub={nl ? 'Leer je eigen grondstoffen blind herkennen, een paar minuten per dag.' : 'Learn to recognise your own materials blind, a few minutes a day.'}
        />
      }
    >
      {all.length ? (
      <NoseTraining
        materials={materials}
        uncoded={all.filter((row) => !row.blind_code).length}
        answers={(answerRows ?? []) as TrainAnswer[]}
        info={info}
        defaultMode={modeForLevel(level)}
        levelLabel={level ? t(LEVEL_LABEL[level]) : null}
        nl={nl}
      />
      ) : (
        <Empty className="max-w-xl">
          <h2 className="m-0 text-md font-semibold text-ink">{T.lTrainEmptyTitle}</h2>
          <p className="m-0 mt-1 text-sm">{T.lTrainEmpty}</p>
          <ButtonLink href="/app/materials" variant="primary" className="mt-4">
            {T.lToMaterials}
          </ButtonLink>
        </Empty>
      )}
    </NoseTabs>
  );
}
