'use client';

import { useEffect } from 'react';

/**
 * Een link als /app/settings#modules komt vanuit de app eerst op het laadscherm uit, waar dat stuk nog niet bestaat.
 * Zet dit op de pagina zelf: zodra ze er staat, springt ze naar het juiste stuk.
 */
export default function HashScroll() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, []);
  return null;
}
