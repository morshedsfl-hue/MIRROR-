import React, { useState } from 'react';
import { Check, Copy, Download, Globe, Terminal, Usb, Wifi } from 'lucide-react';
import { t } from '../lib/i18n';
import { ADB_BRIDGE_SCRIPT } from '../lib/companionTemplates';
import type { Language } from '../types/mirror';

interface AdbBridgeViewProps {
  lang: Language;
  roomCode: string;
  onGoToMirror: () => void;
}

export function AdbBridgeView({ lang, roomCode, onGoToMirror }: AdbBridgeViewProps) {
  const strings = t(lang).adb;
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const relayCmd =
    typeof window !== 'undefined'
      ? `node pc-adb-bridge.mjs --relay ${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws --code ${roomCode || 'XXXXXX'}`
      : 'node pc-adb-bridge.mjs --relay wss://<HOST>/ws --code XXXXXX';

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-medium text-blue-600 flex items-center gap-2">
            <Usb className="w-3.5 h-3.5" />
            <span>USB · Wi-Fi · Internet ADB Bridge</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900">{strings.title}</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{strings.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/api/download/adb-bridge"
            download="pc-adb-bridge.mjs"
            className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {strings.downloadBtn}
          </a>
          <button
            type="button"
            onClick={() => copyText('script', ADB_BRIDGE_SCRIPT)}
            className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedKey === 'script' ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            {strings.copyScript}
          </button>
        </div>
      </section>

      {/* Setup Steps + Remote Internet Relay */}
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {/* Internet Remote Control Highlight */}
        <div className="p-6 space-y-3 bg-blue-50/40">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Globe className="w-4 h-4 text-blue-600" />
            <h3>{strings.internetTitle}</h3>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{strings.internetDesc}</p>
          <div className="flex items-start justify-between gap-3 bg-slate-950 text-slate-100 rounded-lg px-4 py-3 font-mono text-xs">
            <code className="break-all leading-relaxed">{relayCmd}</code>
            <button
              type="button"
              onClick={() => copyText('relay', relayCmd)}
              className="text-slate-400 hover:text-white shrink-0 pt-0.5 cursor-pointer"
              aria-label="Copy internet relay command"
            >
              {copiedKey === 'relay' ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <div className="p-6 space-y-2">
          <h3 className="text-base font-semibold text-slate-900">{strings.step1Title}</h3>
          <p className="text-sm text-slate-600 leading-relaxed">{strings.step1Desc}</p>
        </div>

        <div className="p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">{strings.step2Title}</h3>
          <p className="text-sm text-slate-600 leading-relaxed">{strings.step2Desc}</p>
          <div className="flex items-center justify-between bg-slate-950 text-slate-100 rounded-lg px-4 py-3 font-mono text-xs">
            <code>adb devices</code>
            <button
              type="button"
              onClick={() => copyText('cmd1', 'adb devices')}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Copy adb devices command"
            >
              {copiedKey === 'cmd1' ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <div className="p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">{strings.step3Title}</h3>
          <p className="text-sm text-slate-600 leading-relaxed">{strings.step3Desc}</p>
          <div className="flex items-center justify-between bg-slate-950 text-slate-100 rounded-lg px-4 py-3 font-mono text-xs">
            <code>node pc-adb-bridge.mjs</code>
            <button
              type="button"
              onClick={() => copyText('cmd2', 'node pc-adb-bridge.mjs')}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Copy node command"
            >
              {copiedKey === 'cmd2' ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToMirror}
              className="text-sm font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 cursor-pointer"
            >
              {lang === 'bn'
                ? 'মিরর ওয়ার্কস্পেসে গিয়ে সংযুক্ত হোন →'
                : 'Open Mirror & Control Workspace →'}
            </button>
          </div>
        </div>

        {/* Wireless ADB Bonus */}
        <div className="p-6 space-y-3 bg-slate-50/70">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Wifi className="w-4 h-4 text-blue-600" />
            <h3>{strings.wifiTitle}</h3>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{strings.wifiDesc}</p>
          <div className="flex items-center justify-between bg-slate-950 text-slate-100 rounded-lg px-4 py-3 font-mono text-xs">
            <pre className="overflow-x-auto">{`adb tcpip 5555\nadb connect <YOUR_PHONE_IP>:5555`}</pre>
            <button
              type="button"
              onClick={() => copyText('wifi', 'adb tcpip 5555\nadb connect 192.168.1.100:5555')}
              className="text-slate-400 hover:text-white shrink-0 ml-4 cursor-pointer"
              aria-label="Copy wireless ADB commands"
            >
              {copiedKey === 'wifi' ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Code Inspector */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2 text-xs font-mono font-medium text-slate-700">
            <Terminal className="w-4 h-4 text-slate-500" />
            <span>pc-adb-bridge.mjs (Local/Wi-Fi + Internet Relay · App Control · File Push)</span>
          </div>
          <button
            type="button"
            onClick={() => copyText('script2', ADB_BRIDGE_SCRIPT)}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            {copiedKey === 'script2' ? 'Copied' : strings.copyScript}
          </button>
        </div>
        <pre className="p-5 bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed">
          <code>{ADB_BRIDGE_SCRIPT}</code>
        </pre>
      </section>
    </div>
  );
}
