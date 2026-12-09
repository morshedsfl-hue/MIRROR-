import React, { useState } from 'react';
import { Check, Code2, Copy, Download, MonitorSmartphone } from 'lucide-react';
import { t } from '../lib/i18n';
import { ANDROID_KOTLIN_STARTER } from '../lib/companionTemplates';
import type { ActiveTab, Language } from '../types/mirror';

interface RoadmapGuideViewProps {
  lang: Language;
  onNavigate: (tab: ActiveTab) => void;
}

export function RoadmapGuideView({ lang, onNavigate }: RoadmapGuideViewProps) {
  const strings = t(lang).roadmap;
  const [copiedKotlin, setCopiedKotlin] = useState(false);
  const [imgError, setImgError] = useState(false);

  const copyKotlin = async () => {
    try {
      await navigator.clipboard.writeText(ANDROID_KOTLIN_STARTER);
      setCopiedKotlin(true);
      window.setTimeout(() => setCopiedKotlin(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Split Architecture Overview with User Reference Image */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-2 items-stretch">
        <div className="p-6 lg:p-8 flex flex-col justify-center space-y-4">
          <div className="text-xs font-medium text-blue-600">
            {lang === 'bn' ? 'কম্পিউটার ↔ মোবাইল আর্কিটেকচার' : 'PC ↔ Mobile System Architecture'}
          </div>
          <h2 className="text-2xl font-bold text-slate-900 leading-tight">{strings.title}</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{strings.subtitle}</p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('mirror')}
              className="h-10 px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {lang === 'bn' ? 'লাইভ মিরর চালু করুন' : 'Open Live Mirror'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('adb-bridge')}
              className="h-10 px-4 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {lang === 'bn' ? 'ADB ব্রিজ সেটআপ' : 'ADB Bridge Setup'}
            </button>
          </div>
        </div>

        <div className="bg-slate-100 min-h-[240px] lg:h-full relative overflow-hidden">
          {!imgError ? (
            <img
              src="/assets/aistudio/Phone_share_to_pc_03a8352f.jfif"
              alt="Computer monitor mirroring mobile screen with mouse, keyboard, and microphone control"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover block"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-slate-500">
              <MonitorSmartphone className="w-10 h-10 text-blue-600 mb-3" />
              <span className="text-sm font-medium text-slate-700">Phone-to-PC Mirror &amp; Control</span>
            </div>
          )}
        </div>
      </section>

      {/* 6-Step Engineering Blueprint (Editorial Numbering, Zero-Pill Metadata) */}
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {strings.steps.map((step, index) => (
          <div
            key={step.num}
            className="p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
          >
            <div className="flex items-start gap-4 max-w-3xl">
              <span className="font-mono text-sm font-semibold text-blue-600 tabular-nums pt-0.5 shrink-0">
                {step.num}.
              </span>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span
                    className={
                      index < 4
                        ? 'text-emerald-700 font-medium'
                        : 'text-blue-700 font-medium'
                    }
                  >
                    {step.status}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            </div>

            <div className="shrink-0 sm:pt-1">
              {index === 2 && (
                <button
                  type="button"
                  onClick={() => onNavigate('mirror')}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  {lang === 'bn' ? 'খুলুন →' : 'Open →'}
                </button>
              )}
              {index === 3 && (
                <button
                  type="button"
                  onClick={() => onNavigate('mobile-sender')}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  {lang === 'bn' ? 'পরীক্ষা করুন →' : 'Try Sender →'}
                </button>
              )}
              {index === 4 && (
                <button
                  type="button"
                  onClick={() => onNavigate('adb-bridge')}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  {lang === 'bn' ? 'ডাউনলোড →' : 'Setup ADB →'}
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Step 6: Native Android Kotlin Companion Starter */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Code2 className="w-4 h-4 text-blue-600" />
            <span>MirrorDeskAndroidStarter.kt — AccessibilityService &amp; MediaProjection</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copyKotlin}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedKotlin ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {strings.copyKotlin}
            </button>
            <a
              href="/api/download/android-kit"
              download="MirrorDeskAndroidStarter.kt"
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {strings.downloadKotlin}
            </a>
          </div>
        </div>
        <pre className="p-5 bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed">
          <code>{ANDROID_KOTLIN_STARTER}</code>
        </pre>
      </section>
    </div>
  );
}
