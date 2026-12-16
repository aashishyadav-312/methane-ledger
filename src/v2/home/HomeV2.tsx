import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  lazy,
  Suspense,
  type CSSProperties,
} from 'react';
import { companyHref, mineHref, stateHref, useRouteLocation } from '../../app/router';
import { AreaPanel, areaBounds, resolveArea, statePathD } from '../area';
import { useDistricts } from '../area/districts';
import {
  DEFAULT_PRICE_USD_PER_T,
  decodeFilters,
  encodeFilters,
  findHref,
  findMines,
  captureNote,
  forgetList,
  returnHrefFor,
  statesOf,
  useCaptureIndex,
  type FindFilters,
} from '../find';
import type { MineId, SmogMode } from '../contracts';
import { AREA_PANEL_W_PX } from '../motion/tokens';
import type { AreaRef } from '../search/areas';
import { loadMapV2, MineMapV2, ZoomControls, type MineMapHandle } from '../map';
import {
  EASE_DRAWER_CSS,
  EASE_OUT_CSS,
  PANEL_SLIDE_MS,
  REDUCED_CROSSFADE_MS,
  RESULTS_SHEET_RADIUS_PX,
  RESULTS_SHEET_SHADOW,
  SCROLL_CUE_RISE_PX,
  useFrozenClock,
  useReducedMotion,
} from '../motion/tokens';
import { SHEET_PEEK_PX, smogMethaneMm3, V2_KEYS } from '../panel';
import { closedNoticeText, closedSearchables, MineSearch, type ClosedSearchable } from '../search';
import { useMediaQuery } from '../shell/useMediaQuery';
import { emittersFromSources, SmogLayer } from '../smog';
import { HOME_INSETS_DESKTOP, HOME_PHONE_QUERY, panelWidthPx, phoneInsets } from './layout';
import { Legend } from './Legend';
import { HomeFind } from './HomeFind';
import { HomeIntro, introDismissed, rememberIntroDismissed } from './HomeIntro';
import { playLoad, playRipple, RIPPLE_DIAMETER_PX } from './motion';
import './home.css';

// The panel, the model run and the results load when a mine is first chosen or opened by link.
const MineSession = lazy(() => import('./MineSession').then((m) => ({ default: m.MineSession })));
// "Find a mine" loads when `#/find` first opens.
const FindPanel = lazy(() => import('../find/FindPanel').then((m) => ({ default: m.FindPanel })));

const OVERVIEW: SmogMode = { kind: 'overview' };
/** Half the side of the box the map fits around a chosen closed mine, in map units. */
const CLOSED_FIT_HALF_SIZE = 80;

/** Timings for home.css, from the motion tokens. */
const CSS_VARS = {
  '--v2h-panel-ms': `${PANEL_SLIDE_MS}ms`,
  '--v2h-fade-ms': `${REDUCED_CROSSFADE_MS}ms`,
  '--v2h-ease-drawer': EASE_DRAWER_CSS,
  '--v2h-ease-out': EASE_OUT_CSS,
  '--v2h-cue-rise': `${SCROLL_CUE_RISE_PX}px`,
  '--v2h-ripple-d': `${RIPPLE_DIAMETER_PX}px`,
  '--v2h-sheet-radius': `${RESULTS_SHEET_RADIUS_PX}px`,
  '--v2h-sheet-shadow': RESULTS_SHEET_SHADOW,
  '--v2h-peek': `${SHEET_PEEK_PX}px`,
  '--v2-area-w': `${AREA_PANEL_W_PX}px`,
} as CSSProperties;

interface Shown {
  id: MineId;
  closing: boolean;
}

/**
 * The v2 home (PLAN_V2 Step 6, V2-Home, V2-Mine-Open, V2-Phone): the full-screen map with its smog, the headline and
 * search, and, once a mine is chosen (search, map click or `#/mine/:id`), the fly-to, the inputs panel, the run and
 * the results below the map, which docks into the mini-map card as the results scroll over it.
 */
export function HomeV2() {
  const { route, query } = useRouteLocation();
  const data = useMemo(() => loadMapV2(), []);
  const routeId = route.name === 'mine' && data.byId.has(route.id) ? route.id : null;
  // `#/state/:slug` and `#/company/:code`: the map stays mounted and the area panel opens (PLAN_V2_1 A3).
  const areaRef = useMemo<AreaRef | null>(
    () =>
      route.name === 'state'
        ? { kind: 'state', key: route.slug }
        : route.name === 'company'
          ? { kind: 'company', key: route.code }
          : null,
    [route],
  );
  const area = useMemo(() => (areaRef ? resolveArea(areaRef, data.mines) : null), [areaRef, data]);
  // `#/find`: the mine finder, its filters kept in the link (written with replaceState, so no history entry per key).
  const finding = route.name === 'find';
  const capture = useCaptureIndex(data.mines);
  const states = useMemo(() => statesOf(data.mines), [data]);
  const findQuery = finding ? query.toString() : null;
  const [filters, setFilters] = useState<FindFilters>(() => decodeFilters(query, states));
  const [prevFindQuery, setPrevFindQuery] = useState(findQuery);
  if (findQuery !== prevFindQuery) {
    setPrevFindQuery(findQuery);
    if (findQuery !== null) setFilters(decodeFilters(new URLSearchParams(findQuery), states));
  }
  const onFilters = useCallback((next: FindFilters) => {
    setFilters(next);
    window.history.replaceState(window.history.state, '', `#/find?${encodeFilters(next).toString()}`);
  }, []);
  // One line per mine for the search rows and the map's hover tip: can its methane be captured, and at what price.
  const describe = useCallback(
    (id: string): string | null => {
      const c = capture?.byId.get(id);
      return c ? captureNote(c) : null;
    },
    [capture],
  );
  // The first-visit card: open until dismissed once in this browser; "How to use this" opens it again.
  const [introOpen, setIntroOpen] = useState(() => !introDismissed());
  const closeIntro = useCallback(() => {
    rememberIntroDismissed();
    setIntroOpen(false);
  }, []);
  const found = useMemo(
    () => (finding && capture ? findMines(data.mines, capture, filters) : null),
    [finding, capture, data, filters],
  );
  // v3: closed mines are searchable. Choosing one shows a notice and moves the map to it; nothing else opens.
  const closedList = useMemo(() => closedSearchables(data.closed), [data]);
  const [closedPick, setClosedPick] = useState<ClosedSearchable | null>(null);
  // Opening the finder (its links do not pass through `select`) puts the closed-mine notice away.
  if (closedPick !== null && finding) setClosedPick(null);
  const areaKey = area ? `${area.ref.kind}:${area.ref.key}` : null;
  const stateD = useMemo(() => (area ? statePathD(area, data.coalStates) : null), [area, data]);
  const stateName = area?.ref.kind === 'state' ? area.title : null;
  const districts = useDistricts(stateName);
  const areaLines = useMemo(() => (area && stateD !== null ? { stateD, districts } : null), [area, stateD, districts]);
  const focusIds = useMemo(
    () => (area ? new Set(area.mines.map((m) => m.id)) : found ? new Set(found.rows.map((r) => r.mine.id)) : null),
    [area, found],
  );
  const phone = useMediaQuery(HOME_PHONE_QUERY);
  const reduced = useReducedMotion();
  const freeze = useFrozenClock();
  const still = reduced || freeze !== null;

  // `#/?m=<id>` (a query copied with its mine key) opens the mine like `#/mine/<id>`.
  const aliasId = route.name === 'map' ? query.get(V2_KEYS.mine) : null;
  useEffect(() => {
    if (aliasId === null || !data.byId.has(aliasId)) return;
    window.location.replace(`${mineHref(aliasId)}?${query.toString()}`);
  }, [aliasId, data, query]);

  // The mine on screen. It stays while its panel slides out after a close.
  const [shown, setShown] = useState<Shown | null>(routeId ? { id: routeId, closing: false } : null);
  // The mine the page was opened on: it runs at once and jumps there, since nothing but the map animates on load.
  const [deepLink, setDeepLink] = useState<MineId | null>(routeId);
  const [prevRoute, setPrevRoute] = useState(routeId);
  if (routeId !== prevRoute) {
    setPrevRoute(routeId);
    setDeepLink(null);
    if (routeId) setShown({ id: routeId, closing: false });
    else if (shown && !shown.closing) setShown({ ...shown, closing: true });
  }
  const open = shown !== null && !shown.closing;
  const selectedId = open ? shown.id : null;

  useEffect(() => {
    if (!shown?.closing) return;
    const t = setTimeout(() => setShown(null), still ? 0 : PANEL_SLIDE_MS);
    return () => clearTimeout(t);
  }, [shown, still]);

  const mapRef = useRef<MineMapHandle | null>(null);
  const [mapApi, setMapApi] = useState<MineMapHandle | null>(null);
  const setMap = useCallback((h: MineMapHandle | null) => {
    mapRef.current = h;
    setMapApi(h);
  }, []);
  const rippleRef = useRef<HTMLSpanElement>(null);
  const [jump, setJump] = useState(routeId !== null);

  // Select: fly the mine to the centre of the map area left of the panel (or above the phone sheet), then the
  // ripple. Close: back to the view before the first fly-to.
  const flownTo = useRef<MineId | null>(null);
  useEffect(() => {
    if (!mapApi) return;
    const before = flownTo.current;
    flownTo.current = routeId;
    if (routeId) {
      let live = true;
      const opts = phone ? { offsetBottom: SHEET_PEEK_PX } : { offsetRight: panelWidthPx() };
      void mapApi.flyTo(routeId, opts).then(() => {
        if (!live) return;
        setJump(false);
        if (still || jump) return;
        const p = mapApi.getScreenPoint(routeId);
        if (p) playRipple(rippleRef.current, p.x, p.y);
      });
      return () => {
        live = false;
      };
    }
    if (before) void mapApi.reset();
    // `jump` and `still` only shape the first move; a change to them is not a new selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId, mapApi, phone]);

  // An area opens: fit the map to it, left of its panel (above the sheet on a phone). It closes: back to India.
  const fittedArea = useRef<string | null>(null);
  useEffect(() => {
    if (!mapApi) return;
    const before = fittedArea.current;
    if (area && !routeId) {
      fittedArea.current = areaKey;
      const bounds = areaBounds(area, data.viewBox);
      const opts = phone ? { insetBottom: SHEET_PEEK_PX } : { insetLeft: AREA_PANEL_W_PX + 32 };
      if (bounds) void mapApi.fitBounds(bounds, opts);
      else if (before) void mapApi.reset(); // a company too spread out to zoom to
      return;
    }
    fittedArea.current = null;
    if (before && !routeId) void mapApi.reset();
    // `area` follows `areaKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, routeId, mapApi, phone]);

  // The finder: fit the map to the mines it lists, unless they spread over more than half of India. Its own key, so
  // a price change that keeps the same mines does not move the map.
  const foundKey = found ? found.rows.map((r) => r.mine.id).join(',') : null;
  const fittedFind = useRef(false);
  useEffect(() => {
    if (!mapApi || routeId) return;
    if (found && found.rows.length > 0) {
      const view = {
        ref: { kind: 'company' as const, key: '' },
        title: '',
        subtitle: '',
        mines: found.rows.map((r) => r.mine),
      };
      const bounds = areaBounds(view, data.viewBox);
      const opts = phone ? { insetBottom: SHEET_PEEK_PX } : { insetLeft: AREA_PANEL_W_PX + 32 };
      if (bounds) {
        fittedFind.current = true;
        void mapApi.fitBounds(bounds, opts);
        return;
      }
    }
    if (fittedFind.current) {
      fittedFind.current = false;
      void mapApi.reset();
    }
    // `found` follows `foundKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foundKey, routeId, mapApi, phone]);

  // A closed mine was chosen: fit a small box around its point. Cleared: back to India, unless something else opened.
  const closedShown = closedPick !== null && routeId === null && area === null && !finding;
  const fittedClosed = useRef(false);
  useEffect(() => {
    if (!mapApi) return;
    if (closedShown && closedPick) {
      fittedClosed.current = true;
      const r = CLOSED_FIT_HALF_SIZE;
      const opts = phone ? { insetBottom: SHEET_PEEK_PX } : { insetLeft: HOME_INSETS_DESKTOP.left };
      void mapApi.fitBounds(
        { x0: closedPick.x - r, y0: closedPick.y - r, x1: closedPick.x + r, y1: closedPick.y + r },
        opts,
      );
      return;
    }
    if (fittedClosed.current && routeId === null && area === null && !finding) void mapApi.reset();
    fittedClosed.current = false;
    // `area` and `routeId` only matter as "something else opened".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closedShown, closedPick, mapApi, phone]);

  // The page-load sequence, once.
  const leadRef = useRef<HTMLDivElement>(null);
  const played = useRef(false);
  useLayoutEffect(() => {
    if (played.current) return;
    played.current = true;
    playLoad(leadRef.current, freeze, reduced);
  }, [freeze, reduced]);

  const emitters = useMemo(
    () =>
      emittersFromSources([
        ...data.mines.map((m) => ({ id: m.id, x: m.x, y: m.y, ...smogMethaneMm3(m.id, m.gemMethaneMm3) })),
        ...data.closed.map((c, i) => ({ id: `closed-${i}`, x: c.x, y: c.y, methaneMm3PerYr: null, closed: true })),
      ]),
    [data],
  );

  // Stage height, for the phone sheet's snap points.
  const [stageEl, setStageEl] = useState<HTMLElement | null>(null);
  const [stageH, setStageH] = useState(0);
  useEffect(() => {
    if (!stageEl || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => setStageH(stageEl.clientHeight));
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [stageEl]);

  // Phone: how far down the headline block (headline, search, "Show mines where" links) reaches, so the map is
  // fitted below it instead of under it. Its height changes with the text wrap. It is measured only on the plain
  // home: while a mine, an area or the list is open the block shrinks, and refitting then would move the map.
  const compactLead = open || area !== null || finding;
  const [leadBottom, setLeadBottom] = useState(0);
  useEffect(() => {
    const lead = leadRef.current;
    if (!phone || compactLead || !lead || typeof ResizeObserver !== 'function') return;
    const measure = () => setLeadBottom(lead.offsetTop + lead.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(lead);
    return () => ro.disconnect();
  }, [phone, compactLead]);
  const phoneMapInsets = useMemo(() => phoneInsets(leadBottom), [leadBottom]);

  // Where the results section mounts, below the map.
  const [resultsSlot, setResultsSlot] = useState<HTMLDivElement | null>(null);

  // PLAN_V2_1 B3: the map no longer docks into a card; the results' own summary bar carries a small map. The dock
  // code stays in the map engine, unused, and the smog never switches to its docked mode.
  const smogMode: SmogMode = selectedId ? { kind: 'focus', id: selectedId } : OVERVIEW;

  const select = useCallback((id: MineId) => {
    setClosedPick(null);
    const href = mineHref(id);
    if (window.location.hash !== href) window.location.hash = href;
  }, []);
  const selectArea = useCallback((ref: AreaRef) => {
    setClosedPick(null);
    const href = ref.kind === 'state' ? stateHref(ref.key) : companyHref(ref.key);
    if (window.location.hash !== href) window.location.hash = href;
  }, []);
  // A mine opened from the finder goes back to the finder; anything else goes back to all of India.
  const backHref = returnHrefFor(routeId);
  const close = useCallback(() => {
    const href = returnHrefFor(routeId);
    forgetList();
    window.location.hash = href ?? '#/';
  }, [routeId]);

  // Esc closes the mine, unless something on top of it (the search, a menu, the assumptions sheet) took it.
  const closable = routeId !== null || area !== null || finding;
  useEffect(() => {
    if (!closable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (e.target instanceof Element && e.target.closest('.v2-header')) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closable, close]);

  const behavior: ScrollBehavior = still ? 'auto' : 'smooth';
  const scrollToResults = () => {
    if (!resultsSlot) return;
    window.scrollTo({ top: resultsSlot.getBoundingClientRect().top + window.scrollY, behavior });
  };
  const scrollToTop = () => window.scrollTo({ top: 0, behavior });

  return (
    <div
      className="v2-home"
      style={CSS_VARS}
      data-open={open ? 'true' : undefined}
      data-area={area || finding ? 'true' : undefined}
      data-phone={phone ? 'true' : undefined}
      data-still={still ? 'true' : undefined}
    >
      <section ref={setStageEl} className="v2-home-stage" aria-label="Map and inputs">
        <div className="v2-home-map">
          <MineMapV2
            ref={setMap}
            data={data}
            selectedId={selectedId}
            focusIds={focusIds}
            areaLines={areaLines}
            onSelect={select}
            pickedClosed={closedShown && closedPick ? Number(closedPick.id.slice('closed-'.length)) : null}
            describe={describe}
            insets={phone ? phoneMapInsets : HOME_INSETS_DESKTOP}
            wheel="modifier"
            dockProgress={0}
            reducedMotion={reduced || jump}
            smog={<SmogLayer emitters={emitters} viewBox={data.viewBox} mode={smogMode} map={mapApi} />}
          >
            {!phone && !open && !area && !finding ? (
              introOpen ? (
                <HomeIntro onClose={closeIntro} />
              ) : (
                <Legend data={data} />
              )
            ) : null}
            {!phone ? <ZoomControls map={mapRef} /> : null}
          </MineMapV2>
        </div>
        <span ref={rippleRef} className="v2-ripple" aria-hidden="true" />

        <div ref={leadRef} className="v2-home-lead" data-compact={open || area || finding ? 'true' : undefined}>
          {open || area || finding ? null : (
            <>
              <h1 className="v2-home-h1">Can carbon credits pay to capture a coal mine&apos;s methane?</h1>
              {phone ? null : (
                <p className="v2-home-lede">
                  Pick any mine in India to see what carbon credit price would cover the cost of capturing its methane.
                </p>
              )}
            </>
          )}
          <div className="v2-home-searchrow">
            <MineSearch
              mines={data.mines}
              onSelect={select}
              onSelectArea={selectArea}
              closed={closedList}
              onSelectClosed={setClosedPick}
              note={describe}
              placeholder={phone ? `Search ${data.mines.length} mines` : undefined}
              className="v2-home-search"
            />
            {open && !phone ? (
              <button type="button" className="v2-home-all v2-press" onClick={close}>
                {backHref ? 'Back to the list' : 'All of India'}
              </button>
            ) : null}
          </div>
          {closedShown && closedPick ? (
            <div className="v2-home-closed" role="status" data-testid="closed-notice">
              <span className="v2-dot v2-dot--closed" aria-hidden="true" />
              <p>{closedNoticeText(closedPick)}</p>
              <button
                type="button"
                className="v2-home-closed-x v2-press"
                onClick={() => setClosedPick(null)}
                aria-label="Dismiss"
              >
                ×
              </button>
            </div>
          ) : null}
          {open || area || finding ? null : (
            <HomeFind
              priceUsdPerT={DEFAULT_PRICE_USD_PER_T}
              capture={capture}
              worksHref={findHref({ show: 'works', priceUsdPerT: DEFAULT_PRICE_USD_PER_T })}
              paysHref={findHref({ show: 'pays', priceUsdPerT: DEFAULT_PRICE_USD_PER_T })}
              onHowTo={phone || introOpen ? undefined : () => setIntroOpen(true)}
            />
          )}
        </div>

        {finding && capture ? (
          <Suspense fallback={null}>
            <FindPanel
              mines={data.mines}
              index={capture}
              filters={filters}
              onFilters={onFilters}
              phone={phone}
              still={still}
              stageHeight={stageH}
              instant={jump}
              onClose={close}
            />
          </Suspense>
        ) : null}

        {area && !routeId ? (
          <AreaPanel
            key={areaKey}
            area={area}
            phone={phone}
            still={still}
            stageHeight={stageH}
            instant={jump}
            onClose={close}
          />
        ) : null}

        {shown ? (
          <Suspense fallback={null}>
            <MineSession
              key={shown.id}
              mine={data.byId.get(shown.id)!}
              // A mine opened from the finder's list runs at once: the list already showed its break-even.
              initialRan={shown.id === deepLink || returnHrefFor(shown.id) !== null}
              closing={shown.closing}
              phone={phone}
              still={still}
              stageHeight={stageH}
              resultsSlot={resultsSlot}
              onClose={close}
              onScrollToResults={scrollToResults}
              onScrollToTop={scrollToTop}
            />
          </Suspense>
        ) : null}
      </section>
      <div
        ref={setResultsSlot}
        className="v2-home-results"
        data-testid="v2-results"
        aria-label="Results"
        role="region"
      />
    </div>
  );
}
