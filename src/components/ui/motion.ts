/*
 * De twee veren van de app voor Motion, gelijk aan --spring-snappy en --spring-smooth in globals.css
 * (snappy: kritisch gedempt, ongeveer 300 ms; smooth: dempingsgraad ~0,72, ongeveer 550 ms, licht natrillen).
 */
export const SPRING_SMOOTH = { type: 'spring', stiffness: 256, damping: 23, mass: 1 } as const;
export const SPRING_SNAPPY = { type: 'spring', stiffness: 484, damping: 44, mass: 1 } as const;
