'use client';

import { Undo2 } from 'lucide-react';
import { LumenEmblem } from '@/components/ai/LumenEmblem';
import { Button, cx } from '@/components/ui';
import { kText } from '@/lib/i18n/wp/k';
import { lText } from '@/lib/i18n/wp/m';
import { photoSrc, type MotifKey } from '@/lib/materials/photos';
import LumenStart, { type LumenStartProps } from './LumenStart';

/** Een lege formule: kies je geuren op foto, of laat Lumen een eerste versie maken. */
export default function LabStart({ photos, onChoose, lumen, onUndo, nl }: { /** Een paar foto's uit je collectie. */ photos: MotifKey[]; onChoose: () => void; /** Ontbreekt zonder Lumen, of zonder grondstoffen om uit te kiezen. */ lumen: LumenStartProps | null; /** Alleen als er iets terug te halen valt. */ onUndo?: () => void; nl: boolean }) {
  const l = lText(nl);
  const k = kText(nl);
  return (
    <div className={cx('grid gap-5', lumen && 'lg:grid-cols-[minmax(0,1fr)_23rem]')}>
      <section aria-labelledby="lab-start" className="card flex min-h-80 flex-col items-center justify-center rounded-card px-6 py-10 text-center">
        <div className="mb-7 flex justify-center" aria-hidden="true">
          {photos.map((photo, index) => (
            /* eslint-disable-next-line @next/next/no-img-element -- al op maat gemaakt (640 px webp) */
            <img key={photo} src={photoSrc(photo)} alt="" width={640} height={480} className="-mx-2 size-20 rounded-card border-3 border-solid object-cover shadow-lift sm:size-28" style={{ rotate: `${(index - (photos.length - 1) / 2) * 5}deg` }} />
          ))}
        </div>
        <h2 id="lab-start" className="m-0 text-2xl font-semibold text-ink">
          {l.lHero}
        </h2>
        <p className="m-0 mt-2 text-md text-muted">{l.lHeroHelp}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" className="h-11! px-6!" onClick={onChoose}>
            {l.lChoose}
          </Button>
          {onUndo && (
            <Button variant="quiet" className="h-11!" onClick={onUndo}>
              <Undo2 className="size-4" aria-hidden="true" />
              {l.lUndo}
            </Button>
          )}
        </div>
      </section>
      {lumen && (
        <section aria-labelledby="lab-lumen" className="card flex flex-col rounded-card p-5">
          <h2 id="lab-lumen" className="m-0 mb-4 flex min-h-7 items-center gap-2 text-md font-semibold text-ink">
            <LumenEmblem size="sm" />
            {k.kStartLumen}
          </h2>
          <LumenStart {...lumen} />
        </section>
      )}
    </div>
  );
}
