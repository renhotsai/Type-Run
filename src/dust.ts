import { Group, Mesh, MeshBasicMaterial, SphereGeometry } from "three";

const PUFFS = 14;
const LIFE = 0.45;

interface Puff {
  mesh: Mesh<SphereGeometry, MeshBasicMaterial>;
  age: number;
  drift: number;
}

/** Little clouds under the runner's shoes. */
export class Dust {
  readonly root = new Group();
  private puffs: Puff[];
  private next = 0;

  constructor() {
    const geometry = new SphereGeometry(0.11, 8, 6);
    this.puffs = Array.from({ length: PUFFS }, () => {
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: "#fff3e2", transparent: true, depthWrite: false }));
      mesh.visible = false;
      this.root.add(mesh);
      return { mesh, age: LIFE, drift: 0 };
    });
  }

  puff(x: number, z: number, drift = 0, y = 0.08): void {
    const puff = this.puffs[this.next++ % PUFFS];
    puff.mesh.position.set(x, y, z);
    puff.age = 0;
    puff.drift = drift;
  }

  /** A ring of clouds from a landing, or from pushing off in the air. */
  burst(x: number, z: number, y?: number): void {
    for (const side of [-1, -0.4, 0.4, 1]) this.puff(x + side * 0.16, z + 0.05, side * 1.1, y);
  }

  clear(): void {
    for (const puff of this.puffs) puff.age = LIFE;
    this.update(0);
  }

  update(dt: number): void {
    for (const puff of this.puffs) {
      puff.age += dt;
      const t = puff.age / LIFE;
      puff.mesh.visible = t < 1;
      if (t >= 1) continue;
      puff.mesh.position.x += puff.drift * (1 - t) * dt;
      puff.mesh.position.y += 0.35 * dt;
      puff.mesh.scale.setScalar(0.5 + 1.1 * t);
      puff.mesh.material.opacity = 0.65 * (1 - t);
    }
  }
}
