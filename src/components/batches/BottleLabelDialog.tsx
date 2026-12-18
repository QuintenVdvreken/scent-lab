'use client';

import { Drawer } from '@/components/ui';
import BottleLabelStudio, { type BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';
import { useReturnFocus } from '@/components/batches/now/focus';

/**
 * De etiketeditor als werkvenster dat over de batch inschuift. Escape regelt de editor zelf
 * (eerst een selectie wissen, dan sluiten); vegen in het werkvlak sluit niets.
 */
export default function BottleLabelDialog({
  open,
  onClose,
  title,
  studio,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  studio: Omit<BottleLabelStudioProps, 'embedded' | 'onClose'>;
}) {
  const finalFocus = useReturnFocus(open);
  return (
    <Drawer
      open={open}
      onClose={onClose}
      finalFocus={finalFocus}
      title={title ?? 'Etiket'}
      size="full"
      phone="side"
      hideHeader
      swipeInContent={false}
      escapeCloses={false}
      bodyClassName="flex min-h-0 flex-col overflow-hidden p-0"
    >
      <div data-label-dialog="1" className="flex min-h-0 flex-1 flex-col">
        <BottleLabelStudio {...studio} embedded onClose={onClose} />
      </div>
    </Drawer>
  );
}
