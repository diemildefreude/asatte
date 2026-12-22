import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { usePage } from '@inertiajs/react';
import { cacheEmbeddedPosts, getPostThumbnailUrl } from '../../utils/embeddedTiles';

function WorkTilePicker({ onSelect, onClose })
{
    const { props } = usePage();
    const appUrl = props.app_url;

    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [selectedIndex, setSelectedIndex] = useState(-1);
    const [isSearching, setIsSearching] = useState(false);
    const [hasSearched, setHasSearched] = useState(false);

    const containerRef = useRef(null);
    const inputRef = useRef(null);
    const searchTimeoutRef = useRef(null);
    const requestCounterRef = useRef(0);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                onClose();
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [onClose]);

    useEffect(() => {
        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
        };
    }, []);

    const handleSelectPost = useCallback((post) => {
        if (!post) return;
        cacheEmbeddedPosts([post]);
        onSelect(post);
    }, [onSelect]);

    const handleInputChange = useCallback((e) => {
        const val = e.target.value;
        setQuery(val);

        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current);
        }

        const trimmed = val.trim();
        if (!trimmed) {
            requestCounterRef.current += 1;
            setResults([]);
            setSelectedIndex(-1);
            setIsSearching(false);
            setHasSearched(false);
            return;
        }

        searchTimeoutRef.current = setTimeout(() => {
            const reqId = ++requestCounterRef.current;
            setIsSearching(true);
            axios.get('/api/postsearch', { params: { q: trimmed } })
                .then((res) => {
                    if (reqId !== requestCounterRef.current) return;
                    const data = Array.isArray(res.data) ? res.data : [];
                    cacheEmbeddedPosts(data);
                    setResults(data);
                    setSelectedIndex(data.length > 0 ? 0 : -1);
                    setHasSearched(true);
                })
                .catch((err) => {
                    if (reqId !== requestCounterRef.current) return;
                    console.error('Post search error:', err);
                    setResults([]);
                    setSelectedIndex(-1);
                    setHasSearched(true);
                })
                .finally(() => {
                    if (reqId === requestCounterRef.current) {
                        setIsSearching(false);
                    }
                });
        }, 200);
    }, []);

    const handleKeyDown = useCallback((e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
            return;
        }

        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (selectedIndex >= 0 && results[selectedIndex]) {
                handleSelectPost(results[selectedIndex]);
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            if (results.length <= 0) return;
            e.preventDefault();
            setSelectedIndex((prev) => (prev === -1 ? 0 : (prev + 1) % results.length));
            return;
        }

        if (e.key === 'ArrowUp') {
            if (results.length <= 0) return;
            e.preventDefault();
            setSelectedIndex((prev) => {
                if (prev === -1) return results.length - 1;
                return (prev - 1 + results.length) % results.length;
            });
        }
    }, [results, selectedIndex, handleSelectPost, onClose]);

    return (
        <div className="work-tile-picker" ref={containerRef} role="dialog" aria-label="Insert work tile">
            <div className="work-tile-picker-header">
                <input
                    ref={inputRef}
                    type="text"
                    className="work-tile-picker-input"
                    placeholder="search posts by title or username..."
                    value={query}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    aria-label="Search posts to embed"
                />
                <button
                    type="button"
                    className="work-tile-picker-close"
                    onClick={onClose}
                    aria-label="Close work tile picker"
                    title="close"
                >
                    x
                </button>
            </div>

            {isSearching && (
                <div className="work-tile-picker-status">searching...</div>
            )}

            {!isSearching && results.length > 0 && (
                <div className="results-container work-tile-results-container">
                    {results.map((post, i) => {
                        const thumbUrl = getPostThumbnailUrl(post, appUrl, 'thumb');
                        return (
                            <div
                                key={post.id}
                                className={`tag work-tile-candidate ${selectedIndex === i ? 'selected' : ''}`}
                                onMouseOver={() => setSelectedIndex(i)}
                            >
                                <button
                                    type="button"
                                    className="work-tile-candidate-button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        handleSelectPost(post);
                                    }}
                                >
                                    <span className="work-tile-candidate-thumb" aria-hidden="true">
                                        {thumbUrl ? (
                                            <img src={thumbUrl} alt="" draggable="false" />
                                        ) : (
                                            <span className="work-tile-candidate-thumb-empty" />
                                        )}
                                    </span>
                                    <span className="work-tile-candidate-text">
                                        <span className="work-tile-candidate-title">
                                            {Boolean(post.is_news) && (
                                                <i className="fa-regular fa-newspaper work-tile-candidate-news-icon" aria-hidden="true" />
                                            )}
                                            {post.title}
                                        </span>
                                        {post.user?.username && (
                                            <span className="work-tile-candidate-author">
                                                {post.user.username}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            {!isSearching && hasSearched && results.length === 0 && (
                <div className="work-tile-picker-status">no posts found</div>
            )}
        </div>
    );
}

export default WorkTilePicker;
