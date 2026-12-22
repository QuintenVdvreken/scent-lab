import { Button, cx } from '@/components/ui';

/**
 * De vraag bij een grote afwijking, in het invoervak (geen venster). De knoppen staan in de kaart;
 * Bevestigen eronder heet dan "Houden" en is de enige knop die van naam verandert.
 */
export default function WeighPrompt({
  kind,
  title,
  help,
  topUps,
  topUpsTitle,
  rescaleLabel,
  rescaleDetail,
  reenterLabel,
  onRescale,
  onReenter,
  coarse,
  compact = false,
}: {
  kind: 'over' | 'under';
  title: string;
  help: string;
  topUps: { id: string; text: string }[];
  topUpsTitle: string;
  rescaleLabel: string;
  /** Telefoon (E4): wat meeschalen meebrengt, als tweede regel op de knop (zoals bij Ongedaan maken). */
  rescaleDetail?: string;
  reenterLabel: string;
  /** Ontbreekt als meeschalen niet kan (er zit al iets in het glas). */
  onRescale?: () => void;
  onReenter: () => void;
  coarse: boolean;
  /** Telefoon: de vraag staat op de plek van het doel; de twee knoppen naast elkaar. */
  compact?: boolean;
}) {
  /* Telefoon: 48 px (genoeg om te tikken) zodat de vraag in de ruimte van het doel past. */
  const tall = coarse && !compact ? '!h-16' : '!h-12';
  const list = topUps.length > 0 && (
    <div className="mt-3">
      <p className="m-0 text-xs font-medium text-muted">{topUpsTitle}</p>
      <ul className="m-0 mt-1 list-none space-y-0.5 p-0 font-mono text-sm tabular-nums">
        {topUps.map((t) => (
          <li key={t.id}>{t.text}</li>
        ))}
      </ul>
    </div>
  );
  const buttons = (
    /* Telefoon met een tweede regel op Meeschalen (E4): die knop krijgt de breedte, zodat de regel niet afbreekt. */
    <div className={cx('mt-3 gap-2', compact ? (rescaleDetail ? 'grid grid-cols-[1fr_auto]' : 'grid grid-cols-2') : 'flex flex-wrap')}>
      {kind === 'over' && onRescale && (
        <Button
          variant="secondary"
          className={rescaleDetail ? '!h-auto min-h-12 py-1.5' : tall}
          onClick={onRescale}
          aria-label={rescaleDetail ? `${rescaleLabel}, ${rescaleDetail}` : undefined}
        >
          {rescaleDetail ? (
            <span className="flex flex-col items-start text-left leading-tight">
              <span>{rescaleLabel}</span>
              <span className="whitespace-normal text-xs font-normal text-muted">{rescaleDetail}</span>
            </span>
          ) : (
            rescaleLabel
          )}
          {!compact && (
            <kbd className="rounded-sm bg-solid px-1.5 py-px font-sans text-2xs text-muted" aria-hidden="true">
              R
            </kbd>
          )}
        </Button>
      )}
      <Button variant="quiet" className={tall} onClick={onReenter}>
        {reenterLabel}
      </Button>
    </div>
  );
  return (
    <div className={cx('animate-pop-in rounded-card bg-fill', compact ? 'min-h-full p-3' : 'p-4')} role="group" aria-labelledby="weigh-prompt-title">
      <p id="weigh-prompt-title" className={cx('m-0 text-lg font-semibold', kind === 'over' ? 'text-danger' : 'text-warn-ink')}>
        {kind === 'over' ? '↑' : '↓'} {title}
      </p>
      <p className="m-0 mt-1 text-sm text-muted">{help}</p>
      {/* Telefoon: de knoppen meteen onder de uitleg, zodat ze zonder scrollen in beeld staan; de lijst bijvullen volgt. */}
      {compact ? (
        <>
          {buttons}
          {list}
        </>
      ) : (
        <>
          {list}
          {buttons}
        </>
      )}
    </div>
  );
}
