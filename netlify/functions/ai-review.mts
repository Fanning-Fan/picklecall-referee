import { GoogleGenAI } from "@google/genai";
import type { Config, Context } from "@netlify/functions";

async function pickLiveGeminiVisionModel(): Promise<string> {
  try {
    const res = await fetch("https://api.netlify.com/api/v1/ai-gateway/providers/detailed");
    if (res.ok) {
      const data = await res.json();
      const text = JSON.stringify(data);
      const matches = text.match(/gemini-[a-z0-9.-]*flash[a-z0-9.-]*/gi);
      if (matches && matches.length > 0) {
        return matches[0];
      }
    }
  } catch {
    // Ignore catalog lookup error and try standard model alias
  }
  return "gemini-2.5-flash";
}

export default async (req: Request, _context: Context) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }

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
        : "Single-camera planar homography + parabolic sub-frame velocity-reversal vertex.",
    ].join("\n");

    const hasGatewayEnv = Boolean(
      Netlify.env.get("GEMINI_API_KEY") || Netlify.env.get("GOOGLE_GEMINI_BASE_URL")
    );

    if (hasGatewayEnv) {
      try {
        const genAI = new GoogleGenAI({});
        const model = await pickLiveGeminiVisionModel();

        const contents: Array<Record<string, unknown> | string> = [];
        if (replayThumb.startsWith("data:image/")) {
          const commaIdx = replayThumb.indexOf(",");
          const header = replayThumb.slice(5, commaIdx);
          const mimeType = header.split(";")[0] || "image/jpeg";
          const base64Data = replayThumb.slice(commaIdx + 1);
          contents.push({
            inlineData: {
              mimeType,
              data: base64Data,
            },
          });
        }

        contents.push(
          `You are an official USA Pickleball Video Challenge Referee reviewing a close line call.
Analyze the impact snapshot (the yellow crosshair marks the sub-frame parabolic bounce vertex; the green/cyan overlay marks the calibrated 2-inch court line) together with the sensor telemetry below:

${geometricSummary}

Give a concise 2-3 sentence official referee ruling explaining:
1. Whether the ball's 14mm compression contact patch clipped the line or landed clear out/in (remembering USA Pickleball rules: all outer lines are IN on touch, EXCEPT the Kitchen/NVZ line on a serve which is a FAULT on touch).
2. Whether the call stands or is too close to overturn (+/- uncertainty margin).`
        );

        const result = await genAI.models.generateContent({
          model,
          contents,
        });

        const reviewText = result.text?.trim();
        if (reviewText) {
          return Response.json({
            ok: true,
            provider: `Netlify AI Gateway (${model})`,
            ruling: reviewText,
          });
        }
      } catch (aiErr) {
        // Fall through to deterministic biomechanical/geometric referee analysis
        console.warn("AI Gateway fallback:", aiErr);
      }
    }

    // Deterministic Physics & USA Pickleball Rulebook Challenge Analysis Fallback
    const margin = Number(call.signedMarginMm) || 0;
    const sigma = Number(call.uncertaintyMm) || 15;
    const absM = Math.abs(margin);
    const stands = absM >= sigma * 0.85;

    const fallbackRuling = stands
      ? `CALL STANDS (${call.verdict}): Sub-frame parabolic impact vertex placed the ball's 14 mm compression patch ${absM.toFixed(1)} mm ${margin >= 0 ? "inside/touching" : "beyond"} the ${call.nearestLine} outer edge, exceeding the ±${sigma.toFixed(1)} mm homography uncertainty (${call.confidencePct}% confidence).`
      : `CALL TOO CLOSE — REPLAY / RE-PLAY LET RECOMMENDED: Measured margin at ${call.nearestLine} is ${margin >= 0 ? "+" : ""}${margin.toFixed(1)} mm, which falls inside the ±${sigma.toFixed(1)} mm camera pixel uncertainty band (${call.confidencePct}% confidence). Under open-play sportsmanship rules (USA Pickleball Rule 6.D.3), benefit of the doubt goes to "IN" unless clearly seen out.`;

    return Response.json({
      ok: true,
      provider: "Geometric Hawkeye Physics Adjudicator",
      ruling: fallbackRuling,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
};

export const config: Config = {
  path: "/api/ai-review",
};
