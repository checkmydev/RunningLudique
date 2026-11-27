import type * as THREE from 'three';

/** `vr` : décor complet autour du joueur ; `passthrough` : le jeu par-dessus la pièce réelle. */
export type ModeXR = 'vr' | 'passthrough';

const TYPE_SESSION: Record<ModeXR, XRSessionMode> = { vr: 'immersive-vr', passthrough: 'immersive-ar' };

/** Les modes immersifs que ce navigateur propose (aucun sur tablette, les deux sur le Quest 3). */
export async function modesXRDisponibles(): Promise<ModeXR[]> {
  const xr = typeof navigator === 'undefined' ? undefined : navigator.xr;
  if (!xr) return [];
  const modes: ModeXR[] = [];
  for (const mode of ['vr', 'passthrough'] as const) {
    try {
      if (await xr.isSessionSupported(TYPE_SESSION[mode])) modes.push(mode);
    } catch {
      // refusé (contexte non sécurisé, politique) : mode non proposé
    }
  }
  return modes;
}

/** Appelé à l'entrée (mode, et si le sol est connu) puis à la sortie (null). */
export type SurChangementXR = (mode: ModeXR | null, solConnu: boolean) => void;
/** Appelé quand le casque masque l'appli (menu système ouvert : faux) ou la réaffiche (vrai). */
export type SurVisibiliteXR = (visible: boolean) => void;

/** Entrée et sortie d'une session immersive sur le moteur unique. */
export class SessionXR {
  private session: XRSession | null = null;
  /** Demande de session en cours : un double appui ne doit pas en lancer une seconde. */
  private entrant = false;

  constructor(
    private readonly moteur: THREE.WebGLRenderer,
    private readonly surChangement: SurChangementXR,
    private readonly surVisibilite: SurVisibiliteXR = () => undefined,
  ) {}

  get active(): boolean {
    return this.session !== null;
  }

  /** À appeler directement depuis un geste de l'utilisateur (clic) : le navigateur l'exige. */
  async entrer(mode: ModeXR): Promise<void> {
    if (this.session || this.entrant || !navigator.xr) return;
    this.entrant = true;
    let session: XRSession;
    try {
      session = await navigator.xr.requestSession(TYPE_SESSION[mode], { optionalFeatures: ['local-floor'] });
    } finally {
      this.entrant = false;
    }
    this.session = session;
    // Sans « local-floor » (rare), l'origine est à hauteur des yeux : la scène est décalée en conséquence.
    const solConnu = session.enabledFeatures === undefined || session.enabledFeatures.includes('local-floor');
    const surVisibilite = () => this.surVisibilite(session.visibilityState === 'visible');
    const surFin = () => {
      session.removeEventListener('end', surFin);
      session.removeEventListener('visibilitychange', surVisibilite);
      this.session = null;
      this.surVisibilite(true);
      this.surChangement(null, true);
    };
    session.addEventListener('end', surFin);
    session.addEventListener('visibilitychange', surVisibilite);
    try {
      this.surChangement(mode, solConnu);
      this.moteur.xr.setReferenceSpaceType(solConnu ? 'local-floor' : 'local');
      await this.moteur.xr.setSession(session);
    } catch (e) {
      await session.end().catch(() => undefined); // déclenche surFin : retour à l'affichage tablette
      throw e;
    }
  }

  /** Termine la session en cours (fin de course) ; le retour à l'écran se fait sur l'évènement « end ». */
  quitter(): void {
    void this.session?.end().catch(() => undefined);
  }
}
