// SPDX-License-Identifier: Apache-2.0

import * as THREE from "three";
import { orreryModel, type OrreryModel } from "@/lib/orrery";
import { RIG } from "@/lib/world/chapters";
import { glowSprite } from "@/lib/world/textures";

/** The payment riding the machine, and what becomes of it.
 *
 *  The semantics are not re-authored here. `orreryModel` is the same pure
 *  function the 2D fallback chart draws from, so the world and the poster are
 *  two renderings of one definition of what a payment does. If they ever
 *  disagree, one of them is drawing a fiction.
 *
 *  The bodies ride the *fixed* graduated ring, not the turning ecliptic one. A
 *  reading is taken against a scale that does not move; hanging them off the
 *  spinning ring would make the payment drift with the machine's idle, which
 *  would be a lie about how far along it is. */

export type Bodies = {
  group: THREE.Group;
  /** Where the dollars are, in world space, after the last update. The rig
   *  reads it to pull its look-at onto the subject. */
  subject: THREE.Vector3;
  update(tau: number, bloom: number): void;
  dispose(): void;
};

const PAPER = 0xffffff;
const AMBER = 0xffac2e;

/** How far above the ring plane the bodies ride, so they never z-fight the
 *  graduation band they are being read against. */
const RIDE_HEIGHT = 0.34;
const BODY_RADIUS = 0.5;

export function buildBodies(low: boolean): Bodies {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const segments = low ? 12 : 24;

  const makeGlow = (core: string, edge: string) => {
    const texture = new THREE.CanvasTexture(glowSprite(core, edge));
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.push(texture);
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    materials.push(material);
    return new THREE.Sprite(material);
  };

  // ---- the dollars ---------------------------------------------------------
  // Unlit, because it is a source rather than a surface, but still fogged so it
  // recedes with everything else.
  const dollarsGeo = new THREE.SphereGeometry(BODY_RADIUS, segments, segments);
  const dollarsMat = new THREE.MeshBasicMaterial({ color: PAPER });
  geometries.push(dollarsGeo);
  materials.push(dollarsMat);
  const dollars = new THREE.Mesh(dollarsGeo, dollarsMat);
  group.add(dollars);

  const dollarsGlow = makeGlow("rgba(255,255,255,0.95)", "rgba(214,228,255,0.30)");
  group.add(dollarsGlow);

  const dollarsLight = new THREE.PointLight(0xdfe8ff, 0, 9, 2);
  group.add(dollarsLight);

  // ---- the Lightning payment -----------------------------------------------

  const lightningGeo = new THREE.SphereGeometry(BODY_RADIUS, segments, segments);
  const lightningMat = new THREE.MeshBasicMaterial({ color: AMBER, transparent: true });
  geometries.push(lightningGeo);
  materials.push(lightningMat);
  const lightning = new THREE.Mesh(lightningGeo, lightningMat);
  group.add(lightning);

  const lightningGlow = makeGlow("rgba(255,172,46,0.95)", "rgba(255,120,30,0.28)");
  group.add(lightningGlow);

  const lightningLight = new THREE.PointLight(AMBER, 0, 8, 2);
  group.add(lightningLight);

  // The socket the amber was in. It does not leave the machine at settlement:
  // the invoice is paid, which is a different thing from never having been.
  const spentGeo = new THREE.TorusGeometry(BODY_RADIUS * 1.25, 0.035, 6, low ? 20 : 40);
  const spentMat = new THREE.MeshBasicMaterial({
    color: PAPER,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  geometries.push(spentGeo);
  materials.push(spentMat);
  const spent = new THREE.Mesh(spentGeo, spentMat);
  spent.rotation.x = Math.PI / 2;
  group.add(spent);

  // ---- the thread ----------------------------------------------------------
  // The two bodies are halves of one payment, so a line joins them while both
  // exist.

  const threadPoints = new Float32Array(6);
  const threadGeo = new THREE.BufferGeometry();
  threadGeo.setAttribute("position", new THREE.BufferAttribute(threadPoints, 3));
  const threadMat = new THREE.LineBasicMaterial({
    color: PAPER,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  geometries.push(threadGeo);
  materials.push(threadMat);
  const thread = new THREE.Line(threadGeo, threadMat);
  group.add(thread);

  const subject = new THREE.Vector3();
  // One model object, rewritten each frame. The render loop has no business
  // handing the collector a fresh object sixty times a second.
  const m: OrreryModel = orreryModel(0);

  return {
    group,
    subject,

    update(tau, bloom) {
      orreryModel(tau, m);

      // theta runs pi at the entry mark to 0 at the paid detent, matching the
      // marks cut into the fixed ring. The run goes round the far side so the
      // camera, which spends the middle chapters inside the instrument looking
      // outward, has the payment in front of it rather than behind.
      const cos = Math.cos(m.theta);
      const sin = -Math.sin(m.theta);

      const dollarsR = RIG.outerRadius * m.dollarsRadius;
      dollars.position.set(cos * dollarsR, RIDE_HEIGHT, sin * dollarsR);
      dollars.scale.setScalar(m.dollarsSize);
      subject.copy(dollars.position);

      // The Lightning payment drifts outward and lifts off the machine's plane:
      // it is leaving, and leaving is easier to read as a departure from the
      // ecliptic than as a slightly larger radius.
      const lightningR = RIG.outerRadius * m.lightningRadius;
      lightning.position.set(cos * lightningR, RIDE_HEIGHT + m.separation * 1.5, sin * lightningR);
      lightning.scale.setScalar(Math.max(0.0001, m.lightningSize));
      lightningMat.opacity = m.lightningLife;
      lightning.visible = m.lightningLife > 0.002 && m.lightningSize > 0.002;

      dollarsGlow.position.copy(dollars.position);
      dollarsGlow.scale.setScalar(BODY_RADIUS * m.dollarsSize * (5.5 + bloom * 4));
      dollarsLight.position.copy(dollars.position);
      dollarsLight.intensity = 6 + bloom * 6;

      lightningGlow.position.copy(lightning.position);
      lightningGlow.scale.setScalar(BODY_RADIUS * Math.max(0.0001, m.lightningSize) * (5.5 + bloom * 4));
      (lightningGlow.material as THREE.SpriteMaterial).opacity = m.lightningLife;
      lightningGlow.visible = lightning.visible;
      lightningLight.position.copy(lightning.position);
      lightningLight.intensity = (5 + bloom * 5) * m.lightningLife;

      spent.position.copy(lightning.position);
      spent.scale.setScalar(Math.max(0.0001, m.lightningSize));
      spentMat.opacity = 0.34 * m.separation;
      spent.visible = m.separation > 0.002;

      threadPoints[0] = dollars.position.x;
      threadPoints[1] = dollars.position.y;
      threadPoints[2] = dollars.position.z;
      threadPoints[3] = lightning.position.x;
      threadPoints[4] = lightning.position.y;
      threadPoints[5] = lightning.position.z;
      threadGeo.attributes.position!.needsUpdate = true;
      threadMat.opacity = 0.3 * m.separation * m.lightningLife;
      thread.visible = threadMat.opacity > 0.002;
    },

    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
      group.clear();
    },
  };
}
