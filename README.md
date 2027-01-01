# 🏓 PickleCall — Hawkeye IN/OUT Referee PWA

**Live App:** [https://fanning-fan.github.io/picklecall-referee/](https://fanning-fan.github.io/picklecall-referee/)

PickleCall is an installable 60fps computer-vision line-calling referee, Hawk-Eye replay viewer, and open-play voice umpire built specifically for pickleball. It supports **1-camera half-court monitoring**, **2-camera 3D stereo full-court refereeing** (with automatic mid-air volley rejection), and a **3rd court-side speaker/display device**.

---

## 📋 Table of Contents
1. [Install as a Mobile/Tablet App (PWA)](#1-install-as-a-mobiletablet-app-pwa)
2. [Everything You Can Do in PickleCall](#2-everything-you-can-do-in-picklecall)
3. [Mode A: Test It Right Now at Home (No Court Needed)](#3-mode-a-test-it-right-now-at-home-no-court-needed)
4. [Mode B: 1-Camera Court Setup (Single End / Drills)](#4-mode-b-1-camera-court-setup-single-end--drills)
5. [Mode C: 2-Camera Synced Stereo Setup (Full-Court Open Play)](#5-mode-c-2-camera-synced-stereo-setup-full-court-open-play)
6. [Using Serve Referee Mode & Open-Play Score Dictation](#6-using-serve-referee-mode--open-play-score-dictation)
7. [Handling Close Calls: Hawk-Eye Macro, Slow-Mo & AI Challenge](#7-handling-close-calls-hawk-eye-macro-slow-mo--ai-challenge)
8. [Pro Tips for Maximum IN/OUT Accuracy](#8-pro-tips-for-maximum-inout-accuracy)
9. [Project Structure & Local Commands](#9-project-structure--local-commands)

---

## 1. Install as a Mobile/Tablet App (PWA)
- **Android (Chrome on Galaxy S26 Ultra / Tab S9 FE):**
  1. Open `https://fanning-fan.github.io/picklecall-referee/`.
  2. Tap the green **⬇ Install PWA** button in the top bar (or Chrome menu `⋮` → **Add to Home screen / Install app**).
- **iPhone / iPad (Safari):**
  1. Open the link in Safari → tap **Share** → **Add to Home Screen**.
- **Windows / Laptop (Chrome / Edge):**
  1. Click the **Install** icon in the address bar or **⬇ Install PWA**.

---

## 2. Everything You Can Do in PickleCall

| Feature | Where to Find It | What It Does |
| :--- | :--- | :--- |
| **Live 60fps Ball Tracking & Line Calling** | `🎥 Live Referee` → **📷 Start 60fps Camera** | Tracks moving pickleballs via temporal motion + HSV color filtering, fits sub-frame bounce parabolas, and calls **IN / OUT / FAULT** out loud. |
| **4-Pin Court Calibration with 4× Zoom Loupe** | `🎥 Live Referee` → **4-Pin Zone** dropdown | Maps camera pixels to exact USA Pickleball court meters (`20×44 ft`) using 8-DOF planar homography + `Z = 37 mm` ball-radius height parallax correction. |
| **Tap-to-Sample Ball Color** | `🎥 Live Referee` → **🎯 Tap-to-Sample Ball** | Adapts ball detection to harsh outdoor glare, colored courts, or warm night LEDs by sampling the actual ball in your video feed. |
| **Test Video Clip Analyzer** | `🎥 Live Referee` → **🎞️ Test Video Clip** | Upload any recorded rally video from your gallery to calibrate the lines and test automatic bounce detection offline. |
| **3D Physics Shot Simulator** | `🎥 Live Referee` → **⚡ Sim Shot** | Simulates 6 mm outer baseline clips, 4.5 cm long outs, kitchen-line serve faults, razor-close `±4 mm` calls, and continuous rallies. |
| **USA Pickleball Rule Modes (Rally vs. Serve)** | `🎥 Live Referee` → **Active Line-Calling Rule** | Switches between Full-Court Rally (outer line touch = **IN**), Half-Court Monitor, and Diagonal Serve Rules (**Kitchen/NVZ line touch = FAULT**). |
| **Open-Play Score Dictator** | `🎥 Live Referee` → **Open Play Score** box | Tracks `Server - Receiver - Server#` (`0 - 0 - 2`), handles 2nd server & side-out score flips, and announces the score aloud via **📢 Call**. |
| **10× Hawk-Eye Contact Patch Macro** | `📐 Hawk-Eye & Replay` | Renders a millimeter-scale cross-section of the **2-inch (`50.8 mm`) line**, the ball's **14 mm compression footprint**, and the **±1σ uncertainty halo**. |
| **Sub-Frame Impact Slow-Mo Strip** | `📐 Hawk-Eye & Replay` | Captures zoomed rolling camera crops around every bounce (`-2f`, `-1f`, `⚡ IMPACT t*`, `+1f`) for frame-by-frame inspection. |
| **AI Video Challenge Referee** | Top Banner **🤖 AI Challenge Review** | Sends the impact crop + homography telemetry to Netlify AI Gateway (Gemini Vision) for an official 2–3 sentence challenge ruling. |
| **Manual Overrule** | Top Banner **↩ Overrule** | Flips a contested call (`IN ↔ OUT`), announces the correction out loud, and syncs it to all devices in the room. |
| **Multi-Device Court Room & 2-Cam 3D Stereo** | `📡 1/2-Cam Sync` | Syncs clocks across 2 camera phones + a court-side tablet via a `PK-XXXX` code, fusing both rays in 3D to improve precision and ignore mid-air volleys. |

---

## 3. Mode A: Test It Right Now at Home (No Court Needed)

### Option 1: Interactive 3D Shot & Stereo Simulations (10 seconds)
1. Open the **🎥 Live Referee** tab.
2. Pick a shot in the dropdown next to **⚡ Sim Shot** (for example, `Sim: Baseline 6mm Outer Clip (IN)` or `Sim: Serve Touches Kitchen Line (FAULT)`) and tap **⚡ Sim Shot**.
3. Listen to the spoken referee call, then tap **📐 Hawk-Eye Close-Up** to see why a ball whose center is 7 mm *outside* the baseline is still **IN** (its 14 mm flattened contact patch clips the 2-inch line by `+7 mm`), while a serve touching the Kitchen line is a **FAULT**.
4. Go to **📡 1/2-Cam Sync** and tap **⚡ Test 2-Cam True Line Clip** vs. **🛡️ Test 2-Cam Mid-Air Volley Rejection** to see the backend triangulate `Z = 3.7 cm` (ground bounce) vs. `Z = 55 cm` (mid-air paddle hit ignored).

### Option 2: Condo Floor Masking-Tape Test (2 minutes)
1. Put 4 pieces of tape (or 4 coins/markers) in a rectangle on your floor (e.g., ~1.5 m × 2 m).
2. Prop your phone on a table/tripod ~1.4–1.8 m high looking down at the rectangle.
3. In **🎥 Live Referee**, set **4-Pin Zone** to **`Home Condo Test: 2m × 3m Floor Tape Box`**.
4. Tap **📷 Start 60fps Camera**, drag Pins `1, 2, 3, 4` onto your 4 floor corners, and tap **📌 Edit 4 Court Pins** to lock them.
5. In **📡 1/2-Cam Sync**, set **Lens Height Z (m)** to your phone's height above the floor (e.g., `1.5`).
6. Bounce a real pickleball inside and just outside the tape boundary!

---

## 4. Mode B: 1-Camera Court Setup (Single End / Drills)

Best when you only have **one phone** and want accurate calls (`±1.5–2.2 cm`) on **one half of the court** (one baseline, both sidelines on that half, and the kitchen line).

1. **Mount High Behind the Baseline:**
   - Use a fence clamp or tall tripod **2.4 m – 3.5 m (8–11.5 ft) high**, positioned **1.8 m – 2.5 m centered behind the South Baseline**, tilted ~32° down so the South Baseline sits near the bottom 15% of the frame and the South Kitchen Line is clearly visible.
2. **Select the Half-Court Preset:**
   - Set **4-Pin Zone** to **`Cam A: South Baseline → South Kitchen Line (20×15 ft)`**.
   - Set **Active Line-Calling Rule** to **`🎯 South Half-Court Only (Cam A Zone)`** (so far-court movements past the net aren't misread).
3. **Align the 4 Pins with the Zoom Loupe:**
   - Tap **📷 Start 60fps Camera**.
   - Drag:
     - **Pin 1** → South-West Baseline outer corner (bottom-left)
     - **Pin 2** → South-East Baseline outer corner (bottom-right)
     - **Pin 3** → South-East Kitchen Line / Sideline outer intersection (top-right)
     - **Pin 4** → South-West Kitchen Line / Sideline outer intersection (top-left)
   - Verify the projected white/amber court overlay lines line up cleanly on top of the real painted court lines, then tap **📌 Edit 4 Court Pins** to lock them (`LOCKED`).
4. **Enter Your Lens Position (`📡 1/2-Cam Sync` tab):**
   - Set `Cam X = 3.05` (centered), `Cam Y = -2.0` (2 meters behind South Baseline), `Lens Height Z = 2.5` (your tripod height in meters). This powers the `Z = 37 mm` ball-radius parallax compensation.
5. **Lock Ball Color:**
   - Choose your ball color (`Optic Yellow / Volt`, `Neon Orange`, `Hot Pink`, `Indoor White`). If lighting is tricky, hold a ball in view, tap **🎯 Tap-to-Sample Ball**, and tap the ball on screen.

---

## 5. Mode C: 2-Camera Synced Stereo Setup (Full-Court Open Play)

Best for **full-court open play** when you refuse to sacrifice accuracy on either baseline (`±0.8–1.4 cm` full court + automatic mid-air volley filtering).

1. **Mount Phone A (South End) & Phone B (North End):**
   - **Phone A:** Behind South Baseline (`2.4–3.2 m` high). In **🎥 Live Referee**, calibrate with **`Cam A: South Baseline → South Kitchen Line`**. In **📡 1/2-Cam Sync**, pick **`📱 Camera A — South Baseline`** (`X=3.05, Y=-2.0, Z=2.5`).
   - **Phone B:** Behind North Baseline (`2.4–3.2 m` high) looking back toward the net. Calibrate with **`Cam B: North Baseline → North Kitchen Line`** (note: from North looking South, Pin 1 bottom-left is the North-East corner and Pin 2 bottom-right is the North-West corner, as labeled on the pins!). Pick **`📱 Camera B — North Baseline`** (`X=3.05, Y=15.4, Z=2.5`).
   - *(Optional Corner Setup)*: If you want ultra-tight `< 1 cm` calls on a single money-match baseline, place Phone B at 90° looking straight down that baseline (`X=-1.8, Y=0.0, Z=2.2`) and calibrate using the South Half or Service Box preset.
2. **Create & Join the Court Room:**
   - On **Phone A**, go to **📡 1/2-Cam Sync** → tap **➕ Create New Court Room** (generates a code like `PK-4829`).
   - Tap **📋 Copy Join Link** and send it to **Phone B** (or type `PK-4829` into Phone B and tap **🔗 Join Room**).
   - *(Optional 3rd Device)*: Open the same Join Link on a tablet or spare phone by the net bench, select **`🔊 Referee Display & Open-Play Voice Announcer Only`**, connect it to a Bluetooth speaker, and mute Voice on the high fence-mounted camera phones!

---

## 6. Using Serve Referee Mode & Open-Play Score Dictation

- **Enforcing Service Faults (Kitchen Line = FAULT):**
  - Before a serve, select the active diagonal serve direction under **Active Line-Calling Rule** (e.g., `↗️ Serve: South-Right (Even) → North-Left (Kitchen=FAULT)`).
  - The valid target service box highlights in neon green on your camera feed. If the serve's 14 mm contact patch touches **any part** of the 2-inch Non-Volley Zone (Kitchen) line, PickleCall calls **`FAULT — KITCHEN LINE / SHORT`**. Once the serve bounces in, switch back to **`🏓 Rally Play — Full Court`**.
- **Dictating Open-Play Doubles Score:**
  - Every game starts at **`0 - 0 - 2`**.
  - Tap **📢 Call** before serving to have the referee announce `"Score is 0, 0, 2. Play!"`.
  - Tap **+1 Pt** when the serving team wins a rally, or **2nd Srv / Out** when the serving team loses a rally (automatically transitions `Server 1 → Server 2`, or executes a **Side Out** and flips the score!).

---

## 7. Handling Close Calls: Hawk-Eye Macro, Slow-Mo & AI Challenge

Whenever a ball lands within `±1σ` of the camera's pixel uncertainty band (typically `< 10–14 mm`), the banner outlines in amber and announces a **Close Call**:
1. Tap **📐 Hawk-Eye Close-Up** (or tap any call in the **Official Line Call Log**).
2. Check the **10× Hawk-Eye Line Contact Macro** to see the ball's contact patch vs. the `±σ mm` cyan uncertainty halo.
3. Inspect the **6-Frame Sub-Frame Bounce Replay Strip** (`-2f` to `+2f` around `⚡ IMPACT t*`).
4. Tap **🤖 AI Challenge Review** to get an instant second-opinion ruling from the Netlify Serverless AI Referee.
5. Under USA Pickleball Open-Play Sportsmanship Rules (Rule 6.D.3), if a call is genuinely inside the uncertainty margin and neither team saw clear space between ball and line, tap **↩ Overrule** to rule it **IN**.

---

## 8. Pro Tips for Maximum IN/OUT Accuracy

- **Bright Light = Fast Shutter Speed:** At 60fps in bright daylight or well-lit courts, phones automatically use `1/500s–1/1500s` shutter speeds so the ball is a crisp circle instead of a motion-blurred streak. Under dim night lights, wipe your camera lens clean and avoid `0.5×` ultra-wide lenses (use the sharper `1×` main sensor!).
- **Adjust Ball Compression Radius if Needed:** Hard outdoor balls (Dura Fast 40 / Franklin X-40) flatten to roughly a **`13–15 mm` radius** patch on hardcourt drives, while softer indoor balls or slow dinks have a **`9–11 mm` radius** contact patch. You can fine-tune the **Ball Compression Contact Radius** slider (`8–22 mm`) in the Live Referee panel.
- **Lock Your Tripod:** Once you drag and lock the 4 pins, don't bump or rotate the tripod. If the fence vibrates or shifts, tap **📌 Edit 4 Court Pins** to re-align in 5 seconds.

---

## 9. Project Structure & Local Commands

```text
pickle-hawkeye-pwa/
├── netlify.toml                         # Publish config (public/) & esbuild functions config
├── package.json                         # Dependencies (@netlify/blobs, @netlify/functions, @google/genai)
├── public/
│   ├── index.html                       # 4-tab mobile-first PWA shell
│   ├── styles.css                       # High-contrast court UI styles
│   ├── cv-engine.js                     # 60fps motion+HSV detector, 8-DOF homography, Z=37mm parallax & parabolic solver
│   ├── app.js                           # Camera/video/sim loop, Hawk-Eye canvas renderer, voice umpire & Room sync
│   ├── manifest.json                    # Installable PWA manifest
│   ├── sw.js                            # Offline-capable Service Worker
│   └── icon.svg                         # App vector icon
├── netlify/functions/
│   ├── _shared/court-physics.mts        # Official USA Pickleball millimeter line rules & 3D stereo ray triangulation
│   ├── session.mts                      # /api/session — NTP clock offset & @netlify/blobs multi-device rooms
│   ├── telemetry.mts                    # /api/telemetry — Live call sync & 2-camera 3D stereo fusion
│   └── ai-review.mts                    # /api/ai-review — Netlify AI Gateway (Gemini Vision) challenge referee
└── tests/
    └── verify-geometry.mjs              # Automated homography, parallax & rulebook unit tests
```

Run automated geometry and rulebook verification tests locally:
```powershell
npm test
```
