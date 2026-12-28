// Dropzone géante de la vue Scene (ADR-0040) : déposer un .zip de
// projet VRChat/Unity sur la zone de visu = File > Open Project…
// (même loader, même confirmation, solo local). Logique pure testée :
// seuls les drags de FICHIERS externes activent l'overlay — les drags
// internes (prefabs SDK, panneaux, hiérarchie) ne portent pas le type
// « Files » et ne sont jamais interceptés.

export interface DroppedFileLike {
  name: string;
  type: string;
}

export function isZipFile(file: DroppedFileLike): boolean {
  return /\.zip$/i.test(file.name.trim())
    || file.type === "application/zip"
    || file.type === "application/x-zip-compressed";
}

/** Vrai si le drag en cours transporte des fichiers du système. */
export function dragHasFiles(types: readonly string[] | DOMStringList): boolean {
  return Array.from(types as ArrayLike<string>).includes("Files");
}

export type DropClassification =
  | { kind: "zip"; file: DroppedFileLike; extraCount: number }
  | { kind: "refused"; message: string };

export function classifyProjectDrop(
  files: readonly DroppedFileLike[],
): DropClassification {
  if (!files.length) {
    return {
      kind: "refused",
      message: "Aucun fichier déposé : glisse un projet VRChat/Unity au format .zip sur la vue Scene.",
    };
  }
  const zip = files.find(isZipFile);
  if (!zip) {
    const names = files.map((f) => `« ${f.name} »`).join(", ");
    return {
      kind: "refused",
      message: `Fichier refusé : ${names} n'est pas un .zip. Dépose un projet VRChat/Unity compressé en .zip (File > Open Project…), ou ouvre une scène .unity/.json via File > Open Scene….`,
    };
  }
  return { kind: "zip", file: zip, extraCount: files.length - 1 };
}
