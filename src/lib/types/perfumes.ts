import type { Pyramid } from '@/lib/perfumes/blend';

/** Ruwe rij uit de `perfumes`-tabel. */
export interface PerfumeRow {
  id: string;
  name: string;
  house: string;
  color: string;
  is_tester: boolean;
  profile: number[];
  projection: number;
  longevity: number;
  pyramid: Pyramid | null;
  pyramid_src: string | null;
  note_check: boolean;
}

export const PERFUME_COLS =
  'id,name,house,color,is_tester,profile,projection,longevity,pyramid,pyramid_src,note_check';

export const COLORS = [
  '#E0A030', '#3F8FB8', '#C4513D', '#6B9E5B', '#8A62B5', '#D17AA0', '#7A6A55', '#2F9E9A',
  '#E27D60', '#85CDCA', '#C38D9E', '#41B3A3',
];