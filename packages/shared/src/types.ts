// 全ソース共通のイベント型。ソース固有の差異は adapters/ で吸収する。

/** "+09:00" 付き ISO 8601 */
export type ISODateTime = string;

export type Source = 'p2p' | 'wolfx' | 'jma-xml' | 'jma-bosai' | 'dmdata' | 'rss' | 'demo';

/** 震度。'5-?' は「震度5弱以上と推定されるが未入電」 */
export type Intensity = '1' | '2' | '3' | '4' | '5-' | '5+' | '6-' | '6+' | '7' | '5-?';

/** UI 用の重要度 0:情報 1:注意 2:警戒 3:危険 4:最大級 */
export type Severity = 0 | 1 | 2 | 3 | 4;

export interface LatLng {
  lat: number;
  lng: number;
}

export interface EventBase {
  /** ソース内で一意 */
  id: string;
  /** 続報をまとめるキー */
  eventKey: string;
  /** 同一 eventKey 内の版数 */
  revision: number;
  source: Source;
  status: 'actual' | 'training' | 'cancelled';
  issuedAt: ISODateTime;
  receivedAt: ISODateTime;
  severity: Severity;
  title: string;
}

export interface Hypocenter {
  name: string;
  position: LatLng;
  /** 「ごく浅い」は 0 */
  depthKm: number | null;
  magnitude: number | null;
}

export type QuakePhase = 'scale-prompt' | 'destination' | 'scale-destination' | 'detail' | 'foreign' | 'other';

export type DomesticTsunami = 'none' | 'checking' | 'nonEffective' | 'watch' | 'warning' | 'unknown';

export interface QuakePoint {
  pref: string;
  /** 観測点名 or 地域名 */
  name: string;
  isArea: boolean;
  intensity: Intensity;
  position?: LatLng;
}

export interface QuakeEvent extends EventBase {
  kind: 'quake';
  phase: QuakePhase;
  originTime: ISODateTime;
  /** 震度速報の時点では null */
  hypocenter: Hypocenter | null;
  maxIntensity: Intensity | null;
  tsunami: DomesticTsunami;
  points: QuakePoint[];
}

export type TsunamiGrade = 'major-warning' | 'warning' | 'advisory' | 'forecast';

export interface TsunamiArea {
  code?: string;
  name: string;
  grade: TsunamiGrade;
  immediate: boolean;
  firstArrival?: ISODateTime | 'arrived' | 'soon';
  /** "3m" "巨大" など */
  maxHeight?: string;
}

export interface TsunamiEvent extends EventBase {
  kind: 'tsunami';
  /** 全解除 */
  cancelled: boolean;
  areas: TsunamiArea[];
}

/** 「5弱〜6弱」「5弱程度以上」を表す震度幅 */
export interface IntensityRange {
  from: Intensity;
  to: Intensity | 'over';
}

export interface EewArea {
  name: string;
  intensity: IntensityRange | null;
  arrivalTime?: ISODateTime;
  arrived: boolean;
}

export interface EewEvent extends EventBase {
  kind: 'eew';
  /** 気象庁の EventID */
  eventId: string;
  isWarning: boolean;
  isFinal: boolean;
  /** PLUM 法・仮定震源（震源位置の信頼性が低い） */
  isAssumption: boolean;
  originTime: ISODateTime;
  hypocenter: Hypocenter | null;
  maxIntensity: IntensityRange | null;
  warnAreas: EewArea[];
}

export interface LandslideArea {
  code: string;
  name: string;
  /** 新体系: レベル4土砂災害危険警報 / レベル5（コード要確認） */
  level: 4 | 5;
  state: 'issued' | 'continued' | 'cancelled';
}

export interface LandslideEvent extends EventBase {
  kind: 'landslide';
  prefCode: string;
  areas: LandslideArea[];
}

export type HazardKind = 'quake' | 'tsunami' | 'landslide';

export interface NewsEvent extends EventBase {
  kind: 'news';
  url: string;
  publisher: string;
  publishedAt: ISODateTime;
  relatedKinds: HazardKind[];
  prefs?: string[];
}

export type HazardEvent = QuakeEvent | TsunamiEvent | EewEvent | LandslideEvent | NewsEvent;
