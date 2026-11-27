// Copies the MediaPipe WASM files and downloads the pose model so the app works offline.
// Failures are non-fatal: the app falls back to the CDN at runtime.
const fs = require('fs'), path = require('path'), https = require('https');
const root = path.join(__dirname, '..');

try {
  const src = path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
  const dst = path.join(root, 'public/wasm');
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  console.log('RehabQuest: WASM copied.');
} catch (e) { console.log('RehabQuest: WASM copy skipped (', e.message, ')'); }

const modelDir = path.join(root, 'public/models');
const model = path.join(modelDir, 'pose_landmarker_lite.task');
const url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

function download(u, redirects = 0) {
  https.get(u, res => {
    if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location && redirects < 5) {
      res.resume();
      return download(new URL(res.headers.location, u).toString(), redirects + 1);
    }
    if (res.statusCode !== 200) {
      res.resume();
      return console.log('RehabQuest: model download skipped (HTTP ' + res.statusCode + ')');
    }
    const tmp = model + '.part';
    const out = fs.createWriteStream(tmp);
    out.on('error', e => console.log('RehabQuest: model write skipped (', e.message, ')'));
    out.on('finish', () => {
      try { fs.renameSync(tmp, model); console.log('RehabQuest: pose model downloaded.'); }
      catch (e) { console.log('RehabQuest: model save skipped (', e.message, ')'); }
    });
    res.pipe(out);
  }).on('error', e => console.log('RehabQuest: model download skipped (', e.message, ')'));
}

try {
  fs.mkdirSync(modelDir, { recursive: true });
  if (!fs.existsSync(model)) download(url);
} catch (e) { console.log('RehabQuest: model setup skipped (', e.message, ')'); }
