// Draws 3D models for the canvas (three.js, MIT). A script of its own, dist/webview/model.js: the canvas loads it when
// it first has a model to draw (models.ts), so a pipeline without one opens as fast as before.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FIRST_LOOK, FIELD, Gaze, distance } from "./gaze";

/** A model ready to be drawn. */
export interface Model {
  /** It has no colours and no pictures of its own, so it is all white. */
  white: boolean;
  /** Draws it into the one drawing surface there is, so many pixels large, and gives that back. */
  draw(gaze: Gaze, width: number, height: number): HTMLCanvasElement;
  /** As a picture, which stays when another is drawn. */
  picture(gaze: Gaze, width: number, height: number): string;
  close(): void;
}
export interface Models {
  FIRST_LOOK: Gaze;
  read(bytes: ArrayBuffer): Promise<Model>;
}

/** One surface for every model: a page may have only so many. */
let surface: { renderer: THREE.WebGLRenderer; light: THREE.Texture } | undefined;
function draws(): NonNullable<typeof surface> {
  if (surface && !surface.renderer.getContext().isContextLost()) return surface;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    throw new Error("The editor cannot draw in 3D on this PC right now");
  }
  renderer.toneMapping = THREE.NeutralToneMapping;
  const room = new RoomEnvironment();
  const maker = new THREE.PMREMGenerator(renderer);
  const light = maker.fromScene(room, 0.04).texture;
  maker.dispose();
  room.dispose();
  return (surface = { renderer, light });
}

async function read(bytes: ArrayBuffer): Promise<Model> {
  const { scene: thing } = await new GLTFLoader().parseAsync(bytes, "").catch((err: Error) => {
    throw new Error(/DRACO|Meshopt|KTX2/i.test(err.message) ? "This model is compressed in a way that cannot be shown here" : "This file cannot be read as a model (GLB)");
  });
  const round = new THREE.Box3().setFromObject(thing, true).getBoundingSphere(new THREE.Sphere());
  if (!(round.radius > 0)) throw new Error("There is nothing to see in this model");
  const scene = new THREE.Scene();
  scene.add(thing);
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  scene.add(sun, sun.target);
  sun.target.position.copy(round.center);
  const camera = new THREE.PerspectiveCamera(FIELD);
  const draw: Model["draw"] = (gaze, width, height) => {
    const { renderer, light } = draws();
    scene.environment = light;
    renderer.setPixelRatio(1);
    renderer.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), false);
    camera.aspect = width / height;
    const far = distance(round.radius, camera.aspect) / gaze.near;
    camera.position.setFromSphericalCoords(far, Math.PI / 2 - gaze.up, gaze.round).add(round.center);
    camera.lookAt(round.center);
    camera.near = Math.max(far - round.radius * 1.1, far / 1000);
    camera.far = far + round.radius * 1.1;
    camera.updateProjectionMatrix();
    // The light goes along, over the shoulder: the side looked at is never dark.
    sun.position.copy(camera.position).add(new THREE.Vector3(0, round.radius, 0));
    renderer.render(scene, camera);
    return renderer.domElement;
  };
  let white = true;
  thing.traverse((o) => {
    const { geometry, material } = o as THREE.Mesh;
    for (const m of (material ? [material].flat() : []) as THREE.MeshStandardMaterial[]) if (m.map || m.emissiveMap || geometry.hasAttribute("color") || m.color?.getHex() !== 0xffffff) white = false;
  });
  return {
    white,
    draw,
    picture: (gaze, width, height) => draw(gaze, width, height).toDataURL("image/png"),
    close() {
      thing.traverse((o) => {
        const { geometry, material } = o as THREE.Mesh;
        geometry?.dispose();
        for (const m of material ? [material].flat() : []) {
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) {
            v.dispose();
            (v.source.data as Partial<ImageBitmap> | null)?.close?.();
          }
          m.dispose();
        }
      });
    },
  };
}

(globalThis as { edgeModels?: Models }).edgeModels = { FIRST_LOOK, read };
