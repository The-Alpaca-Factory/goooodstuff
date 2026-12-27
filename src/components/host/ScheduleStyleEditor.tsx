import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useScheduleStyleTranslation } from '../../i18n/useScheduleStyleTranslation';
import type { SchedulePhoto } from '../../hooks/useSchedulePhoto';
import type { ScheduleImageFile } from '../../hooks/useScheduleImages';
import { loadFontSamples, sampleFont } from '../../utils/scheduleImageFonts';
import {
  colorsOf,
  contrast,
  FONT_CHOICES,
  GOOOODSTUFF_COLORS,
  LOOK_NAMES,
  lookOf,
  LOOKS,
  MAX_NOTE,
  MAX_TITLE,
  MIN_CONTRAST,
  readableOn,
  TITLE_SIZE,
  type HexColor,
  type ScheduleStyle,
  type StyleColors,
} from '../../utils/scheduleStyle';
import { SchedulePhotoPicker } from './SchedulePhotoPicker';

const TABS = ['style', 'photo', 'text', 'colors', 'schedule'] as const;
const PARTS = ['background', 'ink', 'highlight'] as const;

// Colors that the Host chooses for an image, not colors of the app
const SWATCHES = {
  background: {
    white: '#ffffff',
    black: '#121318',
    sand: '#f3e9dc',
    sage: '#e3efdc',
    yellow: '#ffe066',
    pink: '#ffe3ec',
  },
  ink: {
    black: '#121318',
    white: '#fcfcfc',
    brown: '#40241a',
    forest: '#17382a',
    navy: '#14284b',
    plum: '#4a1230',
  },
  highlight: {
    green: '#3ef048',
    clay: '#a63d1f',
    leaf: '#2f7d4f',
    red: '#d62828',
    blue: '#2457d6',
    berry: '#c2255c',
  },
} as const;

const SAMPLE = 'Aa ก';
const LABEL = 'text-[13px] font-bold text-foreground';
const INPUT =
  'mt-1 h-11 w-full rounded-2xl border border-border bg-card px-3 text-[16px] font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ink';
const FOCUS =
  'outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const CHOSEN = 'ring-2 ring-ink ring-offset-2 ring-offset-background';

function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-1 rounded-full bg-secondary p-1"
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`h-10 flex-1 rounded-full text-[13px] font-bold text-foreground transition ${FOCUS} ${value === option ? 'bg-card shadow-sm' : ''}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`flex min-h-11 w-full items-center justify-between gap-3 border-b border-border py-2 text-left text-[14px] text-foreground ${FOCUS}`}
    >
      <span className="min-w-0 break-words">{label}</span>
      <span
        aria-hidden="true"
        className={`flex h-[26px] w-11 shrink-0 rounded-full p-[3px] transition ${on ? 'justify-end bg-ink' : 'justify-start bg-muted-foreground'}`}
      >
        <span className="h-5 w-5 rounded-full bg-card" />
      </span>
    </button>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className={`block ${LABEL}`}>
      {label}
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="block h-11 w-full accent-ink"
      />
    </label>
  );
}

export interface ScheduleStyleEditorProps {
  style: ScheduleStyle;
  onStyle: (style: ScheduleStyle) => void;
  title: string;
  // What the title is when the Host leaves it empty
  period: string;
  onTitle: (title: string) => void;
  listings: { slug: string; title: string }[];
  hidden: string[];
  onHidden: (slugs: string[]) => void;
  photos: SchedulePhoto[];
  photo: string | null;
  onPhoto: (url: string | null) => void;
  onUpload: (file: File) => void;
  // The newest images, which can be one change behind
  images: ScheduleImageFile[] | null;
  making: boolean;
  failed: 'photo' | 'image' | null;
  onRetry: () => void;
  canSave: boolean;
  onSave: () => Promise<void>;
  // Puts back the font, colors and content of the app's own look
  onReset: () => void;
  onCancel: () => void;
  // Shown when the Host leaves with changes
  confirming: boolean;
  onKeepEditing: () => void;
  onDrop: () => void;
}

export default function ScheduleStyleEditor(props: ScheduleStyleEditorProps) {
  const { style, onStyle, images, failed, confirming, canSave } = props;
  const { t } = useScheduleStyleTranslation();
  const [tab, setTab] = useState<(typeof TABS)[number]>('style');
  const [fontFor, setFontFor] = useState<'titleFont' | 'bodyFont'>('titleFont');
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const askedRef = useRef(false);
  const dropId = useId();

  const set = (change: Partial<ScheduleStyle>) =>
    onStyle({ ...style, ...change });
  const colors = colorsOf(style);
  const setColor = (change: Partial<StyleColors>) =>
    set({ colors: { ...colors, ...change } });
  const look = lookOf(style);

  useEffect(() => {
    if (confirming) {
      askedRef.current = true;
      keepRef.current?.focus();
    } else if (askedRef.current) {
      askedRef.current = false;
      saveRef.current?.focus();
    }
  }, [confirming]);

  useEffect(() => {
    void loadFontSamples(SAMPLE);
  }, []);

  const save = async () => {
    setSaving(true);
    setSaveFailed(false);
    try {
      await props.onSave();
    } catch {
      setSaveFailed(true);
      setSaving(false);
    }
  };

  const panels: Record<(typeof TABS)[number], () => ReactNode> = {
    style: () => (
      <>
        <h3 className={LABEL}>{t('startFrom')}</h3>
        <div className="grid grid-cols-3 gap-2">
          {LOOK_NAMES.map((name) => {
            const { colors: own, titleFont } = LOOKS[name];
            const { background, ink, highlight } =
              own ?? GOOOODSTUFF_COLORS[style.design];
            return (
              <button
                key={name}
                type="button"
                aria-pressed={look === name}
                onClick={() => set(LOOKS[name])}
                style={{ background, color: ink, ...sampleFont(titleFont) }}
                className={`h-[62px] rounded-2xl border border-border text-[16px] leading-[26px] ${FOCUS} ${look === name ? CHOSEN : ''}`}
              >
                {t(`looks.${name}`)}
                <span
                  aria-hidden="true"
                  style={{ background: highlight }}
                  className="mx-auto mt-0.5 block h-1.5 w-7 rounded-full"
                />
              </button>
            );
          })}
        </div>
        <Segments
          label={t('design')}
          value={style.design}
          options={[
            ['list', t('list')],
            ['calendar', t('calendar')],
          ]}
          onChange={(design) => set({ design })}
        />
      </>
    ),
    photo: () => (
      <>
        <SchedulePhotoPicker
          photos={props.photos}
          selected={props.photo}
          onSelect={props.onPhoto}
          onUpload={props.onUpload}
        />
        {props.photo !== null && (
          <>
            {style.design === 'list' && (
              <Segments
                label={t('photoPlace')}
                value={style.photoPlace}
                options={[
                  ['top', t('top')],
                  ['background', t('background')],
                ]}
                onChange={(photoPlace) => set({ photoPlace })}
              />
            )}
            <Slider
              label={t('fade')}
              min={0}
              max={100}
              value={style.photoFade}
              onChange={(photoFade) => set({ photoFade })}
            />
          </>
        )}
      </>
    ),
    text: () => (
      <>
        <label className={`block ${LABEL}`}>
          {t('title')}
          <input
            type="text"
            maxLength={MAX_TITLE}
            value={props.title}
            placeholder={props.period}
            onChange={(e) => props.onTitle(e.target.value)}
            className={INPUT}
          />
        </label>
        <Slider
          label={t('titleSize')}
          {...TITLE_SIZE}
          value={style.titleSize}
          onChange={(titleSize) => set({ titleSize })}
        />
        <Segments
          label={t('fontFor')}
          value={fontFor}
          options={[
            ['titleFont', t('titleFont')],
            ['bodyFont', t('bodyFont')],
          ]}
          onChange={setFontFor}
        />
        <div
          role="group"
          aria-label={t(fontFor)}
          className="grid grid-cols-4 gap-2"
        >
          {FONT_CHOICES.map((font) => (
            <button
              key={font}
              type="button"
              aria-pressed={style[fontFor] === font}
              onClick={() => set({ [fontFor]: font })}
              className={`h-14 rounded-2xl border border-border bg-card text-foreground ${FOCUS} ${style[fontFor] === font ? CHOSEN : ''}`}
            >
              <span
                aria-hidden="true"
                style={sampleFont(font)}
                className="block text-[19px] leading-[28px]"
              >
                {SAMPLE}
              </span>
              <span className="block text-[11px] font-semibold">
                {t(`fonts.${font}`)}
              </span>
            </button>
          ))}
        </div>
        <label className={`block ${LABEL}`}>
          {t('note')}
          <input
            type="text"
            maxLength={MAX_NOTE}
            value={style.note}
            onChange={(e) => set({ note: e.target.value })}
            className={INPUT}
          />
        </label>
      </>
    ),
    colors: () => (
      <>
        <div role="status">
          {contrast(colors.ink, colors.background) < MIN_CONTRAST && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-secondary py-1 pr-1 pl-3 text-[13px] font-semibold text-foreground">
              {t('hardToRead')}
              <button
                type="button"
                onClick={() => setColor({ ink: readableOn(colors.background) })}
                className={`h-11 shrink-0 rounded-xl bg-ink px-4 font-bold text-ink-foreground ${FOCUS}`}
              >
                {t('fix')}
              </button>
            </div>
          )}
        </div>
        {PARTS.map((part) => (
          <div key={part} role="group" aria-label={t(`colors.${part}`)}>
            <h3 className={LABEL}>{t(`colors.${part}`)}</h3>
            <div className="mt-1 flex justify-between">
              {Object.entries(SWATCHES[part]).map(([name, hex]) => (
                <button
                  key={name}
                  type="button"
                  aria-label={t('color', {
                    part: t(`colors.${part}`),
                    color: t(
                      `swatches.${name as keyof (typeof SWATCHES)['ink']}`,
                    ),
                  })}
                  aria-pressed={colors[part] === hex}
                  onClick={() => setColor({ [part]: hex })}
                  className={`flex h-11 w-11 items-center justify-center rounded-full ${FOCUS}`}
                >
                  <span
                    style={{ background: hex }}
                    className={`h-8 w-8 rounded-full border border-border ${colors[part] === hex ? CHOSEN : ''}`}
                  />
                </button>
              ))}
              <input
                type="color"
                aria-label={t('anyColor', { part: t(`colors.${part}`) })}
                value={colors[part]}
                onChange={(e) =>
                  setColor({ [part]: e.target.value.toLowerCase() as HexColor })
                }
                className={`h-11 w-11 cursor-pointer rounded-xl border border-border bg-card p-1 ${FOCUS}`}
              />
            </div>
          </div>
        ))}
      </>
    ),
    schedule: () => (
      <>
        <div role="group" aria-label={t('workshops')}>
          <h3 className={LABEL}>{t('workshops')}</h3>
          {props.listings.map(({ slug, title }) => (
            <Toggle
              key={slug}
              label={title}
              on={!props.hidden.includes(slug)}
              onChange={(on) =>
                props.onHidden(
                  on
                    ? props.hidden.filter((other) => other !== slug)
                    : [...props.hidden, slug],
                )
              }
            />
          ))}
        </div>
        <div role="group" aria-label={t('details')}>
          <h3 className={LABEL}>{t('details')}</h3>
          {style.design === 'list' && (
            <>
              <Toggle
                label={t('names')}
                on={style.showNames}
                onChange={(showNames) => set({ showNames })}
              />
              <Toggle
                label={t('prices')}
                on={style.showPrices}
                onChange={(showPrices) => set({ showPrices })}
              />
            </>
          )}
          <Toggle
            label={t('full')}
            on={style.showFull}
            onChange={(showFull) => set({ showFull })}
          />
        </div>
        <h3 className={LABEL}>{t('time')}</h3>
        <Segments
          label={t('time')}
          value={style.timeFormat}
          options={[
            ['dot', '19.30'],
            ['colon', '19:30'],
            ['ampm', '7:30 pm'],
          ]}
          onChange={(timeFormat) => set({ timeFormat })}
        />
        {style.design === 'list' && (
          <>
            <h3 className={LABEL}>{t('dates')}</h3>
            <Segments
              label={t('dates')}
              value={style.dateStyle}
              options={[
                ['plain', t('plain')],
                ['block', t('block')],
              ]}
              onChange={(dateStyle) => set({ dateStyle })}
            />
          </>
        )}
      </>
    ),
  };

  const textButton = `h-11 text-[13px] font-bold text-foreground disabled:opacity-50 ${FOCUS}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <button
        type="button"
        onClick={props.onCancel}
        disabled={saving}
        className={`absolute top-[calc(env(safe-area-inset-top)+6px)] left-5 ${textButton}`}
      >
        {t('cancel')}
      </button>
      <button
        type="button"
        onClick={() => {
          setSaveFailed(false);
          props.onReset();
        }}
        disabled={saving || confirming}
        className={`absolute top-[calc(env(safe-area-inset-top)+6px)] right-5 ${textButton}`}
      >
        {t('reset')}
      </button>
      <div
        role="region"
        aria-label={t('preview')}
        aria-busy={props.making}
        tabIndex={0}
        className={`flex h-[clamp(150px,38dvh,340px)] shrink-0 overflow-x-auto bg-secondary p-3 ${FOCUS}`}
      >
        {failed ? (
          <div className="m-auto text-center">
            <p
              role="alert"
              className="px-4 text-[13px] font-semibold text-destructive"
            >
              {t(failed === 'photo' ? 'photoFailed' : 'imageFailed')}
            </p>
            <button
              type="button"
              onClick={props.onRetry}
              className="gs-btn mt-3 bg-ink px-6 text-ink-foreground"
            >
              {t('retry')}
            </button>
          </div>
        ) : images ? (
          <ul className="mx-auto flex h-full w-max gap-3">
            {images.map((image, i) => (
              <li key={i} className="h-full shrink-0">
                <img
                  src={image.url}
                  alt={image.alt}
                  className="aspect-[9/16] h-full rounded-lg border border-border"
                />
              </li>
            ))}
          </ul>
        ) : (
          <p
            role="status"
            className="m-auto px-4 text-center text-[13px] text-muted-foreground"
          >
            {t(props.making ? 'making' : 'nothing')}
          </p>
        )}
      </div>
      <div
        role="group"
        aria-label={t('sections')}
        className="flex shrink-0 border-b border-border px-2"
      >
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
            className={`h-[46px] flex-1 border-b-[3px] text-[13px] font-bold ${FOCUS} ${tab === name ? 'border-ink text-foreground' : 'border-transparent text-muted-foreground'}`}
          >
            {t(`tabs.${name}`)}
          </button>
        ))}
      </div>
      {/* Nothing may change while the save runs, or the Host loses it */}
      <fieldset
        disabled={saving || confirming}
        className="min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto px-6 py-3"
      >
        {panels[tab]()}
      </fieldset>
      <div className="shrink-0 border-t border-border px-6 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {confirming ? (
          <div role="alertdialog" aria-labelledby={dropId}>
            <p
              id={dropId}
              className="mb-2 text-center text-[14px] font-bold text-foreground"
            >
              {t('dropTitle')}
            </p>
            <div className="flex gap-2">
              <button
                ref={keepRef}
                type="button"
                onClick={props.onKeepEditing}
                className="gs-btn flex-1 bg-secondary px-3 text-foreground"
              >
                {t('keep')}
              </button>
              <button
                type="button"
                onClick={props.onDrop}
                className="gs-btn flex-1 bg-ink px-3 text-ink-foreground"
              >
                {t('drop')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {!canSave && (
              <p className="mb-2 text-center text-[13px] font-semibold text-foreground">
                {t('cannotSave')}
              </p>
            )}
            {saveFailed && (
              <p
                role="alert"
                className="mb-2 text-center text-[13px] font-semibold text-destructive"
              >
                {t('saveFailed')}
              </p>
            )}
            <button
              ref={saveRef}
              type="button"
              onClick={() => void save()}
              disabled={!canSave || saving}
              className="gs-btn w-full bg-brand px-6 text-brand-foreground"
            >
              {t(saving ? 'saving' : 'save')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
