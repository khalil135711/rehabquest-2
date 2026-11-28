# RehabQuest

https://rehabquest.vercel.app/


<img width="1349" height="784" alt="S1" src="https://github.com/user-attachments/assets/50590bd0-43ec-4e93-a5ef-88d59cb99cad" />

Gamified, camera-based rehabilitation. The camera tracks the body (MediaPipe pose, runs locally in the app),
the games react to real movements, and every session is saved per patient.

## Games
| Game | Movement | What is measured |
|---|---|---|
| City Runner (Subway Surfers style) | lean left/right, small hop | lane changes, jumps, coins, hits |
| Strength Levels | squats | reps, depth (knee angle), form quality |
| Balance Game | stand on one leg | hold time, sway, quality |
| Walking Mission | march on the spot to the flag | steps, distance, mission complete |

City Runner also works without a camera: arrow keys, or tap left / middle / right of the stage.

## Run it
Requires Node.js 18+.

    npm install        # also copies the WASM files and downloads the pose model for offline use
    npm run dev        # open the printed http://localhost URL in Chrome/Edge/Safari

### Desktop app (Windows, macOS, Linux)
    npm run desktop        # build and start the Electron app (uses your logo as icon)
    npm run dist:desktop   # create an installer (.dmg / .exe / AppImage) in /release

### Smart TV, smartboard, tablet, phone
Run `npm run build`, then upload the `dist/` folder to any HTTPS host (Netlify, Vercel, GitHub Pages).
Open the link in the device browser and choose "Add to home screen" / fullscreen.
The camera only works on HTTPS or localhost, so a plain http://192.168.x.x address will not get camera access.

## Patient data
Stored locally in the browser/app (localStorage) on that device. Per patient: sessions, score, movements, quality.
Use "Export CSV" for a therapist report or "Export all data" as a backup.
Health data is personal data under GDPR: if you want cloud sync between devices, add a backend with
encryption, consent handling and a data processing agreement before using it with real patients.

## Notes
- Detection quality depends on light and distance: the whole body (head to feet) should be in view, about 2 to 3 m away.
- This is a training and motivation tool, not a medical device. Exercises should be agreed with a therapist.
- Replace the logo by overwriting `public/logo.png` and `build/icon.png`.

## iPhone app (native, via Capacitor)
Needs a Mac with Xcode (App Store), Node 20+, and CocoaPods if Xcode asks for it (`brew install cocoapods`).

    npm install
    npm run ios:setup     # builds, creates the ios/ Xcode project, adds camera permission, syncs
    npm run ios:open      # opens Xcode

In Xcode: select the App target > Signing & Capabilities > pick your Apple ID as Team (a free account works),
plug in your iPhone (enable Developer Mode in Settings > Privacy & Security), choose it as the run target, press Run.
On the iPhone, trust the developer in Settings > General > VPN & Device Management.
Apps signed with a free Apple ID expire after 7 days and must be re-run from Xcode; a paid developer account ($99/yr) lasts a year and allows TestFlight.
After changing code: `npm run ios:sync`, then Run again.

## Calories, German PDF reports, Ollama
- **Profile & calorie calculator** (side panel): age, sex, height, weight, activity, goal give BMI, basal metabolic rate (Mifflin-St Jeor),
  daily need and goal, and the estimated calories burned by each session (MET value x weight x time). Estimates only.
- **Progress report** (German PDF): key figures, quality chart, last sessions, next exercises, motivation.
- **Medical report + next exercises** (German PDF): adds per-exercise evaluation, safety notes and a signature line.
  It is an automatically created draft without diagnosis and must be reviewed by a doctor or therapist.
- The **next-exercise targets** come from fixed rules (quality >= 80 % raise, 60-79 % keep, < 60 % reduce and work on technique).
  Ollama only writes the German text around them; it cannot invent exercises. If Ollama is off or unreachable the texts are rule-based.

### Ollama setup
    ollama pull llama3.1:8b          # or qwen2.5:7b, gemma2:9b: pick one that writes good German
    ollama serve                     # default http://localhost:11434

- Desktop / browser on the same computer: the default URL works. If you see a CORS error start Ollama with `OLLAMA_ORIGINS="*"`.
- iPhone app: Ollama must run on your Mac and listen on the network, e.g. `OLLAMA_HOST=0.0.0.0 ollama serve`
  (if you use the Ollama menu-bar app: `launchctl setenv OLLAMA_HOST "0.0.0.0"`, then restart it).
  In the app enter `http://<Mac IP>:11434` (System Settings > Wi-Fi > Details), same Wi-Fi, and allow "Local Network" when iOS asks.
- The web/PWA version served over HTTPS cannot call a plain-http Ollama (browser mixed-content rule). Use the native app or desktop version.
- On iPhone, PDFs and CSV files open the share sheet: choose "Save to Files".

If you already created the `ios/` project: run `npm install && npm run ios:setup`, then Run in Xcode again.
