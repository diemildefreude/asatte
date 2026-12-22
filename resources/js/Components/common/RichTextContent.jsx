import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Tile from './Tile';
import { sanitizeRichHtml } from '../../utils/helpers';
import {
    extractEmbeddedPostIds,
    fetchEmbeddedPostsByIds,
    normalizeTileAdjacentWhitespace,
} from '../../utils/embeddedTiles';

const HtmlContainer = React.memo(function HtmlContainer({ tag: Tag, className, html, containerRef })
{
    return (
        <Tag
            ref={containerRef}
            className={className}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    );
});

function RichTextContent({ html, className = '', tag = 'div' })
{
    const containerRef = useRef(null);
    const sanitizedHtml = useMemo(() => sanitizeRichHtml(html), [html]);
    const [portalState, setPortalState] = useState({ html: '', mounts: [] });

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const ids = extractEmbeddedPostIds(sanitizedHtml);
        if (ids.length === 0) {
            setPortalState({ html: sanitizedHtml, mounts: [] });
            return;
        }

        const placeholders = Array.from(container.querySelectorAll('.embedded-work-tile[data-post-id]'));
        if (placeholders.length === 0) {
            setPortalState({ html: sanitizedHtml, mounts: [] });
            return;
        }

        let cancelled = false;

        fetchEmbeddedPostsByIds(ids).then((postsMap) => {
            if (cancelled) return;

            const activeMounts = [];
            placeholders.forEach((el, idx) => {
                const postId = el.getAttribute('data-post-id');
                const post = postId ? postsMap[postId] : null;
                if (post) {
                    el.innerHTML = '';
                    el.classList.add('is-loaded');
                    activeMounts.push({ el, post, key: `${postId}-${idx}` });
                } else {
                    // Post was deleted, made private/draft, or hidden: silently disappear
                    el.innerHTML = '';
                    el.classList.remove('is-loaded');
                }
            });

            normalizeTileAdjacentWhitespace(container);
            setPortalState({ html: sanitizedHtml, mounts: activeMounts });
        });

        return () => {
            cancelled = true;
        };
    }, [sanitizedHtml]);

    return (
        <>
            <HtmlContainer
                key={sanitizedHtml}
                tag={tag}
                className={className}
                html={sanitizedHtml}
                containerRef={containerRef}
            />
            {portalState.html === sanitizedHtml && portalState.mounts.map((mount) =>
                createPortal(
                    <Tile post={mount.post} size="small" />,
                    mount.el,
                    mount.key
                )
            )}
        </>
    );
}

export default RichTextContent;
