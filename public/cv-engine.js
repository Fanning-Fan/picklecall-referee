// PickleCall Computer Vision, 8-DOF Planar Homography, Ball-Radius Parallax Compensation
// & Sub-Frame Parabolic Bounce Solver (Runs at 60fps on mobile/integrated GPUs)

export const COURT_SPECS = {
  WIDTH_M: 6.096,          // 20 ft
  LENGTH_M: 13.4112,       // 44 ft
  NET_Y_M: 6.7056,         // 22 ft
  SOUTH_NVZ_Y_M: 4.572,    // 15 ft from South baseline (outer court-side edge of 2" NVZ line)
  NORTH_NVZ_Y_M: 8.8392,   // 29 ft from South baseline (outer court-side edge of 2" NVZ line)
  CENTER_X_M: 3.048,       // 10 ft
  LINE_WIDTH_M: 0.0508,    // 2 inches (50.8 mm)
  BALL_RADIUS_M: 0.037,    // 37 mm standard 74mm pickleball radius
};

// 4-Pin Calibration Zone Presets (Clockwise: Bottom-Left, Bottom-Right, Top-Right, Top-Left in camera view)
export const CALIBRATION_PRESETS = {
  south_half: {
    label: "South Baseline → South Kitchen Line",
    pinNames: [
      "1: South-West Baseline Corner",
      "2: South-East Baseline Corner",
      "3: South-East Kitchen/Sideline T",
      "4: South-West Kitchen/Sideline T",
    ],
    courtPoints: [
      { x: 0, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: COURT_SPECS.SOUTH_NVZ_Y_M },
      { x: 0, y: COURT_SPECS.SOUTH_NVZ_Y_M },
    ],
    defaultPinsNorm: [
      { u: 0.14, v: 0.86 },
      { u: 0.86, v: 0.86 },
      { u: 0.74, v: 0.36 },
      { u: 0.26, v: 0.36 },
    ],
    suggestedPose: { x: 3.05, y: -2.0, z: 2.5 },
  },
  north_half: {
    label: "North Baseline → North Kitchen Line (Viewed from North End)",
    pinNames: [
      "1: North-East Baseline Corner (Cam Left)",
      "2: North-West Baseline Corner (Cam Right)",
      "3: North-West Kitchen/Sideline T (Cam Top-Right)",
      "4: North-East Kitchen/Sideline T (Cam Top-Left)",
    ],
    courtPoints: [
      { x: COURT_SPECS.WIDTH_M, y: COURT_SPECS.LENGTH_M },
      { x: 0, y: COURT_SPECS.LENGTH_M },
      { x: 0, y: COURT_SPECS.NORTH_NVZ_Y_M },
      { x: COURT_SPECS.WIDTH_M, y: COURT_SPECS.NORTH_NVZ_Y_M },
    ],
    defaultPinsNorm: [
      { u: 0.14, v: 0.86 },
      { u: 0.86, v: 0.86 },
      { u: 0.74, v: 0.36 },
      { u: 0.26, v: 0.36 },
    ],
    suggestedPose: { x: 3.05, y: 15.41, z: 2.5 },
  },
  full_court: {
    label: "Full Court 4 Outer Corners (20×44 ft)",
    pinNames: [
      "1: South-West Baseline Corner",
      "2: South-East Baseline Corner",
      "3: North-East Far Baseline Corner",
      "4: North-West Far Baseline Corner",
    ],
    courtPoints: [
      { x: 0, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: COURT_SPECS.LENGTH_M },
      { x: 0, y: COURT_SPECS.LENGTH_M },
    ],
    defaultPinsNorm: [
      { u: 0.14, v: 0.88 },
      { u: 0.86, v: 0.88 },
      { u: 0.68, v: 0.22 },
      { u: 0.32, v: 0.22 },
    ],
    suggestedPose: { x: 3.05, y: -2.6, z: 3.4 },
  },
  south_right_box: {
    label: "South-East Service Box (10×15 ft)",
    pinNames: [
      "1: South Centerline T",
      "2: South-East Baseline Corner",
      "3: South-East Kitchen/Sideline T",
      "4: South Kitchen/Centerline T",
    ],
    courtPoints: [
      { x: COURT_SPECS.CENTER_X_M, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: COURT_SPECS.SOUTH_NVZ_Y_M },
      { x: COURT_SPECS.CENTER_X_M, y: COURT_SPECS.SOUTH_NVZ_Y_M },
    ],
    defaultPinsNorm: [
      { u: 0.2, v: 0.85 },
      { u: 0.82, v: 0.85 },
      { u: 0.72, v: 0.32 },
      { u: 0.28, v: 0.32 },
    ],
    suggestedPose: { x: 4.5, y: -1.8, z: 2.3 },
  },
  home_test: {
    label: "Home Floor Test Box Mapped to Full Court Corners",
    pinNames: [
      "1: Near-Left Tape Corner",
      "2: Near-Right Tape Corner",
      "3: Far-Right Tape Corner",
      "4: Far-Left Tape Corner",
    ],
    courtPoints: [
      { x: 0, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: 0 },
      { x: COURT_SPECS.WIDTH_M, y: COURT_SPECS.SOUTH_NVZ_Y_M },
      { x: 0, y: COURT_SPECS.SOUTH_NVZ_Y_M },
    ],
    defaultPinsNorm: [
      { u: 0.18, v: 0.84 },
      { u: 0.82, v: 0.84 },
      { u: 0.71, v: 0.34 },
      { u: 0.29, v: 0.34 },
    ],
    suggestedPose: { x: 3.05, y: -1.5, z: 1.6 },
  },
};

export const BALL_COLOR_PROFILES = {
  optic_yellow: { hMin: 42, hMax: 92, sMin: 0.34, vMin: 0.45, label: "Optic Yellow / Volt" },
  neon_orange: { hMin: 4, hMax: 36, sMin: 0.45, vMin: 0.45, label: "Neon Orange" },
  hot_pink: { hMin: 305, hMax: 355, sMin: 0.36, vMin: 0.45, label: "Hot Pink" },
  white: { hMin: 0, hMax: 360, sMin: 0.0, sMax: 0.24, vMin: 0.75, label: "Indoor White" },
};

/**
 * Solves an 8x8 linear system A * x = b via Gaussian elimination with partial pivoting
 * to compute exact planar 3x3 homography H mapping [(u_i, v_i)] -> [(X_i, Y_i)].
 */
export function computeHomography(srcPts, dstPts) {
  if (!srcPts || !dstPts || srcPts.length !== 4 || dstPts.length !== 4) return null;
  const A = [];
  const b = [];

  for (let i = 0; i < 4; i++) {
    const u = srcPts[i].u;
    const v = srcPts[i].v;
    const X = dstPts[i].x;
    const Y = dstPts[i].y;

    A.push([u, v, 1, 0, 0, 0, -u * X, -v * X]);
    b.push(X);
    A.push([0, 0, 0, u, v, 1, -u * Y, -v * Y]);
    b.push(Y);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxVal = Math.abs(A[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(A[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivot = row;
      }
    }
    if (maxVal < 1e-10) return null;

    if (pivot !== col) {
      [A[col], A[pivot]] = [A[pivot], A[col]];
      [b[col], b[pivot]] = [b[pivot], b[col]];
    }

    const diag = A[col][col];
    for (let j = col; j < n; j++) A[col][j] /= diag;
    b[col] /= diag;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j < n; j++) {
        A[row][j] -= factor * A[col][j];
      }
      b[row] -= factor * b[col];
    }
  }

  return [
    [b[0], b[1], b[2]],
    [b[3], b[4], b[5]],
    [b[6], b[7], 1.0],
  ];
}

export function invert3x3(M) {
  if (!M) return null;
  const [[a, b, c], [d, e, f], [g, h, i]] = M;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;

  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const invDet = 1 / det;

  return [
    [A * invDet, D * invDet, G * invDet],
    [B * invDet, E * invDet, H * invDet],
    [C * invDet, F * invDet, I * invDet],
  ];
}

export function applyHomography(H, u, v) {
  if (!H) return null;
  const w = H[2][0] * u + H[2][1] * v + H[2][2];
  if (Math.abs(w) < 1e-9) return null;
  return {
    x: (H[0][0] * u + H[0][1] * v + H[0][2]) / w,
    y: (H[1][0] * u + H[1][1] * v + H[1][2]) / w,
  };
}

/**
 * Projects a 3D court point (X, Y, Z) into 2D image pixels (u, v) using H_inv + Camera Pose C=(cx, cy, cz).
 * A point at height Z above the court aligns along the camera ray with ground point:
 * G_x = cx + (X - cx) * cz / (cz - Z),  G_y = cy + (Y - cy) * cz / (cz - Z).
 */
export function project3DPointToImage(HInv, pose, X, Y, Z = 0) {
  if (!HInv) return null;
  let gx = X;
  let gy = Y;
  if (pose && pose.z > Z + 0.15 && Z > 0) {
    const scale = pose.z / (pose.z - Z);
    gx = pose.x + (X - pose.x) * scale;
    gy = pose.y + (Y - pose.y) * scale;
  }
  const p = applyHomography(HInv, gx, gy);
  return p ? { u: p.x, v: p.y } : null;
}

/**
 * CRITICAL ACCURACY FIX: Ball-Radius Height Parallax Compensation.
 * At ground impact, the pickleball's visible centroid is at Z = R_ball (0.037m), NOT Z = 0!
 * Raw Z=0 homography pushes a distant baseline bounce 8-22 cm "LONG" away from the camera.
 * Intersecting the ray from Camera C=(cx, cy, cz) with plane Z = 0.037m eliminates this systematic bias!
 */
export function imageCentroidToTrueBounceMeters(H, pose, u, v) {
  const g = applyHomography(H, u, v);
  if (!g) return null;
  if (!pose || !(pose.z > 0.4)) {
    return g;
  }
  const factor = 1 - COURT_SPECS.BALL_RADIUS_M / pose.z;
  return {
    x: pose.x + factor * (g.x - pose.x),
    y: pose.y + factor * (g.y - pose.y),
    rawGroundX: g.x,
    rawGroundY: g.y,
  };
}

/**
 * Computes local 1-sigma spatial uncertainty (in meters) at pixel (u, v) from sub-pixel jitter (~1.15 px).
 */
export function estimatePixelUncertaintyMeters(H, u, v, pixelJitter = 1.15) {
  const p0 = applyHomography(H, u, v);
  const px = applyHomography(H, u + pixelJitter, v);
  const py = applyHomography(H, u, v + pixelJitter);
  if (!p0 || !px || !py) return 0.018;
  const dx = Math.hypot(px.x - p0.x, px.y - p0.y);
  const dy = Math.hypot(py.x - p0.x, py.y - p0.y);
  return Math.max(0.004, Math.min(0.12, Math.hypot(dx, dy) * 0.72));
}

export function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

/**
 * Client-side mirror of official USA Pickleball adjudication for zero-latency local calls
 * (also verified/upgraded asynchronously via /api/telemetry when in a Room).
 */
export function adjudicateLocalBounce(xM, yM, playMode = "rally", contactRadiusMm = 14, sigmaM = 0.014) {
  const r = Math.max(0.005, Math.min(0.03, contactRadiusMm / 1000));
  const sigma = Math.max(0.004, sigmaM);
  const halfLine = COURT_SPECS.LINE_WIDTH_M / 2;
  const checks = [];

  if (playMode === "rally" || playMode === "half_south" || playMode === "half_north") {
    checks.push({
      name: "West Sideline",
      rawCenterMarginM: xM,
      marginM: xM + r,
      lineBandM: COURT_SPECS.LINE_WIDTH_M,
      violationType: "OUT",
      violationDetail: "WIDE LEFT",
    });
    checks.push({
      name: "East Sideline",
      rawCenterMarginM: COURT_SPECS.WIDTH_M - xM,
      marginM: COURT_SPECS.WIDTH_M - xM + r,
      lineBandM: COURT_SPECS.LINE_WIDTH_M,
      violationType: "OUT",
      violationDetail: "WIDE RIGHT",
    });
    if (playMode !== "half_north") {
      checks.push({
        name: "South Baseline",
        rawCenterMarginM: yM,
        marginM: yM + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "OUT",
        violationDetail: "LONG (SOUTH)",
      });
    } else {
      checks.push({
        name: "Net Plane",
        rawCenterMarginM: yM - COURT_SPECS.NET_Y_M,
        marginM: yM - COURT_SPECS.NET_Y_M,
        lineBandM: 0,
        violationType: "OUT",
        violationDetail: "SHORT OF NET",
      });
    }
    if (playMode !== "half_south") {
      checks.push({
        name: "North Baseline",
        rawCenterMarginM: COURT_SPECS.LENGTH_M - yM,
        marginM: COURT_SPECS.LENGTH_M - yM + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "OUT",
        violationDetail: "LONG (NORTH)",
      });
    } else {
      checks.push({
        name: "Net Plane",
        rawCenterMarginM: COURT_SPECS.NET_Y_M - yM,
        marginM: COURT_SPECS.NET_Y_M - yM,
        lineBandM: 0,
        violationType: "OUT",
        violationDetail: "PAST NET",
      });
    }
  } else {
    const intoNorth = playMode === "serve_s_right_to_n" || playMode === "serve_s_left_to_n";
    const targetWestHalf = playMode === "serve_s_right_to_n" || playMode === "serve_n_left_to_s";

    if (targetWestHalf) {
      checks.push({
        name: "West Sideline",
        rawCenterMarginM: xM,
        marginM: xM + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WIDE SIDELINE",
      });
      checks.push({
        name: "Centerline",
        rawCenterMarginM: COURT_SPECS.CENTER_X_M + halfLine - xM,
        marginM: COURT_SPECS.CENTER_X_M + halfLine - xM + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WRONG SERVICE COURT",
      });
    } else {
      checks.push({
        name: "Centerline",
        rawCenterMarginM: xM - (COURT_SPECS.CENTER_X_M - halfLine),
        marginM: xM - (COURT_SPECS.CENTER_X_M - halfLine) + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WRONG SERVICE COURT",
      });
      checks.push({
        name: "East Sideline",
        rawCenterMarginM: COURT_SPECS.WIDTH_M - xM,
        marginM: COURT_SPECS.WIDTH_M - xM + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WIDE SIDELINE",
      });
    }

    if (intoNorth) {
      checks.push({
        name: "North Kitchen Line (NVZ)",
        rawCenterMarginM: yM - COURT_SPECS.NORTH_NVZ_Y_M,
        marginM: yM - COURT_SPECS.NORTH_NVZ_Y_M - r,
        lineBandM: 0,
        violationType: "FAULT",
        violationDetail: "KITCHEN LINE / SHORT",
      });
      checks.push({
        name: "North Baseline",
        rawCenterMarginM: COURT_SPECS.LENGTH_M - yM,
        marginM: COURT_SPECS.LENGTH_M - yM + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "LONG BASELINE",
      });
    } else {
      checks.push({
        name: "South Kitchen Line (NVZ)",
        rawCenterMarginM: COURT_SPECS.SOUTH_NVZ_Y_M - yM,
        marginM: COURT_SPECS.SOUTH_NVZ_Y_M - yM - r,
        lineBandM: 0,
        violationType: "FAULT",
        violationDetail: "KITCHEN LINE / SHORT",
      });
      checks.push({
        name: "South Baseline",
        rawCenterMarginM: yM,
        marginM: yM + r,
        lineBandM: COURT_SPECS.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "LONG BASELINE",
      });
    }
  }

  let critical = checks[0];
  for (const c of checks) {
    if (c.marginM < critical.marginM) critical = c;
  }

  const signedMarginMm = Math.round(critical.marginM * 10000) / 10;
  const centerToOuterEdgeMm = Math.round(critical.rawCenterMarginM * 10000) / 10;
  const uncertaintyMm = Math.round(sigma * 10000) / 10;
  const isInside = critical.marginM >= 0;
  const isLineClip = isInside && critical.lineBandM > 0 && critical.rawCenterMarginM - r <= critical.lineBandM;

  const z = Math.abs(critical.marginM) / sigma;
  const t = 1 / (1 + 0.3275911 * (z / Math.SQRT2));
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) *
      Math.exp(-(z * z) / 2);
  const confidencePct = Math.min(99.9, Math.max(50, Math.round(0.5 * (1 + erf) * 1000) / 10));
  const needsReview = Math.abs(critical.marginM) < sigma * 0.9;

  const absMmRounded = Math.max(1, Math.round(Math.abs(signedMarginMm)));
  const absCm = Math.max(0.1, Math.round(Math.abs(critical.marginM) * 1000) / 10);
  const distPhrase = absMmRounded < 30 ? `${absMmRounded} millimeters` : `${absCm} centimeters`;

  let verdict = isInside ? "IN" : critical.violationType;
  let callLabel = "";
  let voiceAnnouncement = "";

  if (isInside) {
    callLabel = isLineClip ? `IN — ${critical.name.toUpperCase()} CLIP` : "IN — GOOD";
    voiceAnnouncement = isLineClip
      ? needsReview
        ? `Close call, leaning in on ${critical.name} by ${absMmRounded} millimeters.`
        : `In! Line clip.`
      : "In!";
  } else {
    callLabel = `${verdict} — ${critical.violationDetail}`;
    voiceAnnouncement =
      verdict === "FAULT"
        ? `Fault! ${critical.violationDetail.toLowerCase()} by ${distPhrase}.`
        : `Out! ${critical.violationDetail.toLowerCase()} by ${distPhrase}.`;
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

/**
 * High-Speed Chromaticity + Temporal Motion-Difference Ball Detector & Sub-Frame Bounce Tracker
 */
export class PickleballVisionTracker {
  constructor() {
    this.procW = 480;
    this.procH = 270;
    this.procCanvas = document.createElement("canvas");
    this.procCanvas.width = this.procW;
    this.procCanvas.height = this.procH;
    this.procCtx = this.procCanvas.getContext("2d", { willReadFrequently: true });

    this.prevLuma = null;
    this.colorProfile = { ...BALL_COLOR_PROFILES.optic_yellow };
    this.track = []; // [{ tMs, u, v, radiusPx }] in full-canvas coordinates
    this.kalman = null; // { u, v, vu, vv, lastT }
    this.lastBounceMs = 0;
    this.frameRing = []; // Rolling buffer of { tMs, u, v, cropDataUrl } for Slow-Mo Replay Strip
  }

  setColorPreset(key) {
    if (BALL_COLOR_PROFILES[key]) {
      this.colorProfile = { ...BALL_COLOR_PROFILES[key] };
    }
  }

  setCustomSampledHsv(hsv) {
    const hPad = 24;
    this.colorProfile = {
      hMin: Math.max(0, hsv.h - hPad),
      hMax: Math.min(360, hsv.h + hPad),
      sMin: Math.max(0.12, hsv.s - 0.24),
      sMax: Math.min(1.0, hsv.s + 0.35),
      vMin: Math.max(0.28, hsv.v - 0.28),
      label: `Custom Sampled (H:${Math.round(hsv.h)}°)`,
    };
  }

  reset() {
    this.prevLuma = null;
    this.track = [];
    this.kalman = null;
  }

  /**
   * Processes one live video frame, returning detected ball position + any sub-frame bounce event.
   */
  processVideoFrame(videoEl, fullW, fullH, nowMs) {
    if (!videoEl || videoEl.readyState < 2) return { ball: null, bounce: null };

    this.procCtx.drawImage(videoEl, 0, 0, this.procW, this.procH);
    const img = this.procCtx.getImageData(0, 0, this.procW, this.procH);
    const data = img.data;
    const totalPx = this.procW * this.procH;

    if (!this.prevLuma || this.prevLuma.length !== totalPx) {
      this.prevLuma = new Uint8Array(totalPx);
      for (let i = 0; i < totalPx; i++) {
        const o = i * 4;
        this.prevLuma[i] = (data[o] * 77 + data[o + 1] * 150 + data[o + 2] * 29) >> 8;
      }
      return { ball: null, bounce: null };
    }

    // Predict ball gate via constant-velocity kinematic step
    let predU = null;
    let predV = null;
    if (this.kalman && nowMs - this.kalman.lastT < 180) {
      const dt = (nowMs - this.kalman.lastT) / 1000;
      predU = ((this.kalman.u + this.kalman.vu * dt) / fullW) * this.procW;
      predV = ((this.kalman.v + this.kalman.vv * dt) / fullH) * this.procH;
    }

    // Coarse 12x12 px grid accumulator for moving ball-colored pixels
    const cellSize = 10;
    const gridW = Math.ceil(this.procW / cellSize);
    const gridH = Math.ceil(this.procH / cellSize);
    const cellCount = new Uint16Array(gridW * gridH);
    const cellSumX = new Float32Array(gridW * gridH);
    const cellSumY = new Float32Array(gridW * gridH);

    const prof = this.colorProfile;
    const sMax = prof.sMax !== undefined ? prof.sMax : 1.0;

    for (let y = 2; y < this.procH - 2; y += 1) {
      const rowOff = y * this.procW;
      for (let x = 2; x < this.procW - 2; x += 1) {
        const idx = rowOff + x;
        const o = idx * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const luma = (r * 77 + g * 150 + b * 29) >> 8;
        const diff = Math.abs(luma - this.prevLuma[idx]);
        this.prevLuma[idx] = luma;

        // Temporal motion gate: ignores static painted yellow lines & banners!
        if (diff < 18) continue;

        const hsv = rgbToHsv(r, g, b);
        if (hsv.v < prof.vMin || hsv.s < prof.sMin || hsv.s > sMax) continue;
        if (hsv.h < prof.hMin || hsv.h > prof.hMax) continue;

        const gx = (x / cellSize) | 0;
        const gy = (y / cellSize) | 0;
        const gIdx = gy * gridW + gx;
        cellCount[gIdx]++;
        cellSumX[gIdx] += x;
        cellSumY[gIdx] += y;
      }
    }

    // Find compact 3x3 cell clusters matching pickleball apparent size (3 px to 34 px diameter at 480x270)
    let bestScore = 0;
    let bestU = 0;
    let bestV = 0;
    let bestMass = 0;

    for (let gy = 1; gy < gridH - 1; gy++) {
      for (let gx = 1; gx < gridW - 1; gx++) {
        const centerCount = cellCount[gy * gridW + gx];
        if (centerCount < 3) continue;

        let mass = 0;
        let sx = 0;
        let sy = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ci = (gy + dy) * gridW + (gx + dx);
            mass += cellCount[ci];
            sx += cellSumX[ci];
            sy += cellSumY[ci];
          }
        }

        // Reject tiny noise (<5 px) and huge moving shirts/paddles (>360 px)
        if (mass < 5 || mass > 360) continue;

        const cx = sx / mass;
        const cy = sy / mass;

        let score = mass;
        if (predU !== null && predV !== null) {
          const dist = Math.hypot(cx - predU, cy - predV);
          if (dist < 65) {
            score *= 2.4 - (dist / 65) * 1.2;
          } else {
            score *= 0.35;
          }
        }

        if (score > bestScore) {
          bestScore = score;
          bestU = (cx / this.procW) * fullW;
          bestV = (cy / this.procH) * fullH;
          bestMass = mass;
        }
      }
    }

    if (bestScore < 6) {
      if (this.kalman && nowMs - this.kalman.lastT > 220) {
        this.kalman = null;
        this.track = [];
      }
      return { ball: null, bounce: null };
    }

    const radiusPx = Math.max(5, Math.sqrt(bestMass / Math.PI) * (fullW / this.procW));
    return this.ingestMeasuredBall(bestU, bestV, radiusPx, nowMs, videoEl, fullW, fullH);
  }

  /**
   * Feeds a measured (u, v) centroid into the Kalman smoother + Sub-Frame Parabolic Bounce Detector.
   */
  ingestMeasuredBall(u, v, radiusPx, nowMs, sourceDrawable, fullW, fullH) {
    if (!this.kalman) {
      this.kalman = { u, v, vu: 0, vv: 0, lastT: nowMs };
    } else {
      const dt = Math.max(0.004, (nowMs - this.kalman.lastT) / 1000);
      const measVu = (u - this.kalman.u) / dt;
      const measVv = (v - this.kalman.v) / dt;
      const alphaPos = 0.72;
      const alphaVel = 0.55;
      this.kalman.u = this.kalman.u + alphaPos * (u - this.kalman.u);
      this.kalman.v = this.kalman.v + alphaPos * (v - this.kalman.v);
      this.kalman.vu = (1 - alphaVel) * this.kalman.vu + alphaVel * measVu;
      this.kalman.vv = (1 - alphaVel) * this.kalman.vv + alphaVel * measVv;
      this.kalman.lastT = nowMs;
    }

    const pt = {
      tMs: nowMs,
      u: this.kalman.u,
      v: this.kalman.v,
      rawU: u,
      rawV: v,
      vu: this.kalman.vu,
      vv: this.kalman.vv,
      radiusPx,
    };

    this.track.push(pt);
    if (this.track.length > 42) this.track.shift();

    // Capture rolling mini-crop for Slow-Mo Replay Strip
    if (sourceDrawable) {
      const cropUrl = this.captureZoomCrop(sourceDrawable, fullW, fullH, u, v, false);
      this.frameRing.push({ tMs: nowMs, u, v, cropUrl });
      if (this.frameRing.length > 10) this.frameRing.shift();
    }

    const bounce = this.detectSubFrameParabolicBounce(nowMs, sourceDrawable, fullW, fullH);
    return { ball: pt, bounce };
  }

  /**
   * Detects ground impact via vertical downward-to-upward velocity reversal (dv_y < 0 apex)
   * and interpolates the exact sub-frame bounce vertex (u*, v*) between camera frames!
   */
  detectSubFrameParabolicBounce(nowMs, sourceDrawable, fullW, fullH) {
    const n = this.track.length;
    if (n < 6 || nowMs - this.lastBounceMs < 280) return null;

    // Inspect candidate apex k = n - 3 (so we have 3 pre-impact points and 2 post-impact points)
    const k = n - 3;
    const pPrev2 = this.track[k - 2];
    const pPrev1 = this.track[k - 1];
    const pApex = this.track[k];
    const pNext1 = this.track[k + 1];
    const pNext2 = this.track[k + 2];

    const dtPre = Math.max(0.008, (pApex.tMs - pPrev2.tMs) / 1000);
    const dtPost = Math.max(0.008, (pNext2.tMs - pApex.tMs) / 1000);

    // Downward motion in image coordinates means increasing v (vyPre > 0)
    const vyPre = (pApex.rawV - pPrev2.rawV) / dtPre;
    const vyPost = (pNext2.rawV - pApex.rawV) / dtPost;

    // Local vertical maximum + sharp upward rebound or downward deceleration inflection
    const isLocalMaxV = pApex.rawV >= pPrev1.rawV - 1.5 && pApex.rawV >= pNext1.rawV - 1.5;
    const deltaVy = vyPre - vyPost;

    if (!isLocalMaxV || vyPre < 75 || vyPost > vyPre * 0.25 || deltaVy < 145) {
      return null;
    }

    // Sub-Frame Parabolic / Piecewise-Ray Apex Interpolation around pPrev1, pApex, pNext1:
    // Fit quadratic v(s) through s = -1 (pPrev1), s = 0 (pApex), s = +1 (pNext1)
    const vMinus = pPrev1.rawV;
    const vZero = pApex.rawV;
    const vPlus = pNext1.rawV;
    const denom = 2 * (vMinus - 2 * vZero + vPlus);
    let sStar = 0;
    if (Math.abs(denom) > 1e-4) {
      sStar = Math.max(-0.65, Math.min(0.65, (vMinus - vPlus) / denom));
    }

    // Linear horizontal interpolation + parabolic vertical peak compensation
    const uStar =
      sStar < 0
        ? pApex.rawU + (-sStar) * (pPrev1.rawU - pApex.rawU)
        : pApex.rawU + sStar * (pNext1.rawU - pApex.rawU);

    const vStar =
      vZero -
      (denom !== 0 ? ((vPlus - vMinus) * (vPlus - vMinus)) / (8 * (vMinus - 2 * vZero + vPlus)) : 0);

    const tStarMs =
      sStar < 0
        ? pApex.tMs + (-sStar) * (pPrev1.tMs - pApex.tMs)
        : pApex.tMs + sStar * (pNext1.tMs - pApex.tMs);

    this.lastBounceMs = nowMs;

    const replayFrames = this.frameRing.slice(-6).map((f, idx, arr) => ({
      label: idx === arr.length - 3 ? "⚡ IMPACT t*" : `${idx - (arr.length - 3)}f`,
      isImpact: idx === arr.length - 3,
      cropUrl: f.cropUrl,
    }));

    const annotatedThumb = sourceDrawable
      ? this.captureZoomCrop(sourceDrawable, fullW, fullH, uStar, vStar, true)
      : undefined;

    const speedPxPerSec = Math.hypot(
      (pApex.rawU - pPrev2.rawU) / dtPre,
      vyPre
    );

    return {
      u: uStar,
      v: Math.max(vZero, vStar),
      tMs: Math.round(tStarMs),
      speedPxPerSec,
      replayFrames,
      replayThumb: annotatedThumb,
    };
  }

  captureZoomCrop(drawable, fullW, fullH, u, v, annotateCrosshair) {
    const c = document.createElement("canvas");
    c.width = 220;
    c.height = 165;
    const ctx = c.getContext("2d");
    const srcW = drawable.videoWidth || drawable.width || fullW;
    const srcH = drawable.videoHeight || drawable.height || fullH;
    const scaleX = srcW / fullW;
    const scaleY = srcH / fullH;

    const cropRadiusW = Math.max(60, srcW * 0.12);
    const cropRadiusH = cropRadiusW * 0.75;
    const sx = Math.max(0, Math.min(srcW - cropRadiusW * 2, u * scaleX - cropRadiusW));
    const sy = Math.max(0, Math.min(srcH - cropRadiusH * 2, v * scaleY - cropRadiusH));

    ctx.fillStyle = "#040914";
    ctx.fillRect(0, 0, c.width, c.height);
    try {
      ctx.drawImage(drawable, sx, sy, cropRadiusW * 2, cropRadiusH * 2, 0, 0, c.width, c.height);
    } catch {
      // Ignore cross-origin draw errors if any
    }

    if (annotateCrosshair) {
      const cx = ((u * scaleX - sx) / (cropRadiusW * 2)) * c.width;
      const cy = ((v * scaleY - sy) / (cropRadiusH * 2)) * c.height;
      ctx.strokeStyle = "#bef264";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.moveTo(cx - 22, cy);
      ctx.lineTo(cx + 22, cy);
      ctx.moveTo(cx, cy - 22);
      ctx.lineTo(cx, cy + 22);
      ctx.stroke();
    }
    return c.toDataURL("image/jpeg", 0.72);
  }
}
