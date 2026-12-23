import { describe, expect, it } from "vitest";
import { Motion } from "../src/motion";

const run = (motion: Motion, seconds: number) => {
  const passed = [];
  for (let t = 0; t < seconds; t += 1 / 60) passed.push(...motion.advance(1 / 60));
  return passed;
};

describe("Motion", () => {
  it("ends exactly on the tile and stands still", () => {
    const motion = new Motion({ x: 0, z: 0 });
    motion.go({ x: 0, z: -1 }, "none");
    run(motion, 1);
    expect(motion.position).toEqual({ x: 0, z: -1 });
    expect(motion.moving).toBe(false);
    expect(motion.speed).toBe(0);
  });

  it("goes around corners instead of cutting through the tile between", () => {
    const motion = new Motion({ x: 0, z: 0 });
    motion.go({ x: 1, z: 0 }, "none");
    motion.go({ x: 1, z: -1 }, "none");
    for (let i = 0; i < 60; i++) {
      motion.advance(1 / 60);
      const { x, z } = motion.position;
      expect(z === 0 || x === 1).toBe(true);
    }
    expect(motion.position).toEqual({ x: 1, z: -1 });
  });

  it("does not stop between steps that are typed ahead", () => {
    const motion = new Motion({ x: 0, z: 0 });
    for (let i = 1; i <= 4; i++) motion.go({ x: 0, z: -i }, "none");
    run(motion, 0.1);
    while (motion.position.z > -3) {
      motion.advance(1 / 60);
      expect(motion.speed).toBeGreaterThan(6);
    }
  });

  it("catches up with fast typing", () => {
    const motion = new Motion({ x: 0, z: 0 });
    for (let i = 1; i <= 20; i++) {
      motion.go({ x: 0, z: -i }, "none");
      run(motion, 0.1);
      expect(motion.position.z + i).toBeLessThan(1.6);
    }
  });

  it("tells which obstacle is passed, and when it is behind", () => {
    const motion = new Motion({ x: 0, z: 0 });
    motion.go({ x: 0, z: -2 }, "slide");
    motion.advance(1 / 60);
    expect(motion.passing?.action).toBe("slide");
    expect(run(motion, 1)).toEqual(["slide"]);
    expect(motion.passing).toBeNull();
  });

  it("takes its time over an obstacle, also with the next key typed", () => {
    const motion = new Motion({ x: 0, z: 0 });
    motion.go({ x: 0, z: -2.3 }, "climb");
    motion.go({ x: 0, z: -3.6 }, "none");
    expect(run(motion, 0.5)).toEqual([]);
    expect(run(motion, 0.3)).toEqual(["climb"]);
  });

  it("stays close to very fast typing with an obstacle after every few letters", () => {
    const motion = new Motion({ x: 0, z: 0 });
    let z = 0;
    for (let i = 1; i <= 200; i++) {
      const action = i % 4 ? "none" : i % 8 ? "slide" : "climb";
      z -= action === "none" ? 1.32 : 2.32;
      motion.go({ x: 0, z }, action);
      run(motion, 1 / 11);
      expect(motion.position.z - z).toBeLessThan(6 * 1.32);
    }
  });

  it("starts the second half of a double jump from its beginning", () => {
    const motion = new Motion({ x: 0, z: 0 });
    motion.go({ x: 0, z: -1 }, "hop");
    motion.go({ x: 0, z: -2 }, "jump");
    while (!motion.advance(1 / 60).includes("hop"));
    expect(motion.passing).toEqual({ action: "jump", progress: 0 });
    expect(motion.position).toEqual({ x: 0, z: -1 });
    expect(run(motion, 1)).toEqual(["jump"]);
    expect(motion.position).toEqual({ x: 0, z: -2 });
  });
});
