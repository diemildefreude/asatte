import axios from 'axios';
import { getPostUrl } from './helpers.js';

const ALLOWED_ALIGN_CLASSES = new Set(['align-left', 'align-center', 'align-right']);

// Cache fetched posts (and null for unavailable/deleted posts) across renders/navigations
const postCache = new Map();
const pendingIdPromises = new Map();

export function escapeHtml(str)
{
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function cacheEmbeddedPosts(posts)
{
    if (!Array.isArray(posts)) return;
    for (const post of posts) {
        if (post && post.id != null) {
            postCache.set(String(post.id), post);
        }
    }
}

export function getCachedEmbeddedPost(postId)
{
    if (postId === null || postId === undefined) return undefined;
    return postCache.get(String(postId));
}

export function extractEmbeddedPostIds(html)
{
    if (!html || typeof html !== 'string' || !html.includes('data-post-id')) {
        return [];
    }
    const ids = new Set();
    const regex = /data-post-id=["'](\d+)["']/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
        if (match[1]) ids.add(match[1]);
    }
    return Array.from(ids);
}

export async function fetchEmbeddedPostsByIds(ids)
{
    const normalized = Array.from(new Set(
        (ids || [])
            .map((id) => String(id).trim())
            .filter((id) => /^\d+$/.test(id))
    ));

    if (normalized.length === 0) {
        return {};
    }

    const missing = normalized.filter((id) => !postCache.has(id) && !pendingIdPromises.has(id));

    if (missing.length > 0) {
        const batchPromise = axios
            .get('/api/posts/by-ids', { params: { ids: missing.join(',') } })
            .then((res) => {
                const map = res.data && typeof res.data === 'object' ? res.data : {};
                for (const id of missing) {
                    postCache.set(id, map[id] ?? null);
                }
            })
            .catch((err) => {
                console.error('Failed to fetch embedded work tiles:', err);
            })
            .finally(() => {
                for (const id of missing) {
                    pendingIdPromises.delete(id);
                }
            });

        for (const id of missing) {
            pendingIdPromises.set(id, batchPromise);
        }
    }

    const inFlight = new Set();
    for (const id of normalized) {
        const p = pendingIdPromises.get(id);
        if (p) inFlight.add(p);
    }
    if (inFlight.size > 0) {
        await Promise.all(Array.from(inFlight));
    }

    const result = {};
    for (const id of normalized) {
        result[id] = postCache.has(id) ? postCache.get(id) : null;
    }
    return result;
}

export function getPostThumbnailUrl(post, appUrl = '', size = 'small')
{
    if (!post || !post.user?.username || !post.slug) return null;
    const images = post.gallery_image_urls;
    if (!Array.isArray(images) || images.length === 0 || !images[0]) return null;
    const base = appUrl ? appUrl.replace(/\/$/, '') : '';
    return `${base}/storage/images/uploaded/users/${post.user.username}/posts/${post.slug}/gallery/${size}/${images[0]}`;
}

export function buildEditorTileHtml(post, alignClass = '')
{
    const classes = ['embedded-work-tile'];
    if (alignClass && ALLOWED_ALIGN_CLASSES.has(alignClass)) {
        classes.push(alignClass);
    }
    const href = escapeHtml(getPostUrl(post, false));
    const title = escapeHtml(post?.title || '');

    return (
        `<span class="${classes.join(' ')}" data-post-id="${escapeHtml(post.id)}" ` +
        `data-tile-href="${href}" data-tile-title="${title}" contenteditable="false">&nbsp;</span>`
    );
}

export function stripPortaledTileMarkup(html)
{
    if (!html || typeof html !== 'string') return html;
    if (!html.includes('work-tile') && !html.includes('embedded-tile-status')) {
        return html;
    }
    return html
        .replace(/<article\b[^>]*\bclass=["'][^"']*\bwork-tile\b[^"']*["'][^>]*>[\s\S]*?<\/article>/gi, '&nbsp;')
        .replace(/<div\b[^>]*\bclass=["'][^"']*\bembedded-tile-status\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '&nbsp;');
}

function dehydrateTileElement(node, ownerDoc)
{
    const postId = node.getAttribute('data-post-id');
    if (!postId || !/^\d+$/.test(postId)) {
        node.parentNode?.removeChild(node);
        return;
    }

    const classes = ['embedded-work-tile'];
    for (const cls of Array.from(node.classList)) {
        if (ALLOWED_ALIGN_CLASSES.has(cls)) {
            classes.push(cls);
            break;
        }
    }

    const cachedPost = getCachedEmbeddedPost(postId);
    const directChildLink = Array.from(node.children || []).find((child) => child.tagName === 'A') || null;
    const href = cachedPost
        ? getPostUrl(cachedPost, false)
        : (node.getAttribute('data-tile-href') || directChildLink?.getAttribute('href') || '');
    const title = cachedPost
        ? (cachedPost.title || '')
        : (node.getAttribute('data-tile-title') || directChildLink?.textContent || '');

    const targetSpan = node.tagName === 'SPAN' ? node : ownerDoc.createElement('span');

    Array.from(targetSpan.attributes).forEach((attr) => {
        targetSpan.removeAttribute(attr.name);
    });
    targetSpan.className = classes.join(' ');
    targetSpan.setAttribute('data-post-id', postId);
    targetSpan.textContent = '';

    if (href && title) {
        const link = ownerDoc.createElement('a');
        link.setAttribute('href', href);
        link.textContent = title;
        targetSpan.appendChild(link);
    } else {
        targetSpan.innerHTML = '&nbsp;';
    }

    if (targetSpan !== node && node.parentNode) {
        node.parentNode.replaceChild(targetSpan, node);
    }
}

export function normalizeTileAdjacentWhitespace(rootNode)
{
    if (!rootNode || typeof rootNode.querySelectorAll !== 'function') {
        return;
    }

    const tileNodes = Array.from(rootNode.querySelectorAll('.embedded-work-tile[data-post-id]'));
    tileNodes.forEach((tileEl) => {
        const next = tileEl.nextSibling;
        if (!next || next.nodeType !== 3) return;

        const text = next.nodeValue || '';
        if (!text.includes('\u00A0')) return;

        // 1. Whitespace/&nbsp;-only node between two tiles -> regular collapsible space
        if (/^[ \t\u00A0]+$/.test(text)) {
            const afterNext = next.nextSibling;
            if (afterNext && afterNext.nodeType === 1 && afterNext.classList?.contains('embedded-work-tile')) {
                next.nodeValue = ' ';
                return;
            }

            // 2. Trailing &nbsp;-only text node immediately after the last tile in a block -> remove
            let trailing = afterNext;
            let onlyEmptyWhitespaceFollows = true;
            while (trailing) {
                if (trailing.nodeType === 3 && /^[ \t\r\n\u00A0]*$/.test(trailing.nodeValue || '')) {
                    trailing = trailing.nextSibling;
                } else {
                    onlyEmptyWhitespaceFollows = false;
                    break;
                }
            }
            if (onlyEmptyWhitespaceFollows) {
                let toRemove = next;
                while (toRemove) {
                    const upcoming = toRemove.nextSibling;
                    toRemove.parentNode?.removeChild(toRemove);
                    toRemove = upcoming;
                }
            }
            return;
        }

        // 3. Single &nbsp; directly between a tile and following text -> regular space so wrapped text aligns flush left
        if (/^\u00A0(?=\S)/.test(text)) {
            next.nodeValue = text.replace(/^\u00A0/, ' ');
        }
    });
}

export function dehydrateEmbeddedTilesInNode(rootNode)
{
    if (!rootNode || typeof rootNode.querySelectorAll !== 'function') {
        return;
    }
    const ownerDoc = rootNode.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!ownerDoc) return;

    const tileNodes = [];
    if (typeof rootNode.matches === 'function' && rootNode.matches('.embedded-work-tile[data-post-id]')) {
        tileNodes.push(rootNode);
    }
    tileNodes.push(...Array.from(rootNode.querySelectorAll('.embedded-work-tile[data-post-id]')));

    tileNodes.forEach((node) => dehydrateTileElement(node, ownerDoc));
    normalizeTileAdjacentWhitespace(rootNode);
}

export function dehydrateEmbeddedTilesHtml(html)
{
    if (!html || typeof html !== 'string' || !html.includes('embedded-work-tile')) {
        return html;
    }
    if (typeof document === 'undefined') {
        return stripPortaledTileMarkup(html);
    }

    const container = document.createElement('div');
    container.innerHTML = stripPortaledTileMarkup(html);

    if (container.querySelectorAll('.embedded-work-tile[data-post-id]').length === 0) {
        return html;
    }

    dehydrateEmbeddedTilesInNode(container);
    return container.innerHTML;
}
