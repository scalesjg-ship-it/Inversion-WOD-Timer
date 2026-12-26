(function () {
  var TOKEN = /^[0-9a-f]{32}$/;
  var CHUNK = 1800;
  var MAX_BYTES = 900000;
  var HEARTBEAT_MS = 20000;
  var JOIN_WAIT_MS = 8000;
  var OPEN = 1;
  var params = new URLSearchParams(location.search);
  var token = (params.get('t') || '').trim();
  var supabaseUrl = (params.get('u') || '').trim().replace(/\/$/, '');
  var anonKey = (params.get('k') || '').trim();
  var form = document.getElementById('logo-form');
  var note = document.getElementById('note');
  var send = document.getElementById('send');
  var gym = document.getElementById('gym');
  var fileInput = document.getElementById('logo');

  function say(text, ok) {
    note.textContent = text;
    note.className = ok ? 'ok' : '';
  }

  if (!TOKEN.test(token) || supabaseUrl.indexOf('https://') !== 0 || anonKey.length < 20) {
    say('This link is not valid. Scan the code on the TV again.');
    form.hidden = true;
    return;
  }

  var wsUrl =
    supabaseUrl.replace(/^https:/i, 'wss:') +
    '/realtime/v1/websocket?apikey=' +
    encodeURIComponent(anonKey) +
    '&vsn=1.0.0';
  var topic = 'realtime:americana-logo-' + token;
  var socket = null;
  var joined = false;
  var closed = false;
  var ref = 1;
  var joinRef = '1';
  var pendingAck = null;
  var heartTimer = null;
  var reconnectTimer = null;
  var waiters = [];

  function nextRef() {
    ref += 1;
    return String(ref);
  }

  function stopHeart() {
    if (heartTimer) {
      clearTimeout(heartTimer);
      heartTimer = null;
    }
  }

  function resolveWaiters() {
    var current = waiters;
    waiters = [];
    current.forEach(function (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve();
    });
  }

  function rejectWaiters(message) {
    var current = waiters;
    waiters = [];
    current.forEach(function (waiter) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error(message));
    });
  }

  function sendFrame(frame) {
    if (!socket || socket.readyState !== OPEN) throw new Error('socket-closed');
    socket.send(JSON.stringify(frame));
  }

  function broadcast(payload) {
    sendFrame({
      topic: topic,
      event: 'broadcast',
      payload: { type: 'broadcast', event: 'americana', payload: payload },
      ref: nextRef(),
      join_ref: joinRef,
    });
  }

  function beat() {
    if (closed || !joined) return;
    try {
      sendFrame({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: nextRef() });
    } catch (error) {
      drop();
      return;
    }
    heartTimer = setTimeout(beat, HEARTBEAT_MS);
  }

  function drop() {
    if (closed) return;
    joined = false;
    stopHeart();
    socket = null;
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(function () {
      reconnectTimer = null;
      connect();
    }, 800);
  }

  function connect() {
    if (closed) return;
    joined = false;
    stopHeart();
    try {
      if (socket) socket.close();
    } catch (error) {}
    var next = new WebSocket(wsUrl);
    socket = next;
    next.onopen = function () {
      if (closed || socket !== next) return;
      joinRef = nextRef();
      try {
        sendFrame({
          topic: topic,
          event: 'phx_join',
          payload: {
            config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false },
            access_token: anonKey,
          },
          ref: joinRef,
          join_ref: joinRef,
        });
      } catch (error) {
        drop();
      }
    };
    next.onmessage = function (event) {
      if (closed || socket !== next) return;
      var frame;
      try {
        frame = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      if (frame.event === 'phx_reply' && String(frame.ref) === joinRef && frame.payload && frame.payload.status === 'ok') {
        joined = true;
        stopHeart();
        heartTimer = setTimeout(beat, HEARTBEAT_MS);
        resolveWaiters();
        try {
          broadcast({ kind: 'logo-hello', token: token });
        } catch (error) {
          drop();
        }
        return;
      }
      var payload = frame.payload && frame.payload.payload ? frame.payload.payload : frame.payload;
      if (!payload || typeof payload !== 'object') return;
      if (payload.kind === 'logo-ready' && typeof payload.gymName === 'string' && !gym.value) {
        gym.value = payload.gymName;
      }
      if (payload.kind === 'logo-ack' && pendingAck) {
        pendingAck(payload);
        pendingAck = null;
      }
    };
    next.onerror = function () {
      if (socket === next) drop();
    };
    next.onclose = function () {
      if (socket === next) drop();
    };
  }

  function ensureJoined() {
    if (joined && socket && socket.readyState === OPEN) return Promise.resolve();
    if (closed) return Promise.reject(new Error('closed'));
    if (!socket) connect();
    return new Promise(function (resolve, reject) {
      var waiter = {
        resolve: resolve,
        reject: reject,
        timer: setTimeout(function () {
          waiters = waiters.filter(function (item) {
            return item !== waiter;
          });
          reject(new Error('join-timeout'));
        }, JOIN_WAIT_MS),
      };
      waiters.push(waiter);
    });
  }

  connect();

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function () {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('read'));
      };
      image.src = url;
    });
  }

  function resize(image) {
    var scale = Math.min(1, 960 / Math.max(image.width, image.height, 1));
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    var context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Promise(function (resolve) {
      canvas.toBlob(
        function (blob) {
          resolve(blob);
        },
        'image/jpeg',
        0.82,
      );
    });
  }

  function blobBytes(blob) {
    return blob.arrayBuffer().then(function (buffer) {
      return new Uint8Array(buffer);
    });
  }

  function toBase64(bytes) {
    var binary = '';
    for (var i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var file = fileInput.files && fileInput.files[0];
    if (!file) {
      say('Choose a photo first.');
      return;
    }
    send.disabled = true;
    say('Connecting to the TV…');
    ensureJoined()
      .then(function () {
        say('Sending…');
        return loadImage(file);
      })
      .then(resize)
      .then(function (blob) {
        if (!blob) throw new Error('resize');
        return blobBytes(blob);
      })
      .then(function (bytes) {
        if (bytes.length < 24 || bytes.length > MAX_BYTES) throw new Error('size');
        var data = toBase64(bytes);
        var chunks = [];
        for (var i = 0; i < data.length; i += CHUNK) chunks.push(data.slice(i, i + CHUNK));
        return ensureJoined().then(function () {
          broadcast({
            kind: 'logo-meta',
            token: token,
            gymName: (gym.value || '').trim().slice(0, 48),
            mime: 'jpeg',
            bytes: bytes.length,
            chunks: chunks.length,
          });
          chunks.forEach(function (chunk, index) {
            broadcast({ kind: 'logo-chunk', token: token, index: index, data: chunk });
          });
          return new Promise(function (resolve) {
            pendingAck = resolve;
            broadcast({ kind: 'logo-done', token: token });
            setTimeout(function () {
              if (pendingAck) {
                pendingAck({ ok: false, message: 'The TV did not confirm. Keep Settings → Logo open and try again.' });
                pendingAck = null;
              }
            }, 20000);
          });
        });
      })
      .then(function (ack) {
        say(ack.message || (ack.ok ? 'The TV has the logo.' : 'The TV could not save that photo.'), ack.ok);
        if (!ack.ok) send.disabled = false;
      })
      .catch(function () {
        say('That photo could not be sent. Keep Settings → Logo open and try again.');
        send.disabled = false;
      });
  });
})();
