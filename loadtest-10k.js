const { WebSocket } = require('ws');

const TARGET_URL = process.env.TARGET_URL || 'ws://20.2.250.213/ws';
const TOTAL_CLIENTS = Number(process.env.CLIENTS) || 10000;
const BATCH_SIZE = Number(process.env.BATCH_SIZE) || 35;
const BATCH_INTERVAL_MS = Number(process.env.BATCH_INTERVAL_MS) || 50;
const HOLD_MINUTES = Number(process.env.HOLD_MINUTES) || 5;

console.log('\n========================================================');
console.log('       EchoLink 10,000 Concurrent Spectators Load Test   ');
console.log('========================================================');
console.log(`Target:          ${TARGET_URL}`);
console.log(`Target Audience: ${TOTAL_CLIENTS.toLocaleString()} phones`);
console.log(`Pacing:          ${((BATCH_SIZE / BATCH_INTERVAL_MS) * 1000).toFixed(0)} joins / sec`);
console.log(`Hold Duration:   ${HOLD_MINUTES} minutes`);
console.log('========================================================\n');

let attempted = 0;
let connected = 0;
let disconnected = 0;
let errors = 0;
let commandsDelivered = 0;
let startTime = Date.now();
const errorCounts = {};

const sockets = [];

function spawnClient(index) {
  attempted++;
  const sectionId = (index % 4) + 1;

  let ws;
  try {
    ws = new WebSocket(TARGET_URL, {
      perMessageDeflate: false,
      handshakeTimeout: 60000,
    });
  } catch (err) {
    errors++;
    const code = err.code || err.message;
    errorCounts[code] = (errorCounts[code] || 0) + 1;
    return;
  }

  ws.on('open', () => {
    connected++;
    ws.send(JSON.stringify({ type: 'phone-join', sectionId }));
    sockets.push(ws);
  });

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'scheduled' || msg.type === 'color') {
        commandsDelivered++;
      }
    } catch { }
  });

  ws.on('error', (err) => {
    errors++;
    const code = err.code || err.message || 'UNKNOWN';
    errorCounts[code] = (errorCounts[code] || 0) + 1;
  });

  ws.on('close', () => {
    if (ws.readyState === WebSocket.OPEN) {
      connected = Math.max(0, connected - 1);
    }
    disconnected++;
  });
}

let rampFinished = false;

const statusTimer = setInterval(() => {
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
  const percent = ((connected / TOTAL_CLIENTS) * 100).toFixed(1);
  const topErrors = Object.entries(errorCounts)
    .slice(0, 2)
    .map(([k, v]) => `${k}:${v}`)
    .join(' ') || 'None';

  process.stdout.write(
    `\r[${elapsed}s] Ramp: ${percent}% | Attempted: ${attempted.toLocaleString()} | Connected: \x1b[32m${connected.toLocaleString()}\x1b[0m | Errors: \x1b[31m${errors}\x1b[0m (${topErrors}) | Commands Rx: \x1b[36m${commandsDelivered.toLocaleString()}\x1b[0m`
  );

  if (!rampFinished && attempted >= TOTAL_CLIENTS && (connected + errors) >= TOTAL_CLIENTS) {
    rampFinished = true;
    console.log(`\n\n\x1b[32m[DONE]\x1b[0m Ramp-up complete! ${connected.toLocaleString()} of ${TOTAL_CLIENTS.toLocaleString()} phones connected.`);
    console.log(`\x1b[33m[LIVE]\x1b[0m Holding connections active for ${HOLD_MINUTES} minutes.`);
    console.log(`👉 Open http://20.2.250.213/control to send live lighting patterns and see device counts update in real time!\n`);

    setTimeout(() => {
      console.log('\n[TEST FINISHED] Closing all test sockets gracefully...');
      clearInterval(statusTimer);
      for (const s of sockets) {
        try { s.close(); } catch { }
      }
      setTimeout(() => process.exit(0), 2000);
    }, HOLD_MINUTES * 60 * 1000);
  }
}, 250);

let currentIdx = 0;
const rampTimer = setInterval(() => {
  if (currentIdx >= TOTAL_CLIENTS) {
    clearInterval(rampTimer);
    return;
  }

  const batchLimit = Math.min(TOTAL_CLIENTS - currentIdx, BATCH_SIZE);
  for (let i = 0; i < batchLimit; i++) {
    spawnClient(currentIdx++);
  }
}, BATCH_INTERVAL_MS);

process.on('SIGINT', () => {
  console.log('\n\nTest aborted by operator. Closing sockets...');
  clearInterval(statusTimer);
  clearInterval(rampTimer);
  for (const s of sockets) {
    try { s.close(); } catch { }
  }
  process.exit(0);
});
