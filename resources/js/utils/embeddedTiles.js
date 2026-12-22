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
        `<div class="${classes.join(' ')}" data-post-id="${escapeHtml(post.id)}" ` +
        `data-tile-href="${href}" data-tile-title="${title}" contenteditable="false">&nbsp;</div>`
    );
}

export function dehydrateEmbeddedTilesHtml(html)
{
    if (!html || typeof html !== 'string' || !html.includes('embedded-work-tile')) {
        return html;
    }
    if (typeof document === 'undefined') {
        return html;
    }

    const container = document.createElement('div');
    container.innerHTML = html;

    const tileNodes = container.querySelectorAll('.embedded-work-tile[data-post-id]');
    if (tileNodes.length === 0) {
        return html;
    }

    tileNodes.forEach((node) => {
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
        const existingLink = node.querySelector('a:not(.tile-image-link)');
        const href = cachedPost
            ? getPostUrl(cachedPost, false)
            : (node.getAttribute('data-tile-href') || existingLink?.getAttribute('href') || '');
        const title = cachedPost
            ? (cachedPost.title || '')
            : (node.getAttribute('data-tile-title') || existingLink?.textContent || '');

        const cleanDiv = document.createElement('div');
        cleanDiv.className = classes.join(' ');
        cleanDiv.setAttribute('data-post-id', postId);

        if (href && title) {
            const link = document.createElement('a');
            link.setAttribute('href', href);
            link.textContent = title;
            cleanDiv.appendChild(link);
        } else {
            cleanDiv.innerHTML = '&nbsp;';
        }

        node.parentNode?.replaceChild(cleanDiv, node);
    });

    return container.innerHTML;
}
