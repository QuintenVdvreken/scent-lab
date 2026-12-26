/** Onthoudt een gekozen weergave een jaar lang op dit apparaat. In een cookie, zodat de server de pagina meteen goed tekent. */
export function rememberView(name: 'lab-view' | 'materials-view', value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
}
