// One-command iOS setup: builds the web app, creates the Xcode project, adds the camera permission text, syncs.
const { execSync } = require('child_process');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const run = c => execSync(c, { cwd: root, stdio: 'inherit' });

run('npm run build');
if (!fs.existsSync(path.join(root, 'ios'))) run('npx cap add ios');

const plist = path.join(root, 'ios/App/App/Info.plist');
let x = fs.readFileSync(plist, 'utf8');
const keys = {
  NSCameraUsageDescription: '<string>RehabQuest uses the camera to track your movements during exercises. Video never leaves your device.</string>',
  NSLocalNetworkUsageDescription: '<string>RehabQuest connects to your Ollama server on the local network to write the reports.</string>',
  NSAppTransportSecurity: '<dict><key>NSAllowsLocalNetworking</key><true/></dict>',
};
for (const [k, v] of Object.entries(keys)) {
  if (x.includes(k)) continue;
  x = x.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${k}</key>\n\t${v}\n</dict>\n</plist>\n`);
  console.log(`RehabQuest: ${k} added to Info.plist.`);
}
fs.writeFileSync(plist, x);
run('npx cap sync ios');
console.log('\nDone. Now run:  npx cap open ios');
