'use strict';

const $ = (id) => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const state = {
  results: [],
  queue: load('queue', []),
  favs: load('favs', []),
  tab: 'results',
  index: -1,
  shuffle: false,
  repeat: false,
};

let player = null;
let ready = false;
let pending = null;

// YouTube IFrame API hazır olunca bunu çağırır
window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player('player', {
    playerVars: { playsinline: 1, rel: 0 },
    events: {
      onReady: () => { ready = true; if (pending) { player.loadVideoById(pending); pending = null; } },
      onStateChange: onState,
      onError: () => { setStatus('Bu video site dışında çalınamıyor, sıradakine geçiliyor.'); next(true); },
    },
  });
};

function onState(e) {
  $('playBtn').textContent = e.data === YT.PlayerState.PLAYING ? '⏸ Durdur' : '▶ Çal';
  if (e.data === YT.PlayerState.PLAYING) fillTitle();
  if (e.data === YT.PlayerState.ENDED) next(true);
}

// Link ile eklenen şarkıların adını oynatıcıdan al
function fillTitle() {
  const song = state.queue[state.index];
  const data = player.getVideoData();
  if (!song || !song.fromLink || !data.title) return;
  Object.assign(song, { title: data.title, channel: data.author, fromLink: false });
  $('nowPlaying').textContent = song.title;
  save('queue', state.queue);
  render();
}

function play(i) {
  const song = state.queue[i];
  if (!song) return;
  state.index = i;
  $('nowPlaying').textContent = song.title;
  document.title = song.title + ' · Müzik Kutusu';
  if (ready) player.loadVideoById(song.id); else pending = song.id;
  render();
}

function next(auto) {
  const n = state.queue.length;
  if (!n) return;
  if (auto && state.repeat) return play(state.index);
  if (state.shuffle && n > 1) {
    let i;
    do { i = Math.floor(Math.random() * n); } while (i === state.index);
    return play(i);
  }
  if (auto && state.index === n - 1) return;
  play((state.index + 1) % n);
}

function addAndPlay(song) {
  let i = state.queue.findIndex((s) => s.id === song.id);
  if (i < 0) { state.queue.push({ ...song }); i = state.queue.length - 1; save('queue', state.queue); }
  play(i);
}

/* ---------- Arama ---------- */
const setStatus = (t) => { $('status').textContent = t; };
const decode = (s) => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;

function videoIdFrom(text) {
  const m = text.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/)([\w-]{11})(?![\w-])/);
  return m && m[1];
}

function askKey() {
  const k = prompt('YouTube Data API v3 anahtarın (yalnızca bu tarayıcıda saklanır):', load('apiKey', ''));
  if (k !== null) save('apiKey', k.trim());
  return load('apiKey', '');
}

async function search(q) {
  const key = load('apiKey', '') || askKey();
  if (!key) return setStatus('Arama için API anahtarı gerekli. Link yapıştırmak anahtarsız çalışır.');
  setStatus('Aranıyor…');
  const params = new URLSearchParams({
    part: 'snippet', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true',
    maxResults: '25', q, key,
  });
  try {
    const res = await fetch('https://www.googleapis.com/youtube/v3/search?' + params);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || res.status);
    state.results = data.items.map((v) => ({
      id: v.id.videoId,
      title: decode(v.snippet.title),
      channel: decode(v.snippet.channelTitle),
    }));
    setStatus(state.results.length ? '' : 'Sonuç bulunamadı.');
    showTab('results');
  } catch (err) {
    setStatus('Arama başarısız: ' + decode(String(err.message)));
  }
}

/* ---------- Liste ---------- */
function button(label, title, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.onclick = onClick;
  return b;
}

function toggleFav(song) {
  const i = state.favs.findIndex((s) => s.id === song.id);
  if (i < 0) state.favs.push({ ...song }); else state.favs.splice(i, 1);
  save('favs', state.favs);
  render();
}

function removeFromQueue(i) {
  state.queue.splice(i, 1);
  if (i <= state.index) state.index--;
  save('queue', state.queue);
  render();
}

function render() {
  const list = $('list');
  list.replaceChildren();
  const songs = state[state.tab];
  if (!songs.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = { results: 'Bir şarkı ara.', queue: 'Sıra boş.', favs: 'Henüz favorin yok.' }[state.tab];
    list.append(p);
    return;
  }
  songs.forEach((song, i) => {
    const li = document.createElement('li');
    if (state.queue[state.index]?.id === song.id) li.className = 'active';

    const img = document.createElement('img');
    img.src = `https://i.ytimg.com/vi/${song.id}/default.jpg`;
    img.alt = '';

    const info = button('', song.title, () => (state.tab === 'queue' ? play(i) : addAndPlay(song)));
    info.className = 'info';
    const title = document.createElement('span');
    title.textContent = song.title;
    const channel = document.createElement('small');
    channel.textContent = song.channel;
    info.append(title, channel);

    const isFav = state.favs.some((s) => s.id === song.id);
    li.append(img, info, button(isFav ? '♥' : '♡', 'Favori', () => toggleFav(song)));

    if (state.tab === 'queue') {
      li.append(button('✕', 'Sıradan çıkar', () => removeFromQueue(i)));
    } else {
      li.append(button('＋', 'Sıraya ekle', () => {
        if (!state.queue.some((s) => s.id === song.id)) { state.queue.push({ ...song }); save('queue', state.queue); }
        setStatus('Sıraya eklendi.');
      }));
    }
    list.append(li);
  });
}

function showTab(tab) {
  state.tab = tab;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === tab));
  render();
}

/* ---------- Olaylar ---------- */
$('searchForm').onsubmit = (e) => {
  e.preventDefault();
  const q = $('query').value.trim();
  if (!q) return;
  const id = videoIdFrom(q);
  if (!id) return search(q);
  addAndPlay({ id, title: 'Yükleniyor…', channel: '', fromLink: true });
  showTab('queue');
  $('query').value = '';
};
$('keyBtn').onclick = askKey;
$('playBtn').onclick = () => {
  if (state.index < 0) return play(0);
  if (!ready) return;
  if (player.getPlayerState() === YT.PlayerState.PLAYING) player.pauseVideo(); else player.playVideo();
};
$('nextBtn').onclick = () => next(false);
$('prevBtn').onclick = () => {
  if (state.queue.length) play((state.index - 1 + state.queue.length) % state.queue.length);
};
for (const name of ['shuffle', 'repeat']) {
  $(name + 'Btn').onclick = (e) => {
    state[name] = !state[name];
    e.currentTarget.setAttribute('aria-pressed', state[name]);
  };
}
document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });

render();
