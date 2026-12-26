// Connects players' browsers directly to the host's browser (WebRTC, through the PeerJS library).
// PeerJS's free public server is used only to introduce them to each other by game code.
/* global Peer */

const PREFIX = 'buzzer-quiz-';
const CHARACTERS = 'ACDEFGHJKMNPQRTUVWXY23456789'; // leaves out lookalikes: I, L, O, 0 and 1, and B, S and Z (8, 5 and 2)
export const CODE_LENGTH = 5;
const PING_EVERY = 3000;
const GONE_AFTER = 15000;
const OPEN_TRIES = 4;
const OPEN_TIMEOUT = 8000; // per try
const JOIN_TIMEOUT = 15000;
const JOIN_TRIES = 2; // each takes about 5 seconds to fail; the host may be reconnecting, for example after switching apps on a phone

const roomId = code => PREFIX + code.toLowerCase();
const randomText = length => Array.from(crypto.getRandomValues(new Uint8Array(length)), n => CHARACTERS[n % CHARACTERS.length]).join('');

// Always with both letters and digits.
function newCode() {
  let code;
  do code = randomText(CODE_LENGTH); while (!/[A-Z]/.test(code) || !/\d/.test(code));
  return code;
}

// Accepts the code in capitals or not, and with spaces.
export const cleanCode = text => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

// Calls onSilent when nothing has arrived over the connection for a while.
function keepAlive(connection, onSilent) {
  let heard = Date.now();
  connection.on('data', () => { heard = Date.now(); });
  const timer = setInterval(() => {
    if (Date.now() - heard > GONE_AFTER) onSilent();
    else if (connection.open) connection.send({ type: 'ping' });
  }, PING_EVERY);
  return () => clearInterval(timer);
}

// Opens a room with the wanted code, or with a new random one. Only one browser can hold a code at a time:
// onTaken says that someone else holds the wanted one, or took ours over while we were disconnected.
export function openRoom({ wanted, onTaken, onOpen, onMessage, onLeave, onError }) {
  const connections = new Map();
  let peer;
  let closed = false;
  let opened = false;
  let tries = 0;
  let timer;

  // The introduction server can be briefly unreachable, so a room gets a few chances to open.
  const failed = () => {
    clearTimeout(timer);
    if (closed || opened) return;
    peer.destroy();
    if (tries < OPEN_TRIES) timer = setTimeout(open, 1000);
    else onError();
  };

  const open = () => {
    if (closed) return;
    tries++;
    const code = wanted ?? newCode();
    const attempt = peer = new Peer(roomId(code));
    timer = setTimeout(failed, OPEN_TIMEOUT);
    peer.on('open', () => { clearTimeout(timer); opened = true; onOpen(code); });
    peer.on('connection', connection => {
      const id = connection.peer;
      const leave = () => {
        if (connections.get(id) !== connection) return;
        connections.delete(id);
        stop();
        connection.close();
        onLeave(id);
      };
      const stop = keepAlive(connection, leave);
      connections.set(id, connection);
      connection.on('data', message => { if (message && message.type !== 'ping') onMessage(id, message); });
      connection.on('close', leave);
      connection.on('error', leave);
    });
    // Losing the introduction server doesn't affect players who are already in.
    peer.on('disconnected', () => setTimeout(() => { if (!closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000));
    // Once the room is open, 'disconnected' above takes care of getting back in touch with the server.
    peer.on('error', error => {
      if (closed || peer !== attempt) return;
      if (error.type === 'unavailable-id' && (wanted || opened)) onTaken(code);
      else failed();
    });
  };
  open();

  return {
    send(id, message) { const c = connections.get(id); if (c?.open) c.send(message); },
    broadcast(message) { for (const c of connections.values()) if (c.open) c.send(message); },
    close() { closed = true; clearTimeout(timer); peer.destroy(); },
  };
}

export function joinRoom(code, { onOpen, onMessage, onClose }) {
  let done = false;
  let stop = () => {};
  const peer = new Peer(PREFIX + 'player-' + randomText(16));
  const finish = reason => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    stop();
    peer.destroy();
    onClose(reason);
  };
  let tries = 0;
  const timer = setTimeout(() => finish("Couldn't reach that room. Check the code, or try another network."), JOIN_TIMEOUT);
  let connection;
  const connect = () => {
    if (done || connection?.open) return;
    tries++;
    connection = peer.connect(roomId(code), { reliable: true });
    connection.on('open', () => {
      clearTimeout(timer);
      stop = keepAlive(connection, () => finish('The connection to the host was lost.'));
      onOpen();
    });
    connection.on('data', message => { if (!done && message && message.type !== 'ping') onMessage(message); });
    connection.on('close', () => finish('The host closed the room.'));
  };
  peer.on('open', () => { if (!connection) connect(); });
  peer.on('error', error => {
    if (done) return;
    if (error.type === 'peer-unavailable') {
      if (tries < JOIN_TRIES) setTimeout(connect, 1500);
      else finish(`Room ${code} has just closed. Enter the code again to reopen it.`);
    } else if (!connection?.open) finish("Couldn't connect. Check your internet connection and try again.");
  });

  return {
    send(message) { if (connection?.open) connection.send(message); },
    close() { done = true; clearTimeout(timer); stop(); peer.destroy(); },
  };
}
