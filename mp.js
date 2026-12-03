// mp.js：多人連線介面（優先使用老師伺服器 https://cfchen58.synology.me:3443/mp.js，若無則提供本機安全備援）
(function () {
  // 若已從老師伺服器載入官方 MP 物件，則直接使用，不覆蓋
  if (window.MP && typeof window.MP.connect === 'function') return;

  const handlers = {};
  let socket = null;

  function emitLocal(event, data) {
    (handlers[event] || []).forEach(fn => {
      try { fn(data); } catch (e) { console.error(e); }
    });
  }

  window.MP = {
    on(event, fn) {
      if (!handlers[event]) handlers[event] = [];
      handlers[event].push(fn);
    },
    connect(opts = {}) {
      if (typeof window.io !== 'function') {
        console.warn('未載入 socket.io，切換為單機練習模式');
        return;
      }
      const url = opts.serverUrl || 'https://cfchen58.synology.me:3443';
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room') || opts.room || location.hostname || 'local-room';

      socket = window.io(url, {
        transports: ['websocket', 'polling'],
        query: { room }
      });

      socket.on('connect', () => {
        socket.emit('join', {
          room,
          name: opts.name || '玩家',
          look: opts.look || 0,
          meta: opts.meta || {}
        });
      });

      ['welcome', 'players', 'rank', 'chat', 'newRound', 'notice'].forEach(ev => {
        socket.on(ev, data => emitLocal(ev, data));
      });
    },
    move(x, z, r) {
      if (socket && socket.connected) socket.emit('move', { x, z, r });
    },
    progress(n, firstTry) {
      if (socket && socket.connected) socket.emit('progress', { n, firstTry });
    },
    chat(text) {
      if (socket && socket.connected) socket.emit('chat', text);
    },
    send(event, data) {
      if (socket && socket.connected) socket.emit(event, data);
    }
  };
})();