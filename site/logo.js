(function () {
  var TOKEN = /^[0-9a-f]{32}$/;
  var CHUNK = 1800;
  var MAX_BYTES = 900000;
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
  var socket = new WebSocket(wsUrl);
  var joined = false;
  var ref = 1;
  var pendingAck = null;

  function nextRef() {
    ref += 1;
    return String(ref);
  }

  function broadcast(payload) {
    socket.send(
      JSON.stringify({
        topic: topic,
        event: 'broadcast',
        payload: { type: 'broadcast', event: 'americana', payload: payload },
        ref: nextRef(),
        join_ref: '1',
      }),
    );
  }

  socket.onopen = function () {
    socket.send(
      JSON.stringify({
        topic: topic,
        event: 'phx_join',
        payload: {
          config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false },
          access_token: anonKey,
        },
        ref: '1',
        join_ref: '1',
      }),
    );
  };
  socket.onmessage = function (event) {
    var frame;
    try {
      frame = JSON.parse(event.data);
    } catch (error) {
      return;
    }
    if (frame.event === 'phx_reply' && frame.ref === '1' && frame.payload && frame.payload.status === 'ok') {
      joined = true;
      broadcast({ kind: 'logo-hello', token: token });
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
  socket.onerror = function () {
    say('The phone could not reach the TV. Both need internet.');
  };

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
    if (!joined) {
      say('Still connecting to the TV. Wait a moment and try again.');
      return;
    }
    send.disabled = true;
    say('Sending…');
    loadImage(file)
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
      })
      .then(function (ack) {
        say(ack.message || (ack.ok ? 'The TV has the logo.' : 'The TV could not save that photo.'), ack.ok);
        if (!ack.ok) send.disabled = false;
      })
      .catch(function () {
        say('That photo could not be sent. Use a JPEG or PNG.');
        send.disabled = false;
      });
  });
})();
