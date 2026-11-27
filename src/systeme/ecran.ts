/** Empêche la mise en veille ; renvoie la fonction qui libère le verrou. */
export async function garderEcranAllume(): Promise<() => void> {
  let verrou: WakeLockSentinel | null = null;
  let libere = false;
  const demander = async () => {
    try {
      verrou = 'wakeLock' in navigator ? await navigator.wakeLock.request('screen') : null;
    } catch {
      verrou = null;
    }
    if (libere) {
      void verrou?.release();
      verrou = null;
    }
  };
  const surVisibilite = () => {
    if (document.visibilityState === 'visible') void demander();
  };
  await demander();
  document.addEventListener('visibilitychange', surVisibilite);
  return () => {
    libere = true;
    document.removeEventListener('visibilitychange', surVisibilite);
    void verrou?.release();
  };
}
