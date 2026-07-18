import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Heart,
  Home,
  Image as ImageIcon,
  Info,
  LocateFixed,
  MapPin,
  Sparkles,
  Star,
  Utensils,
  WandSparkles,
  X,
} from "./icons";
import type { MealAnalysis, MealItem, Recommendation, TasteProfile } from "@meshinext/shared";
import { apiClient, isDemoMode } from "./api/client";
import type { SavedMeal } from "./api/types";
import { compressMealImage } from "./lib/image";
import { scaleItem, totalNutrition } from "./lib/nutrition";

type Tab = "home" | "memories" | "next" | "taste";
type CaptureStep = "pick" | "analyzing" | "review" | "style" | "save" | "done";

const demoCards = [
  { title: "麻婆豆腐", meta: "昨日・うまさ 5", tone: "red", icon: "麻" },
  { title: "炙りサーモン", meta: "7/16・うまさ 4", tone: "salmon", icon: "鮭" },
  { title: "スパイスカレー", meta: "7/14・うまさ 5", tone: "gold", icon: "香" },
];

function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [step, setStep] = useState<CaptureStep>("pick");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [generatedUrl, setGeneratedUrl] = useState<string>("");
  const [analysis, setAnalysis] = useState<MealAnalysis | null>(null);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const [taste, setTaste] = useState<TasteProfile | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [toast, setToast] = useState("");

  useEffect(() => {
    void Promise.all([apiClient.listMeals(), apiClient.getTasteProfile()]).then(([meals, profile]) => {
      setSavedMeals(meals);
      setTaste(profile);
    });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const openCapture = () => {
    setStep("pick");
    setCaptureOpen(true);
  };

  const closeCapture = () => {
    if (step === "analyzing") return;
    setCaptureOpen(false);
  };

  const finishCapture = async (meal: SavedMeal) => {
    setSavedMeals((current) => [meal, ...current]);
    setStep("done");
    setToast("食の記憶に保存しました");
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" aria-label="ホームへ" onClick={() => setTab("home")}>
          <span className="brand-mark">め</span>
          <span>MeshiNext</span>
        </button>
        <div className="topbar-actions">
          {isDemoMode && <span className="demo-pill"><span /> DEMO</span>}
          <button className="avatar" aria-label="好みプロフィール" onClick={() => setTab("taste")}>K</button>
        </div>
      </header>

      <main className="main-content">
        {tab === "home" && <HomeView onCapture={openCapture} onNext={() => setTab("next")} savedMeals={savedMeals} />}
        {tab === "memories" && <MemoriesView meals={savedMeals} />}
        {tab === "next" && (
          <NextMealView recommendations={recommendations} setRecommendations={setRecommendations} />
        )}
        {tab === "taste" && <TasteView taste={taste} mealsCount={savedMeals.length + 12} />}
      </main>

      <nav className="bottom-nav" aria-label="メインナビゲーション">
        <NavButton active={tab === "home"} icon={<Home />} label="ホーム" onClick={() => setTab("home")} />
        <NavButton active={tab === "memories"} icon={<ImageIcon />} label="思い出" onClick={() => setTab("memories")} />
        <button className="capture-fab" onClick={openCapture} aria-label="メシを撮る"><Camera /></button>
        <NavButton active={tab === "next"} icon={<Sparkles />} label="次のメシ" onClick={() => setTab("next")} />
        <NavButton active={tab === "taste"} icon={<Heart />} label="好み" onClick={() => setTab("taste")} />
      </nav>

      {captureOpen && (
        <CaptureFlow
          step={step}
          setStep={setStep}
          imageFile={imageFile}
          setImageFile={setImageFile}
          previewUrl={previewUrl}
          setPreviewUrl={setPreviewUrl}
          generatedUrl={generatedUrl}
          setGeneratedUrl={setGeneratedUrl}
          analysis={analysis}
          setAnalysis={setAnalysis}
          onClose={closeCapture}
          onSaved={finishCapture}
          onDone={() => {
            setCaptureOpen(false);
            setTab("memories");
          }}
        />
      )}
      {toast && <div className="toast"><Check /> {toast}</div>}
    </div>
  );
}

function HomeView({ onCapture, onNext, savedMeals }: { onCapture: () => void; onNext: () => void; savedMeals: SavedMeal[] }) {
  return (
    <div className="page home-page">
      <section className="greeting">
        <p>7月18日 土曜日</p>
        <h1>こんにちは、<br /><em>次は何を食べる？</em></h1>
      </section>

      <button className="next-hero" onClick={onNext}>
        <div className="next-hero-top">
          <span className="eyebrow light"><Sparkles /> NEXT MEAL</span>
          <span className="match">91% MATCH</span>
        </div>
        <div className="dish-visual pho"><span>香</span></div>
        <div className="next-hero-copy">
          <div>
            <p>今日のあなたに</p>
            <h2>蒸し鶏の香草フォー</h2>
          </div>
          <ArrowRight />
        </div>
        <p className="recommendation-reason">昨日は脂質が多め。鶏料理と麺の好みに合い、野菜もしっかり補えます。</p>
        <div className="tag-row"><span>徒歩6分</span><span>高たんぱく</span><span>野菜 +2品</span></div>
      </button>

      <section className="nutrition-section">
        <div className="section-heading">
          <div><span className="eyebrow">TODAY</span><h2>今日の栄養</h2></div>
          <span className="estimate-label">参考値</span>
        </div>
        <div className="calorie-card">
          <div className="calorie-ring"><strong>1,240</strong><span>/ 2,000 kcal</span></div>
          <div className="macro-list">
            <Macro label="たんぱく質" value="54g" progress={72} color="green" />
            <Macro label="脂質" value="48g" progress={80} color="orange" />
            <Macro label="炭水化物" value="142g" progress={58} color="brown" />
          </div>
        </div>
        <div className="nutrition-note"><Info /><span><strong>食物繊維があと 8g</strong><br />次の食事で野菜や豆を足すとバランス◎</span></div>
      </section>

      <section>
        <div className="section-heading">
          <div><span className="eyebrow">MEMORIES</span><h2>最近のうまかった</h2></div>
          <button className="text-button">すべて見る <ChevronRight /></button>
        </div>
        <div className="memory-strip">
          {savedMeals.slice(0, 1).map((meal) => (
            <article className="memory-card" key={meal.id}>
              <div className="memory-photo uploaded" style={{ backgroundImage: `url(${meal.generatedImageUrl || meal.originalImageUrl})` }} />
              <h3>{meal.analysis.mealTitle}</h3><p>たった今・うまさ {meal.rating}</p>
            </article>
          ))}
          {demoCards.map((card) => (
            <article className="memory-card" key={card.title}>
              <div className={`memory-photo ${card.tone}`}><span>{card.icon}</span><div className="rating-badge"><Star /> 5</div></div>
              <h3>{card.title}</h3><p>{card.meta}</p>
            </article>
          ))}
        </div>
      </section>

      <button className="primary-cta" onClick={onCapture}><Camera /> メシを撮る <span>AIで約10秒</span></button>
      <p className="privacy-note">写真は7日後に自動削除されます</p>
    </div>
  );
}

function CaptureFlow(props: {
  step: CaptureStep;
  setStep: (step: CaptureStep) => void;
  imageFile: File | null;
  setImageFile: (file: File | null) => void;
  previewUrl: string;
  setPreviewUrl: (url: string) => void;
  generatedUrl: string;
  setGeneratedUrl: (url: string) => void;
  analysis: MealAnalysis | null;
  setAnalysis: (analysis: MealAnalysis | null) => void;
  onClose: () => void;
  onSaved: (meal: SavedMeal) => void;
  onDone: () => void;
}) {
  const { step, setStep, imageFile, setImageFile, previewUrl, setPreviewUrl, generatedUrl, setGeneratedUrl, analysis, setAnalysis, onClose, onSaved, onDone } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [imageStyle, setImageStyle] = useState<"natural" | "editorial">("natural");

  const selectFile = async (file?: File) => {
    if (!file) return;
    setError("");
    try {
      if (!file.type.startsWith("image/")) throw new Error("画像ファイルを選んでください");
      const compressed = await compressMealImage(file);
      setImageFile(compressed.file);
      setPreviewUrl(compressed.previewUrl);
      setStep("analyzing");
      const result = await apiClient.analyzeMeal(compressed.file);
      setAnalysis(result);
      setStep("review");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "画像を読み込めませんでした");
      setStep("pick");
    }
  };

  return (
    <div className="flow-layer" role="dialog" aria-modal="true" aria-label="食事を記録">
      <div className="flow-header">
        {step !== "pick" && step !== "analyzing" && step !== "done" ? (
          <button className="icon-button" onClick={() => setStep(previousStep(step))}><ArrowLeft /></button>
        ) : <span />}
        <div className="flow-progress" aria-label="進捗">
          {["review", "style", "save"].map((value, index) => <span key={value} className={stepIndex(step) >= index ? "active" : ""} />)}
        </div>
        <button className="icon-button" onClick={onClose} aria-label="閉じる"><X /></button>
      </div>

      {step === "pick" && (
        <div className="flow-body pick-view">
          <div className="pick-copy"><span className="eyebrow">NEW MEMORY</span><h1>今日のメシを<br /><em>記憶に残そう。</em></h1><p>写真から料理と栄養をAIが推定します。</p></div>
          <button className="camera-stage" onClick={() => inputRef.current?.click()}>
            <div><Camera /><strong>写真を選ぶ</strong><span>カメラ撮影にも対応</span></div>
          </button>
          <input ref={inputRef} hidden type="file" accept="image/*" capture="environment" onChange={(event) => void selectFile(event.target.files?.[0])} />
          {error && <p className="form-error">{error}</p>}
          <div className="pick-features"><span><WandSparkles />料理を認識</span><span><Utensils />栄養を概算</span><span><Heart />好みを学習</span></div>
          <p className="privacy-note">長辺1600px・WebPへ端末内で変換。EXIFは送信しません。</p>
        </div>
      )}

      {step === "analyzing" && <AnalyzingView previewUrl={previewUrl} />}
      {step === "review" && analysis && (
        <ReviewView previewUrl={previewUrl} analysis={analysis} setAnalysis={setAnalysis} onNext={() => setStep("style")} />
      )}
      {step === "style" && imageFile && (
        <StyleView
          originalUrl={previewUrl}
          generatedUrl={generatedUrl}
          style={imageStyle}
          onStyleChange={setImageStyle}
          onGenerate={async (style) => {
            setError("");
            try {
              const result = await apiClient.generateImage(imageFile, style, analysis?.mealId);
              setGeneratedUrl(result);
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : "写真加工に失敗しました");
            }
          }}
          onNext={() => setStep("save")}
          onSkip={() => {
            setGeneratedUrl(previewUrl);
            setStep("save");
          }}
          error={error}
        />
      )}
      {step === "save" && analysis && (
        <SaveView analysis={analysis} originalUrl={previewUrl} generatedUrl={generatedUrl} imageStyle={imageStyle} onSaved={onSaved} />
      )}
      {step === "done" && <DoneView onDone={onDone} />}
    </div>
  );
}

function AnalyzingView({ previewUrl }: { previewUrl: string }) {
  const [message, setMessage] = useState(0);
  const messages = ["料理を見ています…", "材料と量を考えています…", "栄養の根拠をまとめています…"];
  useEffect(() => {
    const timer = window.setInterval(() => setMessage((value) => (value + 1) % messages.length), 700);
    return () => window.clearInterval(timer);
  }, [messages.length]);
  return (
    <div className="flow-body analyzing-view">
      <div className="analysis-image" style={{ backgroundImage: `url(${previewUrl})` }}><span className="scan-line" /></div>
      <div className="thinking-mark"><Sparkles /></div>
      <h1>{messages[message]}</h1>
      <p>GPT-5.6が見えている料理だけを慎重に確認中</p>
      <div className="loading-dots"><span /><span /><span /></div>
    </div>
  );
}

function ReviewView({ previewUrl, analysis, setAnalysis, onNext }: { previewUrl: string; analysis: MealAnalysis; setAnalysis: (analysis: MealAnalysis) => void; onNext: () => void }) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const updateItem = (id: string, next: MealItem) => {
    const items = analysis.items.map((item) => item.id === id ? next : item);
    setAnalysis({ ...analysis, items, totalNutrition: totalNutrition(items) });
  };
  return (
    <div className="flow-body review-view">
      <div className="flow-title"><span className="eyebrow">AI ANALYSIS</span><h1>こんなメシに<br />見えました。</h1><p>違うところをタップして直せます。</p></div>
      <div className="review-photo" style={{ backgroundImage: `url(${previewUrl})` }}><span>{Math.round(analysis.confidence * 100)}% 確信</span></div>
      <label className="title-input-label">料理名<input value={analysis.mealTitle} onChange={(event) => setAnalysis({ ...analysis, mealTitle: event.target.value })} /></label>
      <div className="item-list">
        {analysis.items.map((item) => <MealItemEditor key={item.id} item={item} onChange={(next) => updateItem(item.id, next)} />)}
      </div>
      <NutritionSummary analysis={analysis} />
      <button className="source-toggle" onClick={() => setSourcesOpen((open) => !open)}><span><Info />栄養の出典と確度</span><ChevronDown className={sourcesOpen ? "rotate" : ""} /></button>
      {sourcesOpen && <div className="source-panel">{analysis.items.flatMap((item) => item.sources).map((source, index) => <a key={`${source.url}-${index}`} href={source.url} target="_blank" rel="noreferrer"><span>{source.sourceType === "public" ? "公的情報" : "参考情報"}</span>{source.title}<ChevronRight /></a>)}</div>}
      <p className="disclaimer"><Info /> 栄養値は写真と類似食品からの推定です。医療判断には使用しないでください。</p>
      <button className="primary-cta sticky-action" onClick={onNext}>写真をもっとおいしそうに <ArrowRight /></button>
    </div>
  );
}

function MealItemEditor({ item, onChange }: { item: MealItem; onChange: (item: MealItem) => void }) {
  return (
    <article className="item-editor">
      <div className="item-editor-top"><div><h3>{item.name}</h3><p>{item.ingredients.join("・")}</p></div><span className={item.confidence > 0.9 ? "confidence high" : "confidence"}>{Math.round(item.confidence * 100)}%</span></div>
      <div className="chip-row">
        <button className="choice-chip selected" onClick={() => undefined}>{item.name}<Check /></button>
        {item.alternatives.map((alternative) => <button key={alternative} className="choice-chip" onClick={() => onChange({ ...item, name: alternative, userCorrected: true })}>{alternative}</button>)}
      </div>
      <div className="amount-control">
        <span>量</span>
        <input type="range" min={30} max={350} step={10} value={item.estimatedGrams} aria-label={`${item.name}の量`} onChange={(event) => onChange(scaleItem(item, Number(event.target.value)))} />
        <label><input type="number" min={1} max={1000} value={item.estimatedGrams} onChange={(event) => onChange(scaleItem(item, Math.max(1, Number(event.target.value))))} />g</label>
      </div>
    </article>
  );
}

function NutritionSummary({ analysis }: { analysis: MealAnalysis }) {
  const nutrition = analysis.totalNutrition;
  return (
    <section className="nutrition-result">
      <div><span>推定カロリー</span><strong>{nutrition.kcal}<small> kcal</small></strong></div>
      <div className="nutrition-grid">
        <span><small>たんぱく質</small><strong>{nutrition.proteinG}g</strong></span>
        <span><small>脂質</small><strong>{nutrition.fatG}g</strong></span>
        <span><small>炭水化物</small><strong>{nutrition.carbsG}g</strong></span>
        <span><small>食塩相当量</small><strong>{nutrition.saltG}g</strong></span>
        <span><small>食物繊維</small><strong>{nutrition.fiberG}g</strong></span>
      </div>
    </section>
  );
}

function StyleView({ originalUrl, generatedUrl, style, onStyleChange, onGenerate, onNext, onSkip, error }: { originalUrl: string; generatedUrl: string; style: "natural" | "editorial"; onStyleChange: (style: "natural" | "editorial") => void; onGenerate: (style: "natural" | "editorial") => Promise<void>; onNext: () => void; onSkip: () => void; error: string }) {
  const [generating, setGenerating] = useState(false);
  const generate = async () => {
    setGenerating(true);
    await onGenerate(style);
    setGenerating(false);
  };
  return (
    <div className="flow-body style-view">
      <div className="flow-title"><span className="eyebrow">MAKE IT YOURS</span><h1>記憶を、少しだけ<br /><em>おいしそうに。</em></h1><p>加工後の画像は栄養解析には使いません。</p></div>
      {generatedUrl ? (
        <div className="comparison-grid">
          <div><span>BEFORE</span><i style={{ backgroundImage: `url(${originalUrl})` }} /></div>
          <div><span>AFTER</span><i className={style} style={{ backgroundImage: `url(${generatedUrl})` }} /></div>
        </div>
      ) : <div className={`style-preview ${style}`} style={{ backgroundImage: `url(${originalUrl})` }}><span>PREVIEW</span></div>}
      <div className="style-options">
        <button className={style === "natural" ? "selected" : ""} onClick={() => onStyleChange("natural")}><span className="style-icon natural"><Sparkles /></span><span><strong>自然</strong><small>光と色をやさしく整える</small></span>{style === "natural" && <Check />}</button>
        <button className={style === "editorial" ? "selected" : ""} onClick={() => onStyleChange("editorial")}><span className="style-icon editorial"><WandSparkles /></span><span><strong>しっかり</strong><small>広告写真のように演出する</small></span>{style === "editorial" && <Check />}</button>
      </div>
      {style === "editorial" && <p className="ai-label"><Info /> AI演出されたSNS用画像として保存されます</p>}
      {error && <p className="form-error">{error}</p>}
      {generatedUrl ? <button className="primary-cta sticky-action" onClick={onNext}>この写真で評価へ <ArrowRight /></button> : <button disabled={generating} className="primary-cta sticky-action" onClick={() => void generate()}>{generating ? <><span className="button-spinner" /> 画像を仕上げています…</> : <><WandSparkles /> この雰囲気で仕上げる</>}</button>}
      {!generatedUrl && <button className="skip-button" onClick={onSkip}>加工をスキップ</button>}
    </div>
  );
}

function SaveView({ analysis, originalUrl, generatedUrl, imageStyle, onSaved }: { analysis: MealAnalysis; originalUrl: string; generatedUrl: string; imageStyle: "natural" | "editorial"; onSaved: (meal: SavedMeal) => void }) {
  const [rating, setRating] = useState(5);
  const [wouldEatAgain, setWouldEatAgain] = useState(true);
  const [showInMemories, setShowInMemories] = useState(true);
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const meal = await apiClient.saveMeal({ analysis, originalImageUrl: originalUrl, generatedImageUrl: generatedUrl || undefined, imageStyle, rating, wouldEatAgain, showInMemories, memo });
    onSaved(meal);
  };
  return (
    <div className="flow-body save-view">
      <div className="save-photo" style={{ backgroundImage: `url(${generatedUrl || originalUrl})` }}><span>AI RETOUCHED</span></div>
      <div className="flow-title compact"><span className="eyebrow">ONE LAST THING</span><h1>どれくらい<br /><em>うまかった？</em></h1></div>
      <div className="rating-picker" role="radiogroup" aria-label="うまさ評価">
        {[1, 2, 3, 4, 5].map((value) => <button key={value} aria-label={`${value}点`} onClick={() => setRating(value)} className={value <= rating ? "active" : ""}><Star /></button>)}
        <strong>{["", "うーん", "まあまあ", "ふつう", "うまい！", "最高。また食べたい！"][rating]}</strong>
      </div>
      <label className="memo-field"><span>ひとことメモ <small>任意</small></span><textarea value={memo} maxLength={80} placeholder="生姜が効いてて最高。ごはんが進んだ。" onChange={(event) => setMemo(event.target.value)} /><small>{memo.length}/80</small></label>
      <ToggleRow label="また食べたい" description="次のメシ提案に強く反映" value={wouldEatAgain} onChange={setWouldEatAgain} />
      <ToggleRow label="思い出アルバムに表示" description="OFFでも栄養記録には残ります" value={showInMemories} onChange={setShowInMemories} />
      <button disabled={saving} className="primary-cta sticky-action" onClick={() => void save()}>{saving ? "保存しています…" : <><Heart /> 食の記憶に保存する</>}</button>
    </div>
  );
}

function DoneView({ onDone }: { onDone: () => void }) {
  return (
    <div className="flow-body done-view"><div className="done-mark"><Check /></div><span className="eyebrow">MEMORY SAVED</span><h1>うまかった、を<br /><em>次のメシへ。</em></h1><p>今日の評価があなたの好みに加わりました。次のおすすめが少し賢くなります。</p><button className="primary-cta" onClick={onDone}>思い出を見る <ArrowRight /></button></div>
  );
}

function MemoriesView({ meals }: { meals: SavedMeal[] }) {
  return (
    <div className="page memories-page">
      <div className="page-intro"><span className="eyebrow">FOOD MEMORIES</span><h1>うまかった、の<br /><em>コレクション。</em></h1><p>評価4以上と思い出に残した食事だけ。</p></div>
      <div className="month-heading"><h2>2026年 7月</h2><span>{meals.length + 9} memories</span></div>
      <div className="memory-grid">
        {meals.filter((meal) => meal.showInMemories).map((meal) => <article key={meal.id} className="memory-tile"><div style={{ backgroundImage: `url(${meal.generatedImageUrl || meal.originalImageUrl})` }} /><span><strong>{meal.analysis.mealTitle}</strong><small><Star /> {meal.rating} ・ 今日</small></span></article>)}
        {demoCards.concat([{ title: "焼き魚定食", meta: "7/12・うまさ 4", tone: "green", icon: "旬" }]).map((card) => <article key={card.title} className="memory-tile"><div className={card.tone}><b>{card.icon}</b></div><span><strong>{card.title}</strong><small><Star /> {card.meta.includes(" 5") ? "5" : "4"} ・ {card.meta.split("・")[0]}</small></span></article>)}
      </div>
    </div>
  );
}

function NextMealView({ recommendations, setRecommendations }: { recommendations: Recommendation[]; setRecommendations: (items: Recommendation[]) => void }) {
  const [area, setArea] = useState("渋谷");
  const [loading, setLoading] = useState(false);
  const [locationState, setLocationState] = useState<"idle" | "denied" | "found">("idle");
  const load = async (position?: GeolocationCoordinates) => {
    setLoading(true);
    setRecommendations(await apiClient.getRecommendations(area, position));
    setLoading(false);
  };
  useEffect(() => { if (!recommendations.length) void load(); }, []);
  const locate = () => {
    if (!navigator.geolocation) { setLocationState("denied"); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => { setLocationState("found"); void load(position.coords); },
      () => setLocationState("denied"),
      { timeout: 5000, maximumAge: 300000 },
    );
  };
  return (
    <div className="page next-page">
      <div className="page-intro"><span className="eyebrow">YOUR NEXT MEAL</span><h1>今のあなたに、<br /><em>ちょうどいいメシ。</em></h1><p>好み・今日の栄養・距離から選びました。</p></div>
      <div className="location-card">
        <button onClick={locate}><LocateFixed /><span><small>現在地</small><strong>{locationState === "found" ? "現在地を取得済み" : `${area}駅 周辺`}</strong></span><ChevronRight /></button>
        {locationState === "denied" && <p>位置情報を使えません。エリアを選んでください。</p>}
        <div className="area-chips">{["渋谷", "新宿", "池袋"].map((value) => <button className={area === value ? "active" : ""} key={value} onClick={() => { setArea(value); setTimeout(() => void load(), 0); }}>{value}</button>)}</div>
      </div>
      <div className="balance-card"><span className="balance-icon">繊</span><div><small>今日の補いたい栄養</small><strong>食物繊維 +8g ・ 野菜 +2品</strong></div></div>
      <div className="recommendation-list">
        {loading ? <div className="recommendation-loading"><span className="button-spinner" />候補を選んでいます…</div> : recommendations.map((recommendation, index) => <RecommendationCard key={recommendation.id} item={recommendation} rank={index + 1} />)}
      </div>
      <p className="disclaimer"><Info /> 距離は直線距離からの徒歩相当です。店舗情報はデモ用候補です。</p>
    </div>
  );
}

function RecommendationCard({ item, rank }: { item: Recommendation; rank: number }) {
  const [open, setOpen] = useState(rank === 1);
  return (
    <article className={`recommendation-card rank-${rank}`}>
      <div className="recommendation-rank">0{rank}</div>
      <div className="recommendation-main"><div className={`dish-visual rec-${rank}`}><span>{rank === 1 ? "香" : rank === 2 ? "旬" : "彩"}</span></div><div className="recommendation-copy"><span className="score-pill">{item.score}% MATCH</span><h2>{item.dishName}</h2><p>{item.shopName}</p><div><span><MapPin />{item.area}</span><span><Clock3 />徒歩{item.walkMinutes}分</span></div></div></div>
      <p className="reason-copy">{item.reason}</p>
      <div className="tag-row dark">{item.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
      <button className="breakdown-toggle" onClick={() => setOpen((value) => !value)}>おすすめの内訳 <ChevronDown className={open ? "rotate" : ""} /></button>
      {open && <div className="score-breakdown">{Object.entries({ "好み": item.breakdown.taste, "栄養": item.breakdown.nutrition, "距離": item.breakdown.distance, "時間帯": item.breakdown.timing, "新規性": item.breakdown.novelty }).map(([label, value]) => <div key={label}><span>{label}</span><i><b style={{ width: `${value}%` }} /></i><strong>{value}</strong></div>)}</div>}
    </article>
  );
}

function TasteView({ taste, mealsCount }: { taste: TasteProfile | null; mealsCount: number }) {
  return (
    <div className="page taste-page">
      <div className="page-intro"><span className="eyebrow">YOUR TASTE</span><h1>あなたの、<br /><em>うまいの傾向。</em></h1><p>{mealsCount}食の評価から少しずつ学習中。</p></div>
      <section className="taste-summary"><div className="taste-orbit"><Heart /><span>好</span></div><p>{taste?.summary ?? "好みを集計しています。"}</p></section>
      <section className="taste-features"><h2>好きな傾向</h2>{taste?.features.map((feature, index) => <div key={feature.label}><span className={`feature-number n-${index + 1}`}>0{index + 1}</span><span><strong>{feature.label}</strong><small>{feature.evidenceCount}食の評価から</small></span><i><b style={{ width: `${feature.weight}%` }} /></i><em>{feature.weight}</em></div>)}</section>
      <section className="learning-card"><Sparkles /><div><strong>評価するほど、提案があなたらしく</strong><p>「また食べたい」と5段階評価を組み合わせて、食材・調理法・味の好みを更新します。</p></div></section>
    </div>
  );
}

function Macro({ label, value, progress, color }: { label: string; value: string; progress: number; color: string }) {
  return <div className="macro"><div><span>{label}</span><strong>{value}</strong></div><i><b className={color} style={{ width: `${progress}%` }} /></i></div>;
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return <button className={active ? "active" : ""} onClick={onClick}>{icon}<span>{label}</span></button>;
}

function ToggleRow({ label, description, value, onChange }: { label: string; description: string; value: boolean; onChange: (value: boolean) => void }) {
  return <button className="toggle-row" onClick={() => onChange(!value)}><span><strong>{label}</strong><small>{description}</small></span><i className={value ? "on" : ""}><b /></i></button>;
}

function previousStep(step: CaptureStep): CaptureStep {
  if (step === "style") return "review";
  if (step === "save") return "style";
  return "pick";
}

function stepIndex(step: CaptureStep) {
  return { pick: -1, analyzing: -1, review: 0, style: 1, save: 2, done: 3 }[step];
}

export default App;
