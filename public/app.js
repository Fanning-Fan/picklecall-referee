import {
  CALIBRATION_PRESETS,
  COURT_SPECS,
  PickleballVisionTracker,
  adjudicateLocalBounce,
  applyHomography,
  computeHomography,
  estimatePixelUncertaintyMeters,
  imageCentroidToTrueBounceMeters,
  invert3x3,
  project3DPointToImage,
  rgbToHsv,
} from "./cv-engine.js";

// --- Persistent Device & App State ---
const DEVICE_ID =
  localStorage.getItem("picklecall_device_id") ||
  `dev-${Math.random().toString(36).slice(2, 10)}`;
localStorage.setItem("picklecall_device_id", DEVICE_ID);

const state = {
  calibPresetKey: "south_half",
  pins: [], // 4 pixel points [{u, v}, ...] in overlayCanvas 1280x720 space
  editPinsMode: true,
  draggingPinIdx: -1,
  sampleBallColorMode: false,

  H: null,    // Image (u, v) -> Court ground (X, Y) meters
  HInv: null, // Court ground (X, Y) -> Image (u, v) pixels

  playMode: "rally",
  contactRadiusMm: 14,
  voiceEnabled: true,

  score: { serverScore: 0, receiverScore: 0, serverNumber: 2 },

  // Camera / Video / Simulator state
  cameraActive: false,
  videoFileActive: false,
  simShot: null, // Active 3D physics trajectory simulation
  continuousRallyTimer: null,

  // Room & Multi-Camera NTP Sync
  roomCode: "",
  role: "cam-a",
  clockOffsetMs: 0, // serverTime - localTime
  connectedDevices: {},
  syncPollTimer: null,

  // Calls & Selected Hawk-Eye Call
  calls: [],
  selectedCall: null,
  lastAnnouncedCallId: "",

  // FPS meter
  fpsFrames: 0,
  fpsLastTs: performance.now(),
  measuredFps: 60,
};

const tracker = new PickleballVisionTracker();

// --- DOM Elements ---
const videoEl = document.getElementById("cameraVideo");
const overlayCanvas = document.getElementById("overlayCanvas");
const ctx = overlayCanvas.getContext("2d");
const loupeCanvas = document.getElementById("loupeCanvas");
const loupeCtx = loupeCanvas.getContext("2d");

const macroCanvas = document.getElementById("macroHawkeyeCanvas");
const macroCtx = macroCanvas.getContext("2d");
const minimapCanvas = document.getElementById("courtMinimapCanvas");
const minimapCtx = minimapCanvas.getContext("2d");

// --- Audio Buzzer & Spoken Referee Umpire ---
let audioCtx = null;
function playRefereeTone(verdict) {
  if (!state.voiceEnabled) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (verdict === "IN") {
      // Crisp high confirmation double-chime
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1174.66, now + 0.08);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      // Distinct authoritative low referee horn for OUT / FAULT
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.setValueAtTime(185, now + 0.14);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.start(now);
      osc.stop(now + 0.44);
    }
  } catch {
    // Ignore audio unlock restrictions until first tap
  }
}

function speakReferee(text) {
  if (!state.voiceEnabled || !text || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.12;
    utter.pitch = 1.02;
    utter.volume = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis failures
  }
}

// --- Camera Pose Helper ---
function getCameraPose() {
  return {
    x: Number(document.getElementById("camPoseX").value) || 3.05,
    y: Number(document.getElementById("camPoseY").value) || -2.0,
    z: Math.max(0.4, Number(document.getElementById("camPoseZ").value) || 2.5),
  };
}

// --- Calibration Setup & Homography Solver ---
function loadCalibrationPreset(presetKey, applySuggestedPose = true) {
  const preset = CALIBRATION_PRESETS[presetKey] || CALIBRATION_PRESETS.south_half;
  state.calibPresetKey = presetKey;
  state.pins = preset.defaultPinsNorm.map((p) => ({
    u: p.u * overlayCanvas.width,
    v: p.v * overlayCanvas.height,
  }));
  if (applySuggestedPose && preset.suggestedPose) {
    document.getElementById("camPoseX").value = preset.suggestedPose.x;
    document.getElementById("camPoseY").value = preset.suggestedPose.y;
    document.getElementById("camPoseZ").value = preset.suggestedPose.z;
  }
  recomputeHomography();
}

function recomputeHomography() {
  const preset = CALIBRATION_PRESETS[state.calibPresetKey];
  state.H = computeHomography(state.pins, preset.courtPoints);
  state.HInv = invert3x3(state.H);

  // Update precision HUD at center of calibrated zone
  if (state.H) {
    const midU = (state.pins[0].u + state.pins[1].u + state.pins[2].u + state.pins[3].u) / 4;
    const midV = (state.pins[0].v + state.pins[1].v + state.pins[2].v + state.pins[3].v) / 4;
    const sigmaMm = Math.round(estimatePixelUncertaintyMeters(state.H, midU, midV) * 1000);
    document.getElementById("hudPrecision").textContent = `±${sigmaMm} mm`;
  }
}

// --- Pin Dragging + 4x Magnifier Loupe + Tap-to-Sample Ball Color ---
function clientToCanvasCoords(clientX, clientY) {
  const rect = overlayCanvas.getBoundingClientRect();
  return {
    u: ((clientX - rect.left) / rect.width) * overlayCanvas.width,
    v: ((clientY - rect.top) / rect.height) * overlayCanvas.height,
    cssX: clientX - rect.left,
    cssY: clientY - rect.top,
    rectW: rect.width,
    rectH: rect.height,
  };
}

function updateLoupe(u, v, cssX, cssY, rectW) {
  loupeCanvas.style.display = "block";
  const leftPx = Math.max(8, Math.min(rectW - 130, cssX - 59));
  const topPx = cssY > 155 ? cssY - 138 : cssY + 24;
  loupeCanvas.style.left = `${leftPx}px`;
  loupeCanvas.style.top = `${topPx}px`;

  loupeCtx.fillStyle = "#040914";
  loupeCtx.fillRect(0, 0, loupeCanvas.width, loupeCanvas.height);

  const zoom = 3.5;
  const rW = loupeCanvas.width / (2 * zoom);
  const rH = loupeCanvas.height / (2 * zoom);
  loupeCtx.drawImage(
    overlayCanvas,
    u - rW,
    v - rH,
    rW * 2,
    rH * 2,
    0,
    0,
    loupeCanvas.width,
    loupeCanvas.height
  );

  // Precision crosshair
  const mid = loupeCanvas.width / 2;
  loupeCtx.strokeStyle = "#bef264";
  loupeCtx.lineWidth = 2;
  loupeCtx.beginPath();
  loupeCtx.moveTo(mid - 20, mid);
  loupeCtx.lineTo(mid + 20, mid);
  loupeCtx.moveTo(mid, mid - 20);
  loupeCtx.lineTo(mid, mid + 20);
  loupeCtx.stroke();
}

overlayCanvas.addEventListener("pointerdown", (e) => {
  const pos = clientToCanvasCoords(e.clientX, e.clientY);

  if (state.sampleBallColorMode) {
    // Sample 5x5 average RGB from current video frame or canvas
    const tempC = document.createElement("canvas");
    tempC.width = overlayCanvas.width;
    tempC.height = overlayCanvas.height;
    const tCtx = tempC.getContext("2d");
    if (state.cameraActive || state.videoFileActive) {
      tCtx.drawImage(videoEl, 0, 0, tempC.width, tempC.height);
    } else {
      tCtx.drawImage(overlayCanvas, 0, 0);
    }
    const px = tCtx.getImageData(
      Math.max(0, Math.round(pos.u - 2)),
      Math.max(0, Math.round(pos.v - 2)),
      5,
      5
    ).data;
    let r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < px.length; i += 4) {
      r += px[i];
      g += px[i + 1];
      b += px[i + 2];
    }
    const count = px.length / 4;
    const hsv = rgbToHsv(r / count, g / count, b / count);
    tracker.setCustomSampledHsv(hsv);
    state.sampleBallColorMode = false;
    document.getElementById("ballLockTag").textContent = `Ball: ${tracker.colorProfile.label}`;
    document.getElementById("sampleBallColorBtn").classList.remove("btn-volt");
    return;
  }

  if (!state.editPinsMode) return;

  let bestIdx = -1;
  let bestDist = 48;
  state.pins.forEach((p, idx) => {
    const d = Math.hypot(p.u - pos.u, p.v - pos.v);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = idx;
    }
  });

  if (bestIdx >= 0) {
    state.draggingPinIdx = bestIdx;
    overlayCanvas.setPointerCapture(e.pointerId);
    updateLoupe(pos.u, pos.v, pos.cssX, pos.cssY, pos.rectW);
  }
});

overlayCanvas.addEventListener("pointermove", (e) => {
  if (state.draggingPinIdx < 0) return;
  const pos = clientToCanvasCoords(e.clientX, e.clientY);
  state.pins[state.draggingPinIdx] = {
    u: Math.max(10, Math.min(overlayCanvas.width - 10, pos.u)),
    v: Math.max(10, Math.min(overlayCanvas.height - 10, pos.v)),
  };
  recomputeHomography();
  updateLoupe(pos.u, pos.v, pos.cssX, pos.cssY, pos.rectW);
});

function stopPinDrag() {
  state.draggingPinIdx = -1;
  loupeCanvas.style.display = "none";
}
overlayCanvas.addEventListener("pointerup", stopPinDrag);
overlayCanvas.addEventListener("pointercancel", stopPinDrag);

// --- Live Projected Court Overlay Renderer ---
function drawProjectedLine(x1, y1, x2, y2, strokeStyle, lineWidth = 2, dash = []) {
  if (!state.HInv) return;
  const p1 = applyHomography(state.HInv, x1, y1);
  const p2 = applyHomography(state.HInv, x2, y2);
  if (!p1 || !p2) return;
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
  ctx.restore();
}

function fillProjectedQuad(pts, fillStyle) {
  if (!state.HInv) return;
  const mapped = pts.map((p) => applyHomography(state.HInv, p.x, p.y));
  if (mapped.some((m) => !m)) return;
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(mapped[0].x, mapped[0].y);
  for (let i = 1; i < mapped.length; i++) ctx.lineTo(mapped[i].x, mapped[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function renderCourtOverlay() {
  const W = COURT_SPECS.WIDTH_M;
  const L = COURT_SPECS.LENGTH_M;
  const sNVZ = COURT_SPECS.SOUTH_NVZ_Y_M;
  const nNVZ = COURT_SPECS.NORTH_NVZ_Y_M;
  const netY = COURT_SPECS.NET_Y_M;
  const midX = COURT_SPECS.CENTER_X_M;

  // Synthetic realistic pickleball court backdrop when camera/video isn't active
  if (!state.cameraActive && !state.videoFileActive) {
    const grad = ctx.createLinearGradient(0, 0, 0, overlayCanvas.height);
    grad.addColorStop(0, "#081225");
    grad.addColorStop(1, "#0d1f3c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, overlayCanvas.width, overlayCanvas.height);

    // Subtle court surface fill
    fillProjectedQuad(
      [
        { x: -1.1, y: -1.4 },
        { x: W + 1.1, y: -1.4 },
        { x: W + 1.1, y: L + 1.4 },
        { x: -1.1, y: L + 1.4 },
      ],
      "rgba(22, 101, 52, 0.34)"
    );
    fillProjectedQuad(
      [
        { x: 0, y: 0 },
        { x: W, y: 0 },
        { x: W, y: L },
        { x: 0, y: L },
      ],
      "rgba(30, 64, 175, 0.44)"
    );
  }

  // Highlight Kitchen (Non-Volley Zone)
  fillProjectedQuad(
    [
      { x: 0, y: sNVZ },
      { x: W, y: sNVZ },
      { x: W, y: nNVZ },
      { x: 0, y: nNVZ },
    ],
    "rgba(245, 158, 11, 0.16)"
  );

  // Highlight active target service box if in a Serve Referee Mode
  if (state.playMode.startsWith("serve_")) {
    const intoNorth =
      state.playMode === "serve_s_right_to_n" || state.playMode === "serve_s_left_to_n";
    const westHalf =
      state.playMode === "serve_s_right_to_n" || state.playMode === "serve_n_left_to_s";
    const x0 = westHalf ? 0 : midX;
    const x1 = westHalf ? midX : W;
    const y0 = intoNorth ? nNVZ : 0;
    const y1 = intoNorth ? L : sNVZ;
    fillProjectedQuad(
      [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ],
      "rgba(190, 242, 100, 0.18)"
    );
  }

  // Official Court Lines (2-inch calibrated lines)
  const lineCol = "rgba(248, 250, 252, 0.88)";
  drawProjectedLine(0, 0, W, 0, lineCol, 3.2);       // South Baseline
  drawProjectedLine(0, L, W, L, lineCol, 2.5);       // North Baseline
  drawProjectedLine(0, 0, 0, L, lineCol, 2.8);       // West Sideline
  drawProjectedLine(W, 0, W, L, lineCol, 2.8);       // East Sideline
  drawProjectedLine(0, sNVZ, W, sNVZ, "#fbbf24", 2.6); // South Kitchen Line
  drawProjectedLine(0, nNVZ, W, nNVZ, "#fbbf24", 2.2); // North Kitchen Line
  drawProjectedLine(midX, 0, midX, sNVZ, lineCol, 2.2); // South Centerline
  drawProjectedLine(midX, nNVZ, midX, L, lineCol, 2.0); // North Centerline

  // Net line (Z = 0 base + Z = 0.86m top tape!)
  drawProjectedLine(-0.3, netY, W + 0.3, netY, "rgba(56, 189, 248, 0.65)", 2, [8, 6]);
  const pose = getCameraPose();
  const netTopL = project3DPointToImage(state.HInv, pose, -0.2, netY, 0.914);
  const netTopR = project3DPointToImage(state.HInv, pose, W + 0.2, netY, 0.864);
  const netBotL = project3DPointToImage(state.HInv, pose, -0.2, netY, 0);
  const netBotR = project3DPointToImage(state.HInv, pose, W + 0.2, netY, 0);
  if (netTopL && netTopR && netBotL && netBotR) {
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(netTopL.u, netTopL.v);
    ctx.lineTo(netTopR.u, netTopR.v);
    ctx.stroke();
    ctx.fillStyle = "rgba(148, 163, 184, 0.14)";
    ctx.beginPath();
    ctx.moveTo(netTopL.u, netTopL.v);
    ctx.lineTo(netTopR.u, netTopR.v);
    ctx.lineTo(netBotR.u, netBotR.v);
    ctx.lineTo(netBotL.u, netBotL.v);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Draw recent bounce markers projected onto court
  for (let i = Math.min(state.calls.length - 1, 9); i >= 0; i--) {
    const c = state.calls[i];
    if (c.verdict === "VOLLEY_IGNORED") continue;
    const pt = applyHomography(state.HInv, c.xM, c.yM);
    if (!pt) continue;
    const isLatest = i === 0;
    const col = c.verdict === "IN" ? "#22c55e" : "#ef4444";
    ctx.save();
    ctx.fillStyle = col;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = isLatest ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, isLatest ? 8 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (isLatest) {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw Kalman-smoothed ball trajectory trail
  if (tracker.track.length > 1) {
    ctx.save();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    tracker.track.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.u, p.v);
      else ctx.lineTo(p.u, p.v);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Draw 4 Draggable Calibration Pins
  if (state.editPinsMode) {
    const preset = CALIBRATION_PRESETS[state.calibPresetKey];
    ctx.save();
    ctx.strokeStyle = "rgba(190, 242, 100, 0.7)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    state.pins.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.u, p.v);
      else ctx.lineTo(p.u, p.v);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    state.pins.forEach((p, idx) => {
      ctx.fillStyle = state.draggingPinIdx === idx ? "#ffffff" : "#bef264";
      ctx.strokeStyle = "#060d1a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.u, p.v, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#060d1a";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), p.u, p.v);

      ctx.fillStyle = "rgba(6, 13, 26, 0.85)";
      const label = preset.pinNames[idx];
      ctx.font = "600 11px sans-serif";
      const tw = ctx.measureText(label).width + 10;
      ctx.fillRect(p.u - tw / 2, p.v - 28, tw, 16);
      ctx.fillStyle = "#bef264";
      ctx.fillText(label, p.u, p.v - 20);
    });
    ctx.restore();
  }
}

// --- 3D Physics Pickleball Shot Simulator (Tests Real Homography & Rules!) ---
function launchSimulatedShot(scenarioKey) {
  tracker.reset();
  const W = COURT_SPECS.WIDTH_M;
  const L = COURT_SPECS.LENGTH_M;

  let targetX = 3.1;
  let targetY = 0.0;
  let startX = 2.8;
  let startY = 8.4;
  let startZ = 0.95;
  let flightDurationS = 0.58;

  if (scenarioKey === "baseline_clip_in") {
    // Ball center 7mm OUTSIDE South Baseline (Y = -0.007m), so 14mm contact patch clips outer line edge by +7mm -> IN!
    targetX = 4.25;
    targetY = -0.007;
  } else if (scenarioKey === "baseline_out_long") {
    // Ball lands 5.9 cm past South Baseline -> OUT LONG by 4.5 cm!
    targetX = 1.95;
    targetY = -0.059;
  } else if (scenarioKey === "sideline_paint") {
    // Clips East Sideline outer edge (X = 6.099m -> +11mm clip -> IN!)
    targetX = W + 0.003;
    targetY = 2.15;
  } else if (scenarioKey === "serve_kitchen_fault") {
    // Switch rule to Serve into South-Right if currently rally so user sees exact Kitchen Line FAULT rule!
    if (!state.playMode.startsWith("serve_")) {
      state.playMode = "serve_n_right_to_s";
      document.getElementById("playModeSelect").value = state.playMode;
    }
    const intoNorth =
      state.playMode === "serve_s_right_to_n" || state.playMode === "serve_s_left_to_n";
    const westHalf =
      state.playMode === "serve_s_right_to_n" || state.playMode === "serve_n_left_to_s";
    targetX = westHalf ? 1.6 : 4.5;
    // Lands 6 mm clear of NVZ edge on center, BUT 14mm contact patch touches NVZ line -> FAULT (-8mm)!
    targetY = intoNorth ? COURT_SPECS.NORTH_NVZ_Y_M + 0.006 : COURT_SPECS.SOUTH_NVZ_Y_M - 0.006;
    startY = intoNorth ? -0.2 : L + 0.2;
  } else if (scenarioKey === "razor_close_review") {
    // Margin of -3.5 mm (inside +-12mm uncertainty band -> triggers REVIEW!)
    targetX = 4.8;
    targetY = -0.0175;
  } else {
    // Random realistic open-play shot near lines
    const options = [
      { x: 0.005, y: 2.3 },
      { x: W + 0.038, y: 1.8 },
      { x: 2.4, y: -0.008 },
      { x: 3.9, y: -0.052 },
      { x: 4.1, y: 1.4 },
    ];
    const pick = options[Math.floor(Math.random() * options.length)];
    targetX = pick.x;
    targetY = pick.y;
  }

  const g = 9.81;
  const vx = (targetX - startX) / flightDurationS;
  const vy = (targetY - startY) / flightDurationS;
  // Z(t) hits R_ball (0.037m) at t = flightDurationS
  const vz = (COURT_SPECS.BALL_RADIUS_M - startZ + 0.5 * g * flightDurationS * flightDurationS) / flightDurationS;

  state.simShot = {
    t0: performance.now(),
    bounceT: flightDurationS,
    bounced: false,
    startX,
    startY,
    startZ,
    vx,
    vy,
    vz,
    targetX,
    targetY,
    speedKmh: Math.round(Math.hypot(vx, vy, vz) * 3.6 * 10) / 10,
  };
}

function stepAndDrawSimShot(nowPerf) {
  if (!state.simShot || !state.HInv) return;
  const sim = state.simShot;
  const t = (nowPerf - sim.t0) / 1000;
  const g = 9.81;

  if (t > sim.bounceT + 0.42) {
    state.simShot = null;
    if (document.getElementById("simScenarioSelect").value === "random_rally") {
      setTimeout(() => {
        if (document.getElementById("simScenarioSelect").value === "random_rally" && !state.simShot) {
          launchSimulatedShot("random_rally");
        }
      }, 900);
    }
    return;
  }

  let X, Y, Z;
  if (t <= sim.bounceT) {
    X = sim.startX + sim.vx * t;
    Y = sim.startY + sim.vy * t;
    Z = Math.max(COURT_SPECS.BALL_RADIUS_M, sim.startZ + sim.vz * t - 0.5 * g * t * t);
  } else {
    const dt2 = t - sim.bounceT;
    const impactVz = sim.vz - g * sim.bounceT;
    const reboundVz = Math.abs(impactVz) * 0.62;
    X = sim.targetX + sim.vx * 0.76 * dt2;
    Y = sim.targetY + sim.vy * 0.76 * dt2;
    Z = Math.max(COURT_SPECS.BALL_RADIUS_M, COURT_SPECS.BALL_RADIUS_M + reboundVz * dt2 - 0.5 * g * dt2 * dt2);
  }

  const pose = getCameraPose();
  const shadowPt = project3DPointToImage(state.HInv, pose, X, Y, 0);
  const ballPt = project3DPointToImage(state.HInv, pose, X, Y, Z);
  if (!ballPt) return;

  // Draw ground shadow (visualizes 3D height above court!)
  if (shadowPt) {
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(shadowPt.u, shadowPt.v, 9, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Draw realistic optic-yellow pickleball
  const distToCam = Math.hypot(X - pose.x, Y - pose.y, Z - pose.z);
  const rPx = Math.max(5.5, Math.min(24, 62 / Math.max(1.5, distToCam)));
  ctx.save();
  ctx.fillStyle = "#d9f99d";
  ctx.strokeStyle = "#84cc16";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ballPt.u, ballPt.v, rPx, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Feed simulated 3D-projected pixel coordinates through our exact CV Kalman + Bounce pipeline!
  const syncNow = Date.now() + state.clockOffsetMs;
  const res = tracker.ingestMeasuredBall(
    ballPt.u,
    ballPt.v,
    rPx,
    syncNow,
    overlayCanvas,
    overlayCanvas.width,
    overlayCanvas.height
  );

  // Guarantee exact bounce trigger right after sim.bounceT if camera perspective was steep
  if (!sim.bounced && t >= sim.bounceT + 0.045) {
    sim.bounced = true;
    if (res.bounce) {
      handleDetectedBounce(res.bounce, sim.speedKmh);
    } else {
      const exactImpactPt = project3DPointToImage(
        state.HInv,
        pose,
        sim.targetX,
        sim.targetY,
        COURT_SPECS.BALL_RADIUS_M
      );
      if (exactImpactPt) {
        handleDetectedBounce(
          {
            u: exactImpactPt.u,
            v: exactImpactPt.v,
            tMs: syncNow,
            replayFrames: tracker.frameRing.slice(-6).map((f, i, arr) => ({
              label: i === arr.length - 2 ? "⚡ IMPACT t*" : `${i - (arr.length - 2)}f`,
              isImpact: i === arr.length - 2,
              cropUrl: f.cropUrl,
            })),
            replayThumb: tracker.captureZoomCrop(
              overlayCanvas,
              overlayCanvas.width,
              overlayCanvas.height,
              exactImpactPt.u,
              exactImpactPt.v,
              true
            ),
          },
          sim.speedKmh
        );
      }
    }
  } else if (res.bounce && !sim.bounced) {
    sim.bounced = true;
    handleDetectedBounce(res.bounce, sim.speedKmh);
  }
}

// --- Bounce Handler: Homography + Z=37mm Parallax Compensation + Backend Sync ---
async function handleDetectedBounce(bounceEvt, explicitSpeedKmh) {
  if (!state.H) return;
  const pose = getCameraPose();
  const mapped = imageCentroidToTrueBounceMeters(state.H, pose, bounceEvt.u, bounceEvt.v);
  if (!mapped) return;

  // Ignore wild out-of-arena noise (> 2.5m outside court perimeter)
  if (
    mapped.x < -2.5 ||
    mapped.x > COURT_SPECS.WIDTH_M + 2.5 ||
    mapped.y < -2.5 ||
    mapped.y > COURT_SPECS.LENGTH_M + 2.5
  ) {
    return;
  }

  const sigmaM = estimatePixelUncertaintyMeters(state.H, bounceEvt.u, bounceEvt.v);
  const localAdj = adjudicateLocalBounce(
    mapped.x,
    mapped.y,
    state.playMode,
    state.contactRadiusMm,
    sigmaM
  );

  const speedKmh =
    explicitSpeedKmh ||
    Math.min(115, Math.max(12, Math.round(bounceEvt.speedPxPerSec * sigmaM * 2.5 * 10) / 10));

  const provisionalCall = {
    callId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestampMs: bounceEvt.tMs || Date.now() + state.clockOffsetMs,
    sourceMode: state.roomCode ? "SYNCING ROOM..." : "SINGLE-CAM HOMOGRAPHY",
    camerasUsed: [state.role],
    playMode: state.playMode,
    ...localAdj,
    ballSpeedKmh: speedKmh,
    replayFrames: bounceEvt.replayFrames || [],
    replayThumb: bounceEvt.replayThumb,
  };

  presentAndLogCall(provisionalCall, true);

  // Sync to Netlify Serverless Backend (/api/telemetry) for multi-device Room + Dual-Camera Stereo 3D Fusion!
  try {
    const rawGround = applyHomography(state.H, bounceEvt.u, bounceEvt.v);
    const resp = await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomCode: state.roomCode,
        deviceId: DEVICE_ID,
        role: state.role,
        syncTimestampMs: provisionalCall.timestampMs,
        groundX: state.roomCode && rawGround ? rawGround.x : mapped.x,
        groundY: state.roomCode && rawGround ? rawGround.y : mapped.y,
        pixelUncertaintyM: sigmaM,
        cameraPose: state.roomCode ? pose : undefined,
        playMode: state.playMode,
        contactRadiusMm: state.contactRadiusMm,
        ballSpeedKmh: speedKmh,
        replayThumb: bounceEvt.replayThumb,
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      if (data.ok && data.call) {
        const merged = {
          ...data.call,
          replayFrames: provisionalCall.replayFrames,
          replayThumb: data.call.replayThumb || provisionalCall.replayThumb,
        };
        // Replace provisional entry in call log
        const idx = state.calls.findIndex((c) => c.callId === provisionalCall.callId);
        if (idx >= 0) state.calls[idx] = merged;
        else state.calls.unshift(merged);

        // If Dual-Camera Stereo upgraded/changed the verdict (e.g. rejected a mid-air volley!), re-announce!
        const verdictChanged = merged.verdict !== provisionalCall.verdict;
        presentAndLogCall(merged, verdictChanged, true);
      }
    }
  } catch {
    // Offline PWA resilience: local geometric call remains authoritative when offline!
  }
}

function presentAndLogCall(callObj, shouldAnnounce = true, skipInsert = false) {
  if (!skipInsert) {
    const existing = state.calls.findIndex((c) => c.callId === callObj.callId);
    if (existing >= 0) state.calls[existing] = callObj;
    else state.calls.unshift(callObj);
    state.calls = state.calls.slice(0, 35);
  }

  state.selectedCall = callObj;

  const banner = document.getElementById("liveCallBanner");
  const effectiveVerdict = callObj.overruledTo || callObj.verdict;

  banner.className = "call-banner";
  if (effectiveVerdict === "IN") banner.classList.add("verdict-IN");
  else if (effectiveVerdict === "OUT" || effectiveVerdict === "FAULT")
    banner.classList.add("verdict-OUT");
  if (callObj.needsReview) banner.classList.add("verdict-REVIEW");

  document.getElementById("callSourceTag").textContent = `${callObj.sourceMode} · ${
    callObj.confidencePct
  }% CONFIDENCE (±${callObj.uncertaintyMm}mm)${
    callObj.estimatedBallHeightM !== undefined
      ? ` · 3D Z=${(callObj.estimatedBallHeightM * 100).toFixed(1)}cm`
      : ""
  }`;

  document.getElementById("callVerdictWord").textContent = callObj.overruledTo
    ? `${callObj.overruledTo} (OVERRULED)`
    : callObj.callLabel;

  const sign = callObj.signedMarginMm >= 0 ? "+" : "";
  document.getElementById("callVerdictMeta").textContent =
    callObj.verdict === "VOLLEY_IGNORED"
      ? `Stereo 3D triangulation detected height ${(callObj.estimatedBallHeightM * 100).toFixed(
          0
        )} cm above court — mid-air volley ignored (no bounce call).`
      : `${callObj.nearestLine} · Margin (w/ ${state.contactRadiusMm}mm patch): ${sign}${
          callObj.signedMarginMm
        } mm · Coords: (${callObj.xM.toFixed(2)}m, ${callObj.yM.toFixed(2)}m)${
          callObj.ballSpeedKmh ? ` · ${callObj.ballSpeedKmh} km/h` : ""
        }`;

  document.getElementById("overruleCallBtn").style.display = "inline-flex";

  if (shouldAnnounce && callObj.verdict !== "VOLLEY_IGNORED" && state.lastAnnouncedCallId !== callObj.callId) {
    state.lastAnnouncedCallId = callObj.callId;
    playRefereeTone(effectiveVerdict);
    speakReferee(callObj.voiceAnnouncement);
  }

  renderCallHistoryList();
  renderHawkeyeGraphics();
}

function renderCallHistoryList() {
  const listEl = document.getElementById("callHistoryList");
  if (!state.calls.length) {
    listEl.innerHTML = `<div style="font-size:0.8rem;color:var(--text-muted);text-align:center;padding:18px 8px;">No bounces recorded yet. Start camera or tap <strong>⚡ Sim Shot</strong>!</div>`;
    return;
  }

  listEl.innerHTML = state.calls
    .map((c, idx) => {
      const v = c.overruledTo || c.verdict;
      const sign = c.signedMarginMm >= 0 ? "+" : "";
      const timeStr = new Date(c.timestampMs).toLocaleTimeString([], {
        hour12: false,
        minute: "2-digit",
        second: "2-digit",
      });
      return `<div class="call-item ${v}" data-idx="${idx}">
        <div class="call-item-top">
          <span>${c.overruledTo ? `${c.overruledTo} (Overruled)` : c.callLabel}</span>
          <span style="font-size:0.73rem;color:var(--text-muted);">${timeStr}</span>
        </div>
        <div class="call-item-sub">
          ${c.nearestLine} (${sign}${c.signedMarginMm} mm ±${c.uncertaintyMm} mm) · ${c.sourceMode}
        </div>
      </div>`;
    })
    .join("");

  listEl.querySelectorAll(".call-item").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-idx"));
      if (state.calls[idx]) {
        state.selectedCall = state.calls[idx];
        renderHawkeyeGraphics();
        switchTab("tab-hawkeye");
      }
    });
  });
}

// --- Hawk-Eye 10x Macro Contact Patch Canvas & Full Court Minimap ---
function renderHawkeyeGraphics() {
  // 1. 10x Macro Cross-Section View
  const W = macroCanvas.width;
  const H = macroCanvas.height;
  macroCtx.fillStyle = "#061124";
  macroCtx.fillRect(0, 0, W, H);

  const call = state.selectedCall;
  if (!call) {
    macroCtx.fillStyle = "#94a3b8";
    macroCtx.font = "600 14px sans-serif";
    macroCtx.textAlign = "center";
    macroCtx.fillText("Record or simulate a bounce to view 10× Hawk-Eye Line Contact Macro", W / 2, H / 2);
  } else {
    document.getElementById("macroCallBadge").textContent = call.callLabel;
    // Scale: 1 mm = 2.6 px!
    const pxPerMm = 2.6;
    const outerEdgeX = W * 0.52; // Outer valid boundary of the line
    const lineWpx = 50.8 * pxPerMm; // 2-inch (50.8mm) painted line
    const isKitchenServeLine = call.nearestLine.includes("Kitchen");

    // Inside court (left of outerEdgeX) vs Out-of-bounds (right of outerEdgeX)
    macroCtx.fillStyle = "rgba(30, 64, 175, 0.52)";
    macroCtx.fillRect(0, 0, outerEdgeX, H);
    macroCtx.fillStyle = isKitchenServeLine ? "rgba(245, 158, 11, 0.25)" : "rgba(22, 101, 52, 0.35)";
    macroCtx.fillRect(outerEdgeX, 0, W - outerEdgeX, H);

    // Painted 2-inch white line:
    // For outer lines, the 2-inch line sits INSIDE the valid boundary [outerEdgeX - lineWpx, outerEdgeX].
    // For Serve Kitchen line, the 2-inch NVZ line sits INSIDE the forbidden NVZ [outerEdgeX, outerEdgeX + lineWpx]!
    macroCtx.fillStyle = "#f8fafc";
    if (isKitchenServeLine) {
      macroCtx.fillRect(outerEdgeX, 0, lineWpx, H);
    } else {
      macroCtx.fillRect(outerEdgeX - lineWpx, 0, lineWpx, H);
    }

    // Millimeter ruler ticks
    macroCtx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    macroCtx.fillStyle = "#94a3b8";
    macroCtx.font = "11px sans-serif";
    macroCtx.textAlign = "center";
    for (let mm = -80; mm <= 80; mm += 20) {
      const tx = outerEdgeX - mm * pxPerMm;
      macroCtx.beginPath();
      macroCtx.moveTo(tx, H - 24);
      macroCtx.lineTo(tx, H);
      macroCtx.stroke();
      macroCtx.fillText(`${mm > 0 ? "+" : ""}${mm}mm`, tx, H - 30);
    }

    // Ball center position relative to outer valid edge:
    // centerToOuterEdgeMm > 0 means center is on valid court side (left of outerEdgeX)
    const ballCenterX = outerEdgeX - call.centerToOuterEdgeMm * pxPerMm;
    const ballCenterY = H * 0.48;
    const patchRpx = state.contactRadiusMm * pxPerMm;
    const ballBodyRpx = 37 * pxPerMm;
    const sigmaPx = call.uncertaintyMm * pxPerMm;

    // 1-sigma Uncertainty Halo
    macroCtx.save();
    macroCtx.strokeStyle = "rgba(56, 189, 248, 0.7)";
    macroCtx.fillStyle = "rgba(56, 189, 248, 0.12)";
    macroCtx.setLineDash([6, 4]);
    macroCtx.lineWidth = 2;
    macroCtx.beginPath();
    macroCtx.arc(ballCenterX, ballCenterY, patchRpx + sigmaPx, 0, Math.PI * 2);
    macroCtx.fill();
    macroCtx.stroke();
    macroCtx.restore();

    // 37mm Ball Silhouette Outline
    macroCtx.save();
    macroCtx.strokeStyle = "rgba(217, 249, 157, 0.35)";
    macroCtx.lineWidth = 1.5;
    macroCtx.beginPath();
    macroCtx.arc(ballCenterX, ballCenterY, ballBodyRpx, 0, Math.PI * 2);
    macroCtx.stroke();
    macroCtx.restore();

    // Flattened Hardcourt Compression Contact Footprint (14mm radius default)
    const isGood = (call.overruledTo || call.verdict) === "IN";
    macroCtx.save();
    macroCtx.fillStyle = isGood ? "rgba(34, 197, 94, 0.85)" : "rgba(239, 68, 68, 0.88)";
    macroCtx.strokeStyle = "#ffffff";
    macroCtx.lineWidth = 2.5;
    macroCtx.beginPath();
    macroCtx.arc(ballCenterX, ballCenterY, patchRpx, 0, Math.PI * 2);
    macroCtx.fill();
    macroCtx.stroke();
    macroCtx.restore();

    // Labels
    macroCtx.fillStyle = "#e2e8f0";
    macroCtx.font = "bold 12px sans-serif";
    macroCtx.textAlign = "left";
    macroCtx.fillText(`← VALID COURT ("IN")`, 14, 24);
    macroCtx.textAlign = "right";
    macroCtx.fillStyle = "#fca5a5";
    macroCtx.fillText(
      isKitchenServeLine ? `NVZ KITCHEN FAULT ZONE →` : `OUT OF BOUNDS →`,
      W - 14,
      24
    );
    macroCtx.textAlign = "center";
    macroCtx.fillStyle = "#0f172a";
    macroCtx.fillText(
      `2" LINE (50.8mm)`,
      isKitchenServeLine ? outerEdgeX + lineWpx / 2 : outerEdgeX - lineWpx / 2,
      24
    );
  }

  // 2. Full 20x44 ft Top-Down USA Pickleball Court Map
  const mW = minimapCanvas.width;
  const mH = minimapCanvas.height;
  minimapCtx.fillStyle = "#071326";
  minimapCtx.fillRect(0, 0, mW, mH);

  // Horizontal court layout: Y (0..13.4112m) along horizontal axis, X (0..6.096m) along vertical axis
  const padX = 52;
  const padY = 44;
  const scale = Math.min((mW - padX * 2) / COURT_SPECS.LENGTH_M, (mH - padY * 2) / COURT_SPECS.WIDTH_M);
  const cLenPx = COURT_SPECS.LENGTH_M * scale;
  const cWidPx = COURT_SPECS.WIDTH_M * scale;
  const ox = (mW - cLenPx) / 2;
  const oy = (mH - cWidPx) / 2;

  const toMap = (xM, yM) => ({
    px: ox + yM * scale,
    py: oy + (COURT_SPECS.WIDTH_M - xM) * scale,
  });

  // Court surface
  minimapCtx.fillStyle = "#1e3a8a";
  minimapCtx.fillRect(ox, oy, cLenPx, cWidPx);

  // Kitchen zone
  const sNvzPx = ox + COURT_SPECS.SOUTH_NVZ_Y_M * scale;
  const nNvzPx = ox + COURT_SPECS.NORTH_NVZ_Y_M * scale;
  minimapCtx.fillStyle = "rgba(245, 158, 11, 0.28)";
  minimapCtx.fillRect(sNvzPx, oy, nNvzPx - sNvzPx, cWidPx);

  // Lines
  minimapCtx.strokeStyle = "#f8fafc";
  minimapCtx.lineWidth = 2.5;
  minimapCtx.strokeRect(ox, oy, cLenPx, cWidPx);

  minimapCtx.beginPath();
  minimapCtx.moveTo(sNvzPx, oy);
  minimapCtx.lineTo(sNvzPx, oy + cWidPx);
  minimapCtx.moveTo(nNvzPx, oy);
  minimapCtx.lineTo(nNvzPx, oy + cWidPx);
  // Centerlines
  minimapCtx.moveTo(ox, oy + cWidPx / 2);
  minimapCtx.lineTo(sNvzPx, oy + cWidPx / 2);
  minimapCtx.moveTo(nNvzPx, oy + cWidPx / 2);
  minimapCtx.lineTo(ox + cLenPx, oy + cWidPx / 2);
  minimapCtx.stroke();

  // Net
  const netPx = ox + COURT_SPECS.NET_Y_M * scale;
  minimapCtx.strokeStyle = "#38bdf8";
  minimapCtx.setLineDash([5, 4]);
  minimapCtx.beginPath();
  minimapCtx.moveTo(netPx, oy - 10);
  minimapCtx.lineTo(netPx, oy + cWidPx + 10);
  minimapCtx.stroke();
  minimapCtx.setLineDash([]);

  // Labels
  minimapCtx.fillStyle = "#94a3b8";
  minimapCtx.font = "600 11px sans-serif";
  minimapCtx.textAlign = "center";
  minimapCtx.fillText("SOUTH BASELINE (CAM A)", ox, oy + cWidPx + 24);
  minimapCtx.fillText("NET", netPx, oy - 16);
  minimapCtx.fillText("NORTH BASELINE (CAM B)", ox + cLenPx, oy + cWidPx + 24);

  // Plot all bounces
  document.getElementById("courtMapStats").textContent = `${state.calls.length} Calls`;
  state.calls.forEach((c) => {
    if (c.verdict === "VOLLEY_IGNORED") return;
    const pt = toMap(c.xM, c.yM);
    const isSel = state.selectedCall && state.selectedCall.callId === c.callId;
    const good = (c.overruledTo || c.verdict) === "IN";
    minimapCtx.fillStyle = good ? "#22c55e" : "#ef4444";
    minimapCtx.strokeStyle = "#ffffff";
    minimapCtx.lineWidth = isSel ? 2.5 : 1.2;
    minimapCtx.beginPath();
    minimapCtx.arc(pt.px, pt.py, isSel ? 7 : 4.5, 0, Math.PI * 2);
    minimapCtx.fill();
    minimapCtx.stroke();
  });

  // 3. Render Replay Strip
  const stripEl = document.getElementById("replayStripContainer");
  const frames = call?.replayFrames?.length
    ? call.replayFrames
    : call?.replayThumb
      ? [{ label: "⚡ IMPACT t*", isImpact: true, cropUrl: call.replayThumb }]
      : [];

  if (!frames.length) {
    stripEl.innerHTML = `<div style="font-size:0.78rem;color:var(--text-muted);padding:10px 0;">No frame strip stored for this event.</div>`;
  } else {
    stripEl.innerHTML = frames
      .map(
        (f) => `<div class="replay-frame-card ${f.isImpact ? "impact" : ""}">
          <img src="${f.cropUrl}" alt="${f.label}" />
          <div style="padding:3px 4px;">${f.label}</div>
        </div>`
      )
      .join("");
  }
}

// --- Main 60fps Animation & Vision Loop ---
function mainLoop(nowPerf) {
  state.fpsFrames++;
  if (nowPerf - state.fpsLastTs >= 600) {
    state.measuredFps = Math.round((state.fpsFrames * 1000) / (nowPerf - state.fpsLastTs));
    document.getElementById("hudFps").textContent = String(state.measuredFps);
    state.fpsFrames = 0;
    state.fpsLastTs = nowPerf;
  }

  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

  if ((state.cameraActive || state.videoFileActive) && videoEl.readyState >= 2) {
    ctx.drawImage(videoEl, 0, 0, overlayCanvas.width, overlayCanvas.height);
    if (!videoEl.paused) {
      const syncNow = Date.now() + state.clockOffsetMs;
      const { ball, bounce } = tracker.processVideoFrame(
        videoEl,
        overlayCanvas.width,
        overlayCanvas.height,
        syncNow
      );
      if (ball) {
        ctx.save();
        ctx.strokeStyle = "#bef264";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ball.u, ball.v, Math.max(10, ball.radiusPx + 4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (bounce) {
        handleDetectedBounce(bounce);
      }
    }
  }

  renderCourtOverlay();

  if (state.simShot) {
    stepAndDrawSimShot(nowPerf);
  }

  requestAnimationFrame(mainLoop);
}

// --- Camera & Video File Controls ---
async function toggleCamera() {
  const btn = document.getElementById("startCameraBtn");
  if (state.cameraActive) {
    const stream = videoEl.srcObject;
    if (stream && stream.getTracks) stream.getTracks().forEach((t) => t.stop());
    videoEl.srcObject = null;
    state.cameraActive = false;
    btn.textContent = "📷 Start 60fps Camera";
    document.getElementById("stageStatusTag").textContent = "Camera Stopped · Physics Sim Ready";
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 60, min: 30 },
      },
    });
    state.videoFileActive = false;
    videoEl.loop = false;
    videoEl.srcObject = stream;
    await videoEl.play();
    state.cameraActive = true;
    tracker.reset();

    const trackSettings = stream.getVideoTracks()[0]?.getSettings?.() || {};
    const actualFps = trackSettings.frameRate ? Math.round(trackSettings.frameRate) : 60;
    btn.textContent = "⏹ Stop Camera";
    document.getElementById("stageStatusTag").textContent = `LIVE CAMERA: ${
      trackSettings.width || 1280
    }×${trackSettings.height || 720} @ ${actualFps}fps`;
  } catch (err) {
    alert(`Could not access camera: ${err.message}. Make sure camera permissions are granted over HTTPS.`);
  }
}

document.getElementById("videoFileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (state.cameraActive) await toggleCamera();
  videoEl.srcObject = null;
  videoEl.src = URL.createObjectURL(file);
  videoEl.loop = true;
  state.videoFileActive = true;
  tracker.reset();
  await videoEl.play();
  document.getElementById("stageStatusTag").textContent = `VIDEO TEST CLIP: ${file.name}`;
});

// --- Backend Room Sync & NTP Clock Offset Calibration ---
async function calibrateNtpClockOffset() {
  try {
    const t0 = Date.now();
    const res = await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ping", clientSendTs: t0 }),
    });
    const t3 = Date.now();
    if (!res.ok) return;
    const data = await res.json();
    const rtt = t3 - t0;
    const serverMid = (data.serverRecvTs + data.serverSendTs) / 2;
    state.clockOffsetMs = Math.round(serverMid - (t0 + rtt / 2));
    document.getElementById("syncClockOffsetBadge").textContent = `Clock Δt: ${
      state.clockOffsetMs >= 0 ? "+" : ""
    }${state.clockOffsetMs} ms (RTT ${rtt}ms)`;
  } catch {
    // Offline fallback
  }
}

async function createCourtRoom() {
  await calibrateNtpClockOffset();
  const role = document.getElementById("deviceRoleSelect").value;
  state.role = role;
  const res = await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "create",
      deviceId: DEVICE_ID,
      role,
      label: roleLabel(role),
      calibrated: Boolean(state.H),
      fps: state.measuredFps,
      cameraPose: getCameraPose(),
      playMode: state.playMode,
      contactRadiusMm: state.contactRadiusMm,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    alert(data.error || "Failed to create room");
    return;
  }
  activateRoomSession(data.room);
}

async function joinCourtRoom(rawCode) {
  const code = (rawCode || document.getElementById("joinRoomInput").value || "").trim().toUpperCase();
  if (!code) {
    alert("Enter a 4-character or PK-XXXX Court Room Code.");
    return;
  }
  await calibrateNtpClockOffset();
  const role = document.getElementById("deviceRoleSelect").value;
  state.role = role;
  const res = await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "join",
      roomCode: code,
      deviceId: DEVICE_ID,
      role,
      label: roleLabel(role),
      calibrated: Boolean(state.H),
      fps: state.measuredFps,
      cameraPose: getCameraPose(),
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    alert(data.error || `Could not join room ${code}`);
    return;
  }
  activateRoomSession(data.room);
}

function roleLabel(role) {
  if (role === "cam-a") return "Camera A (South Baseline)";
  if (role === "cam-b") return "Camera B (North Baseline / Corner)";
  return "Court-Side Referee Display & Speaker";
}

function activateRoomSession(room) {
  state.roomCode = room.roomCode;
  document.getElementById("activeRoomBox").style.display = "block";
  document.getElementById("activeRoomCodeText").textContent = room.roomCode;
  document.getElementById("leaveRoomBtn").style.display = "inline-flex";
  syncFromRoomPayload(room);

  if (state.syncPollTimer) clearInterval(state.syncPollTimer);
  state.syncPollTimer = setInterval(pollRoomHeartbeat, 2200);
}

async function pollRoomHeartbeat() {
  if (!state.roomCode) return;
  try {
    const res = await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "heartbeat",
        roomCode: state.roomCode,
        deviceId: DEVICE_ID,
        role: state.role,
        label: roleLabel(state.role),
        calibrated: Boolean(state.H),
        fps: state.measuredFps,
        cameraPose: getCameraPose(),
      }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok && data.room) syncFromRoomPayload(data.room);
  } catch {
    // Transient network drop
  }
}

function syncFromRoomPayload(room) {
  state.connectedDevices = room.devices || {};
  const devList = Object.values(state.connectedDevices);
  const camCount = devList.filter((d) => d.role.startsWith("cam-")).length;

  document.getElementById("roomBadge").textContent = `${room.roomCode} · ${camCount} Cam${
    camCount === 1 ? "" : "s"
  } (${devList.length} dev)`;

  const listEl = document.getElementById("connectedDevicesList");
  listEl.innerHTML = devList
    .map(
      (d) => `<div style="padding:9px 11px;background:var(--bg-deep);border:1px solid var(--border);border-radius:9px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <strong style="font-size:0.83rem;color:var(--volt);">${d.label}${
            d.deviceId === DEVICE_ID ? " (This Device)" : ""
          }</strong>
          <div style="font-size:0.74rem;color:var(--text-muted);">
            ${d.fps} fps · ${
              d.pose || d.cameraPose
                ? `Height ${(d.cameraPose?.z || 2.5).toFixed(1)}m`
                : "Homography Active"
            }
          </div>
        </div>
        <span class="badge-cyan">ONLINE</span>
      </div>`
    )
    .join("");

  // Sync score & playMode
  if (room.playMode && room.playMode !== state.playMode) {
    state.playMode = room.playMode;
    document.getElementById("playModeSelect").value = room.playMode;
  }
  if (room.score) {
    state.score = room.score;
    updateScoreUi();
  }

  // Ingest any new or stereo-upgraded official calls from room
  if (Array.isArray(room.calls) && room.calls.length > 0) {
    const newest = room.calls[0];
    const localTop = state.calls[0];
    const isNewOrUpgraded =
      !localTop ||
      localTop.callId !== newest.callId ||
      localTop.sourceMode !== newest.sourceMode ||
      localTop.overruledTo !== newest.overruledTo;

    if (isNewOrUpgraded) {
      // Preserve any local replayFrames
      const frameMap = new Map(state.calls.map((c) => [c.callId, c.replayFrames]));
      state.calls = room.calls.map((rc) => ({
        ...rc,
        replayFrames: frameMap.get(rc.callId) || [],
      }));
      presentAndLogCall(state.calls[0], true, true);
    }
  }
}

// --- Dual-Camera 3D Stereo Backend Test Trigger ---
async function runDualCameraBackendTest(trueBallZ) {
  if (!state.roomCode) {
    await createCourtRoom();
  }
  // True 3D event right near South Baseline outer edge (X = 3.20m, Y = -0.006m):
  // - If Z = 0.037m (ground bounce), 14mm contact patch touches South Baseline (+8mm) -> IN (LINE CLIP)!
  // - If Z = 0.55m (player's paddle volleying a ball 55cm in the air!), a single camera behind North/South sees
  //   a false ground bounce "OUT LONG", whereas our 2-Camera Stereo Ray Triangulator recovers Z=0.55m -> VOLLEY_IGNORED!
  const trueX = 3.2;
  const trueY = -0.006;
  const camAPose = { x: 3.05, y: -2.2, z: 2.5 };
  const camBPose = { x: 3.05, y: 15.6, z: 2.6 };

  const projGround = (pose) => {
    const s = pose.z / (pose.z - trueBallZ);
    return {
      gx: pose.x + (trueX - pose.x) * s,
      gy: pose.y + (trueY - pose.y) * s,
    };
  };

  const gA = projGround(camAPose);
  const gB = projGround(camBPose);
  const ts = Date.now() + state.clockOffsetMs;

  await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      roomCode: state.roomCode,
      deviceId: "sim-cam-a",
      role: "cam-a",
      syncTimestampMs: ts,
      groundX: gA.gx,
      groundY: gA.gy,
      pixelUncertaintyM: 0.009,
      cameraPose: camAPose,
      ballSpeedKmh: 58.4,
    }),
  });

  const resB = await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      roomCode: state.roomCode,
      deviceId: "sim-cam-b",
      role: "cam-b",
      syncTimestampMs: ts + 14,
      groundX: gB.gx,
      groundY: gB.gy,
      pixelUncertaintyM: 0.016,
      cameraPose: camBPose,
      ballSpeedKmh: 58.4,
    }),
  });

  const fused = await resB.json();
  if (fused.ok && fused.call) {
    presentAndLogCall(fused.call, true);
    switchTab("tab-live");
  }
}

// --- AI Challenge Referee Review (/api/ai-review) ---
async function triggerAiChallengeReview() {
  if (!state.selectedCall) {
    alert("Record or simulate a line call first before requesting an AI Challenge Review.");
    return;
  }
  switchTab("tab-hawkeye");
  const outEl = document.getElementById("aiReviewOutput");
  outEl.textContent = "⏳ Reviewing impact snapshot + homography uncertainty via Cloudflare Workers AI Referee...";

  try {
    const res = await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/ai-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        call: state.selectedCall,
        replayThumb: state.selectedCall.replayThumb,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      outEl.innerHTML = `<div style="font-size:0.73rem;color:var(--volt);margin-bottom:4px;">Source: ${data.provider}</div><div>${data.ruling}</div>`;
      speakReferee(data.ruling.split(".")[0]);
    } else {
      outEl.textContent = `Review error: ${data.error || "Unknown"}`;
    }
  } catch (err) {
    outEl.textContent = `Offline geometric ruling: ${state.selectedCall.callLabel} (${state.selectedCall.confidencePct}% confidence, ±${state.selectedCall.uncertaintyMm} mm).`;
  }
}

// --- Open Play Score Dictator ---
function updateScoreUi() {
  const { serverScore, receiverScore, serverNumber } = state.score;
  document.getElementById("scoreDisplay").textContent = `${serverScore} - ${receiverScore} - ${serverNumber}`;
}

async function pushRoomSettings(extra = {}) {
  if (!state.roomCode) return;
  try {
    await fetch("https://pickle-hawkeye-api.uziah-eslit.workers.dev/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_settings",
        roomCode: state.roomCode,
        playMode: state.playMode,
        contactRadiusMm: state.contactRadiusMm,
        score: state.score,
        ...extra,
      }),
    });
  } catch {
    // Ignore offline error
  }
}

// --- Tab Navigation & Event Wiring ---
function switchTab(tabId) {
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  document.getElementById(tabId)?.classList.add("active");
  document.querySelector(`.nav-btn[data-tab="${tabId}"]`)?.classList.add("active");
  if (tabId === "tab-hawkeye") renderHawkeyeGraphics();
}

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
});

document.getElementById("startCameraBtn").addEventListener("click", toggleCamera);

document.getElementById("simRallyBtn").addEventListener("click", () => {
  const scenario = document.getElementById("simScenarioSelect").value;
  launchSimulatedShot(scenario);
});

document.getElementById("editCalibPinsBtn").addEventListener("click", (e) => {
  state.editPinsMode = !state.editPinsMode;
  e.currentTarget.textContent = `📌 Edit 4 Court Pins (${state.editPinsMode ? "ON" : "LOCKED"})`;
});

document.getElementById("calibPresetSelect").addEventListener("change", (e) => {
  loadCalibrationPreset(e.target.value, true);
});

document.getElementById("resetPinsBtn").addEventListener("click", () => {
  loadCalibrationPreset(state.calibPresetKey, true);
});

document.getElementById("ballColorPreset").addEventListener("change", (e) => {
  tracker.setColorPreset(e.target.value);
  document.getElementById("ballLockTag").textContent = `Ball: ${tracker.colorProfile.label}`;
});

document.getElementById("sampleBallColorBtn").addEventListener("click", (e) => {
  state.sampleBallColorMode = !state.sampleBallColorMode;
  e.currentTarget.classList.toggle("btn-volt", state.sampleBallColorMode);
  document.getElementById("ballLockTag").textContent = state.sampleBallColorMode
    ? "TAP THE BALL ON VIDEO TO SAMPLE COLOR..."
    : `Ball: ${tracker.colorProfile.label}`;
});

document.getElementById("playModeSelect").addEventListener("change", (e) => {
  state.playMode = e.target.value;
  pushRoomSettings();
});

document.getElementById("contactPatchSlider").addEventListener("input", (e) => {
  state.contactRadiusMm = Number(e.target.value);
  document.getElementById("contactPatchLabel").textContent = `${state.contactRadiusMm} mm`;
  pushRoomSettings();
});

document.getElementById("voiceToggleBtn").addEventListener("click", (e) => {
  state.voiceEnabled = !state.voiceEnabled;
  e.currentTarget.textContent = state.voiceEnabled ? "🔊 Voice ON" : "🔇 Voice Muted";
});

document.getElementById("inspectHawkeyeBtn").addEventListener("click", () => switchTab("tab-hawkeye"));
document.getElementById("aiChallengeBtn").addEventListener("click", triggerAiChallengeReview);
document.getElementById("runAiReviewTabBtn").addEventListener("click", triggerAiChallengeReview);

document.getElementById("overruleCallBtn").addEventListener("click", () => {
  if (!state.selectedCall) return;
  const current = state.selectedCall.overruledTo || state.selectedCall.verdict;
  const next = current === "IN" ? "OUT" : "IN";
  state.selectedCall.overruledTo = next;
  presentAndLogCall(state.selectedCall, false, true);
  speakReferee(`Correction. Call overruled to ${next}.`);
  pushRoomSettings({ overruleCallId: state.selectedCall.callId, overruledTo: next });
});

document.getElementById("clearCallsBtn").addEventListener("click", () => {
  state.calls = [];
  state.selectedCall = null;
  renderCallHistoryList();
  renderHawkeyeGraphics();
  pushRoomSettings({ clearCalls: true });
});

// Score Dictator Buttons
document.getElementById("scorePointBtn").addEventListener("click", () => {
  state.score.serverScore += 1;
  updateScoreUi();
  speakReferee(`${state.score.serverScore}, ${state.score.receiverScore}, ${state.score.serverNumber}`);
  pushRoomSettings();
});

document.getElementById("scoreSideOutBtn").addEventListener("click", () => {
  if (state.score.serverNumber === 1) {
    state.score.serverNumber = 2;
    speakReferee(`Second server. ${state.score.serverScore}, ${state.score.receiverScore}, 2`);
  } else {
    const prevSrv = state.score.serverScore;
    state.score.serverScore = state.score.receiverScore;
    state.score.receiverScore = prevSrv;
    state.score.serverNumber = 1;
    speakReferee(`Side out! ${state.score.serverScore}, ${state.score.receiverScore}, 1`);
  }
  updateScoreUi();
  pushRoomSettings();
});

document.getElementById("announceScoreBtn").addEventListener("click", () => {
  speakReferee(`Score is ${state.score.serverScore}, ${state.score.receiverScore}, ${state.score.serverNumber}. Play!`);
});

document.getElementById("resetScoreBtn").addEventListener("click", () => {
  state.score = { serverScore: 0, receiverScore: 0, serverNumber: 2 };
  updateScoreUi();
  speakReferee("New game. Zero, zero, two.");
  pushRoomSettings();
});

// Room Sync Buttons
document.getElementById("createRoomBtn").addEventListener("click", createCourtRoom);
document.getElementById("joinRoomBtn").addEventListener("click", () => joinCourtRoom());
document.getElementById("leaveRoomBtn").addEventListener("click", () => {
  if (state.syncPollTimer) clearInterval(state.syncPollTimer);
  state.roomCode = "";
  document.getElementById("activeRoomBox").style.display = "none";
  document.getElementById("leaveRoomBtn").style.display = "none";
  document.getElementById("roomBadge").textContent = "Standalone (1-Cam)";
});

document.getElementById("copyRoomLinkBtn").addEventListener("click", async () => {
  if (!state.roomCode) return;
  const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(state.roomCode)}`;
  await navigator.clipboard.writeText(url);
  document.getElementById("copyRoomLinkBtn").textContent = "✅ Link Copied!";
  setTimeout(() => {
    document.getElementById("copyRoomLinkBtn").textContent = "📋 Copy Join Link";
  }, 1800);
});

document.getElementById("testStereoBounceBtn").addEventListener("click", () => runDualCameraBackendTest(0.037));
document.getElementById("testStereoVolleyBtn").addEventListener("click", () => runDualCameraBackendTest(0.55));

// --- PWA Install Prompt & Service Worker ---
let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  document.getElementById("installPwaBtn").style.display = "inline-flex";
});

document.getElementById("installPwaBtn").addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.getElementById("installPwaBtn").style.display = "none";
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// --- Boot App ---
loadCalibrationPreset("south_half", true);
renderHawkeyeGraphics();
requestAnimationFrame(mainLoop);

// Auto-join Room if ?room=PK-XXXX is in URL!
const urlRoom = new URLSearchParams(window.location.search).get("room");
if (urlRoom) {
  document.getElementById("joinRoomInput").value = urlRoom;
  switchTab("tab-sync");
  joinCourtRoom(urlRoom);
} else {
  calibrateNtpClockOffset();
}
