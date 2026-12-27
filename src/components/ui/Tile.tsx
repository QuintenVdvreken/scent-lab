export const ICONS: Record<string, string> = {
  flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3M7.5 14h9',
  drop: 'M12 3.5s6 6.4 6 10.8a6 6 0 0 1-12 0C6 9.9 12 3.5 12 3.5zM9.2 14.6a2.8 2.8 0 0 0 2.6 2.7',
  bottle: 'M10 3h4v3h-4zM8.5 8h7v12.5a.5.5 0 0 1-.5.5H9a.5.5 0 0 1-.5-.5z',
  list: 'M6 4h12v16H6zM9 8.5h6M9 12h6M9 15.5h4',
  sliders: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8z',
  beaker: 'M8 3h8M9 3v5L4.5 18A2 2 0 0 0 6.3 21h11.4a2 2 0 0 0 1.8-3L15 8V3M7 14h10',
  scale: 'M12 4v16M6 20h12M5 8l-2 6a3 3 0 0 0 6 0zM19 8l-2 6a3 3 0 0 0 6 0zM5 8h14',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  target: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9zM12 11.2a.8.8 0 1 0 0 1.6a.8.8 0 1 0 0-1.6z',
  blind: 'M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.6 6.6A17 17 0 0 0 3 12s4 6 9 6a9 9 0 0 0 4-.9M9.9 9.9a3 3 0 0 0 4.2 4.2',
};

export function Tile({ icon, from, to }: { icon: string; from: string; to: string }) {
  return (
    <span
      className="grid size-[30px] place-items-center rounded-control text-white [&_svg]:size-[17px] [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.8] [&_svg]:stroke-linecap-round [&_svg]:stroke-linejoin-round"
      style={{ background: `linear-gradient(160deg,${from},${to})` }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24">
        <path d={ICONS[icon]} />
      </svg>
    </span>
  );
}

export const NAV_TINTS: Record<string, [string, string]> = {
  dashboard: ['#0A84FF', '#5E5CE6'],
  mixlab: ['#5AC8FA', '#0A84FF'],
  collection: ['#FFB340', '#FF9F0A'],
  log: ['#BF5AF2', '#8E44D6'],
  settings: ['#8E8E93', '#636366'],
  atelier: ['#30D158', '#1FA64A'],
  materials: ['#FF6B6B', '#FF375F'],
  batches: ['#64D2FF', '#5E5CE6'],
  stock: ['#FFB340', '#FF9F0A'],
};
