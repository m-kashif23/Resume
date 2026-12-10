"use client";

import { useEffect, useRef, useState } from "react";
import { RECORDING_LIMIT } from "@/lib/schemas/uploads";

type Recording = { id: string; blob: Blob; mime: "audio/webm" | "audio/mp4"; durationMs: number };
export type { Recording };

type Capture = {
  recorder: MediaRecorder;
  stream: MediaStream;
  context?: AudioContext;
  cancelled: boolean;
  timer?: number;
  limit?: number;
};

function release(capture: Capture) {
  clearInterval(capture.timer);
  clearTimeout(capture.limit);
  capture.stream.getTracks().forEach((track) => track.stop());
  if (capture.context && capture.context.state !== "closed") void capture.context.close().catch(() => undefined);
}

export function useRecorder(onComplete: (recording: Recording) => void) {
  const capture = useRef<Capture | null>(null);
  const mounted = useRef(false);
  const startCount = useRef(0);
  const [time, setTime] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(33).fill(7));
  const [recording, setRecording] = useState(false);

  function stop() {
    const current = capture.current;
    if (current?.recorder.state === "recording") current.recorder.stop();
  }

  function cancel() {
    startCount.current++;
    const current = capture.current;
    if (!current) return;
    current.cancelled = true;
    stop();
    release(current);
    capture.current = null;
    setRecording(false);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const current = capture.current;
      if (!current) return;
      current.cancelled = true;
      if (current.recorder.state === "recording") current.recorder.stop();
      release(current);
    };
  }, []);

  async function start(onError: (message: string) => void) {
    const attempt = ++startCount.current;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      onError("Microphone recording is unavailable here. You can type the note instead.");
      return;
    }
    let stream: MediaStream | undefined;
    try {
      const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"];
      const mimeType = types.find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("Unsupported recorder formats");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current || startCount.current !== attempt) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      let recorder: MediaRecorder;
      try { recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 96_000 }); }
      catch { recorder = new MediaRecorder(stream, { mimeType }); }

      const active: Capture = { recorder, stream, cancelled: false };
      capture.current = active;
      const chunks: Blob[] = [];
      const started = performance.now();
      const mime = mimeType.startsWith("audio/mp4") ? "audio/mp4" : "audio/webm";
      let analyser: AnalyserNode | undefined;
      const samples = new Uint8Array(256);
      try {
        const AudioContextClass = window.AudioContext ||
          (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioContextClass) {
          active.context = new AudioContextClass();
          analyser = active.context.createAnalyser();
          analyser.fftSize = samples.length;
          active.context.createMediaStreamSource(stream).connect(analyser);
          void active.context.resume().catch(() => undefined);
        }
      } catch { /* Recording can continue without an analyser. */ }
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => {
        active.cancelled = true;
        release(active);
        capture.current = null;
        setRecording(false);
        onError("Recording stopped unexpectedly. You can try again or type the note.");
      };
      recorder.onstop = () => {
        release(active);
        if (capture.current === active) {
          capture.current = null;
          setRecording(false);
        }
        if (!mounted.current || active.cancelled) return;
        const blob = new Blob(chunks, { type: mime });
        if (!blob.size) { onError("No audio was captured. Record again or type the note."); return; }
        onComplete({ id: crypto.randomUUID(), blob, mime, durationMs: Math.min(RECORDING_LIMIT, Math.round(performance.now() - started)) });
      };
      recorder.start(250);
      setTime(0);
      setRecording(true);
      setLevels(Array(33).fill(7));
      active.limit = window.setTimeout(stop, RECORDING_LIMIT);
      active.timer = window.setInterval(() => {
        setTime(Math.min(RECORDING_LIMIT, performance.now() - started));
        if (!analyser) return;
        analyser.getByteTimeDomainData(samples);
        const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value - 128)), 0);
        setLevels((current) => [...current.slice(1), Math.min(95, 6 + peak * 1.35)]);
      }, 70);
    } catch (error) {
      if (capture.current) { release(capture.current); capture.current = null; }
      else stream?.getTracks().forEach((track) => track.stop());
      if (!mounted.current || startCount.current !== attempt) return;
      onError(error instanceof DOMException && error.name === "NotAllowedError"
        ? "Microphone access was denied. Type the note or allow the microphone and try again."
        : "The microphone could not start. You can type the note instead.");
    }
  }

  return { recording, time, levels, start, stop, cancel };
}
