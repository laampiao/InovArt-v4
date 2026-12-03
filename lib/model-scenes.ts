export const MODEL_VIEWER_SRC = "https://ajax.googleapis.com/ajax/libs/model-viewer/4.3.1/model-viewer.min.js";

const studioObjects = {
  paintbrush: ["pincel", "Pincel"], palette: ["paleta", "Paleta de pintura"], pencil: ["lapis", "Lápis de cor"],
  book: ["livro", "Livro"], guitar: ["violao", "Violão"], drums: ["bateria", "Bateria"], camera: ["camera", "Câmera instantânea"],
  notebook: ["caderno", "Caderno"], sculpture: ["escultura", "Busto"], mask: ["mascara", "Máscara cênica"], printer: ["impressora", "Impressora 3D"],
  printRoller: ["rolo", "Rolo de pintura"], scissors: ["tesoura", "Tesoura de artesanato"], watercolor: ["aquarela", "Aquarelas"],
} as const;

export type ModelScene = "ceramicVessel" | keyof typeof studioObjects;

export const MODEL_SCENES: readonly ModelScene[] = ["ceramicVessel", ...Object.keys(studioObjects) as (keyof typeof studioObjects)[]];

export function getModelScene(scene: ModelScene): { src: string; poster?: string; orbit: string; label: string } {
  if (scene === "ceramicVessel") return {
    src: "/models/arte/vaso.gltf", poster: "/models/arte/vaso.png", orbit: "22deg 70deg 112%", label: "Vaso de cerâmica",
  };
  const [file, label] = studioObjects[scene];
  return { src: `/models/arte/licenciados/${file}.glb`, orbit: "25deg 72deg 124%", label };
}
