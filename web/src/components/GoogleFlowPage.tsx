import { useState, useRef } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Clapperboard,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Layers,
  ListOrdered,
  LogIn,
  Maximize2,
  Play,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Unlock,
  UploadCloud,
  Video,
  Wand2
} from 'lucide-react';
import type { FlowGeneratedResult, RuntimeState, SocialStoreState, StoryMontageProject } from '../types';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface GoogleFlowPageProps {
  runtime: RuntimeState;
  social: SocialStoreState;
  busyBrowser: boolean;
  onFocusBrowser: () => Promise<void>;
  onNavigateUrl: (url: string) => Promise<void>;
  onUploadMedia: (files: FileList | File[]) => void;
  onNavigateToOmni: () => void;
  onLaunchNativeGoogle: (url?: string) => Promise<void>;
  onRefreshBrowser: () => Promise<void>;
  onUnlockBrowser: (forceAll?: boolean) => Promise<void>;
  onSyncFlowSettings: () => Promise<void>;
  onGenerateFlowVideo: (payload: {
    prompt: string;
    aspectRatio?: string;
    durationSeconds?: number;
    outputsCount?: string;
    autoDownload?: boolean;
  }) => Promise<unknown>;
  onSendFlowToOmni: (resultId: string, caption?: string) => Promise<void>;
  onCreateStoryMontageScript?: (payload: {
    coreIdea: string;
    scenesCount?: number;
    durationPerScene?: number;
    genre?: string;
    aspectRatio?: string;
    chatGptMode?: string;
  }) => Promise<void>;
  onRunStoryMontageAgent?: (payload?: {
    projectId?: string;
    autoGenerateAll?: boolean;
    coreIdea?: string;
    scenesCount?: number;
    durationPerScene?: number;
    genre?: string;
    aspectRatio?: string;
  }) => Promise<void>;
  onAssembleStoryMontage?: (payload?: { projectId?: string }) => Promise<void>;
  onSendMontageToOmni?: (payload: { projectId?: string; caption?: string }) => Promise<void>;
}

export function GoogleFlowPage({
  runtime,
  social,
  busyBrowser,
  onFocusBrowser,
  onNavigateUrl,
  onUploadMedia,
  onNavigateToOmni,
  onLaunchNativeGoogle,
  onRefreshBrowser,
  onUnlockBrowser,
  onSyncFlowSettings,
  onGenerateFlowVideo,
  onSendFlowToOmni,
  onCreateStoryMontageScript,
  onRunStoryMontageAgent,
  onAssembleStoryMontage,
  onSendMontageToOmni
}: GoogleFlowPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Mode: 'montage' (Autonomous Montage Agent) vs 'single' (Single Video Guessing)
  const [studioMode, setStudioMode] = useState<'montage' | 'single'>('montage');

  // Single Guessing & Flow States
  const [userIdea, setUserIdea] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [outputsCount, setOutputsCount] = useState<'x1' | 'x2' | 'x3' | 'x4'>('x2');
  const [durationSeconds, setDurationSeconds] = useState<number>(8);
  const [visualStyle, setVisualStyle] = useState('hyper_realistic');
  const [cameraMotion, setCameraMotion] = useState('macro_slowmo');
  const [lightingStyle, setLightingStyle] = useState('studio_rim');
  const [synthesizedPrompt, setSynthesizedPrompt] = useState('');
  const [isGuessing, setIsGuessing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [actionStatus, setActionStatus] = useState<string | null>(null);

  // Montage Agent States
  const [storyIdea, setStoryIdea] = useState('');
  const [storyScenesCount, setStoryScenesCount] = useState<number>(0);
  const [storyDurationPerScene, setStoryDurationPerScene] = useState<number>(0);
  const [storyGenre, setStoryGenre] = useState<'commercial' | 'drama' | 'action' | 'documentary'>('commercial');
  const [isCreatingScript, setIsCreatingScript] = useState(false);
  const [isRunningMontage, setIsRunningMontage] = useState(false);

  const isFlowUrl = (runtime.currentUrl || '').includes('flow.google') || (runtime.currentUrl || '').includes('labs.google');
  const liveSettings = runtime.flowSettings;
  const flowResults: FlowGeneratedResult[] = runtime.flowResults || [];
  const storyProject: StoryMontageProject | null = runtime.storyMontage || null;

  const handleSyncSettings = async () => {
    setIsSyncing(true);
    setActionStatus('Re-broadcasting live Google Flow settings from session…');
    try {
      await onSyncFlowSettings();
      setActionStatus('Live Google Flow settings synchronized and broadcasted successfully.');
    } catch (err: any) {
      setActionStatus(`Notice syncing settings: ${err.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const styleMap: Record<string, string> = {
    hyper_realistic: 'Hyper-realistic 8k photorealistic capture, ultra-detailed textures and physical materials, shallow cinematic depth of field',
    luxury_commercial: 'High-end luxury commercial product aesthetic, pristine macro close-up, flawless studio finish and crisp reflections',
    cinematic_film: 'Cinematic 35mm anamorphic film aesthetic, atmospheric depth, rich film grain, high dynamic range',
    cyberpunk_neon: 'Futuristic cyberpunk aesthetic, volumetric neon illumination, atmospheric light haze, reflective dark surfaces',
    high_speed_fpv: 'Dynamic fast-paced FPV perspective, rapid smooth tracking motion, cinematic motion blur'
  };

  const motionMap: Record<string, string> = {
    macro_slowmo: 'slow-motion 60fps macro focus pull with fluid physical realism',
    orbit_pan: 'smooth 360-degree orbiting camera pan rotating around the focal subject',
    push_in: 'dramatic forward push-in tracking shot gliding smoothly',
    aerial_dive: 'cinematic top-down diving aerial camera movement'
  };

  const lightingMap: Record<string, string> = {
    studio_rim: 'studio softbox lighting with crisp rim highlights on edges',
    golden_hour: 'warm golden hour sunlight, soft lens flare, atmospheric glowing backlight',
    neon_reflection: 'vibrant neon reflections on glossy dark water surface',
    dramatic_contrast: 'high-contrast dramatic film lighting, deep shadow rolloff'
  };

  const buildSynthesizedPrompt = (rawIdea: string) => {
    const ratioLabel = aspectRatio === '9:16' ? 'Vertical 9:16 format' : 'Cinematic 16:9 widescreen format';
    const styleDesc = styleMap[visualStyle] || styleMap.hyper_realistic;
    const motionDesc = motionMap[cameraMotion] || motionMap.macro_slowmo;
    const lightDesc = lightingMap[lightingStyle] || lightingMap.studio_rim;
    return `Fictional cinematic scene for a creative family-safe story: ${ratioLabel}, ${rawIdea.trim()}, ${styleDesc}, ${motionDesc}, ${lightDesc}.`;
  };

  const handleSynthesizePrompt = async () => {
    const rawIdea = userIdea.trim();
    if (!rawIdea) {
      setActionStatus('يرجى إدخال فكرة الفيديو أولاً لتخمين البرومبت الفائق.');
      return;
    }

    setIsGuessing(true);
    setActionStatus('جاري إعادة بث الإعدادات الحية وتخمين البرومبت السينمائي الفائق لـ Veo…');

    if (runtime.browserOpen) {
      void onSyncFlowSettings().catch(() => {});
    }

    const finalPrompt = buildSynthesizedPrompt(rawIdea);

    setTimeout(() => {
      setSynthesizedPrompt(finalPrompt);
      setIsGuessing(false);
      setActionStatus('تم تخمين البرومبت بنجاح! راجع الإعدادات واضغط "توليد فوري" للتنفيذ في Flow.');
    }, 450);
  };

  // Immediate 1-Click Generation in Google Flow
  const handleImmediateGenerate = async () => {
    const rawIdea = userIdea.trim();
    if (!rawIdea && !synthesizedPrompt) {
      setActionStatus('يرجى إدخال فكرة أو نص البرومبت أولاً للتوليد.');
      return;
    }

    let promptToSend = synthesizedPrompt.trim();
    if (!promptToSend) {
      promptToSend = buildSynthesizedPrompt(rawIdea);
      setSynthesizedPrompt(promptToSend);
    }

    setIsGenerating(true);
    setActionStatus(`جاري بث الإعدادات وإطلاق التوليد فوراً في Google Flow (${aspectRatio}, ${outputsCount}, ${durationSeconds} ثوانٍ)…`);

    try {
      await onGenerateFlowVideo({
        prompt: promptToSend,
        aspectRatio,
        durationSeconds,
        outputsCount
      });
      setActionStatus('تم إطلاق عملية التوليد في Google Flow بنجاح! النتيجة ستظهر في المعرض أدناه.');
    } catch (err: any) {
      setActionStatus(`تنبيه التوليد: ${err.message}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateInGoogleFlow = async () => {
    return handleImmediateGenerate();
  };

  // Montage Agent Handlers
  const handleCreateStoryScript = async () => {
    const rawStory = (storyIdea || userIdea).trim();
    if (!rawStory) {
      setActionStatus('يرجى كتابة فكرة القصة في حقل النص أولاً لنقلها إلى شات جيبيتي.');
      return;
    }

    setActionStatus('جاري نقل قصتك إلى شات جيبيتي ليحدد عدد المشاهد ومدة كل مشهد ويفكك البرومبتات مع فلتر الأمان…');
    setIsCreatingScript(true);

    try {
      if (onCreateStoryMontageScript) {
        await onCreateStoryMontageScript({
          coreIdea: rawStory,
          scenesCount: storyScenesCount || undefined,
          durationPerScene: storyDurationPerScene || undefined,
          genre: storyGenre,
          aspectRatio,
          chatGptMode: 'auto_browser'
        });
        setActionStatus('تم تفكيك القصة واستخراج المشاهد الحقيقية عبر ChatGPT بنجاح وتجهيز البرومبتات في الواجهة!');
      }
    } catch (err: any) {
      setActionStatus(`تنبيه المونتاج: ${err.message}`);
    } finally {
      setIsCreatingScript(false);
    }
  };

  const handleRunAutonomousMontage = async () => {
    const rawStory = (storyIdea || userIdea).trim();
    if (!rawStory) {
      setActionStatus('يرجى كتابة فكرة القصة في حقل النص أولاً للبدء.');
      return;
    }

    setIsRunningMontage(true);
    setActionStatus('وكيل المونتاج يعمل الآن: نقل القصة لشات جيبيتي لتحديد المشاهد والثواني ثم توليدها في Flow مع فلتر تجاوز المخالفات…');

    try {
      if (onRunStoryMontageAgent) {
        await onRunStoryMontageAgent({
          projectId: storyProject?.id,
          autoGenerateAll: true,
          coreIdea: rawStory,
          scenesCount: storyScenesCount || undefined,
          durationPerScene: storyDurationPerScene || undefined,
          genre: storyGenre,
          aspectRatio
        });
        setActionStatus('اكتمل عمل وكيل المونتاج بنجاح! تم استخراج المشاهد من شات جيبيتي وتوليد الفيديوهات ودمجها كفيديو واحد.');
      }
    } catch (err: any) {
      setActionStatus(`تنبيه وكيل المونتاج: ${err.message}`);
    } finally {
      setIsRunningMontage(false);
    }
  };

  const handleAssembleMontage = async () => {
    if (!storyProject) return;
    setActionStatus('جاري تجميع ودمج مشاهد المونتاج كفيديو موحد في الخط الزمني…');
    try {
      if (onAssembleStoryMontage) {
        await onAssembleStoryMontage({ projectId: storyProject.id });
        setActionStatus('تم تجميع المشاهد ودمج المونتاج بنجاح!');
      }
    } catch (err: any) {
      setActionStatus(`تنبيه التجميع: ${err.message}`);
    }
  };

  const handleSendMontageToOmni = async () => {
    if (!storyProject) return;
    setActionStatus('جاري نقل المونتاج الكامل وسيناريو القصة إلى استوديو النشر الموحد…');
    try {
      if (onSendMontageToOmni) {
        await onSendMontageToOmni({ projectId: storyProject.id, caption: storyProject.fullNarration });
        setActionStatus('تم تحويل المونتاج الكامل إلى Omni Publisher جاهزاً للنشر.');
      }
    } catch (err: any) {
      setActionStatus(`تنبيه النقل: ${err.message}`);
    }
  };

  const handleCopyPrompt = () => {
    if (!synthesizedPrompt) return;
    navigator.clipboard.writeText(synthesizedPrompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2500);
  };

  const mediaList = social.media || [];
  const latestMedia = mediaList[0] || null;

  return (
    <div className="tab-pane active tk-fa07bc">
      {/* Top Banner / Integration Card */}
      <section className="card tk-19fd7a">
        <div className="card-header tk-74199e">
          <div>
            <div className="tk-5ea4c5">
              <span className="status-badge is-posted tk-0219c5">
                <Bot size={13} />
                <span>Google Flow &amp; AI Montage Agent</span>
              </span>
              <span className={`status-badge ${runtime.browserOpen ? 'is-posted' : 'is-neutral'}`}>
                {runtime.browserOpen ? 'Chrome Session Active' : 'Chrome Closed'}
              </span>
              {isFlowUrl && (
                <span className="status-badge is-posted">
                  Flow Workspace Loaded
                </span>
              )}
            </div>
            <h1 className="card-title tk-fe3155">
              وكيل المونتاج الكامل وتوليد قصص الفيديو (AI Story Montage &amp; Flow Agent)
            </h1>
            <p className="card-desc">
              قدم الفكرة وسيقوم الوكيل بالولوج وتفكيكها إلى قصة سينمائية متسلسلة، وتخمين البرومبتات، وتوليد كل مشهد في Google Flow، وتجميعهم كفيديو واحد جاهز للنشر الموحد.
            </p>
          </div>

          <div className="tk-2af484">
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                setActionStatus('Navigating shared Chrome to Google Flow (flow.google.com)…');
                await onNavigateUrl('https://flow.google.com/');
                await onFocusBrowser();
                setActionStatus('Google Flow opened in Chrome.');
              }}
              disabled={busyBrowser}
              title="Navigate shared Chrome to Google Flow"
            >
              <Globe size={15} />
              <span>Launch Google Flow</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                setActionStatus('Opening pure native Google Chrome for secure login…');
                await onLaunchNativeGoogle('https://flow.google.com/');
                setActionStatus('Native Chrome opened on your screen. Sign in to your Google Account safely.');
              }}
              disabled={busyBrowser}
              title="Open pure native Chrome for secure Google Account Login"
            >
              <LogIn size={15} />
              <span>Secure Google Sign In</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                setActionStatus('Unlocking browser profile and releasing locks…');
                await onUnlockBrowser();
                setActionStatus('Browser profile unlocked successfully.');
              }}
              disabled={busyBrowser}
              title="Release profile locks if session conflict occurs"
            >
              <Unlock size={14} />
              <span>Unlock Profile</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void onFocusBrowser()}
              title="Bring Chrome window to the front"
            >
              <Maximize2 size={15} />
              <span>Focus Chrome</span>
            </button>
          </div>
        </div>

        {/* Studio Mode Selector Pills */}
        <div
          className="tk-12838b"
        >
          <button
            type="button"
            className={`tk-013fe7 ${`btn btn-sm ${studioMode === 'montage' ? 'btn-primary' : ''}`}`}
            onClick={() => setStudioMode('montage')}
          >
            <Bot size={14} />
            <span>وكيل المونتاج الكامل والقصص السينمائية (AI Story Montage Agent)</span>
            <span className="status-badge is-posted tk-d06f1e">جديد</span>
          </button>
          <button
            type="button"
            className={`tk-013fe7 ${`btn btn-sm ${studioMode === 'single' ? 'btn-primary' : ''}`}`}
            onClick={() => setStudioMode('single')}
          >
            <Wand2 size={14} />
            <span>توليد مشهد فردي وتخمين البرومبت (Single Video Studio)</span>
          </button>
        </div>

        {/* Live Broadcast of Google Flow Settings */}
        <div
          className="tk-bd4079"
        >
          <div className="tk-9a7484">
            <div className="tk-bb0618">
              <Sliders size={15} />
              <span>بث إعدادات Google Flow الحية (Live Flow Settings):</span>
            </div>
            <span className="status-badge is-posted">
              {liveSettings?.model || 'Omni 1.2 Flash'}
            </span>
            <span className="status-badge is-posted">
              {liveSettings?.mode === 'image' ? 'Image Mode' : 'Video Mode'}
            </span>
            <span className="status-badge is-neutral">
              {liveSettings?.aspectRatio || '9:16'}
            </span>
            <span className="status-badge is-neutral">
              {liveSettings?.outputsCount || 'x2'} (فيديوهات)
            </span>
            <span className="status-badge is-neutral">
              {liveSettings?.durationSeconds || 8} ثوانٍ
            </span>
            <span className="status-badge is-neutral">
              {liveSettings?.resolution || '720p'}
            </span>
            {liveSettings?.creditCost && (
              <span className="status-badge is-neutral">
                {liveSettings.creditCost}
              </span>
            )}
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={handleSyncSettings}
            disabled={isSyncing || busyBrowser}
            title="Re-broadcast current live settings directly from Google Flow"
          >
            <RefreshCw size={13} className={isSyncing ? 'spin' : ''} />
            <span>{isSyncing ? 'جاري إعادة البث…' : 'إعادة بث الإعدادات (Re-broadcast Flow)'}</span>
          </button>
        </div>

        {/* Google Sign-In & Profile Lock 2-Step Flow */}
        <div
          className="tk-f54522"
        >
          <div className="tk-eec59b">
            <div className="tk-bb0618">
              <ShieldCheck size={16} />
              <span>تسجيل دخول قوقل الآمن وحل قفل المتصفح (Google Sign-In &amp; Session Fix)</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={async () => {
                setActionStatus('Releasing profile lock and terminating stale processes…');
                await onUnlockBrowser();
                setActionStatus('Profile unlocked! You can now launch browser safely.');
              }}
              title="Click here if you see Opening in existing browser session"
            >
              <Unlock size={13} />
              <span>فك قفل المتصفح (Unlock Session)</span>
            </button>
          </div>

          <div className="tk-e7c5cf">
            <div className="tk-481c8e">
              <div className="tk-02d907">
                1. فتح كروم الأصلي لتسجيل الدخول بأمان (حل This browser or app may not be secure)
              </div>
              <p className="tk-f1ae9c">
                قوقل تمنع تسجيل الدخول داخل نوافذ الأتمتة. اضغط هنا لفتح نافذة كروم حقيقية نقية بدون أي أدوات أتمتة لتسجيل حساب قوقل وتخطي حماية قوقل بنجاح 100%.
              </p>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={async () => {
                  setActionStatus('Launching secure native Google Chrome (no automation flags)…');
                  await onLaunchNativeGoogle('https://flow.google.com/');
                  setActionStatus('Native Chrome opened on your screen. Sign in to your Google Account, then click Step 2.');
                }}
              >
                <ExternalLink size={13} />
                <span>الخطوة 1: فتح كروم وتسجيل الدخول بأمان</span>
              </button>
            </div>

            <div className="tk-481c8e">
              <div className="tk-02d907">
                2. ربط الاستوديو وتفعيل Google Flow
              </div>
              <p className="tk-f1ae9c">
                بعد تسجيل الدخول في كروم، اضغط هنا لفك أي قفل تلقائياً ومزامنة مساحة Google Flow داخل الاستوديو.
              </p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  setActionStatus('Connecting Studio to Google Flow session…');
                  await onRefreshBrowser();
                  setActionStatus('Studio connected! Google Flow workspace active.');
                }}
                title="Connect Studio to the authenticated Google session"
              >
                <RefreshCw size={13} />
                <span>الخطوة 2: ربط الاستوديو مع Google Flow</span>
              </button>
            </div>
          </div>
        </div>

        {actionStatus && (
          <div
            className="tk-210b0d"
          >
            {actionStatus}
          </div>
        )}
      </section>

      {/* Main Grid: 2 Columns */}
      <div className="workspace tk-033fe7">
        {/* Left Column */}
        <div className="col-main">
          {/* VIEW A: AUTONOMOUS STORY MONTAGE AGENT */}
          {studioMode === 'montage' && (
            <>
              {/* Card 1: Story Montage Director Inputs */}
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title tk-013fe7">
                      <Bot size={17} />
                      <span>وكيل المخرج والمونتاج السينمائي (AI Story Montage Director)</span>
                    </h2>
                    <p className="card-desc">
                      أدخل فكرة القصة أو السيناريو وسيقوم الوكيل بتفكيكها إلى مشاهد مترابطة، توليدها في Flow، ودمجها كفيديو واحد
                    </p>
                  </div>
                </div>

                <div className="card-body">
                  <div className="field-group tk-246fef">
                    <div className="tk-1c9ea3">
                      <label className="field-label tk-735854">
                        فكرة القصة أو السيناريو الكامل (Story Concept / Narrative Script)
                      </label>
                      <span className="status-badge is-posted tk-44d3d7">
                        ChatGPT Auto-Director &amp; Veo Safety Filter
                      </span>
                    </div>
                    <div className="field-hint tk-186182">
                      يتم إرسال هذا النص حصراً إلى ChatGPT ليقرر عدد المشاهد وعدد الثواني المطلوبة وصياغة البرومبتات دون أي مخالفات لسياسات Google Veo.
                    </div>
                    <textarea
                      className="input tk-2d5ab7"
                      placeholder="اكتب هنا أي قصة أو فكرة أو نكتة ترغب في تحويلها لمونتاج فيديو متكامل..."
                      value={storyIdea}
                      onChange={(e) => setStoryIdea(e.target.value)}
                    />
                  </div>

                  <div
                    className="tk-ca2061"
                  >
                    <div className="tk-d5e0f0">
                      <Clapperboard size={15} />
                      <span>معايير التفكيك والمونتاج السينمائي (Montage Parameters)</span>
                    </div>

                    <div className="tk-acd497">
                      {/* Scenes Count */}
                      <div>
                        <label className="field-label tk-b32e8b">
                          <ListOrdered size={13} />
                          <span>عدد المشاهد (Number of Scenes)</span>
                        </label>
                        <select
                          className="input"
                          value={storyScenesCount}
                          onChange={(e) => setStoryScenesCount(Number(e.target.value))}
                        >
                          <option value={0}>تحديد ذكي تلقائي بواسطة ChatGPT (Auto-Detect)</option>
                          <option value={2}>مشهدان (2 مشاهد - سريع وموجز)</option>
                          <option value={3}>3 مشاهد (المقدمة · التحول · الخاتمة)</option>
                          <option value={4}>4 مشاهد (قصة سينمائية متوازنة)</option>
                          <option value={5}>5 مشاهد (فيلم قصير متكامل وتفصيلي)</option>
                        </select>
                      </div>

                      {/* Duration per Scene */}
                      <div>
                        <label className="field-label tk-b32e8b">
                          <Clock size={13} />
                          <span>مدة كل مشهد (Duration per Scene)</span>
                        </label>
                        <select
                          className="input"
                          value={storyDurationPerScene}
                          onChange={(e) => setStoryDurationPerScene(Number(e.target.value))}
                        >
                          <option value={0}>تحديد ذكي تلقائي بواسطة ChatGPT (Auto 5s/8s)</option>
                          <option value={8}>8 ثوانٍ لكل مشهد (عمق سينمائي كامل لـ Veo)</option>
                          <option value={5}>5 ثوانٍ لكل مشهد (سريع وخاطف للريلز)</option>
                        </select>
                      </div>

                      {/* Genre / Style */}
                      <div>
                        <label className="field-label tk-f757d1">
                          أسلوب ونمط الإخراج (Cinematic Genre)
                        </label>
                        <select
                          className="input"
                          value={storyGenre}
                          onChange={(e) => setStoryGenre(e.target.value as any)}
                        >
                          <option value="commercial">إعلان تجاري فاخر ملهم (Luxury Commercial)</option>
                          <option value="drama">دراما سينمائية عميقة (Cinematic Drama)</option>
                          <option value="action">حركة وتشويق سريع (Action &amp; Fast Energy)</option>
                          <option value="documentary">وثائقي واقعي فوتوغرافي (Realistic Documentary)</option>
                        </select>
                      </div>
                    </div>

                    <div className="tk-181ad9">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleCreateStoryScript}
                        disabled={isCreatingScript || busyBrowser}
                        title="يقوم جبيتي بتفكيك القصة وصياغة برومبت سينمائي مخصص لكل مقطع وحفظهم"
                      >
                        {isCreatingScript ? <RefreshCw size={15} className="spin" /> : <Sparkles size={15} />}
                        <span>{isCreatingScript ? 'جاري الولوج لـ ChatGPT وتفكيك القصة…' : '1. تفكيك القصة واستخراج برومبت كل مقطع عبر ChatGPT'}</span>
                      </button>

                      <button
                        type="button"
                        className="btn"
                        onClick={handleRunAutonomousMontage}
                        disabled={isRunningMontage || isCreatingScript || busyBrowser}
                        title="يرسل كل مقطع لـ Flow لتوليد فيديو واحد (x1) ثم يجمعهم معاً في خط زمني موحد ليكون مشهد قصة كامل"
                      >
                        {isRunningMontage ? <RefreshCw size={15} className="spin" /> : <Play size={15} />}
                        <span>{isRunningMontage ? 'جاري توليد وتجميع القصة في Flow…' : '2. إطلاق دورة المونتاج الكاملة في Flow (فيديو واحد x1 لكل مقطع ودمج القصة)'}</span>
                      </button>
                    </div>

                    {isCreatingScript && (
                      <div
                        className="tk-84fb32"
                      >
                        <RefreshCw size={15} className="spin" />
                        <span>الوكيل الذكي يعمل الآن: جاري فتح كروم، التوجه لـ ChatGPT، وإدخال برومبت الإخراج السينمائي واستخراج المشاهد…</span>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Card 2: Interactive Storyboard & Timeline Montage */}
              {storyProject && (
                <section className="card tk-19fd7a">
                  <div className="card-header">
                    <div>
                      <div className="tk-5ea4c5">
                        <span className="status-badge is-posted">
                          {storyProject.scenes.length} مشاهد متسلسلة
                        </span>
                        <span className="status-badge is-neutral">
                          المدة الإجمالية: {storyProject.totalDurationSeconds} ثانية
                        </span>
                        <span className="status-badge is-neutral">
                          {storyProject.aspectRatio}
                        </span>
                      </div>
                      <h2 className="card-title tk-c14ee8">
                        {storyProject.storyTitle}
                      </h2>
                    </div>

                    <div className="tk-2af484">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleRunAutonomousMontage}
                        disabled={isRunningMontage || busyBrowser}
                        title="Run the agent to generate every scene in Google Flow and assemble them into one video"
                      >
                        <Play size={14} />
                        <span>{isRunningMontage ? 'جاري تشغيل وكيل المونتاج…' : 'إطلاق وكيل المونتاج الكامل (Run Montage Agent)'}</span>
                      </button>

                      <button
                        type="button"
                        className="btn"
                        onClick={handleSendMontageToOmni}
                        title="Send complete story narration and assembled video to Omni Publisher"
                      >
                        <Send size={14} />
                        <span>نقل المونتاج إلى Omni Publisher</span>
                      </button>
                    </div>
                  </div>

                  <div className="card-body">
                    {/* Storyboard Scenes Grid */}
                    <div className="tk-b945fe">
                      {storyProject.scenes.map((scene) => (
                        <div
                          key={scene.id}
                          className="tk-f29963"
                        >
                          <div className="tk-9b9abb">
                            <div
                              className="tk-e5589d"
                            >
                              {scene.thumbnailUrl ? (
                                <img
                                  src={scene.thumbnailUrl}
                                  alt={scene.title}
                                  className="tk-8d74e4"
                                />
                              ) : (
                                <div className="tk-1d9250">
                                  <Film size={20} className="tk-30b8d1" />
                                  <div className="tk-e1c71f">مشهد {scene.sceneNumber}</div>
                                </div>
                              )}
                              <span
                                className="tk-1db2d3"
                              >
                                {scene.durationSeconds}s
                              </span>
                            </div>

                            <div className="tk-50933f">
                              <div className="tk-52c507">
                                <span className="tk-4adb1b">
                                  {scene.title}
                                </span>
                                <span className={`status-badge ${scene.status === 'ready' ? 'is-posted' : scene.status === 'generating' ? 'is-pending' : 'is-neutral'}`}>
                                  {scene.status === 'ready' ? 'جاهز 100%' : scene.status === 'generating' ? 'جاري التوليد…' : 'في الانتظار'}
                                </span>
                              </div>

                              <p className="tk-dbfb7e">
                                {scene.rawConcept}
                              </p>

                              <div className="tk-a54a62">
                                <span className="status-badge is-neutral tk-4b122d">
                                  {scene.durationSeconds} ثوانٍ
                                </span>
                                <span className="status-badge is-neutral tk-4b122d">
                                  حركة: {scene.cameraMotion.slice(0, 24)}…
                                </span>
                              </div>

                              {/* Dedicated Clip Prompt from ChatGPT */}
                              <div
                                className="tk-07965e"
                              >
                                <div className="tk-0575c9">
                                  برومبت المقطع لـ Google Flow (Veo Prompt):
                                </div>
                                <div className="tk-104be2">
                                  {scene.guessedPrompt}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="tk-7ddf83">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={async () => {
                                setActionStatus(`جاري إرسال برومبت المشهد ${scene.sceneNumber} وتوليد فيديو واحد (x1) في Google Flow…`);
                                try {
                                  await onGenerateFlowVideo({
                                    prompt: scene.guessedPrompt,
                                    aspectRatio: storyProject.aspectRatio,
                                    durationSeconds: scene.durationSeconds,
                                    outputsCount: 'x1'
                                  });
                                  setActionStatus(`تم إطلاق توليد فيديو واحد (x1) للمشهد ${scene.sceneNumber} في Flow بنجاح!`);
                                } catch (err: any) {
                                  setActionStatus(`تعذر توليد المشهد ${scene.sceneNumber}: ${err.message}`);
                                }
                              }}
                              disabled={busyBrowser}
                              title="توليد فيديو واحد (x1) لهذا المشهد خصيصاً في Google Flow"
                            >
                              <Play size={13} />
                              <span>توليد فيديو هذا المقطع (x1)</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              onClick={() => {
                                navigator.clipboard.writeText(scene.guessedPrompt);
                                setActionStatus(`تم نسخ برومبت المشهد ${scene.sceneNumber}!`);
                              }}
                              title="Copy synthesized prompt for this scene"
                            >
                              <Copy size={13} />
                              <span>نسخ البرومبت</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Timeline Summary Box */}
                    <div
                      className="tk-0ae308"
                    >
                      <div>
                        <div className="tk-87fbe2">
                          تسلسل الخط الزمني الموحد (Unified Montage Sequence)
                        </div>
                        <div className="field-hint">
                          سيتم تجميع جميع المشاهد بالتتابع لتكوين مقطع فيديو واحد متكامل مدته {storyProject.totalDurationSeconds} ثانية.
                        </div>
                      </div>

                      <div className="tk-2af484">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={handleAssembleMontage}
                          disabled={isRunningMontage || busyBrowser}
                          title="تركيب وتجميع المقاطع في الخط الزمني لـ Flow عبر زر + وتنزيل المقطع الموحد"
                        >
                          <Layers size={13} />
                          <span>{isRunningMontage ? 'جاري تركيب المشاهد وتنزيل الفيديو…' : 'تركيب المشاهد وتنزيل الفيديو النهائي الموحد'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleRunAutonomousMontage}
                          disabled={isRunningMontage || busyBrowser}
                        >
                          <Play size={13} />
                          <span>تنفيذ المونتاج الكامل في Google Flow</span>
                        </button>
                      </div>
                    </div>

                    {/* Master Assembled Story Video Player */}
                    {(storyProject.finalVideoUrl || storyProject.montageVideoUrl || storyProject.status === 'completed') && (
                      <div
                        className="tk-4f7658"
                      >
                        <div className="tk-8314e2">
                          <div className="tk-a58096">
                            <CheckCircle2 size={18} className="tk-e153ec" />
                            <span className="tk-584247">
                              الفيديو المونتاج النهائي الموحد (Final Assembled Story Video)
                            </span>
                          </div>
                          <div className="tk-07988e">
                            <span className="status-badge is-posted tk-2c42ad">
                              جاهز 100% · {storyProject.totalDurationSeconds} ثانية
                            </span>
                            <span className="status-badge is-neutral tk-2c42ad">
                              {storyProject.aspectRatio} · 720p HD
                            </span>
                            <span className="status-badge is-neutral tk-2c42ad">
                              {storyProject.scenesCount} مقاطع مدمجة
                            </span>
                          </div>
                        </div>

                        {/* Video Player Display */}
                        <div className="tk-764194">
                          {(storyProject.finalVideoUrl || storyProject.montageVideoUrl) ? (
                            <video
                              controls
                              playsInline
                              autoPlay
                              loop
                              className="tk-3d24a3"
                              src={storyProject.finalVideoUrl || storyProject.montageVideoUrl}
                            />
                          ) : (
                            <div className="tk-f10044">
                              <Film size={36} className="tk-5ed74d" />
                              <div className="tk-2efcea">تم تجميع المشاهد بنجاح على الخط الزمني في Google Flow</div>
                              <div className="tk-62c61b">انقر على زر التحميل أدناه لتنزيل ملف MP4 الموحد أو معاينته مباشرة في كروم</div>
                            </div>
                          )}
                        </div>

                        {/* Actions Bar */}
                        <div className="tk-eec59b">
                          <div className="tk-2af484">
                            {(storyProject.finalVideoUrl || storyProject.montageVideoUrl) && (
                              <a
                                href={storyProject.finalVideoUrl || storyProject.montageVideoUrl}
                                download={`story-montage-${storyProject.id}.mp4`}
                                className="btn btn-primary btn-sm tk-7bda19"
                              >
                                <Download size={14} />
                                <span>تحميل الفيديو النهائي الموحد (Download .MP4)</span>
                              </a>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={handleSendMontageToOmni}
                              title="نقل الفيديو النهائي ووصف القصة إلى Omni Publisher للنشر التلقائي"
                            >
                              <Share2 size={14} />
                              <span>نقل إلى Omni Publisher (Reels / TikTok / Shorts)</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={handleAssembleMontage}
                            disabled={isRunningMontage || busyBrowser}
                          >
                            <RefreshCw size={13} className={isRunningMontage ? 'spin' : ''} />
                            <span>إعادة تجميع وتنزيل المونتاج من Flow</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}
            </>
          )}

          {/* VIEW B: SINGLE VIDEO GUESSING & GENERATION */}
          {studioMode === 'single' && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title tk-013fe7">
                    <Wand2 size={16} />
                    <span>مركز تخمين البرومبت وتوليد المشهد (Single Video Guessing &amp; Generation)</span>
                  </h2>
                  <p className="card-desc">
                    أدخل فكرة الفيديو، حدد إعدادات التخمين وعدد الفيديوهات والثواني، وقم بالتوليد المباشر في Google Flow
                  </p>
                </div>
              </div>

              <div className="card-body">
                {/* Core Idea Input */}
                <div className="field-group tk-246fef">
                  <label className="field-label tk-383b90">
                    فكرة الفيديو أو البرومبت الأولي (Video Idea / Core Concept)
                  </label>
                  <textarea
                    className="input tk-a946dc"
                    placeholder="مثال: مشروب قهوة ساخن يسكب في كوب زجاجي مع تصاعد البخار ببطء، عطر فاخر يطفو في الهواء مع قطرات ماء كريستالية، سيارة رياضية تسير في شوارع نيون ليلاً..."
                    value={userIdea}
                    onChange={(e) => setUserIdea(e.target.value)}
                  />
                </div>

                {/* Guessing Settings Controls */}
                <div
                  className="tk-ca2061"
                >
                  <div className="tk-d5e0f0">
                    <Clapperboard size={15} />
                    <span>إعدادات وخيارات التخمين السينمائي (Guessing Parameters)</span>
                  </div>

                  <div className="tk-acd497">
                    {/* Outputs Count */}
                    <div>
                      <label className="field-label tk-b32e8b">
                        <Layers size={13} />
                        <span>عدد الفيديوهات (Number of Videos)</span>
                      </label>
                      <select
                        className="input"
                        value={outputsCount}
                        onChange={(e) => setOutputsCount(e.target.value as 'x1' | 'x2' | 'x3' | 'x4')}
                      >
                        <option value="x1">x1 فيديو واحد (24 رصيد)</option>
                        <option value="x2">x2 فيديوهين (48 رصيد - موصى به)</option>
                        <option value="x3">x3 ثلاثة فيديوهات (72 رصيد)</option>
                        <option value="x4">x4 أربعة فيديوهات (96 رصيد)</option>
                      </select>
                    </div>

                    {/* Duration in Seconds */}
                    <div>
                      <label className="field-label tk-b32e8b">
                        <Clock size={13} />
                        <span>مدة الفيديو بالثواني (Duration in Seconds)</span>
                      </label>
                      <select
                        className="input"
                        value={durationSeconds}
                        onChange={(e) => setDurationSeconds(Number(e.target.value))}
                      >
                        <option value={8}>8 ثوانٍ (Veo القياسية - عمق سينمائي كامل)</option>
                        <option value={5}>5 ثوانٍ (سريع وخاطف للريلز)</option>
                      </select>
                    </div>

                    {/* Aspect Ratio */}
                    <div>
                      <label className="field-label tk-f757d1">
                        الأبعاد (Aspect Ratio)
                      </label>
                      <select
                        className="input"
                        value={aspectRatio}
                        onChange={(e) => setAspectRatio(e.target.value as '9:16' | '16:9')}
                      >
                        <option value="9:16">9:16 (عمودي - Reels &amp; TikTok)</option>
                        <option value="16:9">16:9 (سينمائي عريض - Landscape)</option>
                      </select>
                    </div>

                    {/* Visual Style */}
                    <div>
                      <label className="field-label tk-f757d1">
                        نمط الإخراج الفني (Visual Style)
                      </label>
                      <select
                        className="input"
                        value={visualStyle}
                        onChange={(e) => setVisualStyle(e.target.value)}
                      >
                        <option value="hyper_realistic">واقعي فوتوغرافي فائق الدقة (Hyper-Realistic 8K)</option>
                        <option value="luxury_commercial">إعلان تجاري فاخر للمنتجات (Luxury Commercial)</option>
                        <option value="cinematic_film">فيلم سينمائي ودراما (Cinematic 35mm Film)</option>
                        <option value="cyberpunk_neon">سايبربانك ونيون مستقبلي (Cyberpunk Neon)</option>
                        <option value="high_speed_fpv">طيران درون سريع FPV (High-Speed Drone)</option>
                      </select>
                    </div>

                    {/* Camera Motion */}
                    <div>
                      <label className="field-label tk-f757d1">
                        حركة الكاميرا (Camera Motion)
                      </label>
                      <select
                        className="input"
                        value={cameraMotion}
                        onChange={(e) => setCameraMotion(e.target.value)}
                      >
                        <option value="macro_slowmo">تصوير ماكرو بطيء سلس (Macro Slow-Mo 60fps)</option>
                        <option value="orbit_pan">دوران دائري سلس حول الهدف (360 Smooth Orbit)</option>
                        <option value="push_in">اندفاع درامي أمامي تدريجي (Dramatic Push-In)</option>
                        <option value="aerial_dive">لقطة درون هوائية هابطة (Cinematic Aerial Dive)</option>
                      </select>
                    </div>

                    {/* Lighting Style */}
                    <div>
                      <label className="field-label tk-f757d1">
                        الإضاءة والجو المحيط (Lighting &amp; Mood)
                      </label>
                      <select
                        className="input"
                        value={lightingStyle}
                        onChange={(e) => setLightingStyle(e.target.value)}
                      >
                        <option value="studio_rim">إضاءة استوديو ناعمة مع هالة حواف (Studio Rim Light)</option>
                        <option value="golden_hour">ضوء الساعة الذهبية الدافئ (Warm Golden Hour)</option>
                        <option value="neon_reflection">إضاءة نيون مع انعكاسات مائية (Neon Reflections)</option>
                        <option value="dramatic_contrast">إضاءة سينمائية عالية التباين (Dramatic Chiaroscuro)</option>
                      </select>
                    </div>
                  </div>

                  <div className="tk-181ad9">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleImmediateGenerate}
                      disabled={isGenerating || isGuessing || !userIdea.trim() || busyBrowser}
                      title="Generate video directly in Google Flow in 1 click"
                    >
                      <Play size={15} />
                      <span>{isGenerating ? 'جاري التوليد في Flow…' : 'توليد فوري في Google Flow (Generate Now)'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={handleSynthesizePrompt}
                      disabled={isGuessing || isGenerating || !userIdea.trim()}
                      title="Synthesize and inspect the master prompt before generating"
                    >
                      <Sparkles size={15} />
                      <span>{isGuessing ? 'جاري التخمين…' : 'تخمين ومراجعة البرومبت (Synthesize Prompt)'}</span>
                    </button>
                  </div>
                </div>

                {/* Synthesized Output & One-Click Generation */}
                {synthesizedPrompt && (
                  <div
                    className="tk-0bbab5"
                  >
                    <div className="tk-183f8f">
                      <div className="tk-bb0618">
                        <Wand2 size={15} />
                        <span>البرومبت المخمّن النهائي (Synthesized Master Prompt)</span>
                      </div>
                      <div className="tk-6209be">
                        <span className="status-badge is-posted">
                          {aspectRatio} Omni 1.2 Flash
                        </span>
                        <span className="status-badge is-neutral">
                          {outputsCount} فيديوهات · {durationSeconds}s
                        </span>
                      </div>
                    </div>

                    <textarea
                      className="input tk-5dcf08"
                      value={synthesizedPrompt}
                      onChange={(e) => setSynthesizedPrompt(e.target.value)}
                    />

                    <div className="tk-17630b">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={handleCopyPrompt}
                      >
                        {copiedPrompt ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedPrompt ? 'تم النسخ!' : 'نسخ البرومبت (Copy)'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={handleGenerateInGoogleFlow}
                        disabled={isGenerating || busyBrowser}
                      >
                        <Play size={14} />
                        <span>{isGenerating ? 'جاري التوليد في Google Flow…' : 'توليد الفيديو مباشرة في Google Flow (Generate Now)'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Section: Live Generated Video Results */}
          <section className="card tk-19fd7a">
            <div className="card-header">
              <div>
                <h2 className="card-title tk-013fe7">
                  <Film size={16} />
                  <span>نتائج توليد الفيديو (Generated Video Results)</span>
                </h2>
                <p className="card-desc">
                  الفيديوهات المنشأة عبر Google Flow مع إمكانية المعاينة ونقلها مباشرة إلى استوديو النشر الموحد
                </p>
              </div>
              <span className="status-badge is-neutral">
                {flowResults.length} مقاطع
              </span>
            </div>

            <div className="card-body">
              {flowResults.length === 0 ? (
                <div
                  className="tk-7bd090"
                >
                  <Film size={32} className="tk-9734d9" />
                  <div className="tk-8ca69e">
                    لم يتم توليد أي فيديوهات حتى الآن
                  </div>
                  <div className="field-hint">
                    أدخل فكرة الفيديو أو القصة أعلاه، واضغط &quot;توليد&quot; لبدء الإنشاء والمونتاج.
                  </div>
                </div>
              ) : (
                <div className="tk-20f7f5">
                  {flowResults.map((item) => (
                    <div
                      key={item.id}
                      className="tk-c71d2c"
                    >
                      <div className="tk-98026d">
                        {item.thumbnailUrl ? (
                          <div
                            className="tk-09e6f4"
                          >
                            <img
                              src={item.thumbnailUrl}
                              alt={item.videoTitle || 'Flow Video'}
                              className="tk-8d74e4"
                            />
                            <div
                              className="tk-a4ace0"
                            >
                              <Play size={20} color="#fff" />
                            </div>
                            <span
                              className="tk-1db2d3"
                            >
                              {item.durationSeconds || 8}s
                            </span>
                          </div>
                        ) : (
                          <div
                            className="tk-34cc52"
                          >
                            <RefreshCw size={18} className="spin" color="var(--primary)" />
                            <span className="tk-3c5606">
                              {item.outputsCount}
                            </span>
                          </div>
                        )}

                        <div className="tk-50933f">
                          <div className="tk-52c507">
                            <span className="tk-2efcea">
                              {item.videoTitle || 'Google Flow Video'}
                            </span>
                            <span className={`status-badge ${item.status === 'ready' || item.status === 'completed' ? 'is-posted' : 'is-pending'}`}>
                              {item.status === 'ready' || item.status === 'completed' ? (
                                <span className="tk-07010e">
                                  <CheckCircle2 size={12} />
                                  <span>جاهز 100%</span>
                                </span>
                              ) : (
                                <span>{item.progress || 'جاري التوليد…'}</span>
                              )}
                            </span>
                          </div>

                          <p
                            className="tk-0b607b"
                            title={item.prompt}
                          >
                            {item.prompt}
                          </p>

                          <div className="tk-07988e">
                            <span className="status-badge is-neutral tk-2c42ad">
                              {item.aspectRatio}
                            </span>
                            <span className="status-badge is-neutral tk-2c42ad">
                              {item.durationSeconds}s
                            </span>
                            <span className="status-badge is-neutral tk-2c42ad">
                              {item.outputsCount} فيديوهات
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="tk-96dc8f">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={async () => {
                            setActionStatus('Preparing video and navigating to Omni Publisher…');
                            await onSendFlowToOmni(item.id, item.prompt);
                            setActionStatus('Video pre-filled in Omni Publisher.');
                          }}
                          title="Transfer this video and prompt to Omni Publisher"
                        >
                          <Send size={13} />
                          <span>نقل إلى استوديو النشر الموحد (Send to Omni)</span>
                        </button>

                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            if (item.projectUrl) {
                              await onNavigateUrl(item.projectUrl);
                            }
                            await onFocusBrowser();
                          }}
                          title="View this video in Google Flow Chrome workspace"
                        >
                          <ExternalLink size={13} />
                          <span>عرض في Flow</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Card: Import Video & Send to Omni Publisher */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title tk-013fe7">
                  <Video size={16} />
                  <span>توزيع ونشر الفيديو المكتمل (Publish Video to Multi-Channels)</span>
                </h2>
                <p className="card-desc">
                  ارفع المقطع الذي تم توليده من Google Flow ووزعه مباشرة إلى TikTok, Instagram Reels و Facebook
                </p>
              </div>
            </div>

            <div className="card-body">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="tk-8251cb"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onUploadMedia(e.target.files);
                  }
                }}
              />

              <div
                className="tk-874ccc"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadCloud size={32} className="tk-55ba6e" />
                <div className="tk-2efcea">
                  اضغط لاختيار فيديو Google Flow لتوزيعه
                </div>
                <div className="field-hint tk-073259">
                  يدعم صيغ MP4, MOV, WEBM مع الاحتفاظ بنفس الجودة الأصلية.
                </div>
              </div>

              {latestMedia && (
                <div
                  className="tk-be8b31"
                >
                  <div className="tk-15ae1b">
                    <Film size={18} />
                    <div>
                      <div className="tk-4adb1b">{latestMedia.originalName}</div>
                      <div className="field-hint">
                        {(latestMedia.size / (1024 * 1024)).toFixed(1)} MB - جاهز للنشر الفوري
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={onNavigateToOmni}
                  >
                    <span>إرسال إلى استوديو النشر الموحد (Omni Publisher)</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Live Chrome Screen Preview & Navigation Controls */}
        <div className="col-side">
          {/* Card: Live Chrome Screen Preview */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title tk-013fe7">
                  <Eye size={16} />
                  <span>Google Chrome Live Screen</span>
                </h3>
                <p className="card-desc">Interactive view of Google Flow session</p>
              </div>
              <span className={`status-badge ${runtime.browserOpen ? 'is-posted' : 'is-neutral'}`}>
                {runtime.browserOpen ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="card-body">
              <BrowserPreviewCard
                runtime={runtime}
                busyBrowser={busyBrowser}
                onLaunchBrowser={onRefreshBrowser}
              />
            </div>
          </section>

          {/* Quick Shortcuts */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title tk-92985e">
                Google &amp; AI Studio Shortcuts
              </h3>
              <p className="card-desc">Quick navigation links for AI video creation</p>
            </div>
            <div className="card-body tk-6597c4">
              <div
                className="tk-14d877"
              >
                <div>
                  <div className="tk-87fbe2">Google Flow Studio</div>
                  <div className="field-hint tk-2c42ad">flow.google.com</div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onNavigateUrl('https://flow.google.com/')}
                >
                  <ExternalLink size={13} />
                  <span>Open</span>
                </button>
              </div>

              <div
                className="tk-14d877"
              >
                <div>
                  <div className="tk-87fbe2">ChatGPT AI Writer</div>
                  <div className="field-hint tk-2c42ad">chatgpt.com</div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onNavigateUrl('https://chatgpt.com/')}
                >
                  <ExternalLink size={13} />
                  <span>Open</span>
                </button>
              </div>

              <div
                className="tk-14d877"
              >
                <div>
                  <div className="tk-87fbe2">Google Labs FX Suite</div>
                  <div className="field-hint tk-2c42ad">labs.google/fx</div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onNavigateUrl('https://labs.google/fx')}
                >
                  <ExternalLink size={13} />
                  <span>Open</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
