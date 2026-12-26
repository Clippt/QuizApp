// Passes messages between players through public relay servers (MQTT over secure WebSocket).
// Unlike a direct connection between browsers, this works from any network that can open a website.
// Everything is sent through all the relays at once, so the game goes on when one of them is down.
// The relays are public: don't send anything through them that has to stay private.
/* global mqtt */

const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const PREFIX = 'clippt-hiragana-quiz/1/';
const CHARACTERS = 'ACDEFGHJKMNPQRTUVWXY23456789'; // leaves out lookalikes: I, L, O, 0 and 1, and B, S and Z (8, 5 and 2)
export const CODE_LENGTH = 5;

const BEAT = 4000; // how often the host and the players show that they're still there
const GONE_AFTER = 25000;
const CONNECT_TIMEOUT = 15000;
const RELAY_WAIT = 5000; // how long to wait for the slower relay
const HOST_WAIT = 2500; // how long to wait for the host of a room to answer
const GAP_WAIT = 1500; // how long to wait for a message that another relay may still deliver

const randomText = length => Array.from(crypto.getRandomValues(new Uint8Array(length)), n => CHARACTERS[n % CHARACTERS.length]).join('');

// Always with both letters and digits.
function newCode() {
  let code;
  do code = randomText(CODE_LENGTH); while (!/[A-Z]/.test(code) || !/\d/.test(code));
  return code;
}

// Accepts the code in capitals or not, and with spaces.
export const cleanCode = text => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

let relays;
const ownIds = new Set(); // every id this page has used, as relays can deliver our own messages late
const topicUsers = new Map(); // topic → how many open lines listen to it

// Connects ahead of time, so that joining a room is quick. Lost connections come back by themselves.
export function warmUp() {
  relays ??= RELAYS.map(url => {
    const relay = mqtt.connect(url, {
      clientId: 'hq-' + randomText(18),
      clean: false, // the relay keeps messages for us during a short interruption
      keepalive: 30,
      reconnectPeriod: 2000,
      connectTimeout: 8000,
    });
    relay.setMaxListeners(0);
    relay.on('error', () => {}); // it tries again by itself
    return relay;
  });
}

// Puts one sender's messages in order and drops the copies that came through another relay.
function inOrder(deliver) {
  const senders = new Map();
  return envelope => {
    let sender = senders.get(envelope.from);
    if (!sender) senders.set(envelope.from, sender = { next: envelope.n, held: new Map(), timer: null });
    if (envelope.n < sender.next) return;
    sender.held.set(envelope.n, envelope);
    const drain = () => {
      while (sender.held.has(sender.next)) {
        const next = sender.held.get(sender.next);
        sender.held.delete(sender.next++);
        deliver(next);
      }
      if (sender.held.size && !sender.timer) {
        sender.timer = setTimeout(() => {
          sender.timer = null;
          if (sender.held.size) sender.next = Math.min(...sender.held.keys());
          drain();
        }, GAP_WAIT);
      }
    };
    drain();
  };
}

// One player's place in a room. 'up' carries messages to the host, 'down' messages from the host.
function openLine(code, listenTo, onMessage) {
  const id = randomText(16);
  ownIds.add(id);
  const base = PREFIX + code;
  const topics = listenTo.map(name => `${base}/${name}`);
  const handlers = Object.fromEntries(listenTo.map((name, i) =>
    [topics[i], inOrder(({ from, to, message }) => onMessage(name, from, message, to))]));
  for (const topic of topics) topicUsers.set(topic, (topicUsers.get(topic) ?? 0) + 1);
  let sent = 0;
  let closed = false;

  const onPacket = (topic, payload) => {
    if (closed || !handlers[topic]) return;
    let envelope;
    try { envelope = JSON.parse(payload.toString()); } catch { return; }
    if (!envelope || ownIds.has(envelope.from) || !Number.isInteger(envelope.n) || typeof envelope.message?.type !== 'string') return;
    handlers[topic](envelope);
  };

  return {
    id,
    // Calls onReady for each relay once it's listening, and onSettled when all are, or when it's not worth waiting longer.
    listen(onReady, onSettled) {
      let ready = 0;
      let late = false;
      let settled = false;
      const settle = () => {
        if (settled || closed || !ready || !(late || ready === relays.length)) return;
        settled = true;
        onSettled();
      };
      setTimeout(() => { late = true; settle(); }, RELAY_WAIT);
      for (const relay of relays) {
        relay.on('message', onPacket);
        const subscribe = () => {
          if (closed) return;
          relay.subscribe(topics, { qos: 1 }, error => {
            if (closed) return;
            if (error) { relay.once('connect', subscribe); return; } // not connected at the moment
            ready++;
            onReady();
            settle();
          });
        };
        subscribe();
      }
    },
    send(name, message, to) {
      const text = JSON.stringify({ from: id, n: sent++, to, message });
      const up = relays.filter(relay => relay.connected);
      for (const relay of up.length ? up : relays) relay.publish(`${base}/${name}`, text, { qos: 1 });
    },
    close() {
      closed = true;
      for (const topic of topics) topicUsers.set(topic, topicUsers.get(topic) - 1);
      for (const relay of relays) {
        relay.off('message', onPacket);
        // Later, and only if no newer line uses the topics: leaving and joining the same room again
        // would otherwise race with each other at the relay.
        setTimeout(() => {
          const unused = topics.filter(topic => !topicUsers.get(topic));
          if (unused.length) relay.unsubscribe(unused, () => {});
        }, 5000);
      }
    },
  };
}

// Opens a room with the wanted code, or with a new random one.
// onTaken says that the wanted room is already open, or that others reopened ours while we were away.
export function openRoom({ wanted, onTaken, onOpen, onMessage, onLeave, onError }) {
  warmUp();
  const code = wanted ?? newCode();
  const guests = new Map(); // id → when we last heard from them
  let opened = false;
  let closed = false;
  let lastBeat = 0;
  let hostTimer;

  const beat = () => {
    lastBeat = Date.now();
    line.send('down', { type: 'here', guests: guests.size });
  };
  const leave = id => { if (guests.delete(id)) onLeave(id); };

  const line = openLine(code, ['up', 'down'], (name, from, message) => {
    if (closed) return;
    if (name === 'down') {
      // Another host in this room. The one with more players stays, or else the one with the lower id.
      if (message.type !== 'here') return;
      const theyStay = message.guests - guests.size || (from < line.id ? 1 : -1);
      if (!opened || theyStay > 0) onTaken(code);
      return;
    }
    if (!opened) return;
    if (message.type === 'who') { beat(); return; }
    if (message.type === 'bye') { leave(from); return; }
    if (message.type === 'hello') guests.set(from, Date.now());
    if (!guests.has(from)) { line.send('down', { type: 'gone' }, from); return; }
    guests.set(from, Date.now());
    if (message.type !== 'alive') onMessage(from, message);
    // A hidden tab's timers can be slowed down a lot, but answering a player isn't.
    if (Date.now() - lastBeat > BEAT * 1.5) beat();
  });

  const open = () => {
    if (closed || opened) return;
    opened = true;
    clearTimeout(timeout);
    onOpen(code);
    beat();
  };
  const timeout = setTimeout(() => { if (!closed && !opened && !hostTimer) onError(); }, CONNECT_TIMEOUT);
  const timer = setInterval(() => {
    if (!opened) return;
    beat();
    for (const [id, heard] of guests) if (Date.now() - heard > GONE_AFTER) leave(id);
  }, BEAT);

  line.listen(
    () => { if (wanted) { if (!opened) line.send('up', { type: 'who' }); } else open(); },
    () => { if (wanted) hostTimer = setTimeout(open, HOST_WAIT); },
  );

  return {
    send(id, message) { line.send('down', message, id); },
    broadcast(message) { line.send('down', message); },
    close() {
      if (closed) return;
      if (opened) line.send('down', { type: 'closed' });
      closed = true;
      clearTimeout(timeout);
      clearTimeout(hostTimer);
      clearInterval(timer);
      line.close();
    },
  };
}

export function joinRoom(code, { onOpen, onMessage, onClose }) {
  warmUp();
  let host;
  let heard = Date.now();
  let done = false;

  const stop = () => {
    done = true;
    clearTimeout(timeout);
    clearInterval(timer);
    line.close();
  };
  const finish = reason => { if (!done) { stop(); onClose(reason); } };

  const line = openLine(code, ['down'], (name, from, message, to) => {
    if (done || (to && to !== line.id)) return;
    if (!host) {
      if (message.type !== 'here') return;
      host = from;
      clearTimeout(timeout);
      onOpen();
    }
    if (from !== host) return;
    heard = Date.now();
    if (message.type === 'here') line.send('up', { type: 'alive' });
    else if (message.type === 'closed') finish('The host closed the room.');
    else if (message.type === 'gone') finish('You were away too long, so the room went on without you. Enter the code to join again.');
    else onMessage(message);
  });

  const timeout = setTimeout(() => finish(`Room ${code} didn't answer. Check the code and try again.`), CONNECT_TIMEOUT);
  const timer = setInterval(() => {
    if (!host) return;
    if (Date.now() - heard > GONE_AFTER) finish('The connection to the host was lost.');
    else line.send('up', { type: 'alive' });
  }, BEAT);
  line.listen(() => { if (!host) line.send('up', { type: 'who' }); }, () => {});

  return {
    send(message) { line.send('up', message); },
    close() {
      if (done) return;
      if (host) line.send('up', { type: 'bye' });
      stop();
    },
  };
}
