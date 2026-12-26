import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import {
  Play, Pause, Search, Music, SkipBack, SkipForward,
  Volume2, VolumeX, Loader2, ChevronDown, Video, Headphones
} from 'lucide-react';
import './App.css';

const [isInsta, setIsInsta] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent || navigator.vendor || window.opera;
    // Check if opened inside Instagram in-app browser
    if (ua.indexOf('Instagram') > -1) {
      setIsInsta(true);
      if (/android/i.test(ua)) {
        setIsAndroid(true);
      }
    }
  }, []);

  if (!isInsta) return null;

  // Android ke liye direct Chrome intent URL
  const openInChrome = () => {
    const currentUrl = window.location.href.replace(/^https?:\/\//, '');
    window.location.href = `intent://${currentUrl}#Intent;scheme=https;package=com.android.chrome;end`;
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        <h3>🎧 Better Audio Experience</h3>
        <p>
          Instagram browser blocks background music & YouTube streaming.
        </p>

        {isAndroid ? (
          <button onClick={openInChrome} style={styles.button}>
            Open in Chrome 🚀
          </button>
        ) : (
          <p style={styles.steps}>
            Tap the <b>•••</b> (top right) and select <b>"Open in Browser"</b> to play songs smoothly.
          </p>
        )}
      </div>
    </div>
  );
};

const styles = {
  overlay: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    padding: '20px',
  },
  modal: {
    backgroundColor: '#18181b',
    color: '#fff',
    padding: '24px',
    borderRadius: '16px',
    maxWidth: '340px',
    textAlign: 'center',
    boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
  },
  button: {
    marginTop: '15px',
    padding: '12px 20px',
    backgroundColor: '#22c55e',
    color: '#000',
    fontWeight: 'bold',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '16px',
  },
  steps: {
    marginTop: '12px',
    fontSize: '14px',
    color: '#a1a1aa',
  }
};










const API = (import.meta.env.VITE_API_URL || 'https://music-app-mxgg.onrender.com').replace(/\/+$/, '');

const PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#282828"/><text x="150" y="160" font-size="24" fill="#b3b3b3" text-anchor="middle" font-family="sans-serif">Music</text></svg>'
  );

const CATEGORIES = ['Bollywood Hits', 'Hindi Songs', 'Bhojpuri Hits', 'English Songs', 'Pawan Singh', 'Arijit Singh'];
const PLAYER_BLOCKED_MSG = 'YouTube player load nahi hua. Network, AdBlocker ya Private DNS check karein.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function searchWithRetry(q, onWaking, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const { data } = await axios.get(`${API}/api/search`, { params: { q }, timeout: 60000 });
      return data;
    } catch (err) {
      if (err.response || i === tries - 1) throw err;
      onWaking();
      await sleep(4000);
    }
  }
}

let ytApiPromise = null;
function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => {
        ytApiPromise = null;
        reject(new Error('YT API blocked'));
      };
      document.head.appendChild(tag);
    }

    const checkYT = setInterval(() => {
      if (window.YT && window.YT.Player) {
        clearInterval(checkYT);
        resolve(window.YT);
      }
    }, 100);

    setTimeout(() => {
      clearInterval(checkYT);
      if (!(window.YT && window.YT.Player)) {
        ytApiPromise = null;
        reject(new Error('YT API timeout'));
      }
    }, 12000);
  });

  return ytApiPromise;
}

function App() {
  const [query, setQuery] = useState('Bollywood Hits');
  const [songs, setSongs] = useState([]);
  const [currentSongIndex, setCurrentSongIndex] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.5);
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('Loading...');
  const [songLoading, setSongLoading] = useState(false);
  const [error, setError] = useState('');
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showVideo, setShowVideo] = useState(false); // Audio vs Video mode toggle

  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const apiFailedRef = useRef(false);
  const pendingRef = useRef(null);
  const loadTimerRef = useRef(null);
  const songsRef = useRef([]);
  const indexRef = useRef(null);
  const volumeRef = useRef(0.5);
  const searchIdRef = useRef(0);
  const playNextRef = useRef(() => { });
  const [isVideoMode, setIsVideoMode] = useState(true);

  useEffect(() => { songsRef.current = songs; }, [songs]);
  useEffect(() => { indexRef.current = currentSongIndex; }, [currentSongIndex]);
  useEffect(() => { volumeRef.current = volume; }, [volume]);

  const clearLoadTimer = () => clearTimeout(loadTimerRef.current);

  let ytApiPromise = null;

  // YouTube API loader without strict throwing timeout
  function loadYouTubeApi() {
    return new Promise((resolve) => {
      // 1. Agar pehle se YouTube API globally ready hai
      if (window.YT && window.YT.Player) {
        return resolve(window.YT);
      }

      // 2. YouTube API ready callback handler setup
      const existingCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof existingCallback === 'function') existingCallback();
        if (window.YT && window.YT.Player) {
          resolve(window.YT);
        }
      };

      // 3. Agar script pehle se document mein nahi hai toh insert karein
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        document.head.appendChild(tag);
      }

      // 4. Fallback interval checking (Bina throw kiye resolve hone ka wait karega)
      const checkYT = setInterval(() => {
        if (window.YT && window.YT.Player) {
          clearInterval(checkYT);
          resolve(window.YT);
        }
      }, 200);
    });
  }

  // App component ke andar ka main useEffect:
  useEffect(() => {
    let cancelled = false;

    loadYouTubeApi().then((YT) => {
      if (cancelled) return;

      // Direct initialization
      try {
        playerRef.current = new YT.Player('yt-player', {
          height: '100%',
          width: '100%',
          playerVars: {
            playsinline: 1,
            controls: 1,
            disablekb: 1,
            rel: 0,
            origin: window.location.origin
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              readyRef.current = true;
              apiFailedRef.current = false;
              setError(''); // API ready hote hi error message hata do

              if (playerRef.current && typeof playerRef.current.setVolume === 'function') {
                playerRef.current.setVolume(volumeRef.current * 100);
              }

              if (pendingRef.current) {
                playerRef.current.loadVideoById(pendingRef.current);
                pendingRef.current = null;
              }
            },
            onStateChange: (e) => {
              if (cancelled) return;
              const S = window.YT.PlayerState;
              if (e.data === S.PLAYING) {
                clearLoadTimer();
                setIsPlaying(true);
                setSongLoading(false);
                setDuration(playerRef.current.getDuration() || 0);
              } else if (e.data === S.PAUSED) {
                setIsPlaying(false);
              } else if (e.data === S.BUFFERING) {
                setSongLoading(true);
              } else if (e.data === S.CUED) {
                playerRef.current.playVideo();
              } else if (e.data === S.ENDED) {
                setIsPlaying(false);
                playNextRef.current();
              }
            },
            onError: (e) => {
              if (cancelled) return;
              clearLoadTimer();
              setSongLoading(false);
              setIsPlaying(false);
              setError(
                [101, 150].includes(e.data)
                  ? 'Is song ka owner embed allow nahi karta. Dusra song try karein.'
                  : 'Song play nahi ho paya. Dusra song try karein.'
              );
            },
          },
        });
      } catch (err) {
        console.log('Player initialization error:', err);
      }
    });

    return () => {
      cancelled = true;
      clearLoadTimer();
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
    };
  }, []);


  // Jab bhi active song badle ya play ho, Media Session setup karein
  useEffect(() => {
    const currentSong = songsRef.current[currentSongIndex];

    if (currentSong && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.title || 'Unknown Track',
        artist: currentSong.artist || 'VibeMusic',
        album: 'VibeMusic Player',
        artwork: [
          {
            src: currentSong.thumbnail || 'https://via.placeholder.com/512',
            sizes: '512x512',
            type: 'image/jpeg',
          },
        ],
      });

      // Play / Pause Action Handlers for Background Controls
      navigator.mediaSession.setActionHandler('play', () => {
        if (playerRef.current && typeof playerRef.current.playVideo === 'function') {
          playerRef.current.playVideo();
        }
      });

      navigator.mediaSession.setActionHandler('pause', () => {
        if (playerRef.current && typeof playerRef.current.pauseVideo === 'function') {
          playerRef.current.pauseVideo();
        }
      });

      navigator.mediaSession.setActionHandler('previoustrack', () => {
        playPrev();
      });

      navigator.mediaSession.setActionHandler('nexttrack', () => {
        playNext();
      });
    }
  }, [currentSongIndex]);



  useEffect(() => {
    if (!isPlaying) return;
    const t = setInterval(() => {
      const p = playerRef.current;
      if (p && readyRef.current) {
        setCurrentTime(p.getCurrentTime() || 0);
        setDuration(p.getDuration() || 0);
      }
    }, 500);
    return () => clearInterval(t);
  }, [isPlaying]);

  const fetchSongs = async (searchQuery) => {
    const myId = ++searchIdRef.current;
    setLoading(true);
    setLoadingMsg('Loading...');
    if (!apiFailedRef.current) setError('');
    try {
      const data = await searchWithRetry(searchQuery, () =>
        setLoadingMsg('Server wake ho raha hai, thodi der rukiye...')
      );
      if (myId !== searchIdRef.current) return;
      if (Array.isArray(data)) {
        setSongs(data);
        if (data.length === 0) setError('Koi song nahi mila.');
      } else {
        setError(data?.error || 'Kuch galat hua.');
      }
    } catch (err) {
      if (myId !== searchIdRef.current) return;
      if (err.response) {
        setError(err.response.data?.error || `Server error (${err.response.status})`);
      } else {
        setError('Server se connect nahi ho paya. Thodi der baad try karein.');
      }
    } finally {
      if (myId === searchIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchSongs(query);
  }, []);


  const playSong = (index) => {
    const song = songsRef.current[index];
    if (!song) return;

    if (apiFailedRef.current) {
      setCurrentSongIndex(index);
      indexRef.current = index;
      setError(PLAYER_BLOCKED_MSG);
      return;
    }

    const p = playerRef.current;

    if (indexRef.current === index && p && readyRef.current) {
      try {
        const state = p.getPlayerState();
        if (state === window.YT.PlayerState.PLAYING) p.pauseVideo();
        else p.playVideo();
      } catch (e) {
        /* ignore */
      }
      return;
    }

    setCurrentSongIndex(index);
    indexRef.current = index;
    setSongLoading(true);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setError('');

    clearLoadTimer();

    // 12-second setTimeout ko poori tarah hata diya gaya hai
    // ab error automatic 12 sec baad nahi aayega.

    if (p && readyRef.current) {
      p.loadVideoById(song.id);
    } else {
      pendingRef.current = song.id;
    }
  };

  const handleNext = (e) => {
    if (e) e.stopPropagation();
    const i = indexRef.current;
    if (i !== null && i < songsRef.current.length - 1) playSong(i + 1);
  };
  playNextRef.current = handleNext;

  const handlePrev = (e) => {
    if (e) e.stopPropagation();
    const i = indexRef.current;
    if (i !== null && i > 0) playSong(i - 1);
  };

  const handleSeek = (e) => {
    const t = parseFloat(e.target.value);
    if (playerRef.current && readyRef.current) {
      playerRef.current.seekTo(t, true);
      setCurrentTime(t);
    }
  };

  const handleVolumeChange = (e) => {
    const v = parseFloat(e.target.value);
    setVolume(v);
    if (playerRef.current && readyRef.current) playerRef.current.setVolume(v * 100);
  };

  const formatTime = (time) => {
    if (!time || isNaN(time) || !isFinite(time)) return '0:00';
    const m = Math.floor(time / 60);
    const s = Math.floor(time % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (query.trim()) fetchSongs(query);
  };

  const toggleVideoMode = (e) => {
    if (e) e.stopPropagation();
    setShowVideo((v) => !v);
  };

  const currentSong = currentSongIndex !== null ? songs[currentSongIndex] : null;

  return (
    <div className="app-container">
      <header className="app-header">
        <Music size={26} />
        <span>Rk~Music App</span>
      </header>

      {/* STICKY TOP PLAYER CONTAINER */}
      <div className={`inline-video-card ${currentSong && showVideo ? 'visible' : ''}`}>
        <div className="yt-video-box">
          <div id="yt-player" />
        </div>
        {currentSong && showVideo && (
          <div className="inline-video-meta">
            <h4 className="song-title">{currentSong.name}</h4>
            <p className="song-artist">{currentSong.artist}</p>
          </div>
        )}
      </div>

      {/* Category Filters */}
      <div className="filter-container">
        {CATEGORIES.map((category) => (
          <button
            key={category}
            className={`filter-btn ${query === category ? 'active' : ''}`}
            onClick={() => {
              setQuery(category);
              fetchSongs(category);
            }}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Search Bar */}
      <form onSubmit={handleSearch} className="search-form">
        <input
          type="text"
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Hindi, English, Bhojpuri songs..."
        />
        <button type="submit" className="search-btn">
          <Search size={18} />
        </button>
      </form>

      {loading && <p className="status-msg">{loadingMsg}</p>}
      {error && <p className="status-msg error">{error}</p>}

      {/* Songs Grid */}
      <div className="songs-grid">
        {songs.map((song, index) => (
          <div
            key={song.id || index}
            className={`song-card ${currentSongIndex === index ? 'playing' : ''}`}
            onClick={() => playSong(index)}
          >
            <img
              src={song.image || PLACEHOLDER}
              alt={song.name}
              className="song-img"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = PLACEHOLDER;
              }}
            />
            <h4 className="song-title">{song.name}</h4>
            <p className="song-artist">{song.artist}</p>
          </div>
        ))}
      </div>

      {/* Bottom Mini Player Bar */}
      {currentSong && (
        <div className="player-bar" onClick={() => setIsFullScreen(true)}>
          <div className="player-info">
            <img src={currentSong.image || PLACEHOLDER} alt={currentSong.name} className="player-img" />
            <div className="player-text">
              <h4 className="song-title">{currentSong.name}</h4>
              <p className="song-artist">{currentSong.artist}</p>
            </div>
          </div>

          <div className="player-controls-desktop">
            <div className="controls-row">
              <SkipBack size={20} onClick={handlePrev} className="control-btn" style={{ opacity: currentSongIndex === 0 ? 0.4 : 1 }} />
              <button className="player-play-btn" onClick={(e) => { e.stopPropagation(); playSong(currentSongIndex); }}>
                {songLoading ? (
                  <Loader2 size={20} className="spin-icon" />
                ) : isPlaying ? (
                  <Pause size={20} />
                ) : (
                  <Play size={20} />
                )}
              </button>
              <SkipForward size={20} onClick={handleNext} className="control-btn" style={{ opacity: currentSongIndex === songs.length - 1 ? 0.4 : 1 }} />
            </div>

            <div className="seekbar-row" onClick={(e) => e.stopPropagation()}>
              <span>{formatTime(currentTime)}</span>
              <input
                type="range"
                min="0"
                max={duration || 0}
                step="any"
                value={currentTime}
                onChange={handleSeek}
                className="seekbar-input"
                style={{ background: `linear-gradient(to right, #1DB954 0%, #1DB954 ${duration > 0 ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.2) ${duration > 0 ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.2) 100%)` }}
              />
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* AUDIO / VIDEO TOGGLE BUTTON */}
          <button
            className={`video-toggle-btn ${showVideo ? 'active-video' : 'active-audio'}`}
            onClick={toggleVideoMode}
            title={showVideo ? 'Switch to Audio' : 'Switch to Video'}
          >
            {showVideo ? (
              <>
                <Video size={18} color="#1db954" />
                <span className="video-toggle-label">Video ON</span>
              </>
            ) : (
              <>
                <Headphones size={18} color="#b3b3b3" />
                <span className="video-toggle-label">Audio ON</span>
              </>
            )}
          </button>

          <div className="player-volume-desktop" onClick={(e) => e.stopPropagation()}>
            {volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              onChange={handleVolumeChange}
              className="volume-input"
              style={{ background: `linear-gradient(to right, #1DB954 0%, #1DB954 ${volume * 100}%, rgba(255,255,255,0.2) ${volume * 100}%, rgba(255,255,255,0.2) 100%)` }}
            />
          </div>

          {/* Mobile Only Control Button */}
          <button
            className="player-play-btn mobile-only-play"
            onClick={(e) => { e.stopPropagation(); playSong(currentSongIndex); }}
          >
            {songLoading ? (
              <Loader2 size={18} className="spin-icon" />
            ) : isPlaying ? (
              <Pause size={18} />
            ) : (
              <Play size={18} />
            )}
          </button>
        </div>
      )}

      {/* FULL SCREEN PLAYER MODAL */}
      {currentSong && isFullScreen && (
        <div className="fullscreen-player">
          <div className="fullscreen-header">
            <button className="close-btn" onClick={() => setIsFullScreen(false)}>
              <ChevronDown size={28} />
            </button>
            <span>NOW PLAYING</span>
            <button
              className={`video-toggle-btn ${showVideo ? 'active-video' : 'active-audio'}`}
              onClick={(e) => {
                toggleVideoMode(e);
                if (!showVideo) setIsFullScreen(false);
              }}
            >
              {showVideo ? <Video size={20} /> : <Headphones size={20} />}

            </button>
          </div>

          <div className="fullscreen-content">
            <img
              src={currentSong.image || PLACEHOLDER}
              alt={currentSong.name}
              className="fullscreen-img"
            />

            <div className="fullscreen-title-container">
              <h2 className="fullscreen-song-title">{currentSong.name}</h2>
              <p className="fullscreen-song-artist">{currentSong.artist}</p>
            </div>

            <div className="fullscreen-seekbar-container">
              <input
                type="range"
                min="0"
                max={duration || 0}
                step="any"
                value={currentTime}
                onChange={handleSeek}
                className="fullscreen-seekbar"
                style={{ background: `linear-gradient(to right, #1DB954 0%, #1DB954 ${duration > 0 ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.2) ${duration > 0 ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.2) 100%)` }}
              />
              <div className="fullscreen-time">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            <div className="fullscreen-controls">
              <SkipBack size={32} onClick={handlePrev} className="control-icon" style={{ opacity: currentSongIndex === 0 ? 0.4 : 1 }} />

              <button className="fullscreen-play-btn" onClick={() => playSong(currentSongIndex)}>
                {songLoading ? (
                  <Loader2 size={28} className="spin-icon" />
                ) : isPlaying ? (
                  <Pause size={28} />
                ) : (
                  <Play size={28} />
                )}
              </button>

              <SkipForward size={32} onClick={handleNext} className="control-icon" style={{ opacity: currentSongIndex === songs.length - 1 ? 0.4 : 1 }} />
            </div>

            <div className="fullscreen-volume">
              {volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={volume}
                onChange={handleVolumeChange}
                style={{ width: '100%', cursor: 'pointer', background: `linear-gradient(to right, #1DB954 0%, #1DB954 ${volume * 100}%, rgba(255,255,255,0.2) ${volume * 100}%, rgba(255,255,255,0.2) 100%)` }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
