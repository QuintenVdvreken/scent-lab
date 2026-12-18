import { pushToast, type ToastTone } from '@/components/ui/ToastProvider';

/** Hoelang de melding met "Ongedaan maken" blijft staan. */
export const UNDO_MS = 10_000;

/** De stap waarin elke batch nu staat, zoals de pagina hem laatst zag (of net verplaatste). */
const live = new Map<string, string>();

/** Eén meldingsplek per batch: een nieuwe verplaatsing vervangt de vorige melding (B3). */
export const moveToastId = (batchId: string) => `batch-move:${batchId}`;

/** De pagina zag deze stap (BatchNow bij elke wissel) of een verplaatsing lukte net. */
export function noteStage(batchId: string, stage: string) {
  live.set(batchId, stage);
}

/** De server weigerde: de batch staat al ergens anders (ander tabblad of toestel, R2-D9). Zelfde meldingsplek. */
export function pushChanged(batchId: string, message: string) {
  pushToast({ id: moveToastId(batchId), message, tone: 'warn' });
}

/**
 * De melding na een verplaatsing (vooruit, terug, afkeuren, heropenen, afronden). Met `undo` krijgt ze
 * "Ongedaan maken", die alleen iets doet als de batch nog in `undo.expect` staat; anders zegt ze "Al gewijzigd".
 */
export function pushMoveToast({
  batchId,
  message,
  tone = 'ok',
  undo,
}: {
  batchId: string;
  message: string;
  tone?: ToastTone;
  undo?: { label: string; expect: string; changed: string; run: () => void };
}) {
  const id = moveToastId(batchId);
  pushToast({
    id,
    message,
    tone,
    durationMs: undo ? UNDO_MS : undefined,
    action: undo
      ? {
          label: undo.label,
          run: () => {
            if (live.get(batchId) !== undo.expect) {
              /* Een eigen id: de knop sluit zijn eigen melding meteen na deze klik. */
              pushToast({ id: `${id}:changed`, message: undo.changed, tone: 'warn' });
              return;
            }
            undo.run();
          },
        }
      : undefined,
  });
}
