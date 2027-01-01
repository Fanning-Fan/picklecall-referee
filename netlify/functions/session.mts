import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";
import type { CameraPose3D, PlayMode } from "./_shared/court-physics.mts";

export interface ConnectedDevice {
  deviceId: string;
  role: "cam-a" | "cam-b" | "umpire-display";
  label: string;
  calibrated: boolean;
  fps: number;
  cameraPose?: CameraPose3D;
  lastSeenMs: number;
}

export interface RoomState {
  roomCode: string;
  createdAtMs: number;
  updatedAtMs: number;
  playMode: PlayMode;
  contactRadiusMm: number;
  score: {
    serverScore: number;
    receiverScore: number;
    serverNumber: 1 | 2;
  };
  devices: Record<string, ConnectedDevice>;
  calls: OfficialCallRecord[];
  pendingObservations: PendingCamObservation[];
}

export interface PendingCamObservation {
  obsId: string;
  callId: string;
  deviceId: string;
  role: string;
  syncTimestampMs: number;
  groundX: number;
  groundY: number;
  pixelUncertaintyM: number;
  cameraPose?: CameraPose3D;
  ballSpeedKmh?: number;
  replayThumb?: string;
}

export interface OfficialCallRecord {
  callId: string;
  timestampMs: number;
  sourceMode: "SINGLE-CAM" | "DUAL-CAM STEREO 3D";
  camerasUsed: string[];
  playMode: PlayMode;
  verdict: "IN" | "OUT" | "FAULT" | "VOLLEY_IGNORED";
  callLabel: string;
  voiceAnnouncement: string;
  nearestLine: string;
  signedMarginMm: number;
  centerToOuterEdgeMm: number;
  isLineClip: boolean;
  confidencePct: number;
  needsReview: boolean;
  uncertaintyMm: number;
  xM: number;
  yM: number;
  estimatedBallHeightM?: number;
  rayDiscrepancyM?: number;
  ballSpeedKmh?: number;
  replayThumb?: string;
  overruledTo?: "IN" | "OUT" | "FAULT";
}

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `PK-${suffix}`;
}

function normalizeCode(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!clean) return "";
  if (clean.startsWith("PK-")) return clean;
  if (clean.length === 4) return `PK-${clean}`;
  return clean.slice(0, 12);
}

export default async (req: Request, _context: Context) => {
  const serverRecvTs = Date.now();
  const store = getStore({ name: "picklecall-rooms", consistency: "strong" });

  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const rawCode = url.searchParams.get("code") || "";
      const roomCode = normalizeCode(rawCode);

      if (!roomCode) {
        return Response.json(
          {
            ok: true,
            status: "ready",
            serverRecvTs,
            serverSendTs: Date.now(),
          },
          { status: 200 }
        );
      }

      const room = (await store.get(`room/${roomCode}`, { type: "json" })) as RoomState | null;
      if (!room) {
        return Response.json(
          { error: `Court room ${roomCode} not found.`, serverRecvTs, serverSendTs: Date.now() },
          { status: 404 }
        );
      }

      // Prune stale devices (> 45s inactive) on read view
      const cutoff = Date.now() - 45_000;
      const activeDevices: Record<string, ConnectedDevice> = {};
      for (const [id, dev] of Object.entries(room.devices || {})) {
        if (dev.lastSeenMs >= cutoff) activeDevices[id] = dev;
      }

      return Response.json({
        ok: true,
        room: { ...room, devices: activeDevices },
        serverRecvTs,
        serverSendTs: Date.now(),
      });
    }

    if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object") {
        return Response.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      const action = String(body.action || "");

      if (action === "ping") {
        return Response.json({
          ok: true,
          clientSendTs: body.clientSendTs ?? null,
          serverRecvTs,
          serverSendTs: Date.now(),
        });
      }

      if (action === "create") {
        let roomCode = normalizeCode(String(body.preferredCode || "")) || generateRoomCode();
        const existing = await store.get(`room/${roomCode}`, { type: "json" });
        if (existing && !body.preferredCode) {
          roomCode = generateRoomCode();
        }

        const now = Date.now();
        const initialRoom: RoomState = {
          roomCode,
          createdAtMs: now,
          updatedAtMs: now,
          playMode: (body.playMode as PlayMode) || "rally",
          contactRadiusMm: Number(body.contactRadiusMm) || 14,
          score: { serverScore: 0, receiverScore: 0, serverNumber: 2 },
          devices: {},
          calls: [],
          pendingObservations: [],
        };

        if (body.deviceId) {
          initialRoom.devices[String(body.deviceId)] = {
            deviceId: String(body.deviceId),
            role: body.role || "cam-a",
            label: String(body.label || "Camera A (Primary)"),
            calibrated: Boolean(body.calibrated),
            fps: Number(body.fps) || 60,
            cameraPose: body.cameraPose,
            lastSeenMs: now,
          };
        }

        await store.setJSON(`room/${roomCode}`, initialRoom);
        return Response.json({
          ok: true,
          room: initialRoom,
          serverRecvTs,
          serverSendTs: Date.now(),
        });
      }

      const roomCode = normalizeCode(String(body.roomCode || ""));
      if (!roomCode) {
        return Response.json({ error: "Missing roomCode" }, { status: 400 });
      }

      const room = (await store.get(`room/${roomCode}`, { type: "json" })) as RoomState | null;
      if (!room) {
        return Response.json({ error: `Room ${roomCode} does not exist.` }, { status: 404 });
      }

      const now = Date.now();

      if (action === "join" || action === "heartbeat") {
        const deviceId = String(body.deviceId || "");
        if (!deviceId) {
          return Response.json({ error: "Missing deviceId" }, { status: 400 });
        }

        // Clean devices inactive > 60s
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
          lastSeenMs: now,
        };
        room.updatedAtMs = now;
        await store.setJSON(`room/${roomCode}`, room);

        return Response.json({
          ok: true,
          room,
          serverRecvTs,
          serverSendTs: Date.now(),
        });
      }

      if (action === "update_settings") {
        if (body.playMode) room.playMode = body.playMode as PlayMode;
        if (body.contactRadiusMm) {
          room.contactRadiusMm = Math.max(6, Math.min(28, Number(body.contactRadiusMm)));
        }
        if (body.score && typeof body.score === "object") {
          room.score = {
            serverScore: Number(body.score.serverScore) || 0,
            receiverScore: Number(body.score.receiverScore) || 0,
            serverNumber: body.score.serverNumber === 1 ? 1 : 2,
          };
        }
        if (body.clearCalls) {
          room.calls = [];
          room.pendingObservations = [];
        }
        if (body.overruleCallId && body.overruledTo) {
          const target = room.calls.find((c) => c.callId === body.overruleCallId);
          if (target) {
            target.overruledTo = body.overruledTo;
          }
        }
        room.updatedAtMs = now;
        await store.setJSON(`room/${roomCode}`, room);

        return Response.json({
          ok: true,
          room,
          serverRecvTs,
          serverSendTs: Date.now(),
        });
      }

      return Response.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }

    return Response.json({ error: "Method not allowed" }, { status: 405 });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
};

export const config: Config = {
  path: "/api/session",
};
