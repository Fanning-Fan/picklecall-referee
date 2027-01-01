import assert from "node:assert/strict";
import {
  CALIBRATION_PRESETS,
  COURT_SPECS,
  adjudicateLocalBounce,
  applyHomography,
  computeHomography,
  imageCentroidToTrueBounceMeters,
  invert3x3,
  project3DPointToImage,
} from "../public/cv-engine.js";

console.log("1. Testing 8-DOF Planar Homography & Inverse Round-Trip...");
const preset = CALIBRATION_PRESETS.south_half;
const pins = preset.defaultPinsNorm.map((p) => ({ u: p.u * 1280, v: p.v * 720 }));
const H = computeHomography(pins, preset.courtPoints);
const HInv = invert3x3(H);
assert.ok(H && HInv, "Homography matrices must be invertible");

for (let i = 0; i < 4; i++) {
  const mapped = applyHomography(H, pins[i].u, pins[i].v);
  assert.ok(Math.abs(mapped.x - preset.courtPoints[i].x) < 1e-6);
  assert.ok(Math.abs(mapped.y - preset.courtPoints[i].y) < 1e-6);
}
console.log("   PASS: Sub-micrometer homography pin accuracy.");

console.log("2. Testing Z = 37mm Ball-Radius Height Parallax Compensation...");
const pose = { x: 3.05, y: -2.0, z: 2.5 };
const trueImpact = { x: 4.15, y: 4.55 }; // Near Kitchen line
const imgCentroid = project3DPointToImage(HInv, pose, trueImpact.x, trueImpact.y, COURT_SPECS.BALL_RADIUS_M);
const rawUncompensated = applyHomography(H, imgCentroid.u, imgCentroid.v);
const parallaxErrorMm = Math.hypot(rawUncompensated.x - trueImpact.x, rawUncompensated.y - trueImpact.y) * 1000;
const recovered = imageCentroidToTrueBounceMeters(H, pose, imgCentroid.u, imgCentroid.v);
const recoveredErrorMm = Math.hypot(recovered.x - trueImpact.x, recovered.y - trueImpact.y) * 1000;
console.log(`   Uncompensated Z=0 bias: ${parallaxErrorMm.toFixed(1)} mm -> Compensated error: ${recoveredErrorMm.toFixed(4)} mm`);
assert.ok(parallaxErrorMm > 80, "Expected >80mm raw parallax error without Z=37mm correction");
assert.ok(recoveredErrorMm < 0.01, "Expected <0.01mm error after Z=37mm ray-plane compensation");

console.log("3. Testing Official USA Pickleball Contact-Patch Line Rules...");
// Case A: Ball center 7mm outside South Baseline (Y = -0.007m), 14mm contact patch clips outer line by +7mm -> IN!
const clipCall = adjudicateLocalBounce(3.0, -0.007, "rally", 14, 0.01);
assert.equal(clipCall.verdict, "IN");
assert.equal(clipCall.isLineClip, true);
assert.equal(clipCall.signedMarginMm, 7);

// Case B: Ball center 25mm outside South Baseline (Y = -0.025m), 14mm contact patch misses line by -11mm -> OUT!
const outCall = adjudicateLocalBounce(3.0, -0.025, "rally", 14, 0.01);
assert.equal(outCall.verdict, "OUT");
assert.equal(outCall.signedMarginMm, -11);

// Case C: Serve landing 6mm short of South Kitchen Line outer edge on center, so 14mm patch touches NVZ line by 8mm -> FAULT!
const kitchenServeFault = adjudicateLocalBounce(
  4.5,
  COURT_SPECS.SOUTH_NVZ_Y_M - 0.006,
  "serve_n_right_to_s",
  14,
  0.01
);
assert.equal(kitchenServeFault.verdict, "FAULT");
assert.ok(kitchenServeFault.nearestLine.includes("Kitchen"));
assert.equal(kitchenServeFault.signedMarginMm, -8);

console.log("   PASS: Baseline clips = IN, Kitchen line serve clips = FAULT.");
console.log("ALL GEOMETRY & RULEBOOK VERIFICATION TESTS PASSED!");
