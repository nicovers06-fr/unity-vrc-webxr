// Anti-clignotement de la vue principale (Scene/Game).
//
// Cause diagnostiquée : le ResizeObserver appelait renderer.setSize()
// immédiatement, entre deux frames. setSize réalloue le drawing buffer
// WebGL, ce qui l'efface ; le compositeur pouvait présenter ce buffer
// vide/transparent avant le prochain rendu requestAnimationFrame =>
// clignotement visible, surtout pendant les animations de panneaux
// (swipe), les drags de séparateurs et les changements de layout, où
// les resize arrivent en rafale. En plus, setSize était appelé même
// quand la taille n'avait pas changé (le ResizeObserver se déclenche
// aussi à l'observation initiale et sur des layouts voisins).
//
// Correctif : ce « gate » ne fait qu'enregistrer la taille demandée
// (dédupliquée, coalescée : seule la dernière compte). Editor3D
// l'applique au début de sa boucle requestAnimationFrame unique
// (renderer.setAnimationLoop, qui est le rAF fenêtre hors VR et le
// rAF XR en session), juste avant renderer.render() : réallocation +
// rendu ont lieu dans la même frame, aucun buffer effacé n'est jamais
// présenté. Aucun setState React par frame n'est impliqué.

export interface ViewportSize { width: number; height: number; pixelRatio: number }

export class ViewportResizeGate {
  private applied: ViewportSize | null = null;
  private pending: ViewportSize | null = null;
  /** Nombre de resize réellement appliqués (preuve/test, diagnostic). */
  appliedCount = 0;
  /** Nombre de demandes ignorées (doublons ou coalescées). */
  ignoredCount = 0;

  /**
   * Enregistre une demande de resize. Renvoie true si elle diffère de
   * la taille appliquée/en attente (elle sera appliquée à la prochaine
   * frame), false si c'est un doublon sans effet.
   */
  request(width: number, height: number, pixelRatio: number): boolean {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const pr = Math.max(0.5, Math.min(2, pixelRatio || 1));
    const current = this.pending ?? this.applied;
    if (current && current.width === w && current.height === h && current.pixelRatio === pr) {
      this.ignoredCount += 1;
      return false;
    }
    if (this.pending) this.ignoredCount += 1; // demande précédente coalescée
    this.pending = { width: w, height: h, pixelRatio: pr };
    return true;
  }

  /**
   * À appeler dans la boucle de rendu, juste avant de dessiner :
   * renvoie la taille à appliquer (une seule fois), ou null.
   */
  take(): ViewportSize | null {
    if (!this.pending) return null;
    // Retour à la taille déjà appliquée (aller-retour pendant une
    // animation) : rien à réallouer.
    if (this.applied
      && this.applied.width === this.pending.width
      && this.applied.height === this.pending.height
      && this.applied.pixelRatio === this.pending.pixelRatio) {
      this.pending = null;
      this.ignoredCount += 1;
      return null;
    }
    this.applied = this.pending;
    this.pending = null;
    this.appliedCount += 1;
    return this.applied;
  }

  get size(): ViewportSize | null { return this.applied; }
  get hasPending(): boolean { return this.pending !== null; }
}
