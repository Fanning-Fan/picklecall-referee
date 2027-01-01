const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      ...CORS_HEADERS,
      "Cache-Control": "no-store"
    }
  });
}

const COURT = {
  WIDTH_M: 6.096,
  LENGTH_M: 13.4112,
  NET_Y_M: 6.7056,
  NVZ_OFFSET_M: 2.1336,
  SOUTH_NVZ_Y_M: 4.572,
  NORTH_NVZ_Y_M: 8.8392,
  CENTER_X_M: 3.048,
  LINE_WIDTH_M: 0.0508,
  BALL_RADIUS_M: 0.037,
  DEFAULT_CONTACT_RADIUS_M: 0.014
};

function normalCdf(z) {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

function adjudicateBounce(
  xM,
  yM,
  playMode = "rally",
  contactRadiusM = COURT.DEFAULT_CONTACT_RADIUS_M,
  uncertaintySigmaM = 0.015
) {
  const r = Math.max(0.005, Math.min(0.03, contactRadiusM));
  const sigma = Math.max(0.004, uncertaintySigmaM);
  const halfLine = COURT.LINE_WIDTH_M / 2;
  const checks = [];

  if (playMode === "rally" || playMode === "half_south" || playMode === "half_north") {
    checks.push({
      name: "West Sideline",
      rawCenterMarginM: xM,
      marginM: xM + r,
      lineBandM: COURT.LINE_WIDTH_M,
      violationType: "OUT",
      violationDetail: "WIDE LEFT"
    });
    checks.push({
      name: "East Sideline",
      rawCenterMarginM: COURT.WIDTH_M - xM,
      marginM: COURT.WIDTH_M - xM + r,
      lineBandM: COURT.LINE_WIDTH_M,
      violationType: "OUT",
      violationDetail: "WIDE RIGHT"
    });

    if (playMode !== "half_north") {
      checks.push({
        name: "South Baseline",
        rawCenterMarginM: yM,
        marginM: yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "OUT",
        violationDetail: "LONG (SOUTH)"
      });
    } else {
      checks.push({
        name: "Net Plane",
        rawCenterMarginM: yM - COURT.NET_Y_M,
        marginM: yM - COURT.NET_Y_M,
        lineBandM: 0,
        violationType: "OUT",
        violationDetail: "SHORT OF NET"
      });
    }

    if (playMode !== "half_south") {
      checks.push({
        name: "North Baseline",
        rawCenterMarginM: COURT.LENGTH_M - yM,
        marginM: COURT.LENGTH_M - yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "OUT",
        violationDetail: "LONG (NORTH)"
      });
    } else {
      checks.push({
        name: "Net Plane",
        rawCenterMarginM: COURT.NET_Y_M - yM,
        marginM: COURT.NET_Y_M - yM,
        lineBandM: 0,
        violationType: "OUT",
        violationDetail: "PAST NET"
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
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WIDE SIDELINE"
      });
      checks.push({
        name: "Centerline",
        rawCenterMarginM: COURT.CENTER_X_M + halfLine - xM,
        marginM: COURT.CENTER_X_M + halfLine - xM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WRONG SERVICE COURT"
      });
    } else {
      checks.push({
        name: "Centerline",
        rawCenterMarginM: xM - (COURT.CENTER_X_M - halfLine),
        marginM: xM - (COURT.CENTER_X_M - halfLine) + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WRONG SERVICE COURT"
      });
      checks.push({
        name: "East Sideline",
        rawCenterMarginM: COURT.WIDTH_M - xM,
        marginM: COURT.WIDTH_M - xM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "WIDE SIDELINE"
      });
    }

    if (intoNorth) {
      checks.push({
        name: "North Kitchen Line (NVZ)",
        rawCenterMarginM: yM - COURT.NORTH_NVZ_Y_M,
        marginM: yM - COURT.NORTH_NVZ_Y_M - r,
        lineBandM: 0,
        violationType: "FAULT",
        violationDetail: "KITCHEN LINE / SHORT"
      });
      checks.push({
        name: "North Baseline",
        rawCenterMarginM: COURT.LENGTH_M - yM,
        marginM: COURT.LENGTH_M - yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "LONG BASELINE"
      });
    } else {
      checks.push({
        name: "South Kitchen Line (NVZ)",
        rawCenterMarginM: COURT.SOUTH_NVZ_Y_M - yM,
        marginM: COURT.SOUTH_NVZ_Y_M - yM - r,
        lineBandM: 0,
        violationType: "FAULT",
        violationDetail: "KITCHEN LINE / SHORT"
      });
      checks.push({
        name: "South Baseline",
        rawCenterMarginM: yM,
        marginM: yM + r,
        lineBandM: COURT.LINE_WIDTH_M,
        violationType: "FAULT",
        violationDetail: "LONG BASELINE"
      });
    }
  }

  let critical = checks[0];
  for (const c of checks) {
    if (c.marginM < critical.marginM) critical = c;
  }

  const signedMarginMm = Math.round(critical.marginM * 1000 * 10) / 10;
  const centerToOuterEdgeMm = Math.round(critical.rawCenterMarginM * 1000 * 10) / 10;
  const uncertaintyMm = Math.round(sigma * 1000 * 10) / 10;
  const isInside = critical.marginM >= 0;
  const isLineClip = isInside && critical.lineBandM > 0 && critical.rawCenterMarginM - r <= critical.lineBandM;

  const zScore = Math.abs(critical.marginM) / sigma;
  const confidencePct = Math.min(99.9, Math.max(50.0, Math.round(normalCdf(zScore) * 1000) / 10));
  const needsReview = Math.abs(critical.marginM) < sigma * 0.9;
  const absCm = Math.max(0.1, Math.round(Math.abs(critical.marginM) * 100 * 10) / 10);
  const absMmRounded = Math.max(1, Math.round(Math.abs(signedMarginMm)));

  let verdict;
  let callLabel;
  let voiceAnnouncement;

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
    yM: Math.round(yM * 10000) / 10000
  };
}

function fuseDualCameraBounces(obsA, obsB) {
  const wA = 1 / Math.max(0.004, obsA.pixelUncertaintyM) ** 2;
  const wB = 1 / Math.max(0.004, obsB.pixelUncertaintyM) ** 2;

  if (obsA.cameraPose && obsB.cameraPose && obsA.cameraPose.z > 0.5 && obsB.cameraPose.z > 0.5) {
    const cA = obsA.cameraPose;
    const cB = obsB.cameraPose;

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

    const w0 = [cA.x - cB.x, cA.y - cB.y, cA.z - cB.z];
    const a = 1.0;
    const b = uA[0] * uB[0] + uA[1] * uB[1] + uA[2] * uB[2];
    const c = 1.0;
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
        fusionMethod: "3d-ray-triangulation"
      };
    }
  }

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
    fusionMethod: "inverse-variance-homography"
  };
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rnd = new Uint8Array(4);
  crypto.getRandomValues(rnd);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += chars[rnd[i] % chars.length];
  }
  return `PK-${suffix}`;
}

function normalizeCode(raw) {
  const clean = String(raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!clean) return "";
  if (clean.startsWith("PK-")) return clean;
  if (clean.length === 4) return `PK-${clean}`;
  return clean.slice(0, 12);
}

async function getRoom(env, roomCode) {
  return await env.ROOMS_KV.get(`room/${roomCode}`, "json");
}

async function putRoom(env, roomCode, room) {
  await env.ROOMS_KV.put(`room/${roomCode}`, JSON.stringify(room), { expirationTtl: 86400 });
}

async function handleSession(req, env) {
  const serverRecvTs = Date.now();
  const url = new URL(req.url);

  if (req.method === "GET") {
    const roomCode = normalizeCode(url.searchParams.get("code") || "");
    if (!roomCode) {
      return jsonResponse({ ok: true, status: "ready", serverRecvTs, serverSendTs: Date.now() });
    }
    const room = await getRoom(env, roomCode);
    if (!room) {
      return jsonResponse(
        { error: `Court room ${roomCode} not found.`, serverRecvTs, serverSendTs: Date.now() },
        404
      );
    }
    const cutoff = Date.now() - 45_000;
    const activeDevices = {};
    for (const [id, dev] of Object.entries(room.devices || {})) {
      if (dev.lastSeenMs >= cutoff) activeDevices[id] = dev;
    }
    return jsonResponse({
      ok: true,
      room: { ...room, devices: activeDevices },
      serverRecvTs,
      serverSendTs: Date.now()
    });
  }

  if (req.method === "POST") {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const action = String(body.action || "");
    if (action === "ping") {
      return jsonResponse({
        ok: true,
        clientSendTs: body.clientSendTs ?? null,
        serverRecvTs,
        serverSendTs: Date.now()
      });
    }

    if (action === "create") {
      let roomCode = normalizeCode(String(body.preferredCode || "")) || generateRoomCode();
      const existing = await getRoom(env, roomCode);
      if (existing && !body.preferredCode) {
        roomCode = generateRoomCode();
      }
      const now = Date.now();
      const initialRoom = {
        roomCode,
        createdAtMs: now,
        updatedAtMs: now,
        playMode: body.playMode || "rally",
        contactRadiusMm: Number(body.contactRadiusMm) || 14,
        score: { serverScore: 0, receiverScore: 0, serverNumber: 2 },
        devices: {},
        calls: [],
        pendingObservations: []
      };

      if (body.deviceId) {
        initialRoom.devices[String(body.deviceId)] = {
          deviceId: String(body.deviceId),
          role: body.role || "cam-a",
          label: String(body.label || "Camera A (Primary)"),
          calibrated: Boolean(body.calibrated),
          fps: Number(body.fps) || 60,
          cameraPose: body.cameraPose,
          lastSeenMs: now
        };
      }

      await putRoom(env, roomCode, initialRoom);
      return jsonResponse({ ok: true, room: initialRoom, serverRecvTs, serverSendTs: Date.now() });
    }

    const roomCode = normalizeCode(String(body.roomCode || ""));
    if (!roomCode) return jsonResponse({ error: "Missing roomCode" }, 400);

    const room = await getRoom(env, roomCode);
    if (!room) return jsonResponse({ error: `Room ${roomCode} does not exist.` }, 404);

    const now = Date.now();

    if (action === "join" || action === "heartbeat") {
      const deviceId = String(body.deviceId || "");
      if (!deviceId) return jsonResponse({ error: "Missing deviceId" }, 400);

      for (const [id, dev] of Object.entries(room.devices)) {
        if (now - dev.lastSeenMs > 60_000 && id !== deviceId) {
          delete room.devices[id];
        }
      }

      room.devices[deviceId] = {
        deviceId,
        role: body.role || room.devices[deviceId]?.role || "cam-a",
        label: String(body.label || room.devices[deviceId]?.label || "Court Device"),
        calibrated:
          typeof body.calibrated === "boolean"
            ? body.calibrated
            : Boolean(room.devices[deviceId]?.calibrated),
        fps: Number(body.fps) || room.devices[deviceId]?.fps || 60,
        cameraPose: body.cameraPose || room.devices[deviceId]?.cameraPose,
        lastSeenMs: now
      };
      room.updatedAtMs = now;
      await putRoom(env, roomCode, room);

      return jsonResponse({ ok: true, room, serverRecvTs, serverSendTs: Date.now() });
    }

    if (action === "update_settings") {
      if (body.playMode) room.playMode = body.playMode;
      if (body.contactRadiusMm) {
        room.contactRadiusMm = Math.max(6, Math.min(28, Number(body.contactRadiusMm)));
      }
      if (body.score && typeof body.score === "object") {
        room.score = {
          serverScore: Number(body.score.serverScore) || 0,
          receiverScore: Number(body.score.receiverScore) || 0,
          serverNumber: body.score.serverNumber === 1 ? 1 : 2
        };
      }
      if (body.clearCalls) {
        room.calls = [];
        room.pendingObservations = [];
      }
      if (body.overruleCallId && body.overruledTo) {
        const target = room.calls.find((c) => c.callId === body.overruleCallId);
        if (target) target.overruledTo = body.overruledTo;
      }
      room.updatedAtMs = now;
      await putRoom(env, roomCode, room);

      return jsonResponse({ ok: true, room, serverRecvTs, serverSendTs: Date.now() });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  }

  return jsonResponse({ error: "Method not allowed" }, 405);
}

async function handleTelemetry(req, env) {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return jsonResponse({ error: "Invalid JSON payload" }, 400);

  const groundX = Number(body.groundX);
  const groundY = Number(body.groundY);
  if (!Number.isFinite(groundX) || !Number.isFinite(groundY)) {
    return jsonResponse({ error: "groundX and groundY (meters) are required." }, 400);
  }

  const pixelUncertaintyM = Math.max(0.004, Math.min(0.15, Number(body.pixelUncertaintyM) || 0.016));
  const syncTimestampMs = Number(body.syncTimestampMs) || Date.now();
  const deviceId = String(body.deviceId || "local-cam");
  const role = String(body.role || "cam-a");
  const cameraPose = body.cameraPose;
  const ballSpeedKmh = Number.isFinite(Number(body.ballSpeedKmh))
    ? Math.round(Number(body.ballSpeedKmh) * 10) / 10
    : undefined;
  const replayThumb =
    typeof body.replayThumb === "string" && body.replayThumb.length < 180_000 ? body.replayThumb : undefined;

  const rawRoomCode = normalizeCode(String(body.roomCode || ""));

  if (!rawRoomCode) {
    const playMode = body.playMode || "rally";
    const contactRadiusM = (Number(body.contactRadiusMm) || 14) / 1000;
    const adj = adjudicateBounce(groundX, groundY, playMode, contactRadiusM, pixelUncertaintyM);
    const standaloneCall = {
      callId: `call-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
      timestampMs: syncTimestampMs,
      sourceMode: "SINGLE-CAM",
      camerasUsed: [role],
      playMode,
      ...adj,
      ballSpeedKmh,
      replayThumb
    };
    return jsonResponse({ ok: true, call: standaloneCall, stereoFused: false });
  }

  const room = await getRoom(env, rawRoomCode);
  if (!room) return jsonResponse({ error: `Room ${rawRoomCode} not found` }, 404);

  const playMode = body.playMode || room.playMode || "rally";
  const contactRadiusM = (room.contactRadiusMm || 14) / 1000;

  room.pendingObservations = (room.pendingObservations || []).filter(
    (p) => Math.abs(syncTimestampMs - p.syncTimestampMs) < 4000
  );

  let bestMatchIdx = -1;
  let bestDt = Infinity;
  for (let i = 0; i < room.pendingObservations.length; i++) {
    const cand = room.pendingObservations[i];
    if (cand.deviceId === deviceId) continue;
    const dt = Math.abs(cand.syncTimestampMs - syncTimestampMs);
    if (dt <= 160 && dt < bestDt) {
      bestDt = dt;
      bestMatchIdx = i;
    }
  }

  if (bestMatchIdx >= 0) {
    const sibling = room.pendingObservations[bestMatchIdx];
    room.pendingObservations.splice(bestMatchIdx, 1);

    const fusion = fuseDualCameraBounces(sibling, {
      deviceId,
      role,
      syncTimestampMs,
      groundX,
      groundY,
      pixelUncertaintyM,
      cameraPose
    });

    let upgradedCall;
    if (fusion.isMidAirVolley) {
      upgradedCall = {
        callId: sibling.callId,
        timestampMs: Math.round((sibling.syncTimestampMs + syncTimestampMs) / 2),
        sourceMode: "DUAL-CAM STEREO 3D",
        camerasUsed: [sibling.role, role],
        playMode,
        verdict: "VOLLEY_IGNORED",
        callLabel: `MID-AIR VOLLEY (${Math.round(fusion.estimatedBallHeightM * 100)}cm HIGH)`,
        voiceAnnouncement: "",
        nearestLine: "Mid-Air (No Bounce)",
        signedMarginMm: 0,
        centerToOuterEdgeMm: 0,
        isLineClip: false,
        confidencePct: 98.5,
        needsReview: false,
        uncertaintyMm: Math.round(fusion.fusedUncertaintyM * 1000 * 10) / 10,
        xM: Math.round(fusion.xM * 10000) / 10000,
        yM: Math.round(fusion.yM * 10000) / 10000,
        estimatedBallHeightM: fusion.estimatedBallHeightM,
        rayDiscrepancyM: fusion.rayDiscrepancyM,
        ballSpeedKmh: ballSpeedKmh || sibling.ballSpeedKmh,
        replayThumb: replayThumb || sibling.replayThumb
      };
    } else {
      const adj = adjudicateBounce(fusion.xM, fusion.yM, playMode, contactRadiusM, fusion.fusedUncertaintyM);
      upgradedCall = {
        callId: sibling.callId,
        timestampMs: Math.round((sibling.syncTimestampMs + syncTimestampMs) / 2),
        sourceMode: "DUAL-CAM STEREO 3D",
        camerasUsed: [sibling.role, role],
        playMode,
        ...adj,
        estimatedBallHeightM: fusion.estimatedBallHeightM,
        rayDiscrepancyM: fusion.rayDiscrepancyM,
        ballSpeedKmh: ballSpeedKmh || sibling.ballSpeedKmh,
        replayThumb: replayThumb || sibling.replayThumb
      };
    }

    const existingIdx = room.calls.findIndex((c) => c.callId === sibling.callId);
    if (existingIdx >= 0) room.calls[existingIdx] = upgradedCall;
    else room.calls.unshift(upgradedCall);

    room.calls = room.calls.slice(0, 35);
    room.updatedAtMs = Date.now();
    await putRoom(env, rawRoomCode, room);

    return jsonResponse({
      ok: true,
      stereoFused: true,
      fusionMethod: fusion.fusionMethod,
      call: upgradedCall
    });
  }

  const callId = `call-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
  const adj = adjudicateBounce(groundX, groundY, playMode, contactRadiusM, pixelUncertaintyM);
  const newCall = {
    callId,
    timestampMs: syncTimestampMs,
    sourceMode: "SINGLE-CAM",
    camerasUsed: [role],
    playMode,
    ...adj,
    ballSpeedKmh,
    replayThumb
  };

  room.pendingObservations.push({
    obsId: `obs-${Date.now()}-${crypto.randomUUID().slice(0, 5)}`,
    callId,
    deviceId,
    role,
    syncTimestampMs,
    groundX,
    groundY,
    pixelUncertaintyM,
    cameraPose,
    ballSpeedKmh,
    replayThumb
  });
  room.calls.unshift(newCall);
  room.calls = room.calls.slice(0, 35);
  room.updatedAtMs = Date.now();

  await putRoom(env, rawRoomCode, room);
  return jsonResponse({ ok: true, stereoFused: false, call: newCall });
}

async function handleAiReview(req, env) {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return jsonResponse({ error: "Invalid JSON body" }, 400);

  const call = body.call || {};
  const replayThumb = typeof body.replayThumb === "string" ? body.replayThumb : "";

  const geometricSummary = [
    `Verdict: ${call.verdict} (${call.callLabel})`,
    `Mode: ${call.sourceMode || "SINGLE-CAM"} | Play Rule: ${call.playMode || "rally"}`,
    `Court Coordinates: X=${call.xM}m, Y=${call.yM}m`,
    `Nearest Line: ${call.nearestLine} | Signed Margin (incl. 14mm contact patch): ${call.signedMarginMm} mm`,
    `Calibration Uncertainty (1-sigma): +- ${call.uncertaintyMm} mm | Statistical Confidence: ${call.confidencePct}%`,
    call.estimatedBallHeightM !== undefined
      ? `Stereo 3D Triangulated Contact Height: ${(call.estimatedBallHeightM * 100).toFixed(1)} cm`
      : "Single-camera planar homography + parabolic sub-frame velocity-reversal vertex."
  ].join("\n");

  const prompt = `You are an official USA Pickleball Video Challenge Referee reviewing a close line call.
Analyze the impact snapshot together with the sensor telemetry below:

${geometricSummary}

Give a concise 2-3 sentence official referee ruling explaining:
1. Whether the ball's 14mm compression contact patch clipped the line or landed clear out/in (USA Pickleball rules: outer lines are IN on touch, EXCEPT the Kitchen/NVZ line on a serve which is a FAULT on touch).
2. Whether the call stands or is too close to overturn (+/- uncertainty margin).`;

  if (env.AI) {
    try {
      let aiRes;
      if (replayThumb.startsWith("data:image/")) {
        aiRes = await env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", {
          messages: [{ role: "user", content: prompt }],
          image: replayThumb,
          max_tokens: 260,
          temperature: 0.2
        });
      } else {
        aiRes = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
          messages: [{ role: "user", content: prompt }],
          max_tokens: 260,
          temperature: 0.2
        });
      }
      const reviewText = String(aiRes?.response ?? "").trim();
      if (reviewText) {
        return jsonResponse({
          ok: true,
          provider: "Cloudflare Workers AI (Llama 3.2 Vision Referee)",
          ruling: reviewText
        });
      }
    } catch (aiErr) {
      console.warn(JSON.stringify({ level: "warn", service: "pickle-hawkeye-api", aiFallback: String(aiErr) }));
    }
  }

  const margin = Number(call.signedMarginMm) || 0;
  const sigma = Number(call.uncertaintyMm) || 15;
  const absM = Math.abs(margin);
  const stands = absM >= sigma * 0.85;

  const fallbackRuling = stands
    ? `CALL STANDS (${call.verdict}): Sub-frame parabolic impact vertex placed the ball's 14 mm compression patch ${absM.toFixed(1)} mm ${margin >= 0 ? "inside/touching" : "beyond"} the ${call.nearestLine} outer edge, exceeding the ±${sigma.toFixed(1)} mm homography uncertainty (${call.confidencePct}% confidence).`
    : `CALL TOO CLOSE — REPLAY / RE-PLAY LET RECOMMENDED: Measured margin at ${call.nearestLine} is ${margin >= 0 ? "+" : ""}${margin.toFixed(1)} mm, which falls inside the ±${sigma.toFixed(1)} mm camera pixel uncertainty band (${call.confidencePct}% confidence). Under open-play sportsmanship rules (USA Pickleball Rule 6.D.3), benefit of the doubt goes to "IN" unless clearly seen out.`;

  return jsonResponse({
    ok: true,
    provider: "Geometric Hawkeye Physics Adjudicator",
    ruling: fallbackRuling
  });
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(req.url);
    if (url.pathname === "/" || url.pathname === "/api/health") {
      return jsonResponse({ ok: true, service: "pickle-hawkeye-api", runtime: "cloudflare-workers" });
    }
    try {
      if (url.pathname === "/api/session") return await handleSession(req, env);
      if (url.pathname === "/api/telemetry") return await handleTelemetry(req, env);
      if (url.pathname === "/api/ai-review") return await handleAiReview(req, env);
      return jsonResponse({ error: "Not found" }, 404);
    } catch (err) {
      console.error(JSON.stringify({ level: "error", service: "pickle-hawkeye-api", message: String(err) }));
      return jsonResponse({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }
};
