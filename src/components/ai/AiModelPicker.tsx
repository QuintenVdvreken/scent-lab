'use client';

import { useEffect, useState } from 'react';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { Select, cx } from '@/components/ui';
import { en as eEn, nl as eNl } from '@/lib/utils/i18n/wp/e';

export interface AiConfigState {
  aiEnabled: boolean;
  preferredModel: string;
  providers: { provider: string; label: string; envKey: string; configured: boolean }[];
  models: { id: string; provider: string; model: string; label: string; tierNoteNl: string; tierNoteEn: string; envKey: string; configured: boolean }[];
}

export function formatAiErrorMessage(
  status: number,
  payload: { error?: string; tried?: string[]; retryAfterSec?: number; scope?: string; retryAfter?: number } | null,
  nl: boolean,
): string {
  const code = payload?.error ?? '';
  const triedList = Array.isArray(payload?.tried) && payload!.tried.length
    ? payload!.tried.slice(0, 4).map(formatAiModelBadge).join(', ')
    : '';

  if (status === 403 || code === 'ai-off') {
    return nl ? 'AI staat uit in je accountinstellingen.' : 'AI is disabled in your account settings.';
  }
  /* WP-E: limiet per minuut of per dag (ai_take). Blijft staan in het paneel, geen toast. */
  if (status === 429 && (payload?.scope === 'minute' || payload?.scope === 'day')) {
    const E = nl ? eNl : eEn;
    if (payload.scope === 'day') return E.eLimitDay;
    return E.eLimitMinute.replace('{s}', String(Math.max(1, Math.ceil(payload.retryAfter ?? payload.retryAfterSec ?? 30))));
  }
  if (code === 'local-rate-limit') {
    return nl
      ? `Even rustig aan: wacht ca. ${payload?.retryAfterSec ?? 20} seconden voor je volgende vraag.`
      : `Easy there: please wait ~${payload?.retryAfterSec ?? 20}s before sending another prompt.`;
  }
  if (code === 'nothing-yet') {
    return nl
      ? 'Schrijf eerst zelf iets op je bord. Lumen denkt mee met jouw woorden, maar begint niet in jouw plaats.'
      : 'Write something on your board first. Lumen thinks along with your words, but doesn’t start for you.';
  }
  if (code === 'empty-collection') {
    return nl
      ? 'Je grondstoffencollectie is nog leeg. Voeg eerst grondstoffen toe aan je kast — de AI kiest alleen uit wat je zelf hebt.'
      : 'Your material collection is empty. Add materials to your cabinet first — AI only selects from your own stock.';
  }
  if (code === 'no-key') {
    return nl
      ? 'Geen AI-sleutel ingesteld op de server (bv. GEMINI_API_KEY, GROQ_API_KEY of OPENROUTER_API_KEY).'
      : 'No AI API key configured on the server (e.g. GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY).';
  }
  if (code === 'provider-quota' || status === 429) {
    return nl
      ? `De gekozen AI-provider meldt een quota- of limietfout${triedList ? ` (geprobeerd: ${triedList})` : ''}. Kies een ander model hierboven of voeg een gratis Groq/OpenRouter-sleutel toe op Vercel.`
      : `The selected AI provider reported a quota/limit error${triedList ? ` (tried: ${triedList})` : ''}. Pick another model above or add a free Groq/OpenRouter key on Vercel.`;
  }
  if (code === 'provider-auth') {
    return nl
      ? `De ingestelde AI-sleutel werd geweigerd${triedList ? ` (${triedList})` : ''}. Controleer de sleutel in je server-instellingen.`
      : `The configured AI key was rejected${triedList ? ` (${triedList})` : ''}. Check your server environment keys.`;
  }
  return nl
    ? `AI kon nu niet antwoorden${triedList ? ` (geprobeerd: ${triedList})` : ''}. Probeer een ander model of opnieuw.`
    : `AI could not respond right now${triedList ? ` (tried: ${triedList})` : ''}. Try another model or retry.`;
}

export default function AiModelPicker({
  nl,
  compact = false,
  value,
  onChange,
  name,
  id,
  className,
}: {
  nl: boolean;
  compact?: boolean;
  value?: string;
  onChange?: (nextModel: string) => void;
  name?: string;
  id?: string;
  className?: string;
}) {
  const [cfg, setCfg] = useState<AiConfigState | null>(null);
  const [selected, setSelected] = useState(value ?? 'auto');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (value !== undefined) setSelected(value);
  }, [value]);

  useEffect(() => {
    let alive = true;
    fetch('/api/ai/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AiConfigState | null) => {
        if (!alive || !data) return;
        setCfg(data);
        if (value === undefined) {
          setSelected(data.preferredModel || 'auto');
          onChange?.(data.preferredModel || 'auto');
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelect = async (next: string) => {
    setSelected(next);
    onChange?.(next);
    if (!name) {
      setSaving(true);
      await fetch('/api/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredModel: next }),
      }).catch(() => {});
      setSaving(false);
    }
  };

  const configuredModels = cfg?.models.filter((m) => m.configured) ?? [];
  const otherModels = cfg?.models.filter((m) => !m.configured) ?? [];

  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <Select
        id={id}
        name={name}
        value={selected}
        disabled={saving}
        aria-label={nl ? 'AI-model kiezen' : 'Choose AI model'}
        onChange={(e) => void handleSelect(e.target.value)}
        className={compact ? '!h-7 max-w-[9.5rem] truncate px-2 text-xs' : undefined}
      >
        <option value="auto">
          {compact
            ? nl ? 'Automatisch' : 'Automatic'
            : nl
              ? 'Automatisch, met een ander model als reserve'
              : 'Automatic, with another model as backup'}
        </option>
        {configuredModels.length > 0 && (
          <optgroup label={nl ? 'Klaar voor gebruik' : 'Ready to use'}>
            {configuredModels.map((m) => (
              <option key={m.id} value={m.id}>
                {compact ? m.label : `${m.label}, ${nl ? m.tierNoteNl : m.tierNoteEn}`}
              </option>
            ))}
          </optgroup>
        )}
        {otherModels.length > 0 && (
          <optgroup label={nl ? 'Nog niet beschikbaar: sleutel ontbreekt op de server' : 'Not available yet: key missing on the server'}>
            {otherModels.map((m) => (
              <option key={m.id} value={m.id} disabled>
                {m.label} ({m.envKey})
              </option>
            ))}
          </optgroup>
        )}
      </Select>

      {!compact && cfg && (
        <p className="m-0 text-xs leading-snug text-muted">
          {cfg.providers.some((p) => p.configured)
            ? `${nl ? 'Beschikbaar op de server' : 'Available on the server'}: ${cfg.providers
                .filter((p) => p.configured)
                .map((p) => p.label)
                .join(', ')}`
            : nl
              ? 'Er staat nog geen sleutel op de server. Lumen werkt pas als de beheerder er een toevoegt.'
              : 'There is no key on the server yet. Lumen works once the administrator adds one.'}
        </p>
      )}
    </div>
  );
}
