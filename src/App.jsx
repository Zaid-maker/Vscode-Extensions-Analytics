import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import MetricCards from './components/MetricCards';
import FilterBar from './components/FilterBar';
import ExtensionCard from './components/ExtensionCard';
import ExtensionTable from './components/ExtensionTable';
import AdSlot from './components/AdSlot';
import LazyErrorBoundary from './components/LazyErrorBoundary';

// Code-split heavy, conditionally-rendered views so recharts & co. only load
// when their tab/modal is actually opened (Core Web Vitals / initial bundle).
// Factories are kept separately so the idle prefetch can call them directly.
const loadExtensionDetailModal = () => import('./components/ExtensionDetailModal');
const loadComparisonArena = () => import('./components/ComparisonArena');
const loadPublisherAnalytics = () => import('./components/PublisherAnalytics');
const loadWatchlistView = () => import('./components/WatchlistView');

const ExtensionDetailModal = lazy(loadExtensionDetailModal);
const ComparisonArena = lazy(loadComparisonArena);
const PublisherAnalytics = lazy(loadPublisherAnalytics);
const WatchlistView = lazy(loadWatchlistView);
import {
  searchExtensions,
  SortBy,
  getExtensionDetails,
} from './services/marketplaceApi';
import useDocumentMeta from './hooks/useDocumentMeta';
import { extensionIdFromPath, extensionPath, SITE_URL } from './lib/routes';
import {
  Loader2,
  AlertCircle,
  ChevronDown,
  Layers,
  ExternalLink,
} from 'lucide-react';

const WATCHLIST_STORAGE_KEY = 'vscode_ext_watchlist_v1';

// Per-tab titles & descriptions (Google re-reads these; social crawlers use
// the static OG tags in index.html and don't run JS)
const TAB_META = {
  explore: {
    title: 'VS Code Extension Statistics & Download Tracker | ExtensionPulse',
    description:
      'Discover live VS Code marketplace extension analytics, download velocity, real-time install stats, release cadence, publisher market share, and head-to-head comparisons.',
  },
  compare: {
    title: 'Battle Arena — Compare VS Code Extensions Side-by-Side | ExtensionPulse',
    description:
      'Benchmark VS Code extensions head-to-head on downloads, trending velocity, and ratings in real time.',
  },
  publishers: {
    title: 'Publisher Intelligence — VS Code Market Share & Portfolios | ExtensionPulse',
    description:
      'Analyze VS Code publishers by total installs, portfolio size, market share, and release cadence across their extensions.',
  },
  watchlist: {
    title: 'Your Watchlist — Track VS Code Extensions | ExtensionPulse',
    description:
      'Monitor your saved VS Code extensions: install trends, update velocity, and exportable reports.',
  },
};

// Shared fallback for lazily-loaded tab views
function TabLoader() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-3">
      <Loader2 className="w-9 h-9 animate-spin text-indigo-400" />
      <p className="text-sm font-medium">Loading view...</p>
    </div>
  );
}

// Overlay fallback for the lazily-loaded detail modal
function ModalLoader() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0f17]/80 backdrop-blur-sm">
      <Loader2 className="w-9 h-9 animate-spin text-indigo-400" />
    </div>
  );
}

export default function App() {
  // Navigation & View
  const [activeTab, setActiveTab] = useState('explore'); // 'explore' | 'compare' | 'publishers' | 'watchlist'
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  // Deep-link support: a URL like /extension/GitHub.copilot opens the detail modal directly
  const [initialExtensionId] = useState(() => extensionIdFromPath(window.location.pathname) || extensionIdFromPath('/extension/' + new URLSearchParams(location.search).get('inspect')));
  const deepLinkAttemptedRef = useRef(false);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState(SortBy.INSTALL_COUNT);
  const [pageNumber, setPageNumber] = useState(1);

  // Data states
  const [extensions, setExtensions] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Deep Dive & Modal states
  const [selectedExtension, setSelectedExtension] = useState(null);

  // Central URL ↔ modal state management. Every modal entry point (card grid,
  // table, battle arena, publishers, watchlist, deep links) funnels through here
  // so the address bar always holds a shareable /extension/<id> URL while open.
  const historyPushedRef = useRef(false);
  const openExtension = useCallback((ext) => {
    if (!ext) return;
    const target = extensionPath(ext.id);
    historyPushedRef.current = window.location.pathname !== target;
    if (historyPushedRef.current) {
      window.history.pushState({ extension: ext.id }, '', target);
    }
    setSelectedExtension(ext);
  }, []);

  const closeExtension = useCallback(() => {
    setSelectedExtension(null);
    if (window.location.pathname !== '/' || window.location.search) {
      if (historyPushedRef.current) window.history.back();
      else window.history.replaceState({}, '', '/');
    }
    historyPushedRef.current = false;
  }, []);

  // Mirror for listeners registered once (popstate) that need the latest value
  const selectedExtensionRef = useRef(null);
  useEffect(() => {
    selectedExtensionRef.current = selectedExtension;
  }, [selectedExtension]);

  // Comparison Arena state (up to 4 extensions)
  const [comparedExtensions, setComparedExtensions] = useState([]);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search).get('compare');
    if (!query) return;
    const ids = query.split(',');
    if (ids.length !== 2 || ids.some(id => !extensionIdFromPath('/extension/' + id))) return;
    let cancelled = false;
    setActiveTab('compare');
    Promise.all(ids.map(id => getExtensionDetails(id)))
      .then(results => {
        if (!cancelled) setComparedExtensions(current => current.length ? current : results.filter(Boolean));
      })
      .catch(() => console.warn('Comparison data unavailable'));
    return () => { cancelled = true; };
  }, []);

  // Publisher view state
  const [selectedPublisher, setSelectedPublisher] = useState('Microsoft');

  // Watchlist state (stored in localStorage)
  const [watchlist, setWatchlist] = useState(() => {
    try {
      const saved = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Save watchlist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch (err) {
      console.warn('Failed to save watchlist to localStorage:', err);
    }
  }, [watchlist]);

  // Warm the lazy tab chunks once the browser is idle: first tab switch is
  // instant instead of paying the fetch + parse while the spinner shows.
  useEffect(() => {
    const warm = (load) => {
      load().catch(() => {}); // network hiccups here are fine; the error boundary still covers real failures
    };
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(() => {
        warm(loadExtensionDetailModal); warm(loadComparisonArena); warm(loadPublisherAnalytics); warm(loadWatchlistView);
      }, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const t = setTimeout(() => {
      warm(loadExtensionDetailModal); warm(loadComparisonArena); warm(loadPublisherAnalytics); warm(loadWatchlistView);
    }, 2500);
    return () => clearTimeout(t);
  }, []);

  // Fetch extensions query
  const loadExtensions = useCallback(
    async (resetPage = true) => {
      const page = resetPage ? 1 : pageNumber + 1;
      if (resetPage) {
        setIsLoading(true);
        setError(null);
      } else {
        setIsLoadingMore(true);
      }

      try {
        const res = await searchExtensions({
          searchText: searchQuery,
          category: selectedCategory,
          sortBy,
          pageNumber: page,
          pageSize: 24,
        });

        if (resetPage) {
          setExtensions(res.extensions);
          setPageNumber(1);
        } else {
          setExtensions((prev) => [...prev, ...res.extensions]);
          setPageNumber(page);
        }
        setTotalCount(res.totalCount);
      } catch (err) {
        console.error('Search error:', err);
        setError('Unable to fetch extensions from the VS Code Marketplace. Please retry.');
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
        setIsRefreshing(false);
      }
    },
    [searchQuery, selectedCategory, sortBy, pageNumber]
  );

  // Resolve a deep-linked /extension/:id URL: fetch it and open the modal. The
  // URL stays on /extension/... while the modal is open; closing it returns to
  // the homepage view (history.back when we pushed, else canonical home).
  useEffect(() => {
    if (!initialExtensionId || deepLinkAttemptedRef.current) return;
    getExtensionDetails(initialExtensionId)
      .then((ext) => {
        // Guard set on resolution, not on entry, so StrictMode's dev
        // double-mount gets a second fetch instead of a dead first one
        if (deepLinkAttemptedRef.current) return;
        deepLinkAttemptedRef.current = true;
        if (ext) {
          window.history.replaceState({}, '', extensionPath(ext.id));
          setSelectedExtension(ext);
        } else {
          // Unknown extension — don't strand the user on a URL that renders nothing
          window.history.replaceState({}, '', '/');
        }
      })
      .catch((err) => console.warn('Deep-link fetch failed:', err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser Back/Forward while the modal is involved: keep state in sync with the URL
  useEffect(() => {
    const onPopState = () => {
      const id = extensionIdFromPath(window.location.pathname);
      if (id) {
        historyPushedRef.current = false;
        if (!selectedExtensionRef.current || selectedExtensionRef.current.id !== id) {
          getExtensionDetails(id)
            .then((ext) => ext && setSelectedExtension(ext))
            .catch(() => {});
        }
      } else if (selectedExtensionRef.current) {
        setSelectedExtension(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  useEffect(() => {
    const timer = setTimeout(
      () => {
        loadExtensions(true);
      },
      searchQuery ? 350 : 0
    );

    return () => clearTimeout(timer);
  }, [loadExtensions, searchQuery]);

  // Manual refresh handler — bypasses the TTL cache so the button
  // always means "go get the latest from the marketplace"
  const handleRefresh = () => {
    setIsRefreshing(true);
    searchExtensions({
      searchText: searchQuery,
      category: selectedCategory,
      sortBy,
      pageNumber: 1,
      pageSize: 24,
      force: true,
    })
      .then((res) => {
        setExtensions(res.extensions);
        setPageNumber(1);
        setTotalCount(res.totalCount);
        setError(null);
      })
      .catch(() => setError('Unable to fetch extensions from the VS Code Marketplace. Please retry.'))
      .finally(() => setIsRefreshing(false));
  };

  // Compare toggling: up to 4 slots; adding a 5th replaces the oldest
  const handleCompareToggle = (ext) => {
    setComparedExtensions((prev) => {
      if (prev.some((e) => e.id === ext.id)) {
        return prev.filter((e) => e.id !== ext.id);
      }
      return prev.length >= 4 ? [...prev.slice(1), ext] : [...prev, ext];
    });
  };

  // Watchlist toggling
  const handleWatchlistToggle = (ext) => {
    setWatchlist((prev) => {
      const exists = prev.some((e) => e.id === ext.id);
      if (exists) {
        return prev.filter((e) => e.id !== ext.id);
      }
      return [...prev, ext];
    });
  };

  const comparedIds = comparedExtensions.map((e) => e.id);
  const watchlistedIds = watchlist.map((e) => e.id);

  // Sync tab title & meta description with the active view
  useDocumentMeta(TAB_META[activeTab] || TAB_META.explore);

  // While an extension modal is open, give the tab a crawlable per-extension
  // title/description; restore the tab meta when it closes.
  useEffect(() => {
    if (!selectedExtension) return undefined;
    const canonical = document.querySelector('link[rel="canonical"]');
    canonical?.setAttribute('href', SITE_URL + extensionPath(selectedExtension.id));
    const prevTitle = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const prevDescription = meta?.getAttribute('content') || null;
    document.title = `${selectedExtension.displayName} (${selectedExtension.id}) — VS Code Extension Analytics | ExtensionPulse`;
    if (meta && selectedExtension.description) {
      meta.setAttribute('content', selectedExtension.description);
    }
    return () => {
      canonical?.setAttribute('href', SITE_URL + '/');
      document.title = prevTitle;
      if (meta && prevDescription) meta.setAttribute('content', prevDescription);
    };
  }, [selectedExtension]);

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* Top Navigation */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        watchlistCount={watchlist.length}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {activeTab === 'explore' && (
          <header className="mb-6">
            <h1 className="text-xl sm:text-2xl text-white font-bold">VS Code Extension Analytics &amp; Marketplace Statistics</h1>
            <p className="mt-2 text-sm text-slate-400">Compare installs, ratings and maintenance across Visual Studio Code extensions.</p>
            <nav aria-label="Browse reports" className="flex flex-wrap gap-4 text-sm mt-3 text-indigo-300">
              <a href="/best/most-installed-extensions">Most installed</a>
              <a href="/best/trending-extensions-this-week">Trending</a>
              <a href="/directory">Categories and publishers</a>
              <a href="/compare">Comparisons</a>
              <a href="/research">Marketplace research</a>
              <a href="/methodology">Methodology</a>
            </nav>
          </header>
        )}

        {/* TAB 1: EXPLORER & LEADERBOARD */}
        {activeTab === 'explore' && (
          <div>
            {/* Ecosystem KPI Cards */}
            <MetricCards
              extensions={extensions}
              totalCount={totalCount}
              isLoading={isLoading}
            />

            {/* Filter & Search Bar */}
            <FilterBar
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              sortBy={sortBy}
              setSortBy={setSortBy}
              viewMode={viewMode}
              setViewMode={setViewMode}
              totalResults={totalCount}
            />

            {/* Content Display: Loading, Error, Grid or Table */}
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-3">
                <Loader2 className="w-9 h-9 animate-spin text-indigo-400" />
                <p className="text-sm font-medium">
                  Retrieving extension data from VS Code Marketplace...
                </p>
              </div>
            ) : error ? (
              <>
                <div className="glass-panel p-8 rounded-2xl border border-rose-500/20 text-center space-y-3">
                  <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
                  <h3 className="text-base font-bold text-white">Connection Error</h3>
                  <p className="text-xs text-rose-300 max-w-md mx-auto">{error}</p>
                  <button
                    onClick={() => loadExtensions(true)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold"
                  >
                    Retry Connection
                  </button>
                </div>
                <div className="mt-4">
                  <AdSlot label="Sponsored" />
                </div>
              </>
            ) : extensions.length === 0 ? (
              <>
                <div className="glass-panel p-12 rounded-2xl border border-slate-800 text-center space-y-3">
                  <Layers className="w-10 h-10 text-slate-500 mx-auto" />
                  <h3 className="text-base font-bold text-white">No Extensions Found</h3>
                  <p className="text-xs text-slate-400">
                    Try adjusting your search terms or selecting a different category.
                  </p>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                    }}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold"
                  >
                    Reset All Filters
                  </button>
                </div>
                <div className="mt-4">
                  <AdSlot label="Sponsored" />
                </div>
              </>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {extensions.map((ext, index) => (
                  <React.Fragment key={ext.id}>
                    <ExtensionCard
                      extension={ext}
                      onSelect={openExtension}
                      onCompareToggle={handleCompareToggle}
                      isCompared={comparedIds.includes(ext.id)}
                      isWatchlisted={watchlistedIds.includes(ext.id)}
                      onWatchlistToggle={handleWatchlistToggle}
                    />
                    {index === 0 && (
                      <AdSlot
                        className="ad-slot-grid-item col-span-1 sm:col-span-2 lg:col-span-2"
                        label="Sponsored"
                      />
                    )}
                  </React.Fragment>
                ))}
              </div>
            ) : (
              <>
                <ExtensionTable
                  extensions={extensions}
                  onSelect={openExtension}
                  onCompareToggle={handleCompareToggle}
                  comparedIds={comparedIds}
                  watchlistedIds={watchlistedIds}
                  onWatchlistToggle={handleWatchlistToggle}
                />
                <div className="mt-4">
                  <AdSlot label="Sponsored" />
                </div>
              </>
            )}

            {/* Pagination / Load More Button */}
            {!isLoading && extensions.length > 0 && extensions.length < totalCount && (
              <div className="mt-8 text-center">
                <button
                  onClick={() => loadExtensions(false)}
                  disabled={isLoadingMore}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-xs sm:text-sm font-semibold text-slate-200 transition-all shadow-md disabled:opacity-50"
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                      <span>Loading more extensions...</span>
                    </>
                  ) : (
                    <>
                      <span>Load More Extensions</span>
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    </>
                  )}
                </button>
                <div className="text-[11px] text-slate-500 mt-2 font-mono">
                  Showing {extensions.length} of {totalCount.toLocaleString()} extensions
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: BATTLE ARENA (COMPARISON) */}
        {activeTab === 'compare' && (
          <LazyErrorBoundary>
            <Suspense fallback={<TabLoader />}>
              <ComparisonArena
            comparedExtensions={comparedExtensions}
            onRemoveFromCompare={(id) =>
              setComparedExtensions((prev) => prev.filter((e) => e.id !== id))
            }
            onClearCompare={() => setComparedExtensions([])}
            onAddExtensionById={handleCompareToggle}
            onSelectExtension={openExtension}
          />
            </Suspense>
          </LazyErrorBoundary>
        )}

        {/* TAB 3: PUBLISHER INTELLIGENCE */}
        {activeTab === 'publishers' && (
          <LazyErrorBoundary>
            <Suspense fallback={<TabLoader />}>
              <PublisherAnalytics
            selectedPublisherName={selectedPublisher}
            onSelectPublisher={setSelectedPublisher}
            onSelectExtension={openExtension}
          />
            </Suspense>
          </LazyErrorBoundary>
        )}

        {/* TAB 4: WATCHLIST */}
        {activeTab === 'watchlist' && (
          <LazyErrorBoundary>
            <Suspense fallback={<TabLoader />}>
              <WatchlistView
            watchlist={watchlist}
            onRemoveFromWatchlist={(id) =>
              setWatchlist((prev) => prev.filter((e) => e.id !== id))
            }
            onClearWatchlist={() => setWatchlist([])}
            onSelectExtension={openExtension}
            onCompareToggle={handleCompareToggle}
            comparedIds={comparedIds}
          />
            </Suspense>
          </LazyErrorBoundary>
        )}
      </main>

      {/* Extension Deep Analytics Modal / Drawer */}
      {selectedExtension && (
        <LazyErrorBoundary>
          <Suspense fallback={<ModalLoader />}>
            <ExtensionDetailModal
          extension={selectedExtension}
          onClose={closeExtension}
          onCompareToggle={handleCompareToggle}
          isCompared={comparedIds.includes(selectedExtension.id)}
          isWatchlisted={watchlistedIds.includes(selectedExtension.id)}
          onWatchlistToggle={handleWatchlistToggle}
          onSelectPublisher={(pubName) => {
            setSelectedPublisher(pubName);
            setActiveTab('publishers');
          }}
          onRelatedSelect={openExtension}
          />
          </Suspense>
        </LazyErrorBoundary>
      )}

      {/* Sleek Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-950/60 mt-12 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-200">ExtensionPulse</span>
            <span>•</span>
            <span>Real-time VS Code Marketplace Analytics</span>
          </div>

          <div className="flex items-center gap-4">
            <a
              href="/best/most-installed-extensions"
              className="hover:text-indigo-400 transition-colors"
            >
              Best Extensions
            </a>
            <a
              href="https://marketplace.visualstudio.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-indigo-400 transition-colors flex items-center gap-1"
            >
              <span>VS Code Marketplace</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://code.visualstudio.com/api"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-indigo-400 transition-colors"
            >
              VS Code API Docs
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}