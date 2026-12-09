import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AppWindow,
  ArrowLeft,
  Camera,
  Check,
  Circle,
  Clipboard,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  Globe,
  Keyboard,
  Link2,
  Maximize2,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  Smartphone,
  Square,
  StopCircle,
  Trash2,
  Usb,
  Video,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  Wrench,
  XCircle,
} from 'lucide-react';
import { t } from '../lib/i18n';
import {
  downloadBase64File,
  formatBytes,
  formatDuration,
  MAX_TRANSFER_BYTES,
  readFileAsBase64,
} from '../lib/fileUtils';
import type {
  ClipboardMessage,
  ConnectionMode,
  ControlEvent,
  DeviceInfo,
  HardwareAction,
  Language,
  MobileAppItem,
  RecordedClip,
  SignalingPayload,
  TransferredFile,
} from '../types/mirror';

interface PcMirrorWorkspaceProps {
  lang: Language;
  roomCode: string;
  onRefreshRoomCode: () => void;
  onOpenPhoneMode: () => void;
  onOpenAdbGuide: () => void;
}

type SidePanelTab = 'connect' | 'apps' | 'files' | 'tools';

interface TouchFeedback {
  id: string;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  kind: 'tap' | 'swipe';
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export function PcMirrorWorkspace({
  lang,
  roomCode,
  onRefreshRoomCode,
  onOpenPhoneMode,
  onOpenAdbGuide,
}: PcMirrorWorkspaceProps) {
  const strings = t(lang).mirror;

  const [mode, setMode] = useState<ConnectionMode>('wireless');
  const [panelTab, setPanelTab] = useState<SidePanelTab>('connect');
  const [wsConnected, setWsConnected] = useState(false);
  const [mobileConnected, setMobileConnected] = useState(false);
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [hasVideoStream, setHasVideoStream] = useState(false);
  const [frameImageUrl, setFrameImageUrl] = useState<string | null>(null);

  // Local ADB Bridge state
  const [adbUrl, setAdbUrl] = useState('ws://127.0.0.1:8765');
  const [adbStatus, setAdbStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [adbError, setAdbError] = useState<string | null>(null);

  // Mobile App Control state
  const [apps, setApps] = useState<MobileAppItem[]>([]);
  const [appSearch, setAppSearch] = useState('');

  // Two-Way File Transfer state
  const [files, setFiles] = useState<TransferredFile[]>([]);
  const [sendingFile, setSendingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Screen Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordings, setRecordings] = useState<RecordedClip[]>([]);

  // Interactive Controls state
  const [landscape, setLandscape] = useState(false);
  const [keyboardCapture, setKeyboardCapture] = useState(false);
  const [muted, setMuted] = useState(true);
  const [textInput, setTextInput] = useState('');
  const [clipboardInput, setClipboardInput] = useState('');
  const [receivedClipboard, setReceivedClipboard] = useState<ClipboardMessage | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [events, setEvents] = useState<ControlEvent[]>([]);
  const [touchFeedback, setTouchFeedback] = useState<TouchFeedback[]>([]);

  const stageRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameImgRef = useRef<HTMLImageElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const adbWsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordRafRef = useRef<number | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartTimeRef = useRef<number>(0);

  const dragStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastMoveSentRef = useRef<number>(0);

  const mobileLink =
    typeof window !== 'undefined' && roomCode
      ? `${window.location.origin}/?mode=mobile&code=${roomCode}`
      : '';

  const relayCommand =
    typeof window !== 'undefined' && roomCode
      ? `node pc-adb-bridge.mjs --relay ${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws --code ${roomCode}`
      : '';

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Generate QR code whenever roomCode changes
  useEffect(() => {
    if (!mobileLink) return;
    QRCode.toDataURL(mobileLink, {
      width: 164,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [mobileLink]);

  const recordingsRef = useRef<RecordedClip[]>([]);
  useEffect(() => {
    recordingsRef.current = recordings;
  }, [recordings]);

  // Revoke recording object URLs only on unmount
  useEffect(() => {
    return () => {
      recordingsRef.current.forEach((clip) => URL.revokeObjectURL(clip.url));
    };
  }, []);

  const cleanupPeerConnection = useCallback(() => {
    if (dataChannelRef.current) {
      dataChannelRef.current.close();
      dataChannelRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setHasVideoStream(false);
  }, []);

  const ensurePeerConnection = useCallback(
    (ws: WebSocket) => {
      if (pcRef.current) return pcRef.current;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      pc.onicecandidate = (e) => {
        if (e.candidate && ws.readyState === WebSocket.OPEN) {
          const payload: SignalingPayload = {
            type: 'signal',
            roomCode,
            data: { candidate: e.candidate.toJSON() },
          };
          ws.send(JSON.stringify(payload));
        }
      };

      pc.ontrack = (e) => {
        if (videoRef.current && e.streams[0]) {
          videoRef.current.srcObject = e.streams[0];
          videoRef.current.play().catch(() => {});
          setHasVideoStream(true);
        }
      };

      pc.ondatachannel = (e) => {
        const channel = e.channel;
        dataChannelRef.current = channel;
        channel.onmessage = (msgEv) => {
          try {
            const parsed = JSON.parse(msgEv.data);
            if (parsed.type === 'clipboard' && parsed.payload) {
              setReceivedClipboard(parsed.payload);
            }
          } catch {
            // Ignore malformed messages
          }
        };
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setHasVideoStream(false);
        }
      };

      return pc;
    },
    [roomCode]
  );

  // Connect to real-time WebSocket signaling & relay server (works over Wi-Fi AND Internet)
  useEffect(() => {
    if (mode !== 'wireless' || !/^[A-Z0-9]{6}$/.test(roomCode)) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      const joinMsg: SignalingPayload = {
        type: 'join',
        roomCode,
        role: 'pc',
      };
      ws.send(JSON.stringify(joinMsg));
    };

    ws.onmessage = async (event) => {
      let msg: SignalingPayload;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'room-status') {
        setMobileConnected(msg.mobileConnected);
        if (msg.deviceInfo) {
          setDeviceInfo(msg.deviceInfo);
        } else if (!msg.mobileConnected) {
          setDeviceInfo(null);
          setFrameImageUrl(null);
          setApps([]);
          cleanupPeerConnection();
        }
      } else if (msg.type === 'device-info') {
        setDeviceInfo(msg.deviceInfo);
      } else if (msg.type === 'peer-left' && msg.role === 'mobile') {
        setMobileConnected(false);
        setDeviceInfo(null);
        setFrameImageUrl(null);
        setApps([]);
        cleanupPeerConnection();
      } else if (msg.type === 'frame') {
        if (
          typeof msg.imageDataUrl === 'string' &&
          (msg.imageDataUrl.startsWith('data:image/jpeg;base64,') ||
            msg.imageDataUrl.startsWith('data:image/png;base64,'))
        ) {
          setFrameImageUrl(msg.imageDataUrl);
        }
      } else if (msg.type === 'app-list' && Array.isArray(msg.apps)) {
        setApps(msg.apps);
      } else if (msg.type === 'file-transfer' && msg.file) {
        setFiles((prev) => [msg.file, ...prev].slice(0, 30));
        showToast(strings.filesReceivedToast);
      } else if (msg.type === 'clipboard') {
        setReceivedClipboard(msg.payload);
      } else if (msg.type === 'signal') {
        const pc = ensurePeerConnection(ws);
        try {
          if (msg.data.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.data.sdp));
            if (msg.data.sdp.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              const answerPayload: SignalingPayload = {
                type: 'signal',
                roomCode,
                data: { sdp: pc.localDescription?.toJSON() },
              };
              ws.send(JSON.stringify(answerPayload));
            }
          } else if (msg.data.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.data.candidate));
          }
        } catch {
          // Handled via WS frame fallback
        }
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      setMobileConnected(false);
      cleanupPeerConnection();
    };

    return () => {
      ws.close();
      wsRef.current = null;
      cleanupPeerConnection();
    };
  }, [mode, roomCode, cleanupPeerConnection, ensurePeerConnection, showToast, strings.filesReceivedToast]);

  // Cleanup local ADB socket on unmount or mode switch
  useEffect(() => {
    if (mode === 'wireless' && adbWsRef.current) {
      adbWsRef.current.close();
      adbWsRef.current = null;
      setAdbStatus('disconnected');
      setFrameImageUrl(null);
      setApps([]);
    }
  }, [mode]);

  useEffect(() => {
    return () => {
      if (adbWsRef.current) {
        adbWsRef.current.close();
        adbWsRef.current = null;
      }
    };
  }, []);

  const connectLocalAdb = () => {
    setAdbError(null);
    if (adbWsRef.current) {
      adbWsRef.current.close();
      adbWsRef.current = null;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(adbUrl.trim());
    } catch {
      setAdbStatus('error');
      setAdbError(strings.adbNotRunning);
      return;
    }
    if (
      (parsedUrl.protocol !== 'ws:' && parsedUrl.protocol !== 'wss:') ||
      (parsedUrl.hostname !== '127.0.0.1' && parsedUrl.hostname !== 'localhost')
    ) {
      setAdbStatus('error');
      setAdbError('Only local ws://127.0.0.1 or ws://localhost ADB bridges are permitted.');
      return;
    }

    setAdbStatus('connecting');
    const ws = new WebSocket(parsedUrl.toString());
    adbWsRef.current = ws;

    ws.onopen = () => {
      setAdbStatus('connected');
      setAdbError(null);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'device-info' && msg.deviceInfo) {
          setDeviceInfo(msg.deviceInfo);
        } else if (msg.type === 'app-list' && Array.isArray(msg.apps)) {
          setApps(msg.apps);
        } else if (
          msg.type === 'frame' &&
          typeof msg.imageDataUrl === 'string' &&
          (msg.imageDataUrl.startsWith('data:image/png;base64,') ||
            msg.imageDataUrl.startsWith('data:image/jpeg;base64,'))
        ) {
          setFrameImageUrl(msg.imageDataUrl);
        } else if (msg.type === 'error' && msg.message) {
          setAdbError(msg.message);
        }
      } catch {
        // Ignore invalid JSON
      }
    };

    ws.onerror = () => {
      setAdbStatus('error');
      setAdbError(strings.adbNotRunning);
    };

    ws.onclose = () => {
      setAdbStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
      setFrameImageUrl(null);
      setApps([]);
    };
  };

  const disconnectLocalAdb = () => {
    if (adbWsRef.current) {
      adbWsRef.current.close();
      adbWsRef.current = null;
    }
    setAdbStatus('disconnected');
    setDeviceInfo(null);
    setFrameImageUrl(null);
    setApps([]);
  };

  const isLiveSession =
    (mode === 'wireless' && mobileConnected) || (mode === 'adb' && adbStatus === 'connected');

  const sendActiveMessage = useCallback(
    (payload: SignalingPayload) => {
      if (mode === 'adb') {
        if (adbWsRef.current && adbWsRef.current.readyState === WebSocket.OPEN) {
          adbWsRef.current.send(JSON.stringify(payload));
          return true;
        }
        return false;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(payload));
        return true;
      }
      return false;
    },
    [mode]
  );

  const dispatchControlEvent = useCallback(
    (partial: Omit<ControlEvent, 'id' | 'timestamp'>, logEvent = true) => {
      const controlEvent: ControlEvent = {
        ...partial,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
      };

      if (mode === 'adb') {
        if (adbWsRef.current && adbWsRef.current.readyState === WebSocket.OPEN) {
          adbWsRef.current.send(JSON.stringify({ type: 'control', event: controlEvent }));
        }
      } else {
        const payload: SignalingPayload = {
          type: 'control',
          roomCode,
          event: controlEvent,
        };
        if (dataChannelRef.current && dataChannelRef.current.readyState === 'open') {
          dataChannelRef.current.send(JSON.stringify(payload));
        } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify(payload));
        }
      }

      if (logEvent && controlEvent.kind !== 'pointer-move') {
        setEvents((prev) => [controlEvent, ...prev].slice(0, 30));
      }
    },
    [mode, roomCode]
  );

  // Mobile App Control: Refresh, Open, Close
  const sendAppAction = (action: 'open' | 'close' | 'list', packageName?: string) => {
    if (!isLiveSession) return;
    sendActiveMessage({
      type: 'app-action',
      roomCode: roomCode || 'LOCAL0',
      payload: { action, packageName },
    });
  };

  // File Transfer: Send file from PC to Mobile
  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked || !isLiveSession) return;
    setFileError(null);

    if (picked.size > MAX_TRANSFER_BYTES) {
      setFileError(
        lang === 'bn'
          ? 'ফাইলটির আকার ১০ MB-এর বেশি। অনুগ্রহ করে ১০ MB বা তার কম আকারের ফাইল বেছে নিন।'
          : 'File exceeds the 10 MB limit. Please choose a smaller file.'
      );
      return;
    }

    setSendingFile(true);
    try {
      const dataBase64 = await readFileAsBase64(picked);
      const transfer: TransferredFile = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: picked.name,
        mimeType: picked.type || 'application/octet-stream',
        size: picked.size,
        dataBase64,
        from: 'pc',
        timestamp: Date.now(),
      };
      const ok = sendActiveMessage({
        type: 'file-transfer',
        roomCode: roomCode || 'LOCAL0',
        file: transfer,
      });
      if (ok) {
        setFiles((prev) => [transfer, ...prev].slice(0, 30));
        showToast(strings.filesSentToast);
      }
    } catch {
      setFileError(lang === 'bn' ? 'ফাইল পড়া যায়নি।' : 'Could not read selected file.');
    } finally {
      setSendingFile(false);
    }
  };

  // Screen Recording (WebM) supporting BOTH WebRTC <video> AND ADB/WS <img> frames
  const stopRecording = useCallback(() => {
    if (recordRafRef.current) {
      cancelAnimationFrame(recordRafRef.current);
      recordRafRef.current = null;
    }
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      if (recordRafRef.current) cancelAnimationFrame(recordRafRef.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    };
  }, []);

  const startRecording = () => {
    if (!hasVideoStream && !frameImageUrl) return;
    if (typeof MediaRecorder === 'undefined') {
      showToast('MediaRecorder is not supported in this browser.');
      return;
    }

    const recCanvas = document.createElement('canvas');
    if (hasVideoStream && videoRef.current && videoRef.current.videoWidth > 0) {
      recCanvas.width = videoRef.current.videoWidth;
      recCanvas.height = videoRef.current.videoHeight;
    } else if (frameImgRef.current && frameImgRef.current.naturalWidth > 0) {
      recCanvas.width = frameImgRef.current.naturalWidth;
      recCanvas.height = frameImgRef.current.naturalHeight;
    } else {
      recCanvas.width = 720;
      recCanvas.height = 1280;
    }

    const ctx = recCanvas.getContext('2d');
    if (!ctx) return;

    const drawFrame = () => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, recCanvas.width, recCanvas.height);
      if (videoRef.current && videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
        ctx.drawImage(videoRef.current, 0, 0, recCanvas.width, recCanvas.height);
      } else if (frameImgRef.current && frameImgRef.current.complete && frameImgRef.current.naturalWidth > 0) {
        ctx.drawImage(frameImgRef.current, 0, 0, recCanvas.width, recCanvas.height);
      }
      recordRafRef.current = requestAnimationFrame(drawFrame);
    };
    drawFrame();

    const canvasStream = recCanvas.captureStream(30);
    // Attach live audio track if WebRTC video stream includes audio
    const srcStream = videoRef.current?.srcObject as MediaStream | null;
    if (srcStream) {
      srcStream.getAudioTracks().forEach((audioTrack) => {
        canvasStream.addTrack(audioTrack);
      });
    }

    const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    const recorder = supportedMime
      ? new MediaRecorder(canvasStream, { mimeType: supportedMime })
      : new MediaRecorder(canvasStream);

    recordChunksRef.current = [];
    recordStartTimeRef.current = Date.now();
    setRecordingSec(0);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      canvasStream.getTracks().forEach((tr) => tr.stop());
      const blob = new Blob(recordChunksRef.current, { type: supportedMime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const durationSec = Math.max(1, Math.round((Date.now() - recordStartTimeRef.current) / 1000));
      const clipName = `mirrordesk-rec-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.webm`;

      const clip: RecordedClip = {
        id: `${Date.now()}`,
        name: clipName,
        url,
        durationSec,
        size: blob.size,
        createdAt: Date.now(),
      };
      setRecordings((prev) => [clip, ...prev].slice(0, 15));

      // Trigger automatic download right away
      const a = document.createElement('a');
      a.href = url;
      a.download = clipName;
      a.click();
      showToast(strings.recordingSaved);
    };

    mediaRecorderRef.current = recorder;
    recorder.start(500);
    setIsRecording(true);

    recordTimerRef.current = window.setInterval(() => {
      setRecordingSec(Math.floor((Date.now() - recordStartTimeRef.current) / 1000));
    }, 500);
  };

  // PC Keyboard capture listener
  useEffect(() => {
    if (!keyboardCapture || !isLiveSession) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        dispatchControlEvent({ kind: 'hardware', action: 'backspace' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        dispatchControlEvent({ kind: 'hardware', action: 'enter' });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        dispatchControlEvent({ kind: 'hardware', action: 'back' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        dispatchControlEvent({ kind: 'hardware', action: 'dpad_up' });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        dispatchControlEvent({ kind: 'hardware', action: 'dpad_down' });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        dispatchControlEvent({ kind: 'hardware', action: 'dpad_left' });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        dispatchControlEvent({ kind: 'hardware', action: 'dpad_right' });
      } else if (e.key.length === 1) {
        e.preventDefault();
        dispatchControlEvent({ kind: 'text', text: e.key });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [keyboardCapture, isLiveSession, dispatchControlEvent]);

  const getNormalizedCoords = (e: React.PointerEvent | React.WheelEvent) => {
    const el = screenRef.current;
    if (!el) return { x: 0.5, y: 0.5 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
  };

  const addTouchFeedback = (fb: TouchFeedback) => {
    setTouchFeedback((prev) => [...prev, fb]);
    window.setTimeout(() => {
      setTouchFeedback((prev) => prev.filter((item) => item.id !== fb.id));
    }, 450);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!isLiveSession) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getNormalizedCoords(e);
    dragStartRef.current = { x, y, time: Date.now() };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isLiveSession) return;
    const now = Date.now();
    if (now - lastMoveSentRef.current < 45) return;
    lastMoveSentRef.current = now;
    const { x, y } = getNormalizedCoords(e);
    dispatchControlEvent({ kind: 'pointer-move', x, y }, false);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isLiveSession || !dragStartRef.current) return;
    const start = dragStartRef.current;
    dragStartRef.current = null;
    const end = getNormalizedCoords(e);
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    const durationMs = Math.max(60, Math.min(1400, Date.now() - start.time));

    if (dist < 0.025) {
      dispatchControlEvent({ kind: 'tap', x: end.x, y: end.y });
      addTouchFeedback({ id: `${Date.now()}`, x: end.x, y: end.y, kind: 'tap' });
    } else {
      dispatchControlEvent({
        kind: 'swipe',
        x: start.x,
        y: start.y,
        x2: end.x,
        y2: end.y,
        durationMs,
      });
      addTouchFeedback({
        id: `${Date.now()}`,
        x: start.x,
        y: start.y,
        x2: end.x,
        y2: end.y,
        kind: 'swipe',
      });
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!isLiveSession) return;
    const { x, y } = getNormalizedCoords(e);
    dispatchControlEvent({ kind: 'scroll', x, y, deltaY: Math.round(e.deltaY) });
  };

  const triggerHardware = (action: HardwareAction) => {
    if (!isLiveSession) return;
    dispatchControlEvent({ kind: 'hardware', action });
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || !isLiveSession) return;
    dispatchControlEvent({ kind: 'text', text: trimmed });
    setTextInput('');
  };

  const handleSendClipboard = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = clipboardInput.trim();
    if (!trimmed || mode !== 'wireless' || !mobileConnected) return;
    const payload: SignalingPayload = {
      type: 'clipboard',
      roomCode,
      payload: { text: trimmed, from: 'pc', timestamp: Date.now() },
    };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      setClipboardInput('');
      showToast(strings.copied);
    }
  };

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API blocked
    }
  };

  const handleScreenshot = () => {
    const canvas = document.createElement('canvas');
    if (hasVideoStream && videoRef.current && videoRef.current.videoWidth > 0) {
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `mirrordesk-${Date.now()}.png`;
      a.click();
      showToast(strings.screenshotSaved);
    } else if (frameImageUrl) {
      const a = document.createElement('a');
      a.href = frameImageUrl;
      a.download = `mirrordesk-${Date.now()}.png`;
      a.click();
      showToast(strings.screenshotSaved);
    }
  };

  const handleFullscreen = () => {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      stageRef.current.requestFullscreen().catch(() => {});
    }
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const filteredApps = apps.filter(
    (app) =>
      app.name.toLowerCase().includes(appSearch.toLowerCase()) ||
      app.packageName.toLowerCase().includes(appSearch.toLowerCase())
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_400px] gap-6 items-start">
      {/* Dominant Focal Anchor: Phone Mirroring Hardware Stage */}
      <section
        ref={stageRef}
        className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center min-h-[700px] relative"
      >
        {/* Top Stage Utility Bar */}
        <div className="w-full flex flex-wrap items-center justify-between gap-3 pb-5 mb-6 border-b border-slate-100">
          <div className="flex items-center gap-2.5 text-sm min-w-0">
            {isLiveSession && (
              <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
            )}
            <span className="font-semibold text-slate-900 truncate">
              {isLiveSession
                ? deviceInfo?.model || strings.statusConnected
                : mode === 'adb' && adbStatus === 'connecting'
                ? strings.statusConnecting
                : strings.statusWaiting}
            </span>
            {deviceInfo && (
              <>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-slate-500 font-mono text-xs tabular-nums">
                  {deviceInfo.width} × {deviceInfo.height}
                </span>
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-slate-500 text-xs hidden sm:inline">{deviceInfo.platform}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Keyboard Capture Toggle */}
            <button
              type="button"
              onClick={() => setKeyboardCapture((prev) => !prev)}
              disabled={!isLiveSession}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed ${
                keyboardCapture && isLiveSession
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
              title={strings.keyboardHint}
            >
              <Keyboard className="w-3.5 h-3.5" />
              {keyboardCapture ? strings.keyboardCaptureOn : strings.keyboardCaptureOff}
            </button>

            {/* Screen Recorder Button */}
            {isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 border border-red-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>{strings.recordStop}</span>
                <span className="font-mono ml-0.5">{formatDuration(recordingSec)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={!hasVideoStream && !frameImageUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <Video className="w-3.5 h-3.5 text-red-600" />
                {strings.recordStart}
              </button>
            )}

            {/* Screenshot Button */}
            <button
              type="button"
              onClick={handleScreenshot}
              disabled={!hasVideoStream && !frameImageUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Camera className="w-3.5 h-3.5" />
              {strings.hw.screenshot}
            </button>
          </div>
        </div>

        {/* Phone Frame + Vertical Hardware Control Rail */}
        <div className="flex flex-col md:flex-row items-center justify-center gap-5 w-full flex-1">
          <div
            className={`relative bg-slate-950 rounded-[36px] p-3 shadow-xl border border-slate-800 transition-all duration-200 select-none ${
              landscape ? 'w-full max-w-[660px] aspect-[19.5/9]' : 'w-[320px] sm:w-[340px] aspect-[9/19.2]'
            }`}
          >
            {!landscape && (
              <div
                className="w-20 h-4 bg-slate-950 rounded-b-xl absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center justify-center"
                aria-hidden="true"
              >
                <div className="w-8 h-1 rounded-full bg-slate-800" />
              </div>
            )}

            <div
              ref={screenRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onWheel={handleWheel}
              className={`relative w-full h-full rounded-[26px] overflow-hidden bg-slate-900 ${
                isLiveSession ? 'cursor-crosshair touch-none' : ''
              }`}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted={muted}
                className={`w-full h-full object-contain bg-black ${
                  hasVideoStream ? 'block' : 'hidden'
                }`}
              />

              {!hasVideoStream && frameImageUrl && (
                <img
                  ref={frameImgRef}
                  src={frameImageUrl}
                  alt="Mirrored mobile phone display"
                  draggable={false}
                  className="w-full h-full object-contain bg-black select-none pointer-events-none"
                />
              )}

              {!hasVideoStream && !frameImageUrl && (
                <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-slate-900 text-slate-100">
                  <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center mb-4">
                    <Smartphone className="w-6 h-6 text-blue-400" />
                  </div>
                  <h3 className="text-base font-semibold text-white mb-2">
                    {isLiveSession ? strings.statusConnected : strings.waitingTitle}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed mb-5 max-w-[240px]">
                    {strings.waitingDesc}
                  </p>

                  {mode === 'wireless' && qrDataUrl && (
                    <div className="bg-white p-2.5 rounded-xl mb-4">
                      <img src={qrDataUrl} alt="QR Code to pair phone" className="w-32 h-32 block" />
                    </div>
                  )}

                  {mode === 'wireless' && (
                    <div className="font-mono text-xl font-semibold tracking-[0.22em] text-blue-400 tabular-nums">
                      {roomCode || '------'}
                    </div>
                  )}
                </div>
              )}

              {touchFeedback.map((fb) =>
                fb.kind === 'tap' ? (
                  <span
                    key={fb.id}
                    style={{ left: `${fb.x * 100}%`, top: `${fb.y * 100}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full border-2 border-blue-400 bg-blue-500/25 pointer-events-none z-30"
                  />
                ) : (
                  <svg
                    key={fb.id}
                    className="absolute inset-0 w-full h-full pointer-events-none z-30"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    <line
                      x1={fb.x * 100}
                      y1={fb.y * 100}
                      x2={(fb.x2 ?? fb.x) * 100}
                      y2={(fb.y2 ?? fb.y) * 100}
                      stroke="#60a5fa"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                )
              )}
            </div>
          </div>

          {/* Android Hardware Navigation & Utility Rail */}
          <div className="flex md:flex-col items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl p-2">
            {[
              { action: 'back' as HardwareAction, icon: ArrowLeft, label: strings.hw.back },
              { action: 'home' as HardwareAction, icon: Circle, label: strings.hw.home },
              { action: 'recents' as HardwareAction, icon: Square, label: strings.hw.recents },
              { action: 'volume_up' as HardwareAction, icon: Volume2, label: strings.hw.volUp },
              { action: 'volume_down' as HardwareAction, icon: Volume1, label: strings.hw.volDown },
              { action: 'power' as HardwareAction, icon: Power, label: strings.hw.power },
            ].map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.action}
                  type="button"
                  onClick={() => triggerHardware(btn.action)}
                  disabled={!isLiveSession}
                  title={btn.label}
                  aria-label={btn.label}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:bg-white hover:text-blue-600 hover:border-slate-200 border border-transparent transition-colors disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}

            <div className="w-px h-6 md:w-6 md:h-px bg-slate-200 my-1" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setLandscape((prev) => !prev)}
              title={strings.hw.rotate}
              aria-label={strings.hw.rotate}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:bg-white hover:text-blue-600 border border-transparent transition-colors cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              disabled={!hasVideoStream}
              title={strings.hw.audio}
              aria-label={strings.hw.audio}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:bg-white hover:text-blue-600 border border-transparent transition-colors disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              title={strings.hw.fullscreen}
              aria-label={strings.hw.fullscreen}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:bg-white hover:text-blue-600 border border-transparent transition-colors cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Direct PC Keyboard Text Dispatch Bar */}
        <form onSubmit={handleSendText} className="w-full max-w-xl mt-6 flex items-center gap-2">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            disabled={!isLiveSession}
            placeholder={strings.sendTextPlaceholder}
            className="flex-1 h-10 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!isLiveSession || !textInput.trim()}
            className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
            {strings.sendTextBtn}
          </button>
        </form>

        {toastMessage && (
          <div className="absolute bottom-5 right-5 bg-slate-900 text-white text-xs font-medium px-3.5 py-2 rounded-lg shadow-lg">
            {toastMessage}
          </div>
        )}
      </section>

      {/* Right Control Panel — Single Flat Structural Container with 4 Clean Tabs */}
      <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Panel Tab Switcher */}
        <div className="p-3 border-b border-slate-200 bg-slate-50/70">
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-200/70 rounded-lg">
            {[
              { id: 'connect' as SidePanelTab, label: strings.panelConnect, icon: Wifi },
              { id: 'apps' as SidePanelTab, label: strings.panelApps, icon: AppWindow },
              { id: 'files' as SidePanelTab, label: strings.panelFiles, icon: FolderOpen },
              { id: 'tools' as SidePanelTab, label: strings.panelTools, icon: Wrench },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = panelTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPanelTab(tab.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: CONNECT (Wi-Fi / Internet + Local ADB) */}
        {panelTab === 'connect' && (
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('wireless')}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'wireless'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                {strings.wirelessTab}
              </button>
              <button
                type="button"
                onClick={() => setMode('adb')}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'adb'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Usb className="w-3.5 h-3.5" />
                {strings.adbTab}
              </button>
            </div>

            {mode === 'wireless' ? (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span>{strings.pairingCodeLabel}</span>
                    <span>
                      {wsConnected
                        ? mobileConnected
                          ? strings.statusConnected
                          : strings.statusWaiting
                        : strings.statusConnecting}
                    </span>
                  </div>
                  <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
                    <span className="font-mono text-2xl font-semibold tracking-[0.22em] text-slate-900 tabular-nums">
                      {roomCode || '------'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => copyValue('code', roomCode)}
                        className="p-2 text-slate-600 hover:text-blue-600 rounded-md hover:bg-white transition-colors cursor-pointer"
                        title={strings.copyCode}
                      >
                        {copiedKey === 'code' ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onRefreshRoomCode}
                        className="p-2 text-slate-600 hover:text-blue-600 rounded-md hover:bg-white transition-colors cursor-pointer"
                        title="Generate new pairing code"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => copyValue('link', mobileLink)}
                    className="w-full h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedKey === 'link' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'link' ? strings.copied : strings.copyLink}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenPhoneMode}
                    className="w-full h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    {strings.tryPhoneMode}
                  </button>
                </div>

                {/* Internet Remote ADB Relay Command */}
                {relayCommand && (
                  <div className="pt-4 border-t border-slate-200 space-y-2">
                    <div className="text-xs font-medium text-slate-700">
                      {strings.remoteRelayHint}
                    </div>
                    <div className="bg-slate-950 text-slate-200 rounded-lg p-3 flex items-start justify-between gap-2">
                      <code className="text-[11px] font-mono break-all leading-relaxed">
                        {relayCommand}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyValue('relay', relayCommand)}
                        className="text-slate-400 hover:text-white shrink-0 p-1 cursor-pointer"
                        title="Copy Internet Relay command"
                      >
                        {copiedKey === 'relay' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenAdbGuide}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 cursor-pointer"
                    >
                      {strings.adbSetupLink}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    {strings.adbEndpointLabel}
                  </label>
                  <input
                    type="text"
                    value={adbUrl}
                    onChange={(e) => setAdbUrl(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                {adbStatus === 'connected' ? (
                  <button
                    type="button"
                    onClick={disconnectLocalAdb}
                    className="w-full h-10 px-4 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer"
                  >
                    {strings.adbDisconnect}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={connectLocalAdb}
                    disabled={adbStatus === 'connecting'}
                    className="w-full h-10 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {adbStatus === 'connecting' ? strings.statusConnecting : strings.adbConnect}
                  </button>
                )}

                {adbError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 leading-relaxed">
                    {adbError}
                  </p>
                )}

                <button
                  type="button"
                  onClick={onOpenAdbGuide}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 cursor-pointer"
                >
                  {strings.adbSetupLink}
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MOBILE APPS (Open & Close Mobile Apps) */}
        {panelTab === 'apps' && (
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{strings.appsTitle}</h3>
              <button
                type="button"
                disabled={!isLiveSession}
                onClick={() => sendAppAction('list')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {strings.appsRefresh}
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder={strings.appsSearchPlaceholder}
                className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {!isLiveSession || apps.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed py-6 text-center">
                {strings.appsEmpty}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {filteredApps.map((app) => (
                  <div
                    key={app.packageName}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-900 truncate">
                        <span className="truncate">{app.name}</span>
                        {app.running && (
                          <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                            · {strings.appsRunning}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {app.packageName}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => sendAppAction('open', app.packageName)}
                        className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        {strings.appsOpen}
                      </button>
                      <button
                        type="button"
                        onClick={() => sendAppAction('close', app.packageName)}
                        className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-red-50 hover:text-red-700 rounded-md transition-colors cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        {strings.appsClose}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: TWO-WAY FILE TRANSFER */}
        {panelTab === 'files' && (
          <div className="p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">{strings.filesTitle}</h3>

            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFilePick}
              className="hidden"
            />
            <button
              type="button"
              disabled={!isLiveSession || sendingFile}
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <FileUp className="w-4 h-4" />
              {sendingFile ? strings.filesSending : strings.filesPickBtn}
            </button>

            {fileError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                {fileError}
              </p>
            )}

            {files.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed py-6 text-center">
                {strings.filesEmpty}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {files.map((f) => (
                  <div key={f.id} className="py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">{f.name}</div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        <span>{f.from === 'pc' ? strings.filesFromPc : strings.filesFromMobile}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(f.size)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTime(f.timestamp)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadBase64File(f.name, f.mimeType, f.dataBase64)}
                      className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors shrink-0 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      {strings.filesDownload}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: TOOLS (Screen Recordings, Clipboard Sync, Live Event Log) */}
        {panelTab === 'tools' && (
          <div className="divide-y divide-slate-200">
            {/* Recordings List */}
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Video className="w-4 h-4 text-slate-500" />
                <span>{strings.recordingsTitle}</span>
              </div>
              {recordings.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">{strings.recordingsEmpty}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recordings.map((clip) => (
                    <div key={clip.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">{clip.name}</div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {formatDuration(clip.durationSec)} · {formatBytes(clip.size)}
                        </div>
                      </div>
                      <a
                        href={clip.url}
                        download={clip.name}
                        className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md shrink-0"
                      >
                        <Download className="w-3 h-3" />
                        {strings.downloadVideo}
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Two-Way Clipboard Sync */}
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Clipboard className="w-4 h-4 text-slate-500" />
                <span>{strings.clipboardTitle}</span>
              </div>

              <form onSubmit={handleSendClipboard} className="space-y-2">
                <textarea
                  rows={2}
                  value={clipboardInput}
                  onChange={(e) => setClipboardInput(e.target.value)}
                  disabled={mode !== 'wireless' || !mobileConnected}
                  placeholder={strings.clipboardPlaceholder}
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-50 resize-none"
                />
                <button
                  type="submit"
                  disabled={mode !== 'wireless' || !mobileConnected || !clipboardInput.trim()}
                  className="w-full h-9 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  {strings.clipboardSend}
                </button>
              </form>

              {receivedClipboard ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{strings.clipboardReceived}</span>
                    <button
                      type="button"
                      onClick={() => copyValue('clip', receivedClipboard.text)}
                      className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                    >
                      {copiedKey === 'clip' ? strings.copied : strings.copyCode}
                    </button>
                  </div>
                  <p className="text-xs text-slate-800 break-words">{receivedClipboard.text}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">{strings.clipboardEmpty}</p>
              )}
            </div>

            {/* Live Control Event Log */}
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">{strings.eventsTitle}</h3>
                {events.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setEvents([])}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    {strings.clearEvents}
                  </button>
                )}
              </div>

              {events.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">{strings.eventsEmpty}</p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 font-mono text-[11px] tabular-nums">
                  {events.map((ev) => (
                    <div key={ev.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-800 truncate">
                        {ev.kind === 'tap' && `tap (${ev.x?.toFixed(2)}, ${ev.y?.toFixed(2)})`}
                        {ev.kind === 'swipe' &&
                          `swipe (${ev.x?.toFixed(2)},${ev.y?.toFixed(2)}) → (${ev.x2?.toFixed(2)},${ev.y2?.toFixed(2)})`}
                        {ev.kind === 'scroll' && `scroll Δy=${ev.deltaY}`}
                        {ev.kind === 'text' && `text "${ev.text}"`}
                        {ev.kind === 'hardware' && `key ${ev.action}`}
                      </span>
                      <span className="text-slate-400 shrink-0">{formatTime(ev.timestamp)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
