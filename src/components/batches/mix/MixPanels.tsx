'use client';

import { useEffect, useState } from 'react';
import { useOffer } from '@/components/ai/useOffer';
import AddToBatch, { type AddStart } from './AddToBatch';
import SplitBatch, { type VariantStart } from './SplitBatch';
import { onMix, type MixInfo } from './mixInfo';

type Panel = { name: 'add'; start: AddStart } | { name: 'split'; last: boolean; start: VariantStart[] | null };

/** De twee panelen om met een gemengde batch verder te werken. Openen gaat via openMix(), of via een voorstel van Lumen. */
export default function MixPanels({ info, aiEnabled = false, nl, L }: { info: MixInfo; aiEnabled?: boolean; nl: boolean; L: Record<string, string> }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [shown, setShown] = useState(false);
  /* Elke keer een vers paneel, ook als Lumen iets voorstelt terwijl er al een open staat. */
  const [turn, setTurn] = useState(0);
  const show = (next: Panel) => {
    setPanel(next);
    setShown(true);
    setTurn((n) => n + 1);
  };
  useEffect(
    () =>
      onMix((detail) => {
        if (detail.panel === 'add') show({ name: 'add', start: detail });
        else if (detail.panel === 'split') show({ name: 'split', last: Boolean(detail.last), start: null });
      }),
    [],
  );
  useOffer('add_to_batch', (offer) => {
    if (offer.batchId !== info.batchId || !info.canAdd) return false;
    show({ name: 'add', start: { focus: 'material', lines: offer.lines.map((line) => ({ materialId: line.materialId, g: String(line.g) })) } });
    return true;
  });
  useOffer('split_batch', (offer) => {
    if (offer.batchId !== info.batchId || !info.canSplit) return false;
    show({ name: 'split', last: false, start: offer.variants });
    return true;
  });
  const close = () => setShown(false);
  return panel?.name === 'add' ? (
    <AddToBatch key={turn} open={shown} onClose={close} info={info} start={panel.start} nl={nl} L={L} />
  ) : panel ? (
    <SplitBatch key={turn} open={shown} onClose={close} info={info} last={panel.last} start={panel.start} aiEnabled={aiEnabled} nl={nl} L={L} />
  ) : null;
}
