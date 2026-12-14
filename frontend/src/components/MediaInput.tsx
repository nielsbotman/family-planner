import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "../lib/api";

/** Upload a photo (e.g. of *our* toothbrush). On a phone this opens the camera. */
export function PhotoInput({ value, onChange }: { value: string | null; onChange: (url: string | null) => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      onChange((await api.upload(file, file.name)).url);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      {value && <img src={value} alt="" className="h-12 w-12 rounded object-cover" />}
      <label className="cursor-pointer rounded bg-slate-100 px-3 py-2 text-sm">
        📷 {busy ? "…" : t("form.photo")}
        <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
      </label>
      {value && (
        <button type="button" className="text-sm text-red-600" onClick={() => onChange(null)}>
          {t("form.removeMedia")}
        </button>
      )}
    </div>
  );
}

/** Record a parent's voice for a step: a familiar voice works better for toddlers than text-to-speech. */
export function VoiceInput({ value, onChange }: { value: string | null; onChange: (url: string | null) => void }) {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);

  const start = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: rec.mimeType });
      const ext = rec.mimeType.includes("mp4") ? "m4a" : rec.mimeType.includes("ogg") ? "ogg" : "webm";
      onChange((await api.upload(blob, `voice.${ext}`)).url);
    };
    rec.start();
    recorder.current = rec;
    setRecording(true);
  };

  const stop = () => {
    recorder.current?.stop();
    setRecording(false);
  };

  return (
    <div className="flex items-center gap-2">
      {recording ? (
        <button type="button" className="rounded bg-red-500 px-3 py-2 text-sm text-white" onClick={stop}>⏹ {t("form.stop")}</button>
      ) : (
        <button type="button" className="rounded bg-slate-100 px-3 py-2 text-sm" onClick={start}>🎙️ {t("form.record")}</button>
      )}
      {value && !recording && (
        <>
          <button type="button" className="rounded bg-slate-100 px-3 py-2 text-sm" onClick={() => new Audio(value).play()}>▶️ {t("form.play")}</button>
          <button type="button" className="text-sm text-red-600" onClick={() => onChange(null)}>{t("form.removeMedia")}</button>
        </>
      )}
    </div>
  );
}
