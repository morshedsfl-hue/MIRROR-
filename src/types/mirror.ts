export type Language = 'bn' | 'en';

export type PeerRole = 'pc' | 'mobile';

export type ConnectionMode = 'wireless' | 'adb';

export type ActiveTab = 'mirror' | 'android-app' | 'mobile-sender' | 'adb-bridge' | 'roadmap';

export type HardwareAction =
  | 'back'
  | 'home'
  | 'recents'
  | 'power'
  | 'volume_up'
  | 'volume_down'
  | 'enter'
  | 'backspace'
  | 'dpad_up'
  | 'dpad_down'
  | 'dpad_left'
  | 'dpad_right';

export interface ControlEvent {
  id: string;
  timestamp: number;
  kind: 'pointer-move' | 'tap' | 'swipe' | 'scroll' | 'text' | 'key' | 'hardware';
  /** Normalized 0..1 coordinates */
  x?: number;
  y?: number;
  /** End coordinates for swipe */
  x2?: number;
  y2?: number;
  durationMs?: number;
  deltaY?: number;
  text?: string;
  key?: string;
  action?: HardwareAction;
}

export interface DeviceInfo {
  model: string;
  platform: string;
  width: number;
  height: number;
  source: 'screen' | 'camera' | 'touchpad' | 'adb';
  networkMode?: 'wifi-local' | 'internet-relay';
  batteryLevel?: number;
}

export interface ClipboardMessage {
  text: string;
  from: PeerRole;
  timestamp: number;
}

export interface MobileAppItem {
  packageName: string;
  name: string;
  running: boolean;
  category?: string;
}

export interface AppActionPayload {
  action: 'open' | 'close' | 'list';
  packageName?: string;
}

export interface TransferredFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  /** Base64 data payload (without data URL prefix) */
  dataBase64: string;
  from: PeerRole;
  timestamp: number;
}

export interface RecordedClip {
  id: string;
  name: string;
  url: string;
  durationSec: number;
  size: number;
  createdAt: number;
}

export type SignalingPayload =
  | { type: 'join'; roomCode: string; role: PeerRole; deviceInfo?: DeviceInfo }
  | { type: 'room-status'; roomCode: string; pcConnected: boolean; mobileConnected: boolean; deviceInfo?: DeviceInfo }
  | { type: 'signal'; roomCode: string; data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }
  | { type: 'control'; roomCode: string; event: ControlEvent }
  | { type: 'clipboard'; roomCode: string; payload: ClipboardMessage }
  | { type: 'device-info'; roomCode: string; deviceInfo: DeviceInfo }
  | { type: 'frame'; roomCode: string; imageDataUrl: string; width: number; height: number }
  | { type: 'app-list'; roomCode: string; apps: MobileAppItem[] }
  | { type: 'app-action'; roomCode: string; payload: AppActionPayload }
  | { type: 'file-transfer'; roomCode: string; file: TransferredFile }
  | { type: 'peer-left'; roomCode: string; role: PeerRole }
  | { type: 'error'; message: string }
  | { type: 'ping' }
  | { type: 'pong' };
