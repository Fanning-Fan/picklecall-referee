import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";
import {
  adjudicateBounce,
  fuseDualCameraBounces,
  type CameraPose3D,
  type PlayMode,
} from "./_shared/court-physics.mts";
import type { OfficialCallRecord, PendingCamObservation, RoomState } from "./session.mts";

const STEREO_SYNC_WINDOW_MS = 160;

export default async (req: Request, _context: Context) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const groundX = Number(body.groundX);
    const groundY = Number(body.groundY);
    if (!Number.isFinite(groundX) || !Number.isFinite(groundY)) {
      return Response.json({ error: "groundX and groundY (meters) are required." }, { status: 400 });
    }

    const pixelUncertaintyM = Math.max(0.004, Math.min(0.15, Number(body.pixelUncertaintyM) || 0.016));
    const syncTimestampMs = Number(body.syncTimestampMs) || Date.now();
    const deviceId = String(body.deviceId || "local-cam");
    const role = String(body.role || "cam-a");
    const cameraPose = body.cameraPose as CameraPose3D | undefined;
    const ballSpeedKmh = Number.isFinite(Number(body.ballSpeedKmh))
      ? Math.round(Number(body.ballSpeedKmh) * 10) / 10
      : undefined;
    const replayThumb =
      typeof body.replayThumb === "string" && body.replayThumb.length < 180_000
        ? body.replayThumb
        : undefined;

    const rawRoomCode = String(body.roomCode || "").trim().toUpperCase();

    // Standalone stateless adjudication if not attached to a multi-device room
    if (!rawRoomCode) {
      const playMode = (body.playMode as PlayMode) || "rally";
      const contactRadiusM = (Number(body.contactRadiusMm) || 14) / 1000;
      const adj = adjudicateBounce(groundX, groundY, playMode, contactRadiusM, pixelUncertaintyM);

      const standaloneCall: OfficialCallRecord = {
        callId: `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampMs: syncTimestampMs,
        sourceMode: "SINGLE-CAM",
        camerasUsed: [role],
        playMode,
        ...adj,
        ballSpeedKmh,
        replayThumb,
      };
      return Response.json({ ok: true, call: standaloneCall, stereoFused: false });
    }

    const store = getStore({ name: "picklecall-rooms", consistency: "strong" });
    const room = (await store.get(`room/${rawRoomCode}`, { type: "json" })) as RoomState | null;
    if (!room) {
      return Response.json({ error: `Room ${rawRoomCode} not found` }, { status: 404 });
    }

    const playMode = (body.playMode as PlayMode) || room.playMode || "rally";
    const contactRadiusM = (room.contactRadiusMm || 14) / 1000;

    // Prune pending observations older than 4 seconds
    room.pendingObservations = (room.pendingObservations || []).filter(
      (p) => Math.abs(syncTimestampMs - p.syncTimestampMs) < 4000
    );

    // Check if another camera (different deviceId) reported the same bounce within +-160ms!
    let bestMatchIdx = -1;
    let bestDt = Infinity;
    for (let i = 0; i < room.pendingObservations.length; i++) {
      const cand = room.pendingObservations[i];
      if (cand.deviceId === deviceId) continue;
      const dt = Math.abs(cand.syncTimestampMs - syncTimestampMs);
      if (dt <= STEREO_SYNC_WINDOW_MS && dt < bestDt) {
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
        cameraPose,
      });

      let upgradedCall: OfficialCallRecord;

      if (fusion.isMidAirVolley) {
        upgradedCall = {
          callId: sibling.callId,
          timestampMs: Math.round((sibling.syncTimestampMs + syncTimestampMs) / 2),
          sourceMode: "DUAL-CAM STEREO 3D",
          camerasUsed: [sibling.role, role],
          playMode,
          verdict: "VOLLEY_IGNORED",
          callLabel: `MID-AIR VOLLEY (${Math.round(fusion.estimatedBallHeightM * 100)}cm HIGH)`,
          voiceAnnouncement: "", // Silence false bounce call when stereo proves Z > 22cm!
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
          replayThumb: replayThumb || sibling.replayThumb,
        };
      } else {
        const adj = adjudicateBounce(
          fusion.xM,
          fusion.yM,
          playMode,
          contactRadiusM,
          fusion.fusedUncertaintyM
        );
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
          replayThumb: replayThumb || sibling.replayThumb,
        };
      }

      // Replace the initial single-cam call entry with the stereo-upgraded official call
      const existingIdx = room.calls.findIndex((c) => c.callId === sibling.callId);
      if (existingIdx >= 0) {
        room.calls[existingIdx] = upgradedCall;
      } else {
        room.calls.unshift(upgradedCall);
      }
      room.calls = room.calls.slice(0, 35);
      room.updatedAtMs = Date.now();
      await store.setJSON(`room/${rawRoomCode}`, room);

      return Response.json({
        ok: true,
        stereoFused: true,
        fusionMethod: fusion.fusionMethod,
        call: upgradedCall,
      });
    }

    // First or single camera detection: adjudicate immediately and queue for potential Cam-B stereo pair
    const callId = `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const adj = adjudicateBounce(groundX, groundY, playMode, contactRadiusM, pixelUncertaintyM);

    const newCall: OfficialCallRecord = {
      callId,
      timestampMs: syncTimestampMs,
      sourceMode: "SINGLE-CAM",
      camerasUsed: [role],
      playMode,
      ...adj,
      ballSpeedKmh,
      replayThumb,
    };

    const obs: PendingCamObservation = {
      obsId: `obs-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      callId,
      deviceId,
      role,
      syncTimestampMs,
      groundX,
      groundY,
      pixelUncertaintyM,
      cameraPose,
      ballSpeedKmh,
      replayThumb,
    };

    room.pendingObservations.push(obs);
    room.calls.unshift(newCall);
    room.calls = room.calls.slice(0, 35);
    room.updatedAtMs = Date.now();

    await store.setJSON(`room/${rawRoomCode}`, room);

    return Response.json({
      ok: true,
      stereoFused: false,
      call: newCall,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
};

export const config: Config = {
  path: "/api/telemetry",
};
