import { Droplet } from 'lucide-react';
import { photoCredit, photoLabel, photoSrc, type MotifKey } from '@/lib/materials/photos';
import { kText } from '@/lib/i18n/wp/k';
import { cx } from '@/components/ui';

/**
 * Klein vierkantje voor lijsten. De naam staat er altijd naast, dus het beeld is versiering voor een schermlezer.
 * Zonder foto (oplosmiddel, onbekende stof) blijft er een rustig vakje met een druppel, zodat namen uitgelijnd blijven.
 */
export function ScentThumb({ photo, large = false, className }: { photo: MotifKey | null | undefined; /** Vanaf 56 px: de grote foto, anders is hij korrelig op een scherp scherm. */ large?: boolean; className?: string }) {
  const box = cx('size-9 shrink-0 rounded-sm', className);
  if (!photo) {
    return (
      <span className={cx(box, 'grid place-items-center bg-fill text-muted/60')} aria-hidden="true">
        <Droplet className="size-3.5" />
      </span>
    );
  }
  /* eslint-disable-next-line @next/next/no-img-element -- al op maat gemaakt (96 of 640 px webp) */
  return <img src={large ? photoSrc(photo) : photoSrc(photo, 'thumb')} alt="" width={96} height={96} loading="lazy" decoding="async" className={cx(box, 'bg-fill object-cover')} />;
}

/** De grote foto op de pagina van een grondstof, met waar het naar ruikt en wie de foto maakte. */
export function ScentPhotoCard({ photo, nl, className }: { photo: MotifKey; nl: boolean; className?: string }) {
  const k = kText(nl);
  const credit = photoCredit(photo);
  const label = photoLabel(photo, nl);
  const link = 'text-muted underline-offset-2 hover:text-ink hover:underline';
  return (
    <figure className={cx('card m-0 flex items-center overflow-hidden rounded-card min-[1100px]:block', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- al op maat gemaakt (640 px webp) */}
      <img src={photoSrc(photo)} alt={label} width={640} height={480} className="aspect-[4/3] w-36 shrink-0 bg-fill object-cover min-[1100px]:w-full" />
      <figcaption className="min-w-0 px-4 py-3">
        <span className="block text-xs text-muted">{k.kPhotoSmells}</span>
        <span className="block text-base font-semibold text-ink first-letter:uppercase">{label}</span>
        <span className="mt-1 block text-2xs text-muted">
          {k.kPhotoBy}{' '}
          <a href={credit.source} target="_blank" rel="noreferrer" className={link}>
            {credit.author}
          </a>
          {' · '}
          <a href={credit.licenseUrl} target="_blank" rel="noreferrer" className={link}>
            {credit.license}
          </a>
        </span>
      </figcaption>
    </figure>
  );
}
