import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { formatDuration } from '../utils.js';

function makeWaveform(seed = '', count = 28) {
  let h = 1;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const bars = [];
  for (let i = 0; i < count; i += 1) {
    h = (h * 1103515245 + 12345) >>> 0;
    const val = 28 + ((h >> 16) % 72);
    bars.push(val);
  }
  return bars;
}

export default function VoicePlayer({ src, durationSec, id }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(durationSec || 0);
  const [speed, setSpeed] = useState(1);

  const bars = useMemo(() => makeWaveform(id || src || 'voice'), [id, src]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => {
      setCurrent(audio.currentTime);
      const d = audio.duration && Number.isFinite(audio.duration) ? audio.duration : durationSec || 1;
      setProgress(Math.min(1, audio.currentTime / d));
    };
    const onLoaded = () => {
      if (audio.duration && Number.isFinite(audio.duration)) setDuration(audio.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      setCurrent(0);
    };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('ended', onEnded);
    };
  }, [durationSec]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.playbackRate = speed;
      audio.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const seek = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const audio = audioRef.current;
    if (!audio) return;
    const d = audio.duration && Number.isFinite(audio.duration) ? audio.duration : duration || durationSec || 0;
    if (d > 0) {
      audio.currentTime = ratio * d;
      setProgress(ratio);
      setCurrent(audio.currentTime);
    }
  };

  return (
    <div className="voice-player">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button type="button" className="voice-play-btn" onClick={togglePlay} aria-label="Воспроизвести голосовое">
        {playing ? <Pause size={18} fill="#fff" /> : <Play size={18} fill="#fff" style={{ marginLeft: 2 }} />}
      </button>
      <div className="voice-track">
        <div className="voice-bars" onClick={seek}>
          {bars.map((h, i) => {
            const played = i / bars.length <= progress;
            return <div key={i} className={`voice-bar ${played ? 'played' : ''}`} style={{ height: `${h}%` }} />;
          })}
        </div>
        <div className="voice-bottom">
          <span>{formatDuration(playing || current > 0 ? current : duration)}</span>
          <button type="button" className="voice-speed" onClick={cycleSpeed}>
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
