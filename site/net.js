// Connects players' browsers directly to the host's browser (WebRTC, through the PeerJS library).
// PeerJS's free public server is used only to introduce them to each other by game code.
/* global Peer */

const PREFIX = 'buzzer-quiz-';
const LETTERS = 'abcdefghjkmnpqrstuvwxyz'; // no i, l or o, which are easy to misread
const PING_EVERY = 3000;
const GONE_AFTER = 15000;
const JOIN_TIMEOUT = 15000;

const randomText = length => Array.from(crypto.getRandomValues(new Uint8Array(length)), n => LETTERS[n % LETTERS.length]).join('');

export const cleanCode = text => text.toLowerCase().replace(/[^a-z]/g, '');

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

export function openRoom({ onOpen, onMessage, onLeave, onError }) {
  const connections = new Map();
  let peer;
  let closed = false;

  const open = () => {
    const code = randomText(5);
    peer = new Peer(PREFIX + code);
    peer.on('open', () => onOpen(code));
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
    peer.on('error', error => {
      if (closed) return;
      if (error.type === 'unavailable-id') { peer.destroy(); open(); } // someone has this code already
      else if (error.type !== 'peer-unavailable') onError(error);
    });
  };
  open();

  return {
    send(id, message) { const c = connections.get(id); if (c?.open) c.send(message); },
    broadcast(message) { for (const c of connections.values()) if (c.open) c.send(message); },
    close() { closed = true; peer.destroy(); },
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
  const timer = setTimeout(() => finish("Couldn't reach that room. Check the code, or try another network."), JOIN_TIMEOUT);
  let connection;
  peer.on('open', () => {
    if (connection) return;
    connection = peer.connect(PREFIX + code, { reliable: true });
    connection.on('open', () => {
      clearTimeout(timer);
      stop = keepAlive(connection, () => finish('The connection to the host was lost.'));
      onOpen();
    });
    connection.on('data', message => { if (!done && message && message.type !== 'ping') onMessage(message); });
    connection.on('close', () => finish('The host closed the room.'));
  });
  peer.on('error', error => {
    if (error.type === 'peer-unavailable') finish("There's no open room with that code.");
    else if (!connection?.open) finish("Couldn't connect. Check your internet connection and try again.");
  });

  return {
    send(message) { if (connection?.open) connection.send(message); },
    close() { done = true; clearTimeout(timer); stop(); peer.destroy(); },
  };
}
