import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  FolderArchive,
  Menu,
  Monitor,
  RefreshCw,
  Smartphone,
  TabletSmartphone,
  Usb,
  X,
} from 'lucide-react';
import { t } from './lib/i18n';
import { PcMirrorWorkspace } from './components/PcMirrorWorkspace';
import { AndroidAppStudioView } from './components/AndroidAppStudioView';
import { MobileSenderView } from './components/MobileSenderView';
import { AdbBridgeView } from './components/AdbBridgeView';
import { RoadmapGuideView } from './components/RoadmapGuideView';
import type { ActiveTab, Language } from './types/mirror';

function generateFallbackCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function App() {
  const [lang, setLang] = useState<Language>('bn');
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'mobile') return 'mobile-sender';
    }
    return 'mirror';
  });

  const [initialMobileCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      if (code && /^[A-Za-z0-9]{6}$/.test(code)) return code.toUpperCase();
    }
    return '';
  });

  const [roomCode, setRoomCode] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const fetchNewRoomCode = useCallback(async () => {
    try {
      const res = await fetch('/api/session/new');
      if (!res.ok) throw new Error('Failed to create room');
      const data = (await res.json()) as { roomCode: string };
      setRoomCode(data.roomCode);
    } catch {
      setRoomCode(generateFallbackCode());
    }
  }, []);

  useEffect(() => {
    fetchNewRoomCode();
  }, [fetchNewRoomCode]);

  const strings = t(lang);

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'mirror', label: strings.nav.mirror, icon: Monitor },
    { id: 'android-app', label: strings.nav.androidApp, icon: TabletSmartphone },
    { id: 'mobile-sender', label: strings.nav.mobileSender, icon: Smartphone },
    { id: 'adb-bridge', label: strings.nav.adbBridge, icon: Usb },
    { id: 'roadmap', label: strings.nav.roadmap, icon: BookOpen },
  ];

  const currentBreadcrumb =
    activeTab === 'mirror'
      ? strings.mirror.breadcrumb
      : activeTab === 'android-app'
      ? strings.nav.androidApp
      : activeTab === 'mobile-sender'
      ? strings.mobile.breadcrumb
      : activeTab === 'adb-bridge'
      ? strings.adb.breadcrumb
      : strings.roadmap.breadcrumb;

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Left Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => handleSelectTab('mirror')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap cursor-pointer"
          >
            {strings.brand}
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Language Switcher in Sidebar Footer */}
        <div className="p-4 border-t border-slate-200">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                lang === 'bn'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                lang === 'en'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">{strings.brand}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLang('bn')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  English
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Contextual Breadcrumb on Left, Single Primary Action on Right */}
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="font-semibold text-slate-400 hidden sm:inline">
                {strings.brand}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{currentBreadcrumb}</h1>
            </div>
          </div>

          <div className="shrink-0">
            {activeTab === 'mirror' ? (
              <button
                type="button"
                onClick={fetchNewRoomCode}
                className="h-9 px-3.5 inline-flex items-center gap-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {strings.topbar.newCode}
              </button>
            ) : activeTab === 'android-app' ? (
              <a
                href="/api/download/android-app-zip"
                download="MirrorDesk-Android-Project.zip"
                className="h-9 px-3.5 inline-flex items-center gap-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FolderArchive className="w-3.5 h-3.5" />
                {strings.topbar.downloadAndroidZip}
              </a>
            ) : activeTab === 'adb-bridge' ? (
              <a
                href="/api/download/adb-bridge"
                download="pc-adb-bridge.mjs"
                className="h-9 px-3.5 inline-flex items-center gap-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {strings.topbar.downloadBridge}
              </a>
            ) : (
              <button
                type="button"
                onClick={() => handleSelectTab('mirror')}
                className="h-9 px-3.5 inline-flex items-center gap-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Monitor className="w-3.5 h-3.5" />
                {strings.topbar.openMirror}
              </button>
            )}
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'mirror' && (
            <PcMirrorWorkspace
              lang={lang}
              roomCode={roomCode}
              onRefreshRoomCode={fetchNewRoomCode}
              onOpenPhoneMode={() => handleSelectTab('mobile-sender')}
              onOpenAdbGuide={() => handleSelectTab('adb-bridge')}
            />
          )}

          {activeTab === 'android-app' && (
            <AndroidAppStudioView
              lang={lang}
              roomCode={roomCode}
              onGoToMirror={() => handleSelectTab('mirror')}
            />
          )}

          {activeTab === 'mobile-sender' && (
            <MobileSenderView
              lang={lang}
              initialCode={initialMobileCode || roomCode}
            />
          )}

          {activeTab === 'adb-bridge' && (
            <AdbBridgeView
              lang={lang}
              roomCode={roomCode}
              onGoToMirror={() => handleSelectTab('mirror')}
            />
          )}

          {activeTab === 'roadmap' && (
            <RoadmapGuideView lang={lang} onNavigate={handleSelectTab} />
          )}
        </main>
      </div>
    </div>
  );
}
