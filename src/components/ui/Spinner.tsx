import { cx } from './cx';

/**
 * De ene laadindicator van de app, in Apple-stijl: acht spaken die in stappen ronddraaien.
 * Neemt de tekstkleur over; `size` volgt de iconmaten (16 standaard, 14 klein, 20 groot).
 * Bij "minder beweging" staat hij stil, de oplopende dekking toont nog steeds dat het bezig is.
 */
export function Spinner({ size = 16, className, label }: { size?: 14 | 16 | 20 | 28; className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={cx('spinner shrink-0', className)}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {Array.from({ length: 8 }, (_, index) => (
        <line
          key={index}
          x1="12"
          y1="3"
          x2="12"
          y2="7.2"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity={0.18 + (index / 7) * 0.82}
          transform={`rotate(${index * 45} 12 12)`}
        />
      ))}
    </svg>
  );
}
