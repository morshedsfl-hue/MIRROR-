import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clipboard,
  Download,
  FileUp,
  MonitorUp,
  Send,
  Smartphone,
  Touchpad,
  Unplug,
  Wifi,
} from 'lucide-react';
import { t } from '../lib/i18n';
import {
  downloadBase64File,
  formatBytes,
  MAX_TRANSFER_BYTES,
  readFileAsBase64,
} from '../lib/fileUtils';
import type {
  AppActionPayload,
  ClipboardMessage,
  ControlEvent,
  DeviceInfo,
  Language,
  MobileAppItem,
  SignalingPayload,
  TransferredFile,
} from '../types/mirror';

interface MobileSenderViewProps {
  lang: Language;
  initialCode?: string;
}

type StreamSource = 'touchpad' | 'screen' | 'camera';

const INITIAL_MOBILE_APPS: MobileAppItem[] = [
  { packageName: 'com.mirrordesk.messages', name: 'Messages', running: true },
  { packageName: 'com.mirrordesk.notes', name: 'Notes', running: false },
  { packageName: 'com.mirrordesk.browser', name: 'Browser', running: false },
  { packageName: 'com.mirrordesk.files', name: 'Files', running: false },
  { packageName: 'com.mirrordesk.gallery', name: 'Gallery', running: false },
  { packageName: 'com.mirrordesk.calculator', name: 'Calculator', running: false },
  { packageName: 'com.mirrordesk.settings', name: 'Settings', running: false },
];

interface CanvasState {
  cursor: { x: number; y: number } | null;
  lastTap: { x: number; y: number; time: number } | null;
  lastSwipe: { x: number; y: number; x2: number; y2: number; time: number } | null;
  typedText: string;
  activePackage: string | null; // null = Home screen
  scrollOffset: number;
  lastToast: { text: string; time: number } | null;
  messages: string[];
  filesCount: number;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export function MobileSenderView({ lang, initialCode = '' }: MobileSenderViewProps) {
  const strings = t(lang).mobile;

  const [roomCode, setRoomCode] = useState(initialCode.toUpperCase());
  const [source, setSource] = useState<StreamSource>('touchpad');
  const [connected, setConnected] = useState(false);
  const [pcConnected, setPcConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [typedPreview, setTypedPreview] = useState('');
  const [lastEventLabel, setLastEventLabel] = useState<string>('');
  const [clipboardText, setClipboardText] = useState('');
  const [receivedClipboard, setReceivedClipboard] = useState<ClipboardMessage | null>(null);
  const [copiedClip, setCopiedClip] = useState(false);
  const [files, setFiles] = useState<TransferredFile[]>([]);
  const [sendingFile, setSendingFile] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const padCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const appsRef = useRef<MobileAppItem[]>(INITIAL_MOBILE_APPS.map((a) => ({ ...a })));

  const canvasStateRef = useRef<CanvasState>({
    cursor: null,
    lastTap: null,
    lastSwipe: null,
    typedText: '',
    activePackage: 'com.mirrordesk.messages',
    scrollOffset: 0,
    lastToast: null,
    messages: ['MirrorDesk Mobile Ready', 'Touch, swipe, type or open apps from PC!'],
    filesCount: 0,
  });

  const broadcastAppList = useCallback((ws: WebSocket | null, code: string) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const msg: SignalingPayload = {
      type: 'app-list',
      roomCode: code,
      apps: appsRef.current,
    };
    ws.send(JSON.stringify(msg));
  }, []);

  const drawInteractivePhoneCanvas = useCallback(() => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const state = canvasStateRef.current;
    const now = Date.now();
    const activeApp = appsRef.current.find((a) => a.packageName === state.activePackage) || null;

    // Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);

    // Status bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, W, 42);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    ctx.fillText(timeStr, 18, 26);
    ctx.fillStyle = '#60a5fa';
    ctx.fillText(activeApp ? activeApp.name : 'Home Screen', W - 122, 26);

    // Top quick nav bar (y: 52..86)
    const quickTabs = [
      { pkg: null, label: 'Home' },
      { pkg: 'com.mirrordesk.messages', label: 'Messages' },
      { pkg: 'com.mirrordesk.notes', label: 'Notes' },
    ];
    const tabW = (W - 36) / 3;
    quickTabs.forEach((tab, idx) => {
      const tx = 18 + idx * tabW;
      const isSelected = state.activePackage === tab.pkg;
      ctx.fillStyle = isSelected ? '#2563eb' : '#1e293b';
      ctx.beginPath();
      ctx.roundRect(tx + 2, 54, tabW - 4, 34, 8);
      ctx.fill();
      ctx.fillStyle = isSelected ? '#ffffff' : '#94a3b8';
      ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tab.label, tx + tabW / 2, 76);
      ctx.textAlign = 'left';
    });

    // Main content viewport
    ctx.save();
    ctx.beginPath();
    ctx.rect(14, 102, W - 28, H - 190);
    ctx.clip();

    if (!state.activePackage) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Tap an app or use the PC Apps tab:', 24, 128);

      const colors = ['#2563eb', '#059669', '#0284c7', '#475569', '#7c3aed', '#d97706', '#334155'];
      appsRef.current.forEach((app, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = 24 + col * 160;
        const y = 146 + row * 96 - state.scrollOffset;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.roundRect(x, y, 144, 82, 14);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(app.name, x + 14, y + 40);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(app.running ? 'Running' : 'Tap to open', x + 14, y + 62);
      });
    } else if (state.activePackage === 'com.mirrordesk.messages') {
      let yPos = 122 - state.scrollOffset;
      state.messages.forEach((m, idx) => {
        const isIncoming = idx < 2;
        ctx.fillStyle = isIncoming ? '#1e293b' : '#2563eb';
        ctx.beginPath();
        ctx.roundRect(isIncoming ? 20 : 62, yPos, W - 82, 44, 12);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(m.slice(0, 32), isIncoming ? 34 : 76, yPos + 27);
        yPos += 56;
      });
    } else if (state.activePackage === 'com.mirrordesk.notes') {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(20, 114, W - 40, H - 220, 14);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Notes — Live PC Keyboard Input', 36, 140);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
      const display = state.typedText || 'Type on your PC keyboard...';
      const lines = display.match(/.{1,30}/g) || [display];
      lines.slice(0, 10).forEach((line, i) => {
        ctx.fillText(line, 36, 172 + i * 24);
      });
    } else {
      // Generic live opened app view (Browser, Files, Gallery, Calculator, Settings)
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(20, 114, W - 40, H - 220, 14);
      ctx.fill();
      ctx.fillStyle = '#60a5fa';
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(activeApp?.name || 'App', 36, 154);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '400 12px "JetBrains Mono", monospace';
      ctx.fillText(state.activePackage, 36, 178);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '400 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('App is open & controllable from PC.', 36, 214);
      if (state.activePackage === 'com.mirrordesk.files') {
        ctx.fillText(`Synced files in session: ${state.filesCount}`, 36, 244);
      }
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Use PC "Close" button or Back/Home', 36, 280);
      ctx.fillText('to close this app.', 36, 300);
    }
    ctx.restore();

    // Bottom composer bar
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(18, H - 74, W - 36, 44, 12);
    ctx.fill();
    ctx.fillStyle = state.typedText ? '#f8fafc' : '#64748b';
    ctx.font = '400 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText((state.typedText || 'Type from PC & press Enter...').slice(-34), 32, H - 47);

    // Toast notification
    if (state.lastToast && now - state.lastToast.time < 1800) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - 110, H - 122, 220, 34, 8);
      ctx.fill();
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(state.lastToast.text.slice(0, 28), W / 2, H - 101);
      ctx.textAlign = 'left';
    }

    // Active swipe trail
    if (state.lastSwipe && now - state.lastSwipe.time < 550) {
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(state.lastSwipe.x * W, state.lastSwipe.y * H);
      ctx.lineTo(state.lastSwipe.x2 * W, state.lastSwipe.y2 * H);
      ctx.stroke();
    }

    // Active tap ripple
    if (state.lastTap && now - state.lastTap.time < 450) {
      const progress = (now - state.lastTap.time) / 450;
      ctx.strokeStyle = `rgba(96, 165, 250, ${1 - progress})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(state.lastTap.x * W, state.lastTap.y * H, 10 + progress * 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Live PC mouse cursor indicator
    if (state.cursor) {
      ctx.fillStyle = 'rgba(59, 130, 246, 0.85)';
      ctx.beginPath();
      ctx.arc(state.cursor.x * W, state.cursor.y * H, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }, []);

  const handleAppAction = useCallback(
    (payload: AppActionPayload, code: string) => {
      const state = canvasStateRef.current;

      if (payload.action === 'list') {
        broadcastAppList(wsRef.current, code);
        return;
      }

      if (!payload.packageName) return;
      const target = appsRef.current.find((a) => a.packageName === payload.packageName);
      if (!target) return;

      if (payload.action === 'open') {
        target.running = true;
        state.activePackage = target.packageName;
        state.scrollOffset = 0;
        state.lastToast = { text: `OPEN: ${target.name}`, time: Date.now() };
        setLastEventLabel(`open ${target.name}`);
      } else if (payload.action === 'close') {
        target.running = false;
        if (state.activePackage === target.packageName) {
          state.activePackage = null;
        }
        state.lastToast = { text: `CLOSED: ${target.name}`, time: Date.now() };
        setLastEventLabel(`close ${target.name}`);
      }

      broadcastAppList(wsRef.current, code);
      drawInteractivePhoneCanvas();
    },
    [broadcastAppList, drawInteractivePhoneCanvas]
  );

  const applyRemoteControl = useCallback(
    (ev: ControlEvent, code: string) => {
      const state = canvasStateRef.current;

      if (ev.kind === 'pointer-move' && ev.x !== undefined && ev.y !== undefined) {
        state.cursor = { x: ev.x, y: ev.y };
      } else if (ev.kind === 'tap' && ev.x !== undefined && ev.y !== undefined) {
        state.lastTap = { x: ev.x, y: ev.y, time: Date.now() };
        setLastEventLabel(`tap (${ev.x.toFixed(2)}, ${ev.y.toFixed(2)})`);

        if (ev.y >= 0.07 && ev.y <= 0.14) {
          if (ev.x < 0.35) state.activePackage = null;
          else if (ev.x < 0.67) {
            state.activePackage = 'com.mirrordesk.messages';
            const app = appsRef.current.find((a) => a.packageName === 'com.mirrordesk.messages');
            if (app) app.running = true;
          } else {
            state.activePackage = 'com.mirrordesk.notes';
            const app = appsRef.current.find((a) => a.packageName === 'com.mirrordesk.notes');
            if (app) app.running = true;
          }
          state.scrollOffset = 0;
          broadcastAppList(wsRef.current, code);
        } else if (!state.activePackage && ev.y >= 0.21 && ev.y <= 0.85) {
          const col = ev.x < 0.5 ? 0 : 1;
          const absY = ev.y * 680 + state.scrollOffset - 146;
          const row = Math.floor(absY / 96);
          const idx = row * 2 + col;
          if (row >= 0 && idx >= 0 && idx < appsRef.current.length) {
            const tapped = appsRef.current[idx];
            tapped.running = true;
            state.activePackage = tapped.packageName;
            state.scrollOffset = 0;
            broadcastAppList(wsRef.current, code);
          }
        }
      } else if (
        ev.kind === 'swipe' &&
        ev.x !== undefined &&
        ev.y !== undefined &&
        ev.x2 !== undefined &&
        ev.y2 !== undefined
      ) {
        state.lastSwipe = { x: ev.x, y: ev.y, x2: ev.x2, y2: ev.y2, time: Date.now() };
        const dy = (ev.y - ev.y2) * 260;
        state.scrollOffset = Math.max(0, Math.min(280, state.scrollOffset + dy));
        setLastEventLabel(`swipe (${ev.x.toFixed(2)},${ev.y.toFixed(2)}) → (${ev.x2.toFixed(2)},${ev.y2.toFixed(2)})`);
      } else if (ev.kind === 'scroll' && ev.deltaY !== undefined) {
        state.scrollOffset = Math.max(0, Math.min(280, state.scrollOffset + ev.deltaY * 0.4));
        setLastEventLabel(`scroll Δy=${ev.deltaY}`);
      } else if (ev.kind === 'text' && ev.text) {
        state.typedText += ev.text;
        setTypedPreview(state.typedText);
        setLastEventLabel(`text "${ev.text}"`);
      } else if (ev.kind === 'hardware' && ev.action) {
        setLastEventLabel(`key ${ev.action}`);
        if (ev.action === 'backspace') {
          state.typedText = state.typedText.slice(0, -1);
          setTypedPreview(state.typedText);
        } else if (ev.action === 'enter') {
          if (state.typedText.trim()) {
            state.messages = [...state.messages, state.typedText.trim()].slice(-10);
            state.typedText = '';
            setTypedPreview('');
            state.activePackage = 'com.mirrordesk.messages';
          }
        } else if (ev.action === 'home' || ev.action === 'back') {
          state.activePackage = null;
          state.lastToast = { text: ev.action.toUpperCase(), time: Date.now() };
        } else {
          state.lastToast = { text: ev.action.toUpperCase(), time: Date.now() };
        }
      }

      drawInteractivePhoneCanvas();
    },
    [broadcastAppList, drawInteractivePhoneCanvas]
  );

  // Animate canvas smoothly when in touchpad mode
  useEffect(() => {
    if (source !== 'touchpad') return;
    let rafId = 0;
    const render = () => {
      drawInteractivePhoneCanvas();
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [source, drawInteractivePhoneCanvas]);

  const stopSession = useCallback(() => {
    if (frameIntervalRef.current) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (dataChannelRef.current) {
      dataChannelRef.current.close();
      dataChannelRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnected(false);
    setPcConnected(false);
  }, []);

  useEffect(() => {
    return () => stopSession();
  }, [stopSession]);

  const startWebRtcOffer = useCallback(
    async (ws: WebSocket, code: string, stream: MediaStream) => {
      if (pcRef.current) {
        pcRef.current.close();
      }
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      const dc = pc.createDataChannel('mirrordesk-control');
      dataChannelRef.current = dc;
      dc.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as SignalingPayload;
          if (parsed.type === 'control') {
            applyRemoteControl(parsed.event, code);
          } else if (parsed.type === 'clipboard') {
            setReceivedClipboard(parsed.payload);
          }
        } catch {
          // Ignore malformed payload
        }
      };

      pc.onicecandidate = (e) => {
        if (e.candidate && ws.readyState === WebSocket.OPEN) {
          const payload: SignalingPayload = {
            type: 'signal',
            roomCode: code,
            data: { candidate: e.candidate.toJSON() },
          };
          ws.send(JSON.stringify(payload));
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const offerMsg: SignalingPayload = {
        type: 'signal',
        roomCode: code,
        data: { sdp: pc.localDescription?.toJSON() },
      };
      ws.send(JSON.stringify(offerMsg));
    },
    [applyRemoteControl]
  );

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
      setErrorMsg(lang === 'bn' ? 'সঠিক ৬-অক্ষরের পেয়ারিং কোড দিন।' : 'Enter a valid 6-character pairing code.');
      return;
    }

    stopSession();

    let stream: MediaStream | null = null;
    try {
      if (source === 'screen') {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
          throw new Error(
            lang === 'bn'
              ? 'এই ব্রাউজারে Screen Share সাপোর্ট নেই। ইন্টারঅ্যাক্টিভ ফোন স্ক্রিন অথবা ADB ব্রিজ ব্যবহার করুন।'
              : 'This browser does not support getDisplayMedia. Use Interactive Phone Screen or ADB Bridge.'
          );
        }
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      } else if (source === 'camera') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: true,
        });
      } else if (padCanvasRef.current && typeof padCanvasRef.current.captureStream === 'function') {
        drawInteractivePhoneCanvas();
        stream = padCanvasRef.current.captureStream(20);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to access screen or camera.');
      return;
    }

    mediaStreamRef.current = stream;
    if (previewVideoRef.current && stream && source !== 'touchpad') {
      previewVideoRef.current.srcObject = stream;
      previewVideoRef.current.play().catch(() => {});
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    const deviceInfo: DeviceInfo = {
      model: navigator.userAgent.includes('Android')
        ? 'Android Mobile'
        : navigator.userAgent.includes('iPhone')
        ? 'iPhone'
        : 'Mobile Sender Browser',
      platform: navigator.platform || 'Web',
      width: window.screen.width || 360,
      height: window.screen.height || 740,
      source,
      networkMode: 'internet-relay',
    };

    ws.onopen = () => {
      setConnected(true);
      const joinMsg: SignalingPayload = {
        type: 'join',
        roomCode: cleaned,
        role: 'mobile',
        deviceInfo,
      };
      ws.send(JSON.stringify(joinMsg));
      broadcastAppList(ws, cleaned);

      if (source === 'touchpad') {
        frameIntervalRef.current = window.setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN || !padCanvasRef.current) return;
          const imageDataUrl = padCanvasRef.current.toDataURL('image/jpeg', 0.72);
          const frameMsg: SignalingPayload = {
            type: 'frame',
            roomCode: cleaned,
            imageDataUrl,
            width: padCanvasRef.current.width,
            height: padCanvasRef.current.height,
          };
          ws.send(JSON.stringify(frameMsg));
        }, 160);
      }
    };

    ws.onmessage = async (event) => {
      let msg: SignalingPayload;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'error') {
        setErrorMsg(msg.message);
      } else if (msg.type === 'room-status') {
        setPcConnected(msg.pcConnected);
        if (msg.pcConnected) {
          broadcastAppList(ws, cleaned);
          if (stream && !pcRef.current) {
            startWebRtcOffer(ws, cleaned, stream).catch(() => {});
          }
        }
      } else if (msg.type === 'signal' && pcRef.current) {
        try {
          if (msg.data.sdp) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.data.sdp));
          } else if (msg.data.candidate) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.data.candidate));
          }
        } catch {
          // Handled via WS fallback
        }
      } else if (msg.type === 'control') {
        applyRemoteControl(msg.event, cleaned);
      } else if (msg.type === 'app-action') {
        handleAppAction(msg.payload, cleaned);
      } else if (msg.type === 'file-transfer' && msg.file) {
        setFiles((prev) => [msg.file, ...prev].slice(0, 30));
        canvasStateRef.current.filesCount += 1;
        canvasStateRef.current.lastToast = { text: `FILE: ${msg.file.name}`, time: Date.now() };
      } else if (msg.type === 'clipboard') {
        setReceivedClipboard(msg.payload);
      } else if (msg.type === 'peer-left' && msg.role === 'pc') {
        setPcConnected(false);
        if (pcRef.current) {
          pcRef.current.close();
          pcRef.current = null;
        }
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setPcConnected(false);
    };
  };

  const handleMobileFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

    if (picked.size > MAX_TRANSFER_BYTES) {
      setErrorMsg(lang === 'bn' ? 'ফাইলটির আকার ১০ MB-এর বেশি।' : 'File exceeds 10 MB limit.');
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
        from: 'mobile',
        timestamp: Date.now(),
      };
      const msg: SignalingPayload = {
        type: 'file-transfer',
        roomCode: roomCode.trim().toUpperCase(),
        file: transfer,
      };
      wsRef.current.send(JSON.stringify(msg));
      setFiles((prev) => [transfer, ...prev].slice(0, 30));
      canvasStateRef.current.filesCount += 1;
    } catch {
      setErrorMsg('Failed to read selected file.');
    } finally {
      setSendingFile(false);
    }
  };

  const sendClipboardToPc = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = clipboardText.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const payload: SignalingPayload = {
      type: 'clipboard',
      roomCode: roomCode.trim().toUpperCase(),
      payload: { text: trimmed, from: 'mobile', timestamp: Date.now() },
    };
    wsRef.current.send(JSON.stringify(payload));
    setClipboardText('');
  };

  const copyReceivedClipboard = async () => {
    if (!receivedClipboard) return;
    try {
      await navigator.clipboard.writeText(receivedClipboard.text);
      setCopiedClip(true);
      window.setTimeout(() => setCopiedClip(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 items-start">
      {/* Left: Connection Setup, File Transfer & Clipboard */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="p-6">
          <h2 className="text-xl font-bold text-slate-900 mb-2">{strings.title}</h2>
          <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">{strings.subtitle}</p>
        </div>

        <form onSubmit={handleConnect} className="p-6 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              {strings.sourceTitle}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'touchpad' as StreamSource, icon: Touchpad, label: strings.sourceTouchpad },
                { id: 'screen' as StreamSource, icon: MonitorUp, label: strings.sourceScreen },
                { id: 'camera' as StreamSource, icon: Camera, label: strings.sourceCamera },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = source === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={connected}
                    onClick={() => setSource(opt.id)}
                    className={`flex flex-col items-start gap-2 p-3.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-blue-600' : 'text-slate-500'}`} />
                    <span className="text-xs font-medium leading-snug">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              maxLength={6}
              value={roomCode}
              disabled={connected}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder={strings.codePlaceholder}
              className="flex-1 h-11 px-4 font-mono text-lg tracking-[0.22em] uppercase bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-60 tabular-nums"
            />
            {connected ? (
              <button
                type="button"
                onClick={stopSession}
                className="h-11 px-5 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unplug className="w-4 h-4" />
                {strings.disconnectBtn}
              </button>
            ) : (
              <button
                type="submit"
                className="h-11 px-6 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wifi className="w-4 h-4" />
                {strings.connectBtn}
              </button>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {errorMsg}
            </p>
          )}

          {connected && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-1">
              <span className="inline-flex items-center gap-2 font-medium text-slate-900">
                <span
                  className={`w-2 h-2 rounded-full ${pcConnected ? 'bg-emerald-600' : 'bg-amber-500'}`}
                  aria-hidden="true"
                />
                {pcConnected ? strings.pcConnected : strings.pcWaiting}
              </span>
              {lastEventLabel && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono text-slate-500 tabular-nums">{lastEventLabel}</span>
                </>
              )}
            </div>
          )}
        </form>

        {/* Two-Way File Transfer on Mobile */}
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">{strings.fileTransferTitle}</h3>
            <input ref={fileInputRef} type="file" onChange={handleMobileFilePick} className="hidden" />
            <button
              type="button"
              disabled={!connected || sendingFile}
              onClick={() => fileInputRef.current?.click()}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <FileUp className="w-3.5 h-3.5" />
              {strings.filePickBtn}
            </button>
          </div>

          {files.length === 0 ? (
            <p className="text-xs text-slate-500">{strings.fileEmpty}</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
              {files.map((f) => (
                <div key={f.id} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 truncate">{f.name}</div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {f.from === 'pc' ? 'PC → Phone' : 'Phone → PC'} · {formatBytes(f.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadBase64File(f.name, f.mimeType, f.dataBase64)}
                    className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md shrink-0 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live Text & Two-Way Clipboard Sync */}
        <div className="p-6 space-y-5">
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-1.5">
              {strings.typedOutputLabel}
            </div>
            <div className="min-h-[56px] p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 break-words">
              {typedPreview || <span className="text-slate-400">{strings.typedOutputEmpty}</span>}
            </div>
          </div>

          <form onSubmit={sendClipboardToPc} className="flex items-center gap-2">
            <input
              type="text"
              value={clipboardText}
              onChange={(e) => setClipboardText(e.target.value)}
              disabled={!connected}
              placeholder={strings.sendClipboardBtn}
              className="flex-1 h-10 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!connected || !clipboardText.trim()}
              className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {strings.sendClipboardBtn}
            </button>
          </form>

          {receivedClipboard && (
            <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-3.5 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-blue-900">
                  <Clipboard className="w-3.5 h-3.5" />
                  <span>Clipboard from PC</span>
                </div>
                <p className="text-xs text-slate-800 break-words">{receivedClipboard.text}</p>
              </div>
              <button
                type="button"
                onClick={copyReceivedClipboard}
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-blue-200 text-blue-700 rounded-md hover:bg-blue-50 shrink-0 cursor-pointer"
              >
                {copiedClip ? <Check className="w-3.5 h-3.5" /> : 'Copy'}
              </button>
            </div>
          )}

          <p className="text-xs text-slate-500 leading-relaxed">{strings.browserScreenNote}</p>
        </div>
      </div>

      {/* Right: Live Phone Preview Surface */}
      <aside className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col items-center">
        <div className="w-full flex items-center justify-between text-xs text-slate-500 mb-4">
          <span className="font-semibold text-slate-900 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-blue-600" />
            Live Stream Preview
          </span>
          <span className="font-mono tabular-nums">{source}</span>
        </div>

        <div className="w-[300px] bg-slate-950 rounded-[32px] p-2.5 shadow-lg border border-slate-800">
          {source === 'touchpad' ? (
            <canvas
              ref={padCanvasRef}
              width={360}
              height={680}
              className="w-full h-auto rounded-[24px] block bg-slate-900"
            />
          ) : (
            <video
              ref={previewVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full aspect-[9/17] rounded-[24px] object-contain bg-black"
            />
          )}
        </div>

        <p className="text-xs text-slate-500 text-center mt-4 leading-relaxed">
          {strings.touchpadHint}
        </p>
      </aside>
    </div>
  );
}
