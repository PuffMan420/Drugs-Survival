import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  DirectionalLight,
  DoubleSide,
  Fog,
  HalfFloatType,
  HemisphereLight,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector2,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { HorizontalTiltShiftShader } from "three/addons/shaders/HorizontalTiltShiftShader.js";
import { VerticalTiltShiftShader } from "three/addons/shaders/VerticalTiltShiftShader.js";
import { installMaxAnisotropy } from "./anisotropy.js";
import { hideSpritesFromAmbientOcclusion, omitFromAmbientOcclusion } from "./ao-skip.js";
import { guardBloomPass } from "./bloom-guard.js";
import {
  AO_SKIP_LAYER,
  CAMERA_ANGLE,
  CAMERA_FOV,
  CAMERA_RADIUS,
  CAMERA_TURN_HOLD,
  CAMERA_TURN_MAX,
  CAMERA_TURN_MOVE,
  CAMERA_TURN_SAME,
  CAMERA_TURN_SOFT,
  CAMERA_TURN_SPEED,
  CAR_VIEW,
  FOOT_VIEW,
  GROUND_H,
  VIEW_EASE,
  GROUND_W,
  OLD_CAMERA_RADIUS,
  PLAYER_SIZE,
  TILE,
} from "./constants.js";
import { createManualYaw, isTypingTarget, pointerDelta, wrapAngle } from "./camera-yaw.js";
import { createCarCrashSounds, playCarEnterSound, playCarExitSound } from "./car-damage.js";
import { createTraffic } from "./cars.js";
import { createDrive } from "./drive.js";
import { HOP_LIFT } from "./drive-seat.js";
import { createDriveEffects } from "./drive-effects.js";
import { createPhysics } from "./physics.js";
import { createPhysicsScene } from "./physics-scene.js";
import { buildCity, tileAt, tileCenter, updateChunks } from "./city.js";
import { createPedestrians } from "./pedestrians.js";
import { carContact, carVelocity } from "./car-strike.js";
import {
  CAR_HIT_MIN_SPEED,
  DEBUG_HIGH_AMOUNT,
  PISTOL_PLAYER_DAMAGE,
  bindPlayerVitals,
  carHitDamage,
  createPlayerVitals,
  healPlayer,
  respawnPlayer,
  stepPlayerVitals,
  takeDamage,
} from "./player-health.js";
import { JUMP_MAX } from "./pose-layers.js";
import { createRats, ratsFast } from "./rats.js";
import { createSidewalkIndex } from "./sidewalk-height.js";
import { createGlow } from "./glow.js";
import { createSkidMarks } from "./skid-marks.js";
import { createCrashFx } from "./crash-fx.js";
import { createMinimap } from "./minimap.js";
import { createContextGuard } from "./context-guard.js";
import { hud } from "./hud.js";
import {
  MAX_STOCK,
  SUPPLIER_RANGE,
  SUPPLIER_X,
  SUPPLIER_Z,
  WEED_BUY_PRICE,
  buyWeed,
  createEconomy,
  loseOnDeath,
  nearSupplier,
  pickBuyer,
  sellWeed,
  stepEconomy,
} from "./economy.js";
import { createSupplierMarker } from "./supplier-marker.js";
import { createDrugBags } from "./drug-bags.js";
import { COP_SIGHT, createPolice, MAX_COPS } from "./police.js";
import { createCopCars, parseCopCarsFlag, parseFpsFlag, parseStarsFlag, MAX_COPS_WITH_CARS } from "./cop-cars.js";
import {
  WANTED_DEAL_SEEN,
  addCrime,
  addShot,
  createWanted,
  dealSeen,
  hitCrime,
  resetWanted,
  runOverCrime,
  stepWanted,
  theftCrime,
  wantedStars,
} from "./wanted.js";
import { createPlayer } from "./player.js";
import { createPistol } from "./pistol.js";
import { consumePlayerPush, feelOn, sampleShake, setFeel, worldScale } from "./game-feel.js";
import { createBuildMode, loadNamedMap } from "./build-mode.js";
import { placeBlueZone } from "./blue-zone.js";
import { placeSampleBuildings } from "./sample-buildings.js";
import { parseDayNight, sampleDayNight, stepCycleHour } from "./day-night.js";
import { parseLookPreview, previewRadius, sunDirection, LOOK_CORNER } from "./look-preview.js";
import { markMenuFailed, markMenuReady, menuIsOpen } from "./start-menu.js";
import { bindPistolTouch, cameraWish, displayFrame, isTouchScreen, mountTouchUi } from "./touch-ui.js";

const NEAR = 10;
// Wide enough to see the far shore from a camera sitting over the near one.
const FAR = 48000;
// Lambert shades by irradiance / PI. These scales keep a sunlit street in a
// similar range to the old unlit materials, with the sun carrying more of the day.
const LAMBERT = Math.PI;
// Dusty daytime haze. The camera sits a few thousand units out, so this starts
// near the lens and the far island is gone by the far distance.
const DAY_HAZE = 0xc6bba8;
const FOG_NEAR = 2000;
const FOG_FAR = 8000;
// The fog distances above were tuned for a camera about 2988 units out. The camera now
// sits much closer, so the fog starts this much sooner and the ground keeps the same haze.
// main.js sets it each frame from the real camera distance.
let fogPull = 0;
// A normal lens sees the ground at the top and the edges of the screen much farther out than
// the old telephoto lens did. Everything that spawns, hides or shadows by "what is on screen"
// uses the framed size times these, so the top of the screen is not empty or unshadowed.
const SCREEN_REACH_X = 1.4;
const SCREEN_REACH_Z = 1.6;
// Full shadow still leaves the hemisphere. This scales that fill down in
// shadow only, so sunlit ground stays put and the cast reads darker.
const SHADOW_FILL = 0.45;
// Same northwest sun as the painted building shadows, so the real shadows
// fall southeast, which is the lower right of this north-facing view.
// A slightly lower sun lets that cast clear the footprint.
const SUN_DISTANCE = 1800;
// The shadow box is the ground on screen, plus this margin, and tall enough
// for roofs. It follows the player, so the 2048 map stays on that small patch.
const SHADOW_MARGIN = 120;
const SHADOW_ROOF = 360;
// Daytime stays the high northwest sun. ?light=afternoon lowers and warms it.
// ?time= locks a clock hour, ?cycle=off freezes midday, otherwise a 12-minute day runs.
const lookPreview = parseLookPreview(window.location.search);
const dayNightQuery = parseDayNight(window.location.search);
const skyDir = sunDirection(lookPreview?.afternoon === true);
const sky = sampleDayNight(dayNightQuery.mode === "legacy" ? (dayNightQuery.afternoon ? 16 : 12) : (dayNightQuery.hour ?? 11));
let cycleHour = dayNightQuery.mode === "lock" ? dayNightQuery.hour : (dayNightQuery.hour ?? 11);
const cycleRunning = dayNightQuery.mode === "cycle";
const legacySky = dayNightQuery.mode === "legacy";
if (!legacySky) {
  sampleDayNight(cycleHour, sky);
  skyDir[0] = sky.dirX;
  skyDir[1] = sky.dirY;
  skyDir[2] = sky.dirZ;
}
// ?fx=off skips the diorama stack so the plain picture can be compared.
// ?nobloom=1, ?nossao=1 and ?novsm=1 isolate one fx=on feature at a time.
const params = new URLSearchParams(window.location.search);
const fxOn = params.get("fx") !== "off";
const bloomOn = fxOn && params.get("nobloom") !== "1";
const ssaoOn = fxOn && params.get("nossao") !== "1";
const vsmOn = fxOn && params.get("novsm") !== "1";
// Test flags for Ted's PC, all off by default: ?fps=1 shows the FPS counter,
// ?copcars=N overrides MAX_COP_CARS, ?stars=N starts with that wanted level.
const fpsFlag = parseFpsFlag(params);
const copCarsFlag = parseCopCarsFlag(params);
const starsFlag = parseStarsFlag(params);
if (fpsFlag) document.body.classList.add("show-fps");
// Composer targets are multisampled. 4 samples plus the SMAA pass keep edges
// smooth; 8 doubled the cost of every scene pixel for little visible gain.
const MSAA_SAMPLES = 4;
// The drawing buffer follows devicePixelRatio up to this cap. 2x on a
// high-DPI screen meant 4x the pixels through every post pass.
const MAX_PIXEL_RATIO = 1.5;
// Cap drawing at 100 FPS so fast monitors do not keep the GPU at full load.
const MAX_FPS = 100;
const FRAME_INTERVAL = 1000 / MAX_FPS;
// Shadow map side. 4096 with VSM blur cost a 16M-texel render and blur every
// frame; 2048 with half the blur radius keeps the same soft edge in the world.
const SHADOW_MAP = 2048;
const drawSize = new Vector2();

const canvas = document.getElementById("view");
const fpsEl = document.getElementById("fps");
const errorEl = document.getElementById("boot-error");
const placeEl = document.getElementById("place");

const held = new Set();
const stick = { active: false, x: 0, z: 0, gait: "idle" };
const MOVE = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

// Digit keys 1–8 land on roads spread across the island.
const ISLAND_JUMPS = [
  { name: "Northwest", x: 82, z: 66 },
  { name: "North", x: 186, z: 66 },
  { name: "Park", x: 302, z: 90 },
  { name: "Northeast", x: 410, z: 90 },
  { name: "Southwest", x: 82, z: 194 },
  { name: "South", x: 202, z: 194 },
  { name: "East", x: 302, z: 194 },
  { name: "Southeast", x: 410, z: 202 },
];

const session = {
  ready: false,
  map: null,
  player: null,
  minimap: null,
  placeName: "Southwest",
};

let composer = null;

function showError(message) {
  errorEl.hidden = false;
  errorEl.textContent = message;
  fpsEl.hidden = true;
  markMenuFailed(message);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function frameCenter(value, half, mapSize) {
  if (!(half > 0) || mapSize <= half * 2) return mapSize / 2;
  return clamp(value, half, mapSize - half);
}

let viewBlend = 0;
let viewFrom = 0;
let viewTo = 0;
let viewClock = 1;

function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function stepView(dt, driving) {
  const target = driving ? 1 : 0;
  if (target !== viewTo) {
    viewFrom = viewBlend;
    viewTo = target;
    viewClock = 0;
  }
  if (viewClock < 1) {
    viewClock = Math.min(1, viewClock + Math.max(0, dt) / VIEW_EASE);
    viewBlend = viewFrom + (viewTo - viewFrom) * smoothstep(viewClock);
  }
}

function playView(camera) {
  const user = camera.userData.viewScale > 0 ? camera.userData.viewScale : 1;
  return user * (FOOT_VIEW + (CAR_VIEW - FOOT_VIEW) * viewBlend);
}

// Spherical theta. 0 keeps the camera south of the player, looking north.
let cameraYaw = 0;
// Current turn speed in radians per second. It ramps up and down so turns start and stop softly.
let cameraTurnRate = 0;
let wayYaw = 0;
let wayHeld = 0;
let waySet = false;

const manualYaw = createManualYaw();
let lastYawClientX = null;

// target null means hold: the turn slows down softly instead of stopping dead.
function easeCamera(dt, target) {
  const step = Math.max(0, dt);
  let wish = 0;
  if (target !== null) {
    wish = wrapAngle(target - cameraYaw) * CAMERA_TURN_SPEED;
    wish = Math.max(-CAMERA_TURN_MAX, Math.min(CAMERA_TURN_MAX, wish));
  }
  cameraTurnRate += (wish - cameraTurnRate) * (1 - Math.exp(-CAMERA_TURN_SOFT * step));
  cameraYaw = wrapAngle(cameraYaw + cameraTurnRate * step);
}

// World half-extents of the view rectangle after it turns with the camera.
// At yaw 0 this is the old axis-aligned frame, so nothing else gets wider.
function frameCover(halfWide, halfTall, yaw) {
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return {
    x: halfWide * c + halfTall * s,
    z: halfWide * s + halfTall * c,
  };
}

// ix, iz are screen axes: +ix is right, +iz is down. W is (0, -1).
function screenMove(ix, iz) {
  return cameraWish(ix, iz, cameraYaw);
}

// Camera distance from the player. The frame half-height at the player is spanH * view / 2,
// and a CAMERA_FOV lens sees that much from radius * tan(CAMERA_FOV / 2) away (times CAMERA_PLAYER_FIT).
// view is FOOT_VIEW on foot and CAR_VIEW in a car, eased, so the camera glides in and out.
function cameraRadius(camera) {
  return CAMERA_RADIUS * (spanH / GROUND_H) * playView(camera);
}

function lockPixelProjection(camera) {
  const apply = () => {
    // A plain symmetric lens. The aspect is the framed ground's, so a touch screen that
    // crops the frame still gets its own width.
    camera.fov = CAMERA_FOV;
    camera.aspect = spanW / spanH;
    let top = camera.near * Math.tan((CAMERA_FOV / 2) * Math.PI / 180);
    let bottom = -top;
    let right = top * camera.aspect;
    let left = -right;
    // TAA jitters by a fraction of a pixel. Honor that offset, or the samples stack in place.
    const offset = camera.view;
    if (offset && offset.enabled) {
      const width = right - left;
      const height = top - bottom;
      left += offset.offsetX * width / offset.fullWidth;
      top -= offset.offsetY * height / offset.fullHeight;
      right = left + width * offset.width / offset.fullWidth;
      bottom = top - height * offset.height / offset.fullHeight;
    }
    camera.projectionMatrix.makePerspective(
      left,
      right,
      top,
      bottom,
      camera.near,
      camera.far,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };
  camera.updateProjectionMatrix = apply;
  apply();
}

// Desktop keeps GROUND_W x GROUND_H. A coarse pointer fills the window and
// crops that frame to the desktop scale. Shadows, materials, and the draw
// path stay the same; chunk and road culling read this same span.
let spanW = GROUND_W;
let spanH = GROUND_H;
let shownCamera = null;

function fitDisplay(renderer) {
  // Same 16:9 frame as the ground the camera shows. Draw it into the canvas
  // at the window's own pixels, with devicePixelRatio capped at
  // MAX_PIXEL_RATIO. The occlusion targets use this same drawing-buffer
  // size. A touch screen uses the whole window instead of the letterbox.
  const frame = displayFrame(window.innerWidth, window.innerHeight, isTouchScreen(), GROUND_W, GROUND_H);
  spanW = frame.spanW;
  spanH = frame.spanH;
  const { cssW: width, cssH: height } = frame;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  if (isTouchScreen()) canvas.style.touchAction = "none";
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  if (composer) {
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
  }
  shownCamera?.updateProjectionMatrix();
  hud.sync(session);
}

const litMaterials = new WeakMap();

function litVersion(material) {
  const cached = litMaterials.get(material);
  if (cached) return cached;
  const lit = new MeshLambertMaterial({
    name: material.name,
    map: material.map,
    color: material.color.clone(),
    vertexColors: material.vertexColors,
    side: material.side,
    transparent: material.transparent,
    opacity: material.opacity,
    alphaTest: material.alphaTest,
    premultipliedAlpha: material.premultipliedAlpha,
    depthWrite: material.depthWrite,
    depthTest: material.depthTest,
    fog: material.fog,
  });
  litMaterials.set(material, lit);
  return lit;
}

function risesAboveGround(mesh) {
  const geometry = mesh.geometry;
  if (!geometry) return false;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) return false;
  const height = box.max.y - box.min.y;
  // Streets stay receivers. Walls, trees, and raised roofs cast.
  return height >= 8 || box.min.y >= 6;
}

function lightMesh(mesh, options = {}) {
  if (mesh.userData.lit !== true) {
    mesh.userData.lit = true;
    const source = mesh.material;
    const list = Array.isArray(source) ? source : [source];
    let changed = false;
    const converted = list.map((material) => {
      if (material && material.isMeshBasicMaterial) {
        changed = true;
        return litVersion(material);
      }
      return material;
    });
    if (changed) {
      const lit = Array.isArray(source) ? converted : converted[0];
      if (options.forwardMap && !Array.isArray(source) && lit !== source) {
        // The walker still assigns frames on the material it created.
        Object.defineProperty(source, "map", {
          configurable: true,
          get() {
            return lit.map;
          },
          set(value) {
            lit.map = value;
          },
        });
      }
      mesh.material = lit;
      const geometry = mesh.geometry;
      if (geometry && !geometry.getAttribute("normal")) {
        const position = geometry.getAttribute("position");
        if (position && position.count > 0) geometry.computeVertexNormals();
      }
    }
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const shader = Boolean(material && material.isShaderMaterial);
    const decal = Boolean(material && material.transparent && material.depthWrite === false);
    mesh.userData.casts = options.cast === true || (!shader && !decal && risesAboveGround(mesh));
    mesh.userData.receives = !shader;
  }
  mesh.castShadow = mesh.userData.casts === true;
  mesh.receiveShadow = mesh.userData.receives === true;
}

function hideChunkShadow(obj) {
  if (obj.isMesh) obj.castShadow = false;
}

function lightChunkMesh(obj) {
  if (obj.isMesh) lightMesh(obj);
}

function lightVisibleCity(chunks) {
  for (const chunk of chunks) {
    const visible = chunk.group.visible === true;
    const wasLit = chunk.group.userData.wasLit === true;
    if (visible === wasLit) continue;
    if (!visible) {
      chunk.group.traverse(hideChunkShadow);
      chunk.group.userData.wasLit = false;
      continue;
    }
    chunk.group.traverse(lightChunkMesh);
    chunk.group.userData.wasLit = true;
  }
}

function deepenCastShadows(shader) {
  const marker = "shadowDeepen";
  if (shader.fragmentShader.includes(marker)) return;
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <lights_fragment_end>",
    `#include <lights_fragment_end>
    #if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
      {
        DirectionalLightShadow shadowDeepenLight = directionalLightShadows[ 0 ];
        float shadowDeepen = getShadow(
          directionalShadowMap[ 0 ],
          shadowDeepenLight.shadowMapSize,
          shadowDeepenLight.shadowIntensity,
          shadowDeepenLight.shadowBias,
          shadowDeepenLight.shadowRadius,
          vDirectionalShadowCoord[ 0 ]
        );
        reflectedLight.indirectDiffuse *= mix( ${SHADOW_FILL.toFixed(2)}, 1.0, shadowDeepen );
      }
    #endif`,
  );
}

function installDeeperShadows(MaterialClass) {
  const previousCompile = MaterialClass.prototype.onBeforeCompile;
  const previousKey = MaterialClass.prototype.customProgramCacheKey;
  MaterialClass.prototype.onBeforeCompile = function (shader, renderer) {
    if (previousCompile) previousCompile.call(this, shader, renderer);
    deepenCastShadows(shader);
  };
  MaterialClass.prototype.customProgramCacheKey = function () {
    const prior = previousKey ? previousKey.call(this) : "";
    return `${prior}|deeper-cast-shadow`;
  };
}

installDeeperShadows(MeshLambertMaterial);
installDeeperShadows(MeshStandardMaterial);

function createSun(scene, afternoon) {
  const hemi = afternoon
    ? new HemisphereLight(0xffe0c4, 0xc4b8a8, LAMBERT * 0.58)
    : new HemisphereLight(0xfff2e4, 0x7a6a58, LAMBERT * 0.55);
  scene.add(hemi);
  const sun = new DirectionalLight(afternoon ? 0xffb15a : 0xffd4a6, LAMBERT * (afternoon ? 0.42 : 0.6));
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  // Radius is in shadow-map texels, so half the map size takes half the radius.
  sun.shadow.radius = vsmOn ? 3 : 1.5;
  sun.shadow.blurSamples = 8;
  sun.shadow.intensity = 1;
  sun.shadow.camera.near = 50;
  sun.shadow.camera.far = afternoon ? 6400 : 4200;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);
  scene.add(sun.target);
  return { sun, hemi };
}

function applySky(sample, sun, hemi, renderer, scene) {
  sun.color.setRGB(sample.sunR, sample.sunG, sample.sunB, SRGBColorSpace);
  sun.intensity = LAMBERT * sample.sunIntensity;
  hemi.color.setRGB(sample.hemiSkyR, sample.hemiSkyG, sample.hemiSkyB, SRGBColorSpace);
  hemi.groundColor.setRGB(sample.hemiGroundR, sample.hemiGroundG, sample.hemiGroundB, SRGBColorSpace);
  hemi.intensity = LAMBERT * sample.hemiIntensity;
  scene.fog.color.setRGB(sample.fogR, sample.fogG, sample.fogB, SRGBColorSpace);
  scene.fog.near = sample.fogNear - fogPull;
  scene.fog.far = sample.fogFar - fogPull;
  renderer.setClearColor(scene.fog.color, 1);
  if (fxOn) renderer.toneMappingExposure = sample.exposure;
  if (sun.shadow.camera.far !== sample.shadowFar) {
    sun.shadow.camera.far = sample.shadowFar;
  }
  skyDir[0] = sample.dirX;
  skyDir[1] = sample.dirY;
  skyDir[2] = sample.dirZ;
}

const shadowCorner = new Vector3();
const shadowRight = new Vector3();
const shadowUp = new Vector3();
const shadowShift = new Vector3();

function placeSun(sun, playerX, playerZ, viewX, viewZ, halfW, halfH) {
  // Centre on the player. Reach out to the framed ground, which can sit off
  // the player at the map edge, plus a small margin.
  const reachX = Math.abs(viewX - playerX) + halfW + SHADOW_MARGIN;
  const reachZ = Math.abs(viewZ - playerZ) + halfH + SHADOW_MARGIN;
  const target = sun.target.position;
  target.set(playerX, 0, playerZ);
  sun.position.set(
    playerX + skyDir[0] * SUN_DISTANCE,
    skyDir[1] * SUN_DISTANCE,
    playerZ + skyDir[2] * SUN_DISTANCE,
  );
  const cam = sun.shadow.camera;
  cam.position.copy(sun.position);
  cam.up.set(0, 1, 0);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const y of [0, SHADOW_ROOF]) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        shadowCorner.set(playerX + sx * reachX, y, playerZ + sz * reachZ);
        shadowCorner.applyMatrix4(cam.matrixWorldInverse);
        if (shadowCorner.x < minX) minX = shadowCorner.x;
        if (shadowCorner.x > maxX) maxX = shadowCorner.x;
        if (shadowCorner.y < minY) minY = shadowCorner.y;
        if (shadowCorner.y > maxY) maxY = shadowCorner.y;
      }
    }
  }
  cam.left = minX;
  cam.right = maxX;
  cam.bottom = minY;
  cam.top = maxY;
  cam.updateProjectionMatrix();
  // Whole shadow-map texels. A sub-texel slide is what makes the edge crawl.
  const map = sun.shadow.mapSize;
  const texelW = (cam.right - cam.left) / map.x;
  const texelH = (cam.top - cam.bottom) / map.y;
  shadowCorner.copy(target).applyMatrix4(cam.matrixWorldInverse);
  const dx = Math.round(shadowCorner.x / texelW) * texelW - shadowCorner.x;
  const dy = Math.round(shadowCorner.y / texelH) * texelH - shadowCorner.y;
  shadowRight.setFromMatrixColumn(cam.matrixWorld, 0);
  shadowUp.setFromMatrixColumn(cam.matrixWorld, 1);
  shadowShift.copy(shadowRight).multiplyScalar(dx).addScaledVector(shadowUp, dy);
  sun.position.add(shadowShift);
  target.add(shadowShift);
}

const VignetteShader = {
  name: "Vignette",
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      vec2 fromMid = (vUv - 0.5) * vec2(1.15, 1.0);
      float edge = smoothstep(0.25, 0.72, length(fromMid));
      color.rgb *= mix(1.0, 0.75, edge);
      color.rgb *= vec3(1.045, 1.01, 0.96);
      gl_FragColor = color;
    }
  `,
};

function createAmbientOcclusion(renderer, scene, camera) {
  // The beauty pass sees light cards and shadow sheets. The occlusion camera
  // does not, or those flat cards would read as solid geometry.
  camera.layers.enable(AO_SKIP_LAYER);
  const view = camera.clone();
  view.layers.set(0);
  view.updateProjectionMatrix = () => {
    view.projectionMatrix.copy(camera.projectionMatrix);
    view.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  };
  view.updateProjectionMatrix();

  // The drawing buffer's own antialiasing does not cover a composer target.
  const chain = new EffectComposer(renderer);
  const bufferW = chain.renderTarget1.width;
  const bufferH = chain.renderTarget1.height;
  chain.renderTarget1.dispose();
  chain.renderTarget2.dispose();
  chain.renderTarget1 = new WebGLRenderTarget(bufferW, bufferH, {
    type: HalfFloatType,
    samples: MSAA_SAMPLES,
  });
  chain.renderTarget2 = chain.renderTarget1.clone();
  chain.renderTarget2.samples = MSAA_SAMPLES;
  chain.writeBuffer = chain.renderTarget1;
  chain.readBuffer = chain.renderTarget2;

  let ssao = null;
  let tiltH = null;
  let tiltV = null;
  if (fxOn) {
    // One scene render per frame. The old TAA pass with accumulate off drew
    // the whole scene four times (sampleLevel 2) on top of MSAA and SMAA.
    chain.addPass(new RenderPass(scene, camera));

    if (ssaoOn) {
      ssao = new SSAOPass(scene, view);
      hideSpritesFromAmbientOcclusion(ssao);
      // minDistance and maxDistance are a fraction of this camera's near-to-far
      // span. 0.002 and 0.08 are the example-camera values, scaled so a curb
      // still reads and the shade stays local.
      const exampleSpan = 600;
      const span = FAR - NEAR;
      ssao.kernelRadius = 16;
      ssao.minDistance = 0.002 * exampleSpan / span;
      ssao.maxDistance = 0.08 * exampleSpan / span;
      ssao.normalMaterial.side = DoubleSide;
      const aoStrength = 1.6;
      ssao.copyMaterial.uniforms.strength = { value: aoStrength };
      ssao.copyMaterial.fragmentShader = `
        uniform sampler2D tDiffuse;
        uniform float strength;
        varying vec2 vUv;
        void main() {
          float ao = texture2D(tDiffuse, vUv).r;
          ao = clamp(1.0 - (1.0 - ao) * strength, 0.0, 1.0);
          gl_FragColor = vec4(vec3(ao), 1.0);
        }
      `;
      ssao.copyMaterial.needsUpdate = true;
      ssao.blurMaterial.fragmentShader = ssao.blurMaterial.fragmentShader.replace(
        "* texelSize",
        "* texelSize * 3.0",
      );
      ssao.blurMaterial.needsUpdate = true;
      chain.addPass(ssao);
    }
    chain.addPass(new SMAAPass());
    if (bloomOn) {
      const bloomPass = new UnrealBloomPass(new Vector2(bufferW, bufferH), 0.25, 0.6, 0.85);
      guardBloomPass(bloomPass);
      chain.addPass(bloomPass);
    }
    tiltH = new ShaderPass(HorizontalTiltShiftShader);
    tiltV = new ShaderPass(VerticalTiltShiftShader);
    tiltH.uniforms.r.value = 0.5;
    tiltV.uniforms.r.value = 0.5;
    chain.addPass(tiltH);
    chain.addPass(tiltV);
    chain.addPass(new ShaderPass(VignetteShader));
  } else {
    chain.addPass(new RenderPass(scene, camera));
  }
  chain.addPass(new OutputPass());

  return {
    composer: chain,
    render() {
      if (tiltH) {
        renderer.getDrawingBufferSize(drawSize);
        tiltH.uniforms.h.value = 2 / drawSize.x;
        tiltV.uniforms.v.value = 2 / drawSize.y;
      }
      if (ssao) {
        view.position.copy(camera.position);
        view.quaternion.copy(camera.quaternion);
        view.up.copy(camera.up);
        view.updateProjectionMatrix();
        view.updateMatrixWorld();
        const projection = ssao.ssaoMaterial.uniforms.cameraProjectionMatrix.value;
        const inverse = ssao.ssaoMaterial.uniforms.cameraInverseProjectionMatrix.value;
        projection.copy(camera.projectionMatrix);
        inverse.copy(camera.projectionMatrixInverse);
      }
      chain.render();
    },
  };
}

function blocked(map, x, z) {
  // The square's corners have to stay off the water. Land, beach, and park stay open.
  const reach = PLAYER_SIZE / 2 - 0.01;
  const samples = [
    [x - reach, z - reach],
    [x + reach, z - reach],
    [x - reach, z + reach],
    [x + reach, z + reach],
  ];
  for (const [sx, sz] of samples) {
    if (tileAt(map, sx, sz) === "~") return true;
  }
  return false;
}

function spawnPlaceName(map) {
  const views = Array.isArray(map.views) ? map.views : [];
  const match = views.find((view) => view.x === map.spawn?.x && view.z === map.spawn?.z);
  return match?.name || "Southwest";
}

async function start() {
  const renderer = new WebGLRenderer({
    canvas,
    // Every frame goes through the composer, whose scene target already has
    // MSAA. The canvas only gets one full-screen quad from the output pass,
    // so its own MSAA buffers never smoothed anything and only took GPU memory.
    antialias: false,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!renderer.getContext()) {
    showError("WebGL is not available in this browser.");
    return;
  }
  // Pauses the game while the browser has taken the 3D drawing away.
  // Three.js rebuilds its GPU copies of the scene and effect targets on restore.
  const contextGuard = createContextGuard(canvas);

  installMaxAnisotropy(renderer);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = fxOn ? ACESFilmicToneMapping : AgXToneMapping;
  renderer.toneMappingExposure = fxOn ? 1.05 : 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = vsmOn ? VSMShadowMap : PCFSoftShadowMap;
  // The occlusion pass renders the scene again for normals. Shadows are
  // already current after the beauty pass, so that second render skips them.
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(DAY_HAZE, 1);
  fitDisplay(renderer);
  window.addEventListener("resize", () => fitDisplay(renderer));
  if (isTouchScreen()) window.visualViewport?.addEventListener("resize", () => fitDisplay(renderer));

  fpsEl.textContent = "Loading map…";
  const map = await fetch("./data/island.json").then((response) => {
    if (!response.ok) throw new Error("The island map failed to load.");
    return response.json();
  });
  map.island = true;
  fpsEl.textContent = "Loading saved layout…";
  const savedLayout = await loadNamedMap("./island-map.json");
  fpsEl.textContent = "Building city…";
  await new Promise((resolve) => requestAnimationFrame(resolve));

  const scene = new Scene();
  scene.fog = new Fog(DAY_HAZE, FOG_NEAR, FOG_FAR);
  const city = await buildCity(scene, map);
  const zoneRoot = await placeSampleBuildings(scene, map, renderer, savedLayout.pieces, savedLayout.zoneBuildings);
  // The textured-test house file is not in the repo, so it is not loaded at boot.
  // await placeBlueZone(scene, map, renderer); // blue zone turned off for now
  city.playerMesh.removeFromParent();
  city.playerMesh.geometry.dispose();
  for (const material of city.playerMesh.material) material.dispose();
  const playerSprite = await createPlayer();
  scene.add(playerSprite.shadow);
  playerSprite.shadow.visible = false;
  scene.add(playerSprite.mesh);
  lightMesh(playerSprite.mesh, { forwardMap: true, cast: true });
  const traffic = await createTraffic(scene, map, savedLayout.pieces);
  const physics = await createPhysics();
  const physicsScene = createPhysicsScene(physics, map, savedLayout.pieces, { cars: () => traffic.cars() });
  const drive = createDrive(physics, physicsScene);
  const hintEl = document.getElementById("hint");
  const hintWalk = hintEl.textContent;
  const sidewalks = createSidewalkIndex(async (url) => {
    const response = await fetch(new URL(`../${url}`, import.meta.url));
    if (!response.ok) return null;
    return response.arrayBuffer();
  });
  const pedestrians = await createPedestrians(
    scene,
    map,
    savedLayout.pieces,
    (x, z, streetY) => sidewalks.feetY(x, z, streetY),
    { physics, physicsScene, mobile: isTouchScreen() },
  );
  window.pedestrians = pedestrians;
  if (traffic.usePeds) traffic.usePeds(pedestrians);
  window.traffic = traffic;
  const glow = createGlow(scene);
  const { sun, hemi } = createSun(scene, lookPreview?.afternoon === true);
  if (!legacySky) {
    applySky(sky, sun, hemi, renderer, scene);
    if (traffic.setLampGlow) traffic.setLampGlow(sky.lampEmissive);
  }
  const minimap = createMinimap(map, ISLAND_JUMPS, savedLayout.pieces);
  const camera = new PerspectiveCamera(CAMERA_FOV, GROUND_W / GROUND_H, NEAR, FAR);
  // Screen up starts as north. Spherical phi is measured from +Y, so this up is
  // perpendicular to a view aimed CAMERA_ANGLE off straight down. placeCamera
  // turns that up with cameraYaw. Yaw 0 leaves it north.
  const lookPhi = lookPreview ? (lookPreview.degrees * Math.PI) / 180 : CAMERA_ANGLE;
  const lookRadiusFor = () => {
    const radius = cameraRadius(camera);
    return lookPreview ? previewRadius(lookPhi, radius, CAMERA_ANGLE) : radius;
  };
  const tiltUp = Math.sin(lookPhi);
  const tiltNorth = Math.cos(lookPhi);
  camera.up.set(0, tiltUp, -tiltNorth);
  lockPixelProjection(camera);
  shownCamera = camera;
  const cameraTarget = new Vector3();
  function placeCamera(x, z) {
    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    camera.userData.yaw = cameraYaw;
    camera.up.set(-Math.cos(lookPhi) * sin, Math.sin(lookPhi), -Math.cos(lookPhi) * cos);
    const radius = lookRadiusFor();
    fogPull = Math.max(0, OLD_CAMERA_RADIUS - radius);
    camera.position.setFromSphericalCoords(radius, lookPhi, cameraYaw);
    cameraTarget.set(x, 0, z);
    camera.position.add(cameraTarget);
    camera.lookAt(cameraTarget);
  }
  const driveFx = createDriveEffects(scene, camera);
  session.audio = driveFx.listener.context;
  playerSprite.useListener(driveFx.listener);
  const crashSounds = await createCarCrashSounds(driveFx.listener);
  if (traffic.useCrashSounds) traffic.useCrashSounds(crashSounds);
  if (drive.useCrashSounds) drive.useCrashSounds(crashSounds);
  const skidMarks = await createSkidMarks(scene);
  const crashFx = await createCrashFx(scene);
  if (drive.useCrashFx) drive.useCrashFx(crashFx);
  const vitals = createPlayerVitals();
  // HUD reads player.health and player.high on this object (and the sprite).
  bindPlayerVitals(playerSprite, vitals);
  const pistol = await createPistol({
    scene,
    player: playerSprite,
    camera,
    canvas,
    listener: driveFx.listener,
    pedestrians,
    traffic,
    blocked: () => buildMode.isOpen() || drive.driving || vitals.dead,
    stick,
    onShot: () => addShot(wanted, performance.now() / 1000),
  });
  bindPistolTouch(pistol);
  const origin = lookPreview ? lookStand(map) : tileCenter(map.spawn.x, map.spawn.z);
  const player = { x: origin.x, z: origin.z, y: 0.6 };
  bindPlayerVitals(player, vitals);
  const applyDamage = (amount, source) => {
    const hit = takeDamage(vitals, amount, source);
    if (hit.justDied) playerSprite.playDeath();
    else if (hit.applied > 0) playerSprite.playHit(source);
    return hit;
  };
  player.takeDamage = applyDamage;
  playerSprite.takeDamage = applyDamage;
  // Cash, weed stock and heat live in economy.js. The HUD reads player.cash,
  // player.stock and player.maxStock.
  const economy = createEconomy();
  Object.defineProperty(player, "cash", { get: () => economy.cash, enumerable: true });
  Object.defineProperty(player, "stock", { get: () => economy.stock, enumerable: true });
  Object.defineProperty(player, "heat", { get: () => economy.heat, enumerable: true });
  player.maxStock = MAX_STOCK;
  session.economy = economy;
  // Wanted stars. Every hit through pedestrians.hurt (punch, bat, bottle,
  // pistol) counts; a kill counts more. Running someone over in the player's
  // driven car also counts. Traffic hitting a pedestrian does not.
  const wanted = createWanted();
  Object.defineProperty(player, "wanted", { get: () => wantedStars(wanted), enumerable: true });
  session.wanted = wanted;
  let copCars = null;
  const police = createPolice({
    pedestrians,
    player,
    wanted,
    economy,
    onBusted: (loss) => {
      hud.message(`BUSTED  -$${loss.lost}${loss.stockLost ? `, lost ${loss.stockLost} weed` : ""}`, 3.5);
    },
    copCap: () => (copCars && copCars.cars.length > 0) ? MAX_COPS_WITH_CARS : MAX_COPS,
  });
  session.police = police;
  // Cop cars from 3 stars, roadblock at 5 (js/cop-cars.js). Rams hurt the
  // player on foot, or the player's car while driving. Crew adds to foot cops
  // while any chasing cop car is out (cap 6).
  copCars = createCopCars({
    traffic,
    police,
    player,
    wanted,
    drive,
    maxCars: copCarsFlag,
    onRamPlayer: (amount) => {
      const hit = player.takeDamage(amount, "car");
      if (hit && hit.applied > 0 && !hit.justDied) playerSprite.playKnockback();
    },
    onRamCar: (amount) => {
      if (drive.occupied) traffic.hit(drive.occupied, amount, "crash");
    },
  });
  session.copCars = copCars;
  if (starsFlag != null) {
    wanted.level = starsFlag;
    wanted.quiet = 0;
  }
  // Car strikes on the player and run-overs skip cop cars: their ram has its
  // own damage and cooldown, and a cop car hitting someone is not the player's crime.
  const civilList = [];
  const civilCars = () => {
    const all = traffic.cars();
    civilList.length = 0;
    for (let i = 0; i < all.length; i += 1) if (!all[i].cop) civilList.push(all[i]);
    return civilList;
  };
  const hurtPed = pedestrians.hurt;
  pedestrians.hurt = (ped, ...rest) => {
    const impact = hurtPed(ped, ...rest);
    if (impact) addCrime(wanted, hitCrime(ped.dead === true, ped.cop === true));
    return impact;
  };
  const half = PLAYER_SIZE / 2;
  const carHist = new Map();
  const carHits = new Set();

  const buildMode = await createBuildMode({
    scene,
    camera,
    canvas,
    renderer,
    map,
    saved: savedLayout,
    signals: { junctions: traffic.junctions, time: () => traffic.signalTime() },
    zoneRoot,
    onPiecesChanged: (pieces) => {
      physicsScene.setRoads(pieces);
      sidewalks.setPieces(pieces);
    },
    onZoneChanged: () => {
      physicsScene.setBuildings(map.buildings);
      minimap.refreshBuildings();
    },
  });
  await sidewalks.ready;

  const rats = await createRats(scene, map, savedLayout.pieces, (x, z) => {
    const roadY = traffic.roadHeight(x, z, 0.6);
    const streetY = roadY == null ? 0.6 : roadY;
    return sidewalks.feetY(x, z, streetY);
  }, camera);
  window.rats = rats;

  const supplierY = sidewalks.feetY(SUPPLIER_X, SUPPLIER_Z, traffic.roadHeight(SUPPLIER_X, SUPPLIER_Z, 0.6) ?? 0.6);
  const supplier = createSupplierMarker(SUPPLIER_X, supplierY + 0.4, SUPPLIER_Z, SUPPLIER_RANGE * 0.6);
  scene.add(supplier.group);
  const spawnAt = tileCenter(map.spawn.x, map.spawn.z);
  const drugs = await createDrugBags({
    scene,
    spawn: spawnAt,
    feetY: (x, z, streetY) => sidewalks.feetY(x, z, streetY),
    roadHeight: (x, z) => traffic.roadHeight(x, z, 0.6),
    onConsume: () => playerSprite.playConsume(),
    onPickup: (kind) => hud.showDrugPickup(kind),
    listener: driveFx.listener,
    avoid: [{ x: SUPPLIER_X, z: SUPPLIER_Z, radius: SUPPLIER_RANGE }],
  });

  omitFromAmbientOcclusion(scene);
  const ambient = createAmbientOcclusion(renderer, scene, camera);
  composer = ambient.composer;
  fitDisplay(renderer);

  session.ready = true;
  session.buildOpen = () => buildMode.isOpen();
  canvas.tabIndex = 0;
  markMenuReady();
  if (ratsFast) {
    document.getElementById("menu-play").click();
  }
  if (!menuIsOpen()) {
    window.focus();
    canvas.focus({ preventScroll: true });
  }
  session.map = map;
  session.player = player;
  // Console helpers for Ted. F9 hurts, Shift+F9 heals, F10 adds HIGH.
  // Avoided digits, Tab, F, and G — those are reserved for the HUD/belt. Q holds manual camera turn.
  window.dsDebug = {
    hurt(amount = PISTOL_PLAYER_DAMAGE, source = "debug") {
      return player.takeDamage(amount, source);
    },
    addHigh(amount = DEBUG_HIGH_AMOUNT) {
      playerSprite.playConsume();
      return player.addHigh(amount);
    },
    heal() {
      return healPlayer(vitals);
    },
    get health() {
      return player.health;
    },
    get high() {
      return player.high;
    },
    get economy() {
      return economy;
    },
    get wanted() {
      return wanted;
    },
    get cameraYaw() {
      return cameraYaw;
    },
    get footView() {
      return FOOT_VIEW;
    },
    get yawHeld() {
      return manualYaw.held;
    },
    setWanted(level) {
      wanted.level = Math.max(0, Math.min(5, Number(level) || 0));
      wanted.quiet = 0;
      return wanted.level;
    },
    get police() {
      return police;
    },
    get copCars() {
      return copCars;
    },
    get feel() {
      return feelOn();
    },
    set feel(value) {
      setFeel(value);
    },
    get pose() {
      return playerSprite.poseName;
    },
    get sprite() {
      return playerSprite;
    },
    get drive() {
      return drive;
    },
    get debugInput() {
      return debugDriveInput;
    },
    setDriveInput(input = {}) {
      const next = {
        forward: Boolean(input.forward),
        brake: Boolean(input.brake),
        left: Boolean(input.left),
        right: Boolean(input.right),
      };
      debugDriveInput = (next.forward || next.brake || next.left || next.right) ? next : null;
      for (const code of ["KeyW", "KeyS", "KeyA", "KeyD"]) held.delete(code);
      if (next.forward) held.add("KeyW");
      if (next.brake) held.add("KeyS");
      if (next.left) held.add("KeyA");
      if (next.right) held.add("KeyD");
      if (drive.driving) drive.control(next);
    },
    get skids() {
      return skidMarks;
    },
    get crashFx() {
      return crashFx;
    },
    get camera() {
      return camera;
    },
    get cars() {
      return traffic.cars();
    },
    get door() {
      const car = drive.occupied || (enterHop && enterHop.car) || (exitDoor && exitDoor.car);
      if (!car) return { hasDoor: false, angle: 0, phase: "none" };
      return {
        hasDoor: traffic.hasSwingDoor(car),
        angle: car.doorAngle || 0,
        openAngle: car.doorOpenAngle || 0,
        phase: traffic.doorPhase(car),
        side: car.doorSide || 0,
      };
    },
    get player() {
      return player;
    },
  };
  session.minimap = minimap;
  window.dsDebug.drugs = drugs;
  session.placeName = spawnPlaceName(map);
  placeEl.textContent = session.placeName;

  let fps = 0;
  let shakeX = 0;
  let shakeZ = 0;
  let enterHop = null;
  let exitDoor = null;
  let last = performance.now();
  let lastDraw = last;
  let debugDriveInput = null;

  function footHeight() {
    const roadY = traffic.roadHeight(player.x, player.z, player.y);
    const streetY = roadY == null ? 0.6 : roadY;
    return sidewalks.feetY(player.x, player.z, streetY);
  }

  function rememberCars(cars) {
    const seen = new Set();
    if (cars) {
      for (let i = 0; i < cars.length; i += 1) {
        const car = cars[i];
        seen.add(car);
        carHist.set(car, { x: car.x, z: car.z, angle: car.angle || 0 });
      }
    }
    for (const car of carHist.keys()) {
      if (!seen.has(car)) carHist.delete(car);
    }
  }

  function hitPlayerWithCars(cars, driven, prevX, prevZ) {
    if (vitals.dead || drive.driving) {
      carHits.clear();
      rememberCars(cars);
      return;
    }
    const still = new Set();
    if (cars) {
      for (let i = 0; i < cars.length; i += 1) {
        const car = cars[i];
        const motion = carVelocity(car, driven);
        if (!motion || motion.speed < CAR_HIT_MIN_SPEED) continue;
        const was = carHist.get(car);
        const jumped = was && Math.hypot(car.x - was.x, car.z - was.z) > 200;
        const prev = was && !jumped
          ? { x: was.x, z: was.z, angle: was.angle, pedX: prevX, pedZ: prevZ }
          : null;
        const contact = carContact(car, player.x, player.z, player.y, prev);
        if (!contact) continue;
        still.add(car);
        if (!carHits.has(car)) {
          const amount = carHitDamage(motion.speed);
          if (amount > 0) {
            const hit = player.takeDamage(amount, "car");
            if (hit && hit.applied > 0 && !hit.justDied) playerSprite.playKnockback();
          }
        }
      }
    }
    carHits.clear();
    for (const car of still) carHits.add(car);
    rememberCars(cars);
  }

  function respawnAtSpawn() {
    respawnPlayer(vitals);
    drugs.clear(vitals);
    resetWanted(wanted);
    copCars.clear();
    const loss = loseOnDeath(economy);
    if (loss.lost > 0 || loss.stockLost > 0) hud.message(`-$${loss.lost}${loss.stockLost ? `, lost ${loss.stockLost} weed` : ""}`, 3);
    if (drive.driving) session.use();
    const spawn = tileCenter(map.spawn.x, map.spawn.z);
    player.x = spawn.x;
    player.z = spawn.z;
    player.y = footHeight();
    playerSprite.halt();
    playerSprite.resetPose();
    playerSprite.mesh.visible = true;
  }

  // E on foot: buy at the supplier, else sell to a calm pedestrian in reach.
  function tryDeal() {
    if (nearSupplier(player.x, player.z)) {
      const result = buyWeed(economy);
      if (result.ok) hud.message(`-$${WEED_BUY_PRICE}  +1 weed`);
      else hud.message(result.reason === "full" ? "Can't carry more" : `Need $${WEED_BUY_PRICE}`);
      return true;
    }
    if (economy.stock <= 0) return false;
    const buyer = pickBuyer(economy, player.x, player.z, pedestrians.targets(), pedestrians.isCalm);
    if (!buyer) return false;
    const result = sellWeed(economy, buyer);
    if (!result.ok) return false;
    hud.message(`+$${result.price}`);
    if (dealSeen(player.x, player.z, pedestrians.targets(), buyer)) addCrime(wanted, WANTED_DEAL_SEEN);
    return true;
  }

  function dealPrompt() {
    if (drive.driving || vitals.dead) return "";
    if (nearSupplier(player.x, player.z)) {
      if (economy.stock >= MAX_STOCK) return "Stock full";
      return economy.cash >= WEED_BUY_PRICE ? `Buy weed $${WEED_BUY_PRICE}` : `Need $${WEED_BUY_PRICE}`;
    }
    if (economy.stock > 0 && pickBuyer(economy, player.x, player.z, pedestrians.targets(), pedestrians.isCalm)) {
      return "Sell weed";
    }
    return "";
  }

  function leaveCar(forced, opts = {}) {
    const car = drive.occupied;
    const spot = drive.exit((x, z) => footBlocked(map, x, z, half));
    if (!spot) return false;
    player.x = clamp(spot.x, half, city.mapW - half);
    player.z = clamp(spot.z, half, city.mapH - half);
    player.y = sidewalks.feetY(player.x, player.z, spot.y);
    enterHop = null;
    exitDoor = null;
    playerSprite.ridePose("");
    playerSprite.mesh.visible = true;
    session.driving = false;
    hintEl.textContent = hintWalk;
    if (!forced && !opts.silent) playCarExitSound(crashSounds);
    if (car && traffic.hasSwingDoor(car)) {
      if (forced) traffic.snapDoorShut(car);
      else traffic.closeDoor(car);
    }
    return true;
  }

  session.use = () => {
    if (buildMode.isOpen()) return;
    if (drive.driving) {
      if (exitDoor) return;
      const forced = drive.mustExit || vitals.dead;
      const car = drive.occupied;
      if (!forced && traffic.hasSwingDoor(car) && !enterHop) {
        exitDoor = { car };
        traffic.openDoor(car);
        playCarExitSound(crashSounds);
        return;
      }
      leaveCar(forced);
      return;
    }
    if (vitals.dead || playerSprite.locked()) return;
    if (tryDeal()) return;
    const fromX = player.x;
    const fromZ = player.z;
    const fromY = player.y;
    if (!drive.enter(traffic.cars(), player.x, player.z)) return;
    session.driving = true;
    const car = drive.occupied;
    if (car && !car.stolen) {
      const heat = theftCrime(fromX, fromZ, pedestrians.targets(), COP_SIGHT);
      if (heat > 0) addCrime(wanted, heat);
      car.stolen = true;
    }
    const waitForDoor = traffic.hasSwingDoor(car);
    if (waitForDoor) traffic.openDoor(car);
    enterHop = { fromX, fromZ, fromY, age: 0, started: !waitForDoor, car };
    playerSprite.ridePose(waitForDoor ? "" : "jumpIn");
    playerSprite.mesh.visible = true;
    hintEl.textContent = "W drive · S brake, then reverse · A D steer · E exit";
    playCarEnterSound(crashSounds);
  };

  function holdCamera() {
    waySet = false;
    wayHeld = 0;
  }

  // On foot, follow the way he has been walking after a short steady moment.
  // Aiming and standing still hold the view. In a car, follow the nose while
  // it drives forward. Reverse holds the view.
  function cameraTurnTarget(dt, movedX, movedZ) {
    if (vitals.dead) {
      holdCamera();
      return null;
    }
    if (drive.driving) {
      holdCamera();
      const ride = drive.sample();
      if (!ride) return null;
      const noseX = -Math.sin(ride.yaw);
      const noseZ = -Math.cos(ride.yaw);
      const forward = ride.vx * noseX + ride.vz * noseZ;
      // Reverse, or barely rolling, holds the view. Steering stays on the car.
      if (!(forward > CAMERA_TURN_MOVE)) return null;
      return ride.yaw;
    }
    if (pistol.aiming) {
      holdCamera();
      return null;
    }
    const travel = dt > 0 ? Math.hypot(movedX, movedZ) / dt : 0;
    const wish = footWish();
    if (Math.hypot(wish.x, wish.z) < 0.001 || !(travel > CAMERA_TURN_MOVE)) {
      holdCamera();
      return null;
    }
    const heading = Math.atan2(-movedX, -movedZ);
    if (!waySet || Math.abs(wrapAngle(heading - wayYaw)) > CAMERA_TURN_SAME) {
      wayYaw = heading;
      waySet = true;
      wayHeld = 0;
      return null;
    }
    wayYaw = heading;
    wayHeld += dt;
    if (wayHeld < CAMERA_TURN_HOLD) return null;
    return heading;
  }

  function stepCameraYaw(dt, movedX, movedZ) {
    if (manualYaw.paused(performance.now() / 1000)) {
      holdCamera();
      easeCamera(dt, null);
      return;
    }
    easeCamera(dt, cameraTurnTarget(dt, movedX, movedZ));
  }

  function frame(now) {
    // The intro and the menu share this pause. The city waits until Play.
    if (menuIsOpen()) {
      last = now;
      requestAnimationFrame(frame);
      return;
    }
    // No drawing, no physics, no clock while the 3D context is lost.
    if (contextGuard.lost) {
      last = now;
      requestAnimationFrame(frame);
      return;
    }
    const sinceDraw = now - lastDraw;
    if (sinceDraw < FRAME_INTERVAL) {
      requestAnimationFrame(frame);
      return;
    }
    lastDraw = now - (sinceDraw % FRAME_INTERVAL);
    const frameDt = (now - last) / 1000;
    const realDt = Math.min(frameDt, 0.05);
    last = now;
    // Last frame's shake moved the camera. Put it back before aiming.
    camera.position.x -= shakeX;
    camera.position.z -= shakeZ;
    shakeX = 0;
    shakeZ = 0;
    const scale = worldScale(realDt);
    const step = realDt * scale;
    const previousX = player.x;
    const previousZ = player.z;

    if (drive.driving && !vitals.dead) {
      drive.control(debugDriveInput || {
        forward: held.has("KeyW"),
        brake: held.has("KeyS"),
        left: held.has("KeyA"),
        right: held.has("KeyD"),
      });
    }
    // Physics keeps its own clock: whole 1/60 s steps, capped per frame.
    // Ragdolls need the buildings even when nobody is driving.
    pedestrians.ragdollFocus(player.x, player.z);
    physics.step(frameDt * scale);
    if (drive.mustExit) session.use();

    pistol.pre();
    if (vitals.dead) {
      if (drive.driving) session.use();
      playerSprite.halt();
    } else if (playerSprite.locked()) {
      playerSprite.halt();
    } else if (drive.driving) {
      const pose = drive.pose();
      if (pose) {
        player.x = pose.x;
        player.z = pose.z;
        player.y = pose.y;
      }
      playerSprite.halt();
    } else {
      const wish = footWish();
      const boost = (buildMode.isOpen() ? 3 : 1) * drugs.speed();
      playerSprite.guide(step, wish.x, wish.z, wish.gait, boost);
      const radius = half + 0.75;
      const stuck = (x, z) => footBlocked(map, x, z, half);
      const release = () => {
        const freed = traffic.shove(player.x, player.z, radius, stuck);
        player.x = freed.x;
        player.z = freed.z;
      };
      const stepLen = playerSprite.speed * step;
      if (stepLen > 0.001) {
        // moveX/moveZ: the WASD direction while aiming, the facing otherwise.
        const stepX = playerSprite.moveX * stepLen;
        const stepZ = playerSprite.moveZ * stepLen;
        // Short slices so a fast step cannot hop through a narrow car.
        const slices = Math.max(1, Math.ceil(stepLen / 8));
        for (let slice = 0; slice < slices; slice += 1) {
          const nextX = player.x + stepX / slices;
          const nextZ = player.z + stepZ / slices;
          if (!blocked(map, nextX, player.z)) player.x = nextX;
          if (!blocked(map, player.x, nextZ)) player.z = nextZ;
          release();
        }
      } else {
        release();
      }
      player.x = clamp(player.x, half, city.mapW - half);
      player.z = clamp(player.z, half, city.mapH - half);
      player.y = footHeight();
    }

    const back = consumePlayerPush(realDt);
    if (!drive.driving && !vitals.dead && (back.x !== 0 || back.z !== 0)) {
      if (!blocked(map, player.x + back.x, player.z)) player.x += back.x;
      if (!blocked(map, player.x, player.z + back.z)) player.z += back.z;
      player.x = clamp(player.x, half, city.mapW - half);
      player.z = clamp(player.z, half, city.mapH - half);
      player.y = footHeight();
    }

    let snappedX = Math.round(player.x);
    let snappedZ = Math.round(player.z);
    stepView(realDt, drive.driving);
    const view = playView(camera);
    camera.updateProjectionMatrix();
    const halfW = (spanW * view) / 2;
    const halfH = (spanH * view) / 2;
    let reachX = halfW;
    let reachZ = halfH;
    let coverW = spanW;
    let coverH = spanH;
    let camX = frameCenter(snappedX, halfW, city.mapW);
    let camZ = frameCenter(snappedZ, halfH, city.mapH);
    // What the camera can see on the ground reaches past the framed size with a normal lens.
    const reachHalfW = halfW * SCREEN_REACH_X;
    const reachHalfH = halfH * SCREEN_REACH_Z;
    copCars.update(step, reachHalfW, reachHalfH);
    traffic.update(step, camX, camZ, player.x, player.z);
    // A moving car can roll over the square after the step above.
    if (!drive.driving) {
      const freed = traffic.shove(player.x, player.z, half + 0.75, (x, z) => footBlocked(map, x, z, half));
      player.x = freed.x;
      player.z = freed.z;
      player.x = clamp(player.x, half, city.mapW - half);
      player.z = clamp(player.z, half, city.mapH - half);
      player.y = footHeight();
    }
    snappedX = Math.round(player.x);
    snappedZ = Math.round(player.z);
    camX = frameCenter(snappedX, halfW, city.mapW);
    camZ = frameCenter(snappedZ, halfH, city.mapH);
    stepCameraYaw(realDt, player.x - previousX, player.z - previousZ);
    const cover = frameCover(reachHalfW, reachHalfH, cameraYaw);
    reachX = cover.x;
    reachZ = cover.z;
    coverW = view > 0 ? (cover.x * 2) / view : spanW;
    coverH = view > 0 ? (cover.z * 2) / view : spanH;
    let drawX = snappedX;
    let drawZ = snappedZ;
    let drawY = player.y;
    if (exitDoor && (traffic.doorIsOpen(exitDoor.car) || !drive.driving || drive.mustExit || vitals.dead)) {
      leaveCar(drive.mustExit || vitals.dead, { silent: true });
    }
    if (drive.driving && enterHop) {
      const target = drive.hopPose() || { x: player.x, y: player.y, z: player.z };
      const faceX = target.x - enterHop.fromX;
      const faceZ = target.z - enterHop.fromZ;
      if (!enterHop.started) {
        drawX = enterHop.fromX;
        drawZ = enterHop.fromZ;
        drawY = enterHop.fromY;
        if (Math.hypot(faceX, faceZ) > 0.5) playerSprite.setFacing(Math.atan2(faceX, faceZ));
        if (traffic.doorIsOpen(enterHop.car) || !traffic.hasSwingDoor(enterHop.car)) {
          enterHop.started = true;
          enterHop.age = 0;
          playerSprite.ridePose("jumpIn");
        }
      } else {
        enterHop.age += step;
        const t = Math.min(1, enterHop.age / JUMP_MAX);
        const lift = Math.sin(t * Math.PI) * HOP_LIFT;
        drawX = enterHop.fromX + (target.x - enterHop.fromX) * t;
        drawZ = enterHop.fromZ + (target.z - enterHop.fromZ) * t;
        drawY = enterHop.fromY + (target.y - enterHop.fromY) * t + lift;
        if (Math.hypot(faceX, faceZ) > 0.5) playerSprite.setFacing(Math.atan2(faceX, faceZ));
        if (t >= 1) {
          const car = enterHop.car;
          enterHop = null;
          playerSprite.ridePose("");
          if (traffic.hasSwingDoor(car)) traffic.closeDoor(car);
        }
      }
    }
    playerSprite.mesh.visible = !drive.driving || Boolean(enterHop);
    playerSprite.update(player.x - previousX, player.z - previousZ, drawX, drawZ, drawY, step);
    // Aim and shots read this pose, so the cursor stays exact while the view turns.
    placeCamera(camX, camZ);
    pistol.update(step);
    const runOverHits = pedestrians.runOver(civilCars(), drive.driving ? drive.sample() : null) || [];
    for (const hit of runOverHits) {
      if (hit.car !== drive.occupied) continue;
      addCrime(wanted, runOverCrime(hit.ped.cop === true));
    }
    hitPlayerWithCars(civilCars(), drive.driving ? drive.sample() : null, previousX, previousZ);
    drugs.update(realDt, player, vitals, { driving: drive.driving, dead: vitals.dead });
    const vitalStep = stepPlayerVitals(vitals, realDt);
    if (vitalStep.justDied) {
      if (drive.driving) session.use();
      playerSprite.playDeath();
    }
    if (vitalStep.readyToRespawn) respawnAtSpawn();
    stepWanted(wanted, realDt, police.inSight());
    if (police.update(step, reachHalfW, reachHalfH)) copCars.clear();
    pedestrians.update(step, player.x, player.z, coverW, coverH);
    stepEconomy(economy, realDt);
    supplier.update(realDt);
    hud.setPrompt(dealPrompt());
    rats.update(step, player.x, player.z, camX, camZ, reachX, reachZ);
    camX = frameCenter(snappedX, halfW, city.mapW);
    camZ = frameCenter(snappedZ, halfH, city.mapH);
    if (cycleRunning) cycleHour = stepCycleHour(cycleHour, realDt);
    if (!legacySky) {
      sampleDayNight(cycleHour, sky);
      applySky(sky, sun, hemi, renderer, scene);
      if (traffic.setLampGlow) traffic.setLampGlow(sky.lampEmissive);
    }
    glow.update(camX, camZ, traffic.lights(camX, camZ), legacySky ? 1 : sky.glowScale);
    const driveSample = drive.driving ? drive.sample() : null;
    driveFx.update(step, driveSample, traffic.cars(), camX, camZ);
    skidMarks.update(step, {
      player: driveSample,
      traffic: traffic.cars(),
      surfaceY: (x, z, y) => traffic.roadHeight(x, z, y),
    });
    crashFx.update(step);
    placeCamera(camX, camZ);
    const shake = sampleShake(realDt);
    shakeX = shake.x;
    shakeZ = shake.z;
    cameraTarget.x += shakeX;
    cameraTarget.z += shakeZ;
    camera.position.x += shakeX;
    camera.position.z += shakeZ;
    camera.lookAt(cameraTarget);
    updateChunks(city.chunks, camX, camZ, view, coverW, coverH);
    buildMode.updateRoads(camX, camZ, view, coverW, coverH);
    lightVisibleCity(city.chunks);
    placeSun(sun, player.x, player.z, camX, camZ, reachX, reachZ);
    renderer.shadowMap.needsUpdate = true;
    ambient.render();
    minimap.draw(camX, camZ, player.x, player.z, TILE, (spanW * view) / TILE, (spanH * view) / TILE, cameraYaw);

    hud.setDrugTimers(drugs.buffs());
    hud.sync(session);
    const instant = 1 / Math.max(realDt, 1 / 240);
    fps = fps === 0 ? instant : fps + (instant - fps) * 0.1;
    fpsEl.textContent = fpsFlag
      ? `FPS ${Math.round(fps)} | cop cars ${copCars.cars.length}/${copCars.cap}`
      : `FPS ${Math.round(fps)}`;
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

function activeJumps() {
  return ISLAND_JUMPS;
}

function lookStand(map) {
  const corner = tileCenter(LOOK_CORNER.x, LOOK_CORNER.z);
  let best = null;
  let bestDist = Infinity;
  for (const building of map.buildings || []) {
    if (building.style === "blue") continue;
    if (!(building.h > 8)) continue;
    const cx = (building.x + building.w / 2) * TILE;
    const cz = (building.z + building.d / 2) * TILE;
    const dist = Math.hypot(cx - corner.x, cz - corner.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = building;
    }
  }
  if (!best) return corner;
  // South of the footprint. The camera sits south of the player and looks north,
  // so the south wall is the one in the picture.
  return {
    x: (best.x + best.w / 2) * TILE,
    z: (best.z + best.d) * TILE + TILE * 1.5,
  };
}

function jumpTo(index) {
  if (!session.ready || session.driving || session.player?.dead) return;
  const view = activeJumps()[index];
  if (!view) return;
  const point = tileCenter(view.x, view.z);
  session.player.x = point.x;
  session.player.z = point.z;
  session.placeName = view.name;
  placeEl.textContent = view.name;
}

function footWish() {
  let ix = 0;
  let iz = 0;
  let gait = "idle";
  if (stick.active) {
    ix = stick.x;
    iz = stick.z;
    gait = stick.gait;
  } else {
    if (held.has("KeyW") || held.has("ArrowUp")) iz -= 1;
    if (held.has("KeyS") || held.has("ArrowDown")) iz += 1;
    if (held.has("KeyA") || held.has("ArrowLeft")) ix -= 1;
    if (held.has("KeyD") || held.has("ArrowRight")) ix += 1;
    const len = Math.hypot(ix, iz);
    if (len < 0.001) return { x: 0, z: 0, gait: "idle" };
    ix /= len;
    iz /= len;
    const shift = held.has("ShiftLeft") || held.has("ShiftRight");
    const ctrl = held.has("ControlLeft") || held.has("ControlRight");
    gait = shift ? "sprint" : ctrl ? "walk" : "jog";
  }
  const moved = screenMove(ix, iz);
  return { x: moved.x, z: moved.z, gait };
}

function footBlocked(map, x, z, limit) {
  if (x < limit || z < limit || x > map.cols * TILE - limit || z > map.rows * TILE - limit) return true;
  return blocked(map, x, z);
}

window.addEventListener("keydown", (event) => {
  if (menuIsOpen()) return;
  const audio = session.audio;
  if (audio && audio.state === "suspended") audio.resume().catch(() => {});
  if (event.code === "KeyQ") {
    if (manualYaw.press({
      typing: isTypingTarget(event.target),
      blocked: session.buildOpen?.() === true,
    })) {
      lastYawClientX = null;
      cameraTurnRate = 0;
      event.preventDefault();
    }
    return;
  }
  if (event.code === "KeyE" && !event.repeat) {
    const tag = event.target && event.target.tagName;
    if (tag !== "INPUT" && tag !== "TEXTAREA") {
      session.use?.();
      event.preventDefault();
    }
    return;
  }
  if (event.code === "ShiftLeft" || event.code === "ShiftRight"
    || event.code === "ControlLeft" || event.code === "ControlRight") {
    held.add(event.code);
    return;
  }
  if (MOVE.has(event.code)) {
    held.add(event.code);
    event.preventDefault();
    return;
  }
  // F9 deals a pistol-sized hit, Shift+F9 heals to full, F10 adds 30 HIGH and plays Consume.
  if (event.code === "F9") {
    if (event.shiftKey) window.dsDebug?.heal();
    else window.dsDebug?.hurt();
    event.preventDefault();
    return;
  }
  if (event.code === "F10") {
    window.dsDebug?.addHigh();
    event.preventDefault();
    return;
  }
  if (event.code === "KeyM") {
    session.minimap?.toggle();
    event.preventDefault();
    return;
  }
  if (event.code === "Escape") {
    session.minimap?.close();
    return;
  }
  if (event.code.startsWith("Digit")) {
    const index = Number(event.code.slice(5)) - 1;
    if (index >= 0 && index < activeJumps().length) {
      jumpTo(index);
      event.preventDefault();
    }
  }
});

window.addEventListener("keyup", (event) => {
  held.delete(event.code);
  if (event.code === "KeyQ") {
    manualYaw.release(performance.now() / 1000);
    lastYawClientX = null;
  }
});

window.addEventListener("blur", () => {
  held.clear();
  manualYaw.blur(performance.now() / 1000);
  lastYawClientX = null;
});

window.addEventListener("mousemove", (event) => {
  if (menuIsOpen() || !manualYaw.held) {
    if (Number.isFinite(event.clientX)) lastYawClientX = event.clientX;
    return;
  }
  const dx = pointerDelta(event.movementX, event.clientX, lastYawClientX);
  if (Number.isFinite(event.clientX)) lastYawClientX = event.clientX;
  if (dx === 0) return;
  cameraYaw = manualYaw.applyMouse(cameraYaw, dx);
  cameraTurnRate = 0;
});

mountTouchUi(held, ISLAND_JUMPS, stick);

document.getElementById("menu-play").addEventListener("click", () => {
  const audio = session.audio;
  if (audio && audio.state === "suspended") audio.resume().catch(() => {});
});

start().catch((error) => {
  showError(error instanceof Error ? error.message : "The game failed to start.");
});
