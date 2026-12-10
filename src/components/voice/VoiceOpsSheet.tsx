import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Sparkles, Loader2, Send } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import { useApp } from '../../context/AppContext';
import type { VoiceOpsResult } from '../../types';
import { blobToDataUrl } from '../../utils/imageUtils';

interface SpeechRecognitionEventLike {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface WindowWithSpeech extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

interface VoiceOpsSheetProps {
  open: boolean;
  onClose: () => void;
}

export default function VoiceOpsSheet({ open, onClose }: VoiceOpsSheetProps) {
  const { applyVoiceOps, addToast } = useApp();
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [recordingMode, setRecordingMode] = useState<'speech' | 'audio' | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const stopActiveCapture = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setListening(false);
    setRecordingMode(null);
  };

  useEffect(() => {
    if (!open) {
      stopActiveCapture();
    }
  }, [open]);

  const sendToVoiceParser = async (payload: { transcript?: string; audioBase64?: string }) => {
    setProcessing(true);
    try {
      const res = await fetch('/api/ai/voice-ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as Partial<VoiceOpsResult> & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not parse voice log.');

      const suiteUpdates = json.suiteUpdates || [];
      const inventoryDeductions = json.inventoryDeductions || [];

      if (suiteUpdates.length === 0 && inventoryDeductions.length === 0) {
        if (json.transcript) setTranscript(json.transcript);
        addToast('No matching suites or inventory items detected — edit and retry', 'info');
        return;
      }

      await applyVoiceOps({
        suiteUpdates,
        inventoryDeductions,
        summary: json.summary || 'Voice log applied to Suites and Shelf Stock.',
        hmacSig: json.hmacSig,
        hmacExp: json.hmacExp,
      });
      setTranscript('');
      onClose();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Voice ops processing failed', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const toggleMic = async () => {
    if (listening) {
      if (recordingMode === 'audio' && mediaRecorderRef.current) {
        mediaRecorderRef.current.stop();
        setListening(false);
        setRecordingMode(null);
      } else {
        stopActiveCapture();
      }
      return;
    }

    const speechWindow = window as unknown as WindowWithSpeech;
    const SpeechRecognitionCtor =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (SpeechRecognitionCtor) {
      try {
        const recognition = new SpeechRecognitionCtor();
        recognition.lang = 'en-US';
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i++) {
            combined += `${event.results[i][0].transcript} `;
          }
          setTranscript(combined.trim());
        };
        recognition.onerror = () => {
          setListening(false);
          setRecordingMode(null);
        };
        recognition.onend = () => {
          setListening(false);
          setRecordingMode(null);
        };
        recognitionRef.current = recognition;
        recognition.start();
        setListening(true);
        setRecordingMode('speech');
        return;
      } catch {
        // Fall through to MediaRecorder audio capture
      }
    }

    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        audioChunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(audioChunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          if (blob.size > 0) {
            const audioBase64 = await blobToDataUrl(blob);
            await sendToVoiceParser({ audioBase64 });
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setListening(true);
        setRecordingMode('audio');
        return;
      } catch {
        addToast('Microphone permission denied — type your voice log below', 'info');
        return;
      }
    }

    addToast('Microphone unavailable — type your log directly below', 'info');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transcript.trim() || processing) return;
    stopActiveCapture();
    await sendToVoiceParser({ transcript: transcript.trim() });
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Hands-Free Voice Ops Log"
      subtitle="Speak naturally to update Cat Suites and deduct Shelf Stock in one step"
    >
      <div className="flex flex-col items-center gap-3 py-2">
        <button
          type="button"
          onClick={toggleMic}
          disabled={processing}
          className={`w-16 h-16 rounded-full flex items-center justify-center transition-all spring-press shadow-lg ${
            listening
              ? 'bg-red-600 text-white ring-4 ring-red-500/25'
              : 'bg-[#FC8019] hover:bg-[#E56E0C] text-white shadow-[#FC8019]/30'
          }`}
          aria-label={listening ? 'Stop recording' : 'Start voice capture'}
        >
          {listening ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
        </button>

        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 text-center">
          {listening
            ? recordingMode === 'audio'
              ? 'Recording audio... tap again to send to Gemini'
              : 'Listening... tap to stop and review'
            : 'Tap microphone to speak or type your shift log below'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          rows={3}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder='e.g., "Fed Suite 1 and Suite 2, and used 2 bags of Bentonite Litter"'
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
        />

        <button
          type="button"
          onClick={() =>
            setTranscript(
              'Fed Suite 1 and cleaned litter in Suite 2, and used 1 bag of Bentonite Litter'
            )
          }
          className="text-left text-xs font-semibold text-[#FC8019] hover:underline"
        >
          Try sample: &ldquo;Fed Suite 1 and cleaned litter in Suite 2, and used 1 bag of Bentonite
          Litter&rdquo;
        </button>

        <button
          type="submit"
          disabled={processing || !transcript.trim()}
          className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 spring-press"
        >
          {processing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Parsing actions with Gemini...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-[#FC8019]" />
              <Send className="w-4 h-4" />
              Apply Voice Ops Log
            </>
          )}
        </button>
      </form>
    </BottomSheet>
  );
}
