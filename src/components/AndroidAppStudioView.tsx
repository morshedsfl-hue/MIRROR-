import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FolderArchive,
  Smartphone,
} from 'lucide-react';
import { generateAndroidProjectFiles } from '../lib/androidProjectFiles';
import type { Language } from '../types/mirror';

interface AndroidAppStudioViewProps {
  lang: Language;
  roomCode: string;
  onGoToMirror: () => void;
}

export function AndroidAppStudioView({
  lang,
  roomCode,
  onGoToMirror,
}: AndroidAppStudioViewProps) {
  const defaultWsUrl =
    typeof window !== 'undefined'
      ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`
      : 'wss://your-mirrordesk-host/ws';

  const [serverWsUrl, setServerWsUrl] = useState(defaultWsUrl);
  const files = useMemo(() => generateAndroidProjectFiles(serverWsUrl), [serverWsUrl]);
  const [selectedPath, setSelectedPath] = useState<string>(
    'MirrorDesk-Android/app/src/main/java/com/mirrordesk/android/ScreenMirrorService.kt'
  );
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];
  const downloadHref = `/api/download/android-app-zip?server=${encodeURIComponent(serverWsUrl)}`;

  const copyFileContent = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header & 1-Click ZIP Download */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-medium text-blue-600 flex items-center gap-2">
              <Smartphone className="w-3.5 h-3.5" />
              <span>
                {lang === 'bn'
                  ? 'সম্পূর্ণ Kotlin Android Studio প্রজেক্ট (APK তৈরির জন্য প্রস্তুত)'
                  : 'Complete Kotlin Android Studio Project (Ready to Build APK)'}
              </span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900">
              {lang === 'bn'
                ? 'MirrorDesk Android অ্যাপ (PC ওয়েব অ্যাপের সাথে সরাসরি সংযুক্ত)'
                : 'MirrorDesk Android App (Paired Directly with This PC Web App)'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'এই Android অ্যাপটিতে MediaProjection (ফুল স্ক্রিন মিরর), AccessibilityService (মাউস ট্যাপ/সোয়াইপ/স্ক্রল ও PC কিবোর্ড টাইপিং), অ্যাপ ওপেন/বন্ধ, ফাইল আদান-প্রদান এবং Wi-Fi ও Internet WebSocket সংযোগ সব তৈরি করা আছে।'
                : 'Includes MediaProjection full-screen streaming, AccessibilityService OS-level mouse and keyboard control, launching/closing Android apps, two-way file transfer, and Wi-Fi + Internet WebSocket pairing.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={downloadHref}
              download="MirrorDesk-Android-Project.zip"
              className="h-11 px-5 inline-flex items-center gap-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="w-4 h-4" />
              {lang === 'bn' ? 'সম্পূর্ণ Android প্রজেক্ট (.zip) ডাউনলোড' : 'Download Android Project (.zip)'}
            </a>
          </div>
        </div>

        {/* Pre-configured PC Web App Server URL */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {lang === 'bn'
                ? 'Android অ্যাপে যে PC Web App সার্ভার URL সেট থাকবে (ডাউনলোডের আগে চাইলে পরিবর্তন করতে পারেন):'
                : 'Pre-configured PC Web App WebSocket URL embedded in MainActivity.kt:'}
            </label>
            <input
              type="text"
              value={serverWsUrl}
              onChange={(e) => setServerWsUrl(e.target.value)}
              className="w-full h-10 px-3.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="text-xs text-slate-500 font-mono bg-slate-50 border border-slate-200 rounded-lg px-3.5 h-10 flex items-center gap-2 tabular-nums">
            <span>{lang === 'bn' ? 'বর্তমান PC কোড:' : 'Current PC Code:'}</span>
            <strong className="text-slate-900 tracking-widest">{roomCode || '------'}</strong>
          </div>
        </div>
      </section>

      {/* 3 Simple Steps to Build APK & Pair */}
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-1.5">
            <div className="font-mono text-xs font-semibold text-blue-600 tabular-nums">
              {lang === 'bn' ? 'ধাপ ০১' : 'STEP 01'}
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {lang === 'bn' ? 'ZIP ডাউনলোড ও আনজিপ করুন' : 'Download & Unzip Project'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'MirrorDesk-Android-Project.zip নামিয়ে আনজিপ করুন। এর ভেতরে Android Studio প্রজেক্ট ও GitHub Cloud অটো-বিল্ড ফাইল (.github/workflows/build-apk.yml) দুটোই আছে।'
                : 'Download and unzip MirrorDesk-Android-Project.zip. It includes both the Android Studio project and an automated GitHub Actions APK workflow.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="font-mono text-xs font-semibold text-blue-600 tabular-nums">
              {lang === 'bn' ? 'ধাপ ০২ (সবচেয়ে সহজ)' : 'STEP 02 (EASIEST)'}
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {lang === 'bn' ? 'GitHub-এ আপলোড করেই ২ মিনিটে ফ্রি APK পান' : 'Auto-Build APK Free on GitHub (No Android Studio)'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'MirrorDesk-Android ফোল্ডারের ফাইলগুলো একটি নতুন GitHub রিপোজিটরিতে আপলোড করুন → Actions ট্যাবে গিয়ে ২ মিনিট পর MirrorDesk-APK (app-debug.apk) ডাউনলোড করুন! (অথবা Android Studio-তে Build APK চাপুন।)'
                : 'Upload the files inside MirrorDesk-Android/ to a new GitHub repo → open Actions → download MirrorDesk-APK (app-debug.apk) in ~2 minutes, or build locally in Android Studio.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="font-mono text-xs font-semibold text-blue-600 tabular-nums">
              {lang === 'bn' ? 'ধাপ ০৩' : 'STEP 03'}
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {lang === 'bn' ? 'ফোনে ইনস্টল করে ৬-অক্ষরের কোডে কানেক্ট করুন' : 'Install APK & Pair via 6-Char Code'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'app-debug.apk ফোনে ইনস্টল করে Accessibility চালু করুন, PC ওয়েব অ্যাপের ৬-অক্ষরের কোড বসান এবং Start চাপুন—Wi-Fi বা ইন্টারনেট দিয়ে পুরো ফোন কন্ট্রোল শুরু হয়ে যাবে।'
                : 'Install app-debug.apk on your phone, turn on Accessibility, enter the 6-character code from your PC Web App, and tap Start.'}
            </p>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span>
            {lang === 'bn'
              ? `মোট ${files.length}টি ফাইল সংযুক্ত · Kotlin + Gradle 8.5 + Android SDK 34 · Min Android 7.0 (API 24)`
              : `${files.length} complete project files · Kotlin + Gradle 8.5 + Android SDK 34 · Min Android 7.0 (API 24)`}
          </span>
          <button
            type="button"
            onClick={onGoToMirror}
            className="font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 cursor-pointer"
          >
            {lang === 'bn' ? 'PC ওয়েব মিরর ওয়ার্কস্পেসে যান →' : 'Go to PC Web Mirror Workspace →'}
          </button>
        </div>
      </section>

      {/* Interactive Android Project File Explorer & Source Viewer */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-[290px_1fr]">
        {/* File Tree */}
        <div className="border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between">
            <span>MirrorDesk-Android/</span>
            <span className="font-mono text-slate-400 tabular-nums">{files.length} files</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {files.map((file) => {
              const shortName = file.path.replace('MirrorDesk-Android/', '');
              const active = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-4 py-2.5 transition-colors cursor-pointer ${
                    active ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono text-[11px] font-medium truncate">
                    <FileCode2
                      className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`}
                    />
                    <span className="truncate">{shortName}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1 pl-5">
                    {lang === 'bn' ? file.descriptionBn : file.descriptionEn}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Code Viewer */}
        <div className="flex flex-col min-w-0">
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-slate-900 truncate">
                {activeFile.path}
              </div>
              <div className="text-xs text-slate-500 truncate">
                {lang === 'bn' ? activeFile.descriptionBn : activeFile.descriptionEn}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={copyFileContent}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? (lang === 'bn' ? 'কপি হয়েছে' : 'Copied') : lang === 'bn' ? 'কপি করুন' : 'Copy'}
              </button>
              <a
                href={downloadHref}
                download="MirrorDesk-Android-Project.zip"
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                ZIP
              </a>
            </div>
          </div>

          <pre className="p-5 bg-slate-950 text-slate-200 text-xs font-mono overflow-auto max-h-[500px] leading-relaxed flex-1">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
