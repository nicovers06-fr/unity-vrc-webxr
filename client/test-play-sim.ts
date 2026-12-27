// Test de la simulation Play des scripts (client/src/playSim.ts) et de
// l'interaction paramétrable par objet (InteractionSettings, model.ts) :
//
//   bun client/test-play-sim.ts
//
// Vérifie :
// - le CubeInteractif du projet de base (InteractExample.cs Udon# direct)
//   change de couleur à chaque déclenchement en Play, libellé
//   InteractionText affiché, restauration à l'arrêt (snapshot) ;
// - l'équivalent TypeScript et les templates TS/CS tournent aussi ;
// - RIEN n'est codé en dur : méthode (clic/proximité/touche/regard),
//   fonction appelée (choisie parmi les méthodes du script), texte,
//   distance max et touche sont réglés par objet et respectés ;
// - ce qui n'est pas simulable est signalé en français, jamais en silence ;
// - les réglages persistent (JSON de scène), se normalisent (anciens
//   projets) et sont reportés dans le placeholder UdonBehaviour exporté.
import {
  PlaySimulation, listScriptMethods, resolveInteractionFunction, type SimHost,
} from "./src/playSim";
import {
  buildUnityExport, defaultInteraction, makeObject, normalizeInteraction,
  parseSceneJson, type InteractionSettings, type SceneData, type Vec3,
} from "./src/model";
import { CS_TEMPLATE, TS_TEMPLATE, type ScriptAsset } from "./src/udon";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const CS_EXAMPLE: ScriptAsset = {
  id: "script-cs", name: "InteractExample", language: "udonsharp",
  source: `using UdonSharp;
using UnityEngine;
using VRC.SDKBase;
using VRC.Udon;

public class InteractExample : UdonSharpBehaviour
{
    private MeshRenderer _renderer;
    public int clickCount = 0;

    void Start()
    {
        _renderer = GetComponent<MeshRenderer>();
        InteractionText = "Changer la couleur";
        Debug.Log("InteractExample prêt");
    }

    public override void Interact()
    {
        if (_renderer == null) return;
        clickCount = clickCount + 1;
        _renderer.material.color = new Color(
            Random.Range(0f, 1f),
            Random.Range(0f, 1f),
            Random.Range(0f, 1f));
        Debug.Log("Couleur changée " + clickCount);
    }

    public void Reinitialiser()
    {
        _renderer.material.color = Color.cyan;
        transform.position = new Vector3(0f, 0.5f, 2f);
    }
}
`,
};

interface Harness {
  scene: SceneData;
  cubeId: string;
  logs: string[];
  sim: PlaySimulation;
  playerPos: Vec3;
  snapshot: string;
}

function harness(
  script: ScriptAsset,
  interaction: Partial<InteractionSettings> = {},
  playerPos: Vec3 = [0, 1.6, -2],
): Harness {
  const scene: SceneData = { name: "TestPlay", objects: [], scripts: [script] };
  const cube = makeObject("cube", scene);
  cube.name = "CubeInteractif";
  cube.color = "#35c4dd";
  cube.pos = [0, 0.5, 2];
  cube.scriptId = script.id;
  cube.vrc.udonBehaviour = true;
  cube.interaction = { ...defaultInteraction(), ...interaction };
  scene.objects.push(cube);
  const logs: string[] = [];
  let seed = 0.4242;
  const host: SimHost = {
    getObject: (id) => scene.objects.find((o) => o.id === id),
    findObjectByName: (name) => scene.objects.find((o) => o.name === name),
    setColor: (id, color) => {
      const o = scene.objects.find((x) => x.id === id);
      if (o) o.color = color;
    },
    setActive: (id, active) => {
      const o = scene.objects.find((x) => x.id === id);
      if (o) o.active = active;
    },
    setTransform: (id, patch) => {
      const o = scene.objects.find((x) => x.id === id);
      if (o) Object.assign(o, patch);
    },
    setText: () => undefined,
    log: (message, level) => logs.push(`${level}: ${message}`),
    playerName: "Nicolas",
    playerPosition: () => playerPos,
    random: () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    },
  };
  const snapshot = JSON.stringify(scene);
  const sim = new PlaySimulation(scene, host);
  return { scene, cubeId: cube.id, logs, sim, playerPos, snapshot };
}
const cubeOf = (h: Harness) => h.scene.objects.find((o) => o.id === h.cubeId) as NonNullable<
  ReturnType<typeof h.scene.objects.find>
>;

// ---- 1. CubeInteractif C# : Start, libellé, couleur à chaque clic ----
{
  const h = harness(CS_EXAMPLE);
  h.sim.start();
  check("Start() C# exécuté (Debug.Log en Console)",
    h.logs.some((l) => l.includes("InteractExample prêt")), h.logs.join(" | "));
  const info = h.sim.interactables().get(h.cubeId);
  check("objet interactif, fonction automatique Interact",
    info?.functionName === "Interact" && info.method === "click");
  check("libellé = InteractionText du script", info?.label === "Changer la couleur", info?.label);
  const before = cubeOf(h).color;
  check("déclenchement clic accepté", h.sim.trigger(h.cubeId, "clic"));
  const after1 = cubeOf(h).color;
  check("le cube change de couleur au clic", after1 !== before, `${before} -> ${after1}`);
  h.sim.trigger(h.cubeId, "clic");
  check("et encore au clic suivant", cubeOf(h).color !== after1, cubeOf(h).color);
  check("Debug.Log du script en Console",
    h.logs.some((l) => l.includes("Couleur changée 2")));
  // Restauration à l'arrêt : le snapshot d'avant Play (comme App.tsx).
  const restored = parseSceneJson(h.snapshot);
  check("restauration à l'arrêt : couleur d'origine",
    restored.objects[0]?.color === "#35c4dd", restored.objects[0]?.color);
  h.sim.dispose();
}

// ---- 2. TypeScript : template + variante couleur ----
{
  const h = harness({ id: "s-ts", name: "InteractExample", language: "typescript", source: TS_TEMPLATE });
  h.sim.start();
  h.sim.trigger(h.cubeId, "clic");
  check("template TypeScript : Interact compte et logue",
    h.logs.some((l) => l.includes("Interactions : 1")), h.logs.join(" | "));
  h.sim.dispose();

  const tsColor: ScriptAsset = {
    id: "s-ts2", name: "CubeCouleur", language: "typescript",
    source: `export class CubeCouleur extends UdonSharpBehaviour {
  private rend: MeshRenderer;
  Start(): void {
    this.rend = this.GetComponent<MeshRenderer>();
    this.InteractionText = "Peindre";
  }
  Interact(): void {
    this.rend.material.color = new Color(Random.Range(0, 1), 0.5, 0.25);
    this.gameObject.SetActive(true);
  }
}
`,
  };
  const h2 = harness(tsColor);
  h2.sim.start();
  check("libellé TS via InteractionText", h2.sim.interactables().get(h2.cubeId)?.label === "Peindre");
  const before = cubeOf(h2).color;
  h2.sim.trigger(h2.cubeId, "clic");
  check("cube TypeScript change de couleur", cubeOf(h2).color !== before,
    `${before} -> ${cubeOf(h2).color}`);
  h2.sim.dispose();
}

// ---- 3. Template Udon# direct ----
{
  const h = harness({ id: "s-cs2", name: "InteractExampleDirect", language: "udonsharp", source: CS_TEMPLATE });
  h.sim.start();
  h.sim.trigger(h.cubeId, "clic");
  check("template Udon# direct : Interact logue",
    h.logs.some((l) => l.includes("Interactions : 1")), h.logs.join(" | "));
  h.sim.dispose();
}

// ---- 4. Paramétrable : fonction choisie, texte, distance ----
{
  const h = harness(CS_EXAMPLE, {
    functionName: "Reinitialiser", text: "Remettre le cube", maxDistance: 3.5,
  });
  h.sim.start();
  const info = h.sim.interactables().get(h.cubeId);
  check("fonction choisie respectée (pas Interact en dur)",
    info?.functionName === "Reinitialiser", info?.functionName);
  check("texte réglé sur l'objet prioritaire", info?.label === "Remettre le cube");
  check("distance max réglée", info?.maxDistance === 3.5);
  cubeOf(h).color = "#ff0000";
  cubeOf(h).pos = [5, 5, 5];
  h.sim.trigger(h.cubeId, "clic");
  check("la fonction choisie tourne (couleur cyan + transform)",
    cubeOf(h).color === "#00ffff" && cubeOf(h).pos[2] === 2,
    `${cubeOf(h).color} ${JSON.stringify(cubeOf(h).pos)}`);
  h.sim.dispose();

  const methods = listScriptMethods(CS_EXAMPLE);
  check("liste des méthodes pour l'Inspector",
    methods.some((m) => m.name === "Interact" && m.paramCount === 0)
    && methods.some((m) => m.name === "Reinitialiser"));
  check("résolution automatique = Interact",
    resolveInteractionFunction(methods, defaultInteraction()) === "Interact");
  check("fonction introuvable = non interactif (jamais imposée)",
    resolveInteractionFunction(methods, { ...defaultInteraction(), functionName: "NExistePas" }) === null);
}

// ---- 5. Méthodes d'interaction : proximité, regard, touche ----
{
  // Proximité : joueur loin -> rien ; dans le rayon -> déclenche ; réarmé.
  const h = harness(CS_EXAMPLE, { method: "proximity", maxDistance: 2 }, [0, 1.6, -10]);
  h.sim.start();
  const before = cubeOf(h).color;
  h.sim.update(1 / 60);
  check("proximité : rien hors du rayon", cubeOf(h).color === before);
  h.playerPos[2] = 1; // à ~1,5 m du cube (0, 0.5, 2)
  h.sim.update(1 / 60);
  const afterEnter = cubeOf(h).color;
  check("proximité : déclenche à l'entrée du rayon", afterEnter !== before);
  check("proximité : libellé affichable dans le rayon",
    h.sim.proximityLabel()?.objectId === h.cubeId);
  h.sim.update(1 / 60);
  check("proximité : pas de redéclenchement en restant dedans",
    cubeOf(h).color === afterEnter);
  h.playerPos[2] = -10;
  h.sim.update(1 / 60);
  h.playerPos[2] = 1;
  h.sim.update(1 / 60);
  check("proximité : réarmée après sortie puis retour", cubeOf(h).color !== afterEnter);
  h.sim.dispose();

  // Regard : entrée du regard déclenche, sortie réarme.
  const h2 = harness(CS_EXAMPLE, { method: "hover" });
  h2.sim.start();
  const b2 = cubeOf(h2).color;
  h2.sim.setHovered(h2.cubeId);
  const a2 = cubeOf(h2).color;
  check("regard : déclenche dès que visé", a2 !== b2);
  h2.sim.setHovered(h2.cubeId);
  check("regard : pas de boucle en restant visé", cubeOf(h2).color === a2);
  h2.sim.setHovered(null);
  h2.sim.setHovered(h2.cubeId);
  check("regard : réarmé après détournement", cubeOf(h2).color !== a2);
  h2.sim.dispose();

  // Touche : réglages exposés (l'App déclenche sur la touche visée).
  const h3 = harness(CS_EXAMPLE, { method: "key", key: "F" });
  h3.sim.start();
  const info3 = h3.sim.interactables().get(h3.cubeId);
  check("touche : méthode + touche réglées, libellé explicite",
    info3?.method === "key" && info3.key === "F" && info3.label.includes("touche F"),
    info3?.label);
  h3.sim.dispose();
}

// ---- 6. Non simulable : signalé en français, script pas tué ----
{
  const script: ScriptAsset = {
    id: "s-net", name: "Reseau", language: "udonsharp",
    source: `using UdonSharp;
using UnityEngine;
using VRC.SDKBase;
using VRC.Udon;

public class Reseau : UdonSharpBehaviour
{
    public override void Interact()
    {
        SendCustomNetworkEvent(VRC.Udon.Common.Interfaces.NetworkEventTarget.All, "Ping");
        Debug.Log("après le réseau");
    }
}
`,
  };
  const h = harness(script);
  h.sim.start();
  h.sim.trigger(h.cubeId, "clic");
  check("réseau non simulé signalé en français",
    h.logs.some((l) => l.includes("non simulé") && l.includes("SendCustomNetworkEvent")),
    h.logs.join(" | "));
  check("le reste du script tourne malgré tout",
    h.logs.some((l) => l.includes("après le réseau")));
  h.sim.dispose();
}

// ---- 7. Persistance + normalisation + export ----
{
  const settings: InteractionSettings = {
    method: "key", functionName: "Reinitialiser", text: "Remettre",
    maxDistance: 4, key: "F",
  };
  const h = harness(CS_EXAMPLE, settings);
  const roundTrip = parseSceneJson(JSON.stringify(h.scene));
  check("réglages persistés dans le JSON de scène (round-trip)",
    JSON.stringify(roundTrip.objects[0]?.interaction) === JSON.stringify(settings),
    JSON.stringify(roundTrip.objects[0]?.interaction));
  check("ancien projet sans interaction = défauts",
    JSON.stringify(normalizeInteraction(undefined)) === JSON.stringify(defaultInteraction()));
  check("réglages invalides bornés",
    normalizeInteraction({ method: "nimporte", maxDistance: 999, key: "€" }).method === "click"
    && normalizeInteraction({ maxDistance: 999 }).maxDistance === 30);
  const files = buildUnityExport(h.scene);
  const yaml = files.find((f) => f.path.endsWith(".unity"))?.content ?? "";
  check("export : interaction reportée dans le placeholder UdonBehaviour",
    yaml.includes('interactionText: "Remettre"')
    && yaml.includes("proximity: 4")
    && yaml.includes("Reinitialiser")
    && yaml.includes("touche F"),
    yaml.split("\n").filter((l) => l.includes("nteraction") || l.includes("proximity")).join(" | "));
  h.sim.dispose();
}

console.log(failed ? "\nÉCHECS présents." : "\nTous les contrôles Play passent.");
process.exit(failed ? 1 : 0);
