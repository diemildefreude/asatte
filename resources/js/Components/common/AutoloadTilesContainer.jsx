import React, { useState, useEffect, useRef, useCallback } from 'react';
import { router, usePage, useRemember } from '@inertiajs/react';
import axios from 'axios';
import './TilesContainer.css';
import Tile from './Tile';
import { ScreenSize, checkIfFetchNeeded, Category, FetchOrder } from '../../utils/helpers';

const postsPerRow = {
    [ScreenSize.Nothing]: 0,
    [ScreenSize.Narrow]: 1,
    [ScreenSize.Small]: 2,
    [ScreenSize.Mid]: 3,
    [ScreenSize.Wide]: 4
};

// Keep remembered history.state small by retaining only fields used by Tile
const toLeanTilePost = (post) => {
    if (!post || typeof post !== 'object') return post;
    return {
        id: post.id,
        user_id: post.user_id,
        slug: post.slug,
        title: post.title,
        subtitle: post.subtitle,
        is_news: post.is_news,
        is_private: post.is_private,
        is_draft: post.is_draft,
        is_hidden_by_admin: post.is_hidden_by_admin,
        website: post.website,
        post_iframe_enabled: post.post_iframe_enabled,
        popout_iframe_enabled: post.popout_iframe_enabled,
        gallery_image_urls: post.gallery_image_urls,
        created_at: post.created_at,
        user: post.user
            ? {
                id: post.user.id,
                username: post.user.username,
                avatar: post.user.avatar,
                member_type: post.user.member_type,
            }
            : post.user,
    };
};

function useOptionalRemember(initialValue, key, enabled = true) {
    const [state, setState] = useState(() => {
        if (!enabled) return initialValue;
        const restored = router.restore(key);
        return restored !== undefined ? restored : initialValue;
    });

    useEffect(() => {
        if (!enabled) return;
        router.remember(state, key);
    }, [state, key, enabled]);

    return [state, setState];
}

function AutoloadTilesContainer({
    screenSize,
    category = Category.Archive,
    userId = null,
    username = null,
    isDashboard = false,
    fetchOrder = FetchOrder.Ascending,
    searchTerm = "",
    isSearch = false,
    initialPosts = null,
    partialProp = 'archivePosts',
    loadOnScroll = true,
    maxItems = null,
    sharedPosts = null,
    setSharedPosts = null,
    startIndex = 0
}) {
    const { props, component, version, url } = usePage();
    const serverPartial = props[partialProp];
    const isControlled = Array.isArray(sharedPosts) && typeof setSharedPosts === 'function';

    const normalize = (p) => {
        if (!p) return [];
        if (p.data && Array.isArray(p.data)) return p.data;
        if (Array.isArray(p)) return p;
        return [];
    };

    const initialFromServer = initialPosts
        ? (initialPosts.data && Array.isArray(initialPosts.data) ? initialPosts.data : (Array.isArray(initialPosts) ? initialPosts : []))
        : normalize(serverPartial);
    const leanInitialDisplayed = initialFromServer.map(toLeanTilePost);

    const paginatorSource = (initialPosts && typeof initialPosts.last_page === 'number')
        ? initialPosts
        : (serverPartial && typeof serverPartial.last_page === 'number' ? serverPartial : null);
    const initialAreNoMore =
        (isSearch && !searchTerm)
        || (isControlled ? sharedPosts.length === 0 : initialFromServer.length === 0)
        || (paginatorSource !== null && paginatorSource.current_page >= paginatorSource.last_page);
    const pathname = typeof window !== 'undefined' ? window.location.pathname : new URL(url, 'http://localhost').pathname;
    const rememberKey = `${partialProp}-${pathname}${searchTerm ? '-' + searchTerm : ''}`;

    const [internalPosts, setInternalPosts] = useOptionalRemember(
        leanInitialDisplayed,
        `posts-${rememberKey}`,
        !isControlled
    );
    const posts = isControlled ? sharedPosts : internalPosts;
    const setPosts = isControlled ? setSharedPosts : setInternalPosts;

    const [areNoMorePosts, setAreNoMorePosts] = useRemember(initialAreNoMore, `noMore-${rememberKey}`);

    const getPostAmount = useCallback((currentSize) => { return postsPerRow[currentSize] ?? 0; }, []);

    const prevScreenSizeRef = useRef(ScreenSize.Nothing);
    const fetchedScreenSizeRef = useRef(ScreenSize.Nothing);
    const pageRef = useRef((serverPartial && serverPartial.current_page) ? serverPartial.current_page : 1);
    const lastPageRef = useRef((serverPartial && serverPartial.last_page) ? serverPartial.last_page : null);
    const fetchExcludesRef = useRef(posts.map(p => p.id));
    const isFetchingOnScroll = useRef(false);
    const isFetchingOnWidthChange = useRef(false);
    const pendingRequestRef = useRef(null);

    useEffect(() => {
        fetchExcludesRef.current = posts.map(p => p.id);
    }, [posts]);

    const visibleSourcePosts = startIndex > 0 ? posts.slice(startIndex) : posts;

    const requestNext = useCallback((kind = 'scroll', amountOverride = null) => {
        if (isSearch && searchTerm.length < 2) {
            setAreNoMorePosts(true);
            return;
        }
        if (areNoMorePosts) return;
        if (isFetchingOnScroll.current || isFetchingOnWidthChange.current) return;

        const amount = amountOverride ?? getPostAmount(screenSize);
        if (amount <= 0) return;

        const query = { amount };
        if (isSearch && searchTerm) query.q = searchTerm;
        if (fetchOrder === FetchOrder.Random) {
            const excludes = fetchExcludesRef.current.join(',');
            if (excludes) query.excludes = excludes;
            query.fetch_order = 'random';
        } else {
            const nextPage = (pageRef.current || 1) + 1;
            query.page = nextPage;
        }

        pendingRequestRef.current = { kind };
        isFetchingOnScroll.current = (kind === 'scroll');
        isFetchingOnWidthChange.current = (kind === 'resize');

        axios.get(window.location.pathname, {
            params: query,
            headers: {
                'X-Inertia': 'true',
                'X-Inertia-Partial-Data': partialProp,
                'X-Inertia-Partial-Component': component,
                'X-Inertia-Version': version
            }
        }).then(response => {
            if (!response.data || !response.data.props) return;
            const partial = response.data.props[partialProp];

            const isPaginator = partial && partial.data && Array.isArray(partial.data);
            let newItems = [];
            if (isPaginator) {
                newItems = partial.data;
                const current = partial.current_page || 1;
                const last = partial.last_page || null;
                pageRef.current = current;
                lastPageRef.current = last;
                if (last && current >= last) setAreNoMorePosts(true);
            } else if (partial && Array.isArray(partial)) {
                newItems = partial;
            } else {
                newItems = [];
            }

            if (newItems.length === 0) {
                setAreNoMorePosts(true);
            }
            else
            {
                const leanItems = newItems.map(toLeanTilePost);
                if (fetchOrder === FetchOrder.Random) {
                    const excludeSet = new Set(fetchExcludesRef.current);
                    leanItems.forEach((p) => excludeSet.add(p.id));
                    fetchExcludesRef.current = Array.from(excludeSet);
                }
                setPosts((prev) => {
                    const existingIds = new Set(prev.map(p => p.id));
                    const filtered = leanItems.filter(p => !existingIds.has(p.id));
                    if (filtered.length === 0) return prev;
                    return [...prev, ...filtered];
                });
            }

            // Mark that we've fetched for this screen size when resize-triggered
            if (kind === 'resize')
            {
                fetchedScreenSizeRef.current = screenSize;
            }
        }).catch(err => {
            if (err.response && err.response.status === 409) {
                // Inertia asset version changed, reload the page to get the latest assets
                window.location.reload();
            } else {
                console.error("Autoload error:", err);
            }
        }).finally(() => {
            pendingRequestRef.current = null;
            isFetchingOnScroll.current = false;
            isFetchingOnWidthChange.current = false;
        });
    }, [getPostAmount, screenSize, areNoMorePosts, fetchOrder, isSearch, searchTerm, partialProp, component, version, setPosts, setAreNoMorePosts]);

    const handleScroll = useCallback(() =>
    {
        if (!loadOnScroll) return;
        const yThreshold = document.documentElement.scrollHeight * 0.95;
        if ((window.scrollY + window.innerHeight) > yThreshold
            && !isFetchingOnScroll.current
            && !isFetchingOnWidthChange.current) {
            requestNext('scroll');
        }
    }, [requestNext, loadOnScroll]);

    useEffect(() => {
        if (!loadOnScroll) return;
        const scrollInterval = setInterval(handleScroll, 200);
        return () => { clearInterval(scrollInterval); };
    }, [handleScroll, loadOnScroll]);

    // If shared posts all fit into the hero slice (e.g. small dataset or widened viewport),
    // trigger a fetch so explore either populates or transitions cleanly to "no posts to load."
    useEffect(() => {
        if (!loadOnScroll || areNoMorePosts) return;
        if (startIndex > 0 && visibleSourcePosts.length === 0 && posts.length > 0) {
            requestNext('scroll');
        }
    }, [loadOnScroll, areNoMorePosts, startIndex, visibleSourcePosts.length, posts.length, requestNext]);

    // Handle width changes to top-up the grid (only after initial mount)
    useEffect(() => {
        if (!loadOnScroll) return;
        if (isSearch && !searchTerm) {
            setAreNoMorePosts(true);
            return;
        }
        if (isFetchingOnScroll.current || isFetchingOnWidthChange.current) return;
        if (areNoMorePosts) return;

        // Avoid firing on initial mount where prevScreenSizeRef is Nothing
        if (prevScreenSizeRef.current === ScreenSize.Nothing) {
            prevScreenSizeRef.current = screenSize;
            return;
        }

        const shouldFetch = checkIfFetchNeeded(prevScreenSizeRef, screenSize, fetchedScreenSizeRef);
        if (!shouldFetch) return;

        const ppr = getPostAmount(screenSize);
        const missing = visibleSourcePosts.length < ppr ? (ppr - visibleSourcePosts.length) : 0;
        if (missing <= 0) return;

        // For paginated endpoints, avoid top-up fetches (they use page-based pagination and may return large pages).
        if (fetchOrder !== FetchOrder.Random) return;

        // For random fetches we can request only the missing amount
        requestNext('resize', missing);
    }, [screenSize, visibleSourcePosts.length, getPostAmount, isSearch, searchTerm, areNoMorePosts, requestNext, fetchOrder, loadOnScroll, setAreNoMorePosts]);

    const ppr = getPostAmount(screenSize);
    let displayAmount = ppr > 0 ? Math.floor(visibleSourcePosts.length / ppr) * ppr : 0;
    displayAmount = (displayAmount === 0 || areNoMorePosts) ? visibleSourcePosts.length : displayAmount;
    let postsToDisplay = visibleSourcePosts;
    if (!loadOnScroll && maxItems) {
        postsToDisplay = visibleSourcePosts.length > 0 ? visibleSourcePosts.slice(0, maxItems[screenSize] || visibleSourcePosts.length) : visibleSourcePosts;
    } else {
        postsToDisplay = (ppr > 0 && visibleSourcePosts.length > ppr) ? visibleSourcePosts.slice(0, displayAmount) : visibleSourcePosts;
    }

    return (
    <div className="tiles-container">
        {
            postsToDisplay.length == 0 && areNoMorePosts ? (
                <p className="centered-content padding-1rem">no posts to load.</p>
            ) : (postsToDisplay.length > 0 ? (
                postsToDisplay.map((post) => {
                    return <Tile post={post} key={post.id} isDashboard={isDashboard} />
                })
            ) : (
                <p className="centered-content padding-1rem">loading posts...</p>
            ))
        }
        {loadOnScroll && areNoMorePosts && postsToDisplay.length > 0 &&
            <div className="centered-content padding-1rem work-tile">
                <span className="info-text">no more posts to load</span>
            </div>
        }
    </div>
    );
}

export default AutoloadTilesContainer;
