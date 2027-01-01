// Official USA Pickleball Court Geometry & Dual-Camera 3D Stereo Ray Triangulation
// Dimensions in meters (exact conversion from USA Pickleball Rulebook: 20 ft x 44 ft, 7 ft NVZ, 2 in lines)

export const COURT = {
  WIDTH_M: 6.096,          // 20 ft (X: 0 = West/Left Sideline outer edge, 6.096 = East/Right Sideline outer edge)
  LENGTH_M: 13.4112,       // 44 ft (Y: 0 = South Baseline outer edge, 13.4112 = North Baseline outer edge)
  NET_Y_M: 6.7056,         // 22 ft midpoint
  NVZ_OFFSET_M: 2.1336,    // 7 ft from net (includes the 2-inch NVZ line)
  SOUTH_NVZ_Y_M: 4.572,    // 15 ft from South Baseline (6.7056 - 2.1336): court-side edge of South NVZ line
  NORTH_NVZ_Y_M: 8.8392,   // 29 ft from South Baseline (6.7056 + 2.1336): court-side edge of North NVZ line
  CENTER_X_M: 3.048,       // 10 ft centerline midpoint
  LINE_WIDTH_M: 0.0508,    // 2 inches (50.8 mm)
  BALL_RADIUS_M: 0.037,    // 74 mm diameter standard outdoor pickleball -> 37 mm radius
  DEFAULT_CONTACT_RADIUS_M: 0.014, // ~14 mm flattened compression contact patch radius on hardcourt bounce
} as const;

export type PlayMode =
  | "rally"              // Full 20x44 ft court; all outer lines IN on touch
  | "half_south"         // South half-court drills/singles monitor (Y in [0, 6.7056])
  | "half_north"         // North half-court drills/singles monitor (Y in [6.7056, 13.4112])
  | "serve_s_right_to_n" // Serve from South-Right (Even) into North-Left diagonal box; NVZ line = FAULT
  | "serve_s_left_to_n"  // Serve from South-Left (Odd) into North-Right diagonal box; NVZ line = FAULT
  | "serve_n_right_to_s" // Serve from North-Right (Even, X in [0, 3.048]) into South-Right (X in [3.048, 6.096]); NVZ line = FAULT
  | "serve_n_left_to_s"; // Serve from North-Left (Odd, X in [3.048, 6.096]) into South-Left (X in [0, 3.048]); NVZ line = FAULT

export interface CameraPose3D {
  x: number; // meters in court frame
  y: number; // meters in court frame
  z: number; // camera lens height above court surface in meters (e.g. 2.4m)
}

export interface AdjudicationResult {
  verdict: "IN" | "OUT" | "FAULT";
  callLabel: string;          // e.g. "IN (LINE CLIP)", "OUT — LONG", "FAULT — KITCHEN LINE"
  voiceAnnouncement: string;  // Concise spoken referee call
  nearestLine: string;
  signedMarginMm: number;     // +mm inside valid line edge (with contact patch), -mm outside
  centerToOuterEdgeMm: number;
  isLineClip: boolean;
  confidencePct: number;
  needsReview: boolean;
  uncertaintyMm: number;
  xM: number;
  yM: number;
}

// Standard normal CDF approximation (Abramowitz & Stegun 7.1.26)
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

export function adjudicateBounce(
  xM: number,
  yM: number,
  playMode: PlayMode = "rally",
  contactRadiusM: number = COURT.DEFAULT_CONTACT_RADIUS_M,
  uncertaintySigmaM: number = 0.015
): AdjudicationResult {
  const r = Math.max(0.005, Math.min(0.03, contactRadiusM));
  const sigma = Math.max(0.004, uncertaintySigmaM);
  const halfLine = COURT.LINE_WIDTH_M / 2;

  interface BoundaryCheck {
    name: string;
    // Signed margin in meters: >= 0 means valid (IN), < 0 means violation (OUT/FAULT)
    marginM: number;
    // Raw ball-center signed distance to outer valid boundary (without contact patch)
    rawCenterMarginM: number;
    // Width of the painted line inside this boundary where touching counts as a "LINE CLIP"
    lineBandM: number;
    violationType: "OUT" | "FAULT";
    violationDetail: string;
  }

  const checks: BoundaryCheck[] = [];

  if (playMode === "rally" || playMode === "half_south" || playMode === "half_north") {
    checks.push({
      name: "West Sideline",
      rawCenterMarginM: xM,
      marginM: xM + r,
      lineBandM: COURT.LINE_WIDTH_M,
      violationType: "OUT",
      violationDetail: "WIDE LEFT",
    });
    checks.push({
      name: "East Sideline",
      rawCenterMarginM: COURT.WIDTH_M - xM,
      marginM: COURT.WIDTH_M - xM + r,
      lineBandM: COURT.LINE_WIDTH_M,
      violationType: "OUT",
      violationDetail: "WIDE RIGHT",
    });

    if (playMode !== "half_north") {
      checks.push({
        name: "South Baseline",
        rawCenterMarginM: yM,
        marginM: yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "OUT",
        violationDetail: "LONG (SOUTH)",
      });
    } else {
      checks.push({
        name: "Net Plane",
        rawCenterMarginM: yM - COURT.NET_Y_M,
        marginM: yM - COURT.NET_Y_M,
        lineBandM: 0,
        violationType: "OUT",
        violationDetail: "SHORT OF NET",
      });
    }

    if (playMode !== "half_south") {
      checks.push({
        name: "North Baseline",
        rawCenterMarginM: COURT.LENGTH_M - yM,
        marginM: COURT.LENGTH_M - yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "OUT",
        violationDetail: "LONG (NORTH)",
      });
    } else {
      checks.push({
        name: "Net Plane",
        rawCenterMarginM: COURT.NET_Y_M - yM,
        marginM: COURT.NET_Y_M - yM,
        lineBandM: 0,
        violationType: "OUT",
        violationDetail: "PAST NET",
      });
    }
  } else {
    // Official USA Pickleball Diagonal Service Box Rules:
    // - Baseline, Sideline, and Centerline are IN when touched by any part of contact patch (+r).
    // - NVZ (Kitchen) line is PART OF THE NVZ: touching ANY part of the NVZ line is a FAULT (-r)!
    const intoNorth = playMode === "serve_s_right_to_n" || playMode === "serve_s_left_to_n";
    // Target X box:
    // South-Right (X in [3.048, 6.096]) serves diagonally to North-Left ( facing net from North = X in [0, 3.048] )
    // South-Left (X in [0, 3.048]) serves diagonally to North-Right ( X in [3.048, 6.096] )
    // North-Right (facing net from North = West half X in [0, 3.048]) serves diagonally to South-East (X in [3.048, 6.096])
    // North-Left (East half X in [3.048, 6.096]) serves diagonally to South-West (X in [0, 3.048])
    const targetWestHalf =
      playMode === "serve_s_right_to_n" || playMode === "serve_n_left_to_s";

    if (targetWestHalf) {
      // Valid X: West Sideline [0] to Centerline [3.048 + halfLine]
      checks.push({
        name: "West Sideline",
        rawCenterMarginM: xM,
        marginM: xM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WIDE SIDELINE",
      });
      checks.push({
        name: "Centerline",
        rawCenterMarginM: COURT.CENTER_X_M + halfLine - xM,
        marginM: COURT.CENTER_X_M + halfLine - xM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WRONG SERVICE COURT",
      });
    } else {
      // Valid X: Centerline [3.048 - halfLine] to East Sideline [6.096]
      checks.push({
        name: "Centerline",
        rawCenterMarginM: xM - (COURT.CENTER_X_M - halfLine),
        marginM: xM - (COURT.CENTER_X_M - halfLine) + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WRONG SERVICE COURT",
      });
      checks.push({
        name: "East Sideline",
        rawCenterMarginM: COURT.WIDTH_M - xM,
        marginM: COURT.WIDTH_M - xM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WIDE SIDELINE",
      });
    }

    if (intoNorth) {
      // Valid Y: strictly beyond North NVZ line outer edge (Y > 8.8392 + r) up to North Baseline (Y <= 13.4112 + r)
      checks.push({
        name: "North Kitchen Line (NVZ)",
        rawCenterMarginM: yM - COURT.NORTH_NVZ_Y_M,
        marginM: yM - COURT.NORTH_NVZ_Y_M - r, // Touching NVZ line = FAULT!
        lineBandM: 0,
        violationType: "FAULT",
        violationDetail: "KITCHEN LINE / SHORT",
      });
      checks.push({
        name: "North Baseline",
        rawCenterMarginM: COURT.LENGTH_M - yM,
        marginM: COURT.LENGTH_M - yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "LONG BASELINE",
      });
    } else {
      // Valid Y: South Baseline (Y >= -r) up to strictly before South NVZ line outer edge (Y < 4.5720 - r)
      checks.push({
        name: "South Kitchen Line (NVZ)",
        rawCenterMarginM: COURT.SOUTH_NVZ_Y_M - yM,
        marginM: COURT.SOUTH_NVZ_Y_M - yM - r, // Touching NVZ line = FAULT!
        lineBandM: 0,
        violationType: "FAULT",
        violationDetail: "KITCHEN LINE / SHORT",
      });
      checks.push({
        name: "South Baseline",
        rawCenterMarginM: yM,
        marginM: yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "LONG BASELINE",
      });
    }
  }

  // Find critical (minimum margin) boundary
  let critical = checks[0];
  for (const c of checks) {
    if (c.marginM < critical.marginM) {
      critical = c;
    }
  }

  const signedMarginMm = Math.round(critical.marginM * 1000 * 10) / 10;
  const centerToOuterEdgeMm = Math.round(critical.rawCenterMarginM * 1000 * 10) / 10;
  const uncertaintyMm = Math.round(sigma * 1000 * 10) / 10;

  const isInside = critical.marginM >= 0;
  // Line clip: valid bounce whose contact patch overlaps the 2-inch painted line
  const isLineClip =
    isInside &&
    critical.lineBandM > 0 &&
    critical.rawCenterMarginM - r <= critical.lineBandM;

  const zScore = Math.abs(critical.marginM) / sigma;
  const confidencePct = Math.min(99.9, Math.max(50.0, Math.round(normalCdf(zScore) * 1000) / 10));
  const needsReview = Math.abs(critical.marginM) < sigma * 0.9;

  const absCm = Math.max(0.1, Math.round((Math.abs(critical.marginM) * 100) * 10) / 10);
  const absMmRounded = Math.max(1, Math.round(Math.abs(signedMarginMm)));

  let verdict: "IN" | "OUT" | "FAULT";
  let callLabel: string;
  let voiceAnnouncement: string;

  if (isInside) {
    verdict = "IN";
    if (isLineClip) {
      callLabel = `IN — ${critical.name.toUpperCase()} CLIP`;
      voiceAnnouncement = needsReview
        ? `Close call, leaning IN on the ${critical.name} by ${absMmRounded} millimeters. Check replay.`
        : `In! Line clip on ${critical.name}.`;
    } else {
      callLabel = "IN — GOOD";
      voiceAnnouncement = "In!";
    }
  } else {
    verdict = critical.violationType;
    callLabel = `${verdict} — ${critical.violationDetail}`;
    const distPhrase = absMmRounded < 30 ? `${absMmRounded} millimeters` : `${absCm} centimeters`;
    if (verdict === "FAULT") {
      voiceAnnouncement = needsReview
        ? `Close service fault, ${critical.violationDetail.toLowerCase()} by ${distPhrase}. Check replay.`
        : `Service fault! ${critical.violationDetail.toLowerCase()} by ${distPhrase}.`;
    } else {
      voiceAnnouncement = needsReview
        ? `Close call, leaning OUT by ${distPhrase} at ${critical.name}. Check replay.`
        : `Out! ${critical.violationDetail.toLowerCase()} by ${distPhrase}.`;
    }
  }

  return {
    verdict,
    callLabel,
    voiceAnnouncement,
    nearestLine: critical.name,
    signedMarginMm,
    centerToOuterEdgeMm,
    isLineClip,
    confidencePct,
    needsReview,
    uncertaintyMm,
    xM: Math.round(xM * 10000) / 10000,
    yM: Math.round(yM * 10000) / 10000,
  };
}

export interface CameraBounceObservation {
  deviceId: string;
  role: string;
  syncTimestampMs: number;
  groundX: number;
  groundY: number;
  pixelUncertaintyM: number;
  cameraPose?: CameraPose3D;
}

export interface StereoFusionResult {
  xM: number;
  yM: number;
  estimatedBallHeightM: number;
  fusedUncertaintyM: number;
  rayDiscrepancyM: number;
  isMidAirVolley: boolean;
  fusionMethod: "3d-ray-triangulation" | "inverse-variance-homography";
}

/**
 * Fuses two synchronized camera ground-plane projections into a true 3D impact estimate.
 * Why this drastically boosts accuracy:
 * - Each camera's homography maps pixel (u, v) to ground point G_i = (gx_i, gy_i, 0).
 * - The true 3D ray runs from camera center C_i = (cx_i, cy_i, cz_i) through G_i.
 * - Finding the closest point (X*, Y*, Z*) between Ray A and Ray B reveals BOTH the true
 *   horizontal coordinates (X*, Y*) free of ball-radius height parallax AND the true height Z*!
 * - If Z* > 0.22m, the velocity reversal was a player's mid-air volley/dink, NOT a ground bounce!
 */
export function fuseDualCameraBounces(
  obsA: CameraBounceObservation,
  obsB: CameraBounceObservation
): StereoFusionResult {
  const wA = 1 / Math.max(0.004, obsA.pixelUncertaintyM) ** 2;
  const wB = 1 / Math.max(0.004, obsB.pixelUncertaintyM) ** 2;

  if (
    obsA.cameraPose &&
    obsB.cameraPose &&
    obsA.cameraPose.z > 0.5 &&
    obsB.cameraPose.z > 0.5
  ) {
    const cA = obsA.cameraPose;
    const cB = obsB.cameraPose;

    // Direction vectors from Camera C_i to Ground intersection G_i = (groundX, groundY, 0)
    const dAx = obsA.groundX - cA.x;
    const dAy = obsA.groundY - cA.y;
    const dAz = -cA.z;
    const lenA = Math.hypot(dAx, dAy, dAz);
    const uA = [dAx / lenA, dAy / lenA, dAz / lenA];

    const dBx = obsB.groundX - cB.x;
    const dBy = obsB.groundY - cB.y;
    const dBz = -cB.z;
    const lenB = Math.hypot(dBx, dBy, dBz);
    const uB = [dBx / lenB, dBy / lenB, dBz / lenB];

    // Closest approach between 3D lines P_A(s) = C_A + s*uA and P_B(t) = C_B + t*uB
    const w0 = [cA.x - cB.x, cA.y - cB.y, cA.z - cB.z];
    const a = 1.0; // uA . uA
    const b = uA[0] * uB[0] + uA[1] * uB[1] + uA[2] * uB[2];
    const c = 1.0; // uB . uB
    const d = uA[0] * w0[0] + uA[1] * w0[1] + uA[2] * w0[2];
    const e = uB[0] * w0[0] + uB[1] * w0[1] + uB[2] * w0[2];
    const denom = a * c - b * b;

    if (denom > 1e-4) {
      const s = (b * e - c * d) / denom;
      const t = (a * e - b * d) / denom;

      const pA = [cA.x + s * uA[0], cA.y + s * uA[1], cA.z + s * uA[2]];
      const pB = [cB.x + t * uB[0], cB.y + t * uB[1], cB.z + t * uB[2]];

      const rayDiscrepancyM = Math.hypot(pA[0] - pB[0], pA[1] - pB[1], pA[2] - pB[2]);
      const sumW = wA + wB;
      const xM = (wA * pA[0] + wB * pB[0]) / sumW;
      const yM = (wA * pA[1] + wB * pB[1]) / sumW;
      const zM = Math.max(0, (wA * pA[2] + wB * pB[2]) / sumW);

      const baseSigma = Math.sqrt(1 / sumW);
      const fusedUncertaintyM = Math.max(0.004, baseSigma + rayDiscrepancyM * 0.15);

      return {
        xM,
        yM,
        estimatedBallHeightM: Math.round(zM * 1000) / 1000,
        fusedUncertaintyM,
        rayDiscrepancyM: Math.round(rayDiscrepancyM * 1000) / 1000,
        isMidAirVolley: zM > 0.22,
        fusionMethod: "3d-ray-triangulation",
      };
    }
  }

  // Fallback when 3D camera pose is unspecified: Inverse-variance weighted ground homography
  // Large ground discrepancy between two opposing cameras still indicates Z > 0 mid-air volley!
  const sumW = wA + wB;
  const xM = (wA * obsA.groundX + wB * obsB.groundX) / sumW;
  const yM = (wA * obsA.groundY + wB * obsB.groundY) / sumW;
  const groundGapM = Math.hypot(obsA.groundX - obsB.groundX, obsA.groundY - obsB.groundY);
  const estimatedBallHeightM = Math.round(groundGapM * 0.35 * 1000) / 1000;

  return {
    xM,
    yM,
    estimatedBallHeightM,
    fusedUncertaintyM: Math.max(0.005, Math.sqrt(1 / sumW) + groundGapM * 0.12),
    rayDiscrepancyM: Math.round(groundGapM * 1000) / 1000,
    isMidAirVolley: groundGapM > 0.65,
    fusionMethod: "inverse-variance-homography",
  };
}
