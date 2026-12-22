import { Editor } from '@tinymce/tinymce-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './RichTextEditor.css';
import tileCss from './Tile.css?inline';
import userLinkCss from './UserLink.css?inline';
import { getVideoEmbedUrl } from '../../utils/helpers';
import Tile from './Tile';
import WorkTilePicker from './WorkTilePicker';
import {
    buildEditorTileHtml,
    dehydrateEmbeddedTilesHtml,
    dehydrateEmbeddedTilesInNode,
    fetchEmbeddedPostsByIds,
    getCachedEmbeddedPost,
    stripPortaledTileMarkup,
} from '../../utils/embeddedTiles';

function isFontAwesomeHeadNode(node)
{
    if (!node || node.nodeType !== 1) return false;
    if (node.tagName === 'LINK') {
        const href = node.getAttribute('href') || '';
        return /fontawesome/i.test(href);
    }
    if (node.tagName === 'STYLE') {
        const id = node.getAttribute('id') || '';
        if (/^fa-/i.test(id) || node.hasAttribute('data-fa')) return true;
        return /Font Awesome/i.test(node.textContent || '');
    }
    return false;
}

function RichTextEditor({ onChange, value, quotedMessage, onQuoteApplied, placeholder=" ", autoFocus = false, disabled=false }) 
{
    const editorRef = useRef(null);
    const bookmarkRef = useRef(null);
    const [isTilePickerOpen, setIsTilePickerOpen] = useState(false);
    const [editorTileMounts, setEditorTileMounts] = useState([]);
    const adoptedTileElsRef = useRef(new WeakSet());
    const elPortalKeyMapRef = useRef(new WeakMap());
    const portalKeyCounterRef = useRef(0);

    const localCssPath = '/tinymce/my-tinymce-styles.css';
    const localScriptSrc = '/tinymce/tinymce.min.js';

    const syncEditorTilePortals = useCallback((editor) => {
        const doc = editor?.getDoc?.();
        if (!doc || editor.destroyed) {
            setEditorTileMounts((prev) => (prev.length === 0 ? prev : []));
            return;
        }

        const tileEls = Array.from(doc.querySelectorAll('.embedded-work-tile[data-post-id]'));
        const idsToFetch = [];
        const nextMounts = [];

        tileEls.forEach((el) => {
            el.setAttribute('contenteditable', 'false');
            const postId = el.getAttribute('data-post-id');
            if (!postId || !/^\d+$/.test(postId)) return;

            if (!adoptedTileElsRef.current.has(el)) {
                el.innerHTML = '';
                adoptedTileElsRef.current.add(el);
            }

            let portalKey = elPortalKeyMapRef.current.get(el);
            if (!portalKey) {
                portalKey = `rte-tile-${++portalKeyCounterRef.current}`;
                elPortalKeyMapRef.current.set(el, portalKey);
            }

            const cached = getCachedEmbeddedPost(postId);
            if (cached === undefined) {
                idsToFetch.push(postId);
            }

            nextMounts.push({
                el,
                postId,
                post: cached,
                fallbackTitle: el.getAttribute('data-tile-title') || '',
                key: portalKey,
            });
        });

        setEditorTileMounts((prev) => {
            if (
                prev.length === nextMounts.length &&
                prev.every((m, i) =>
                    m.el === nextMounts[i].el &&
                    m.postId === nextMounts[i].postId &&
                    m.post === nextMounts[i].post
                )
            ) {
                return prev;
            }
            return nextMounts;
        });

        if (idsToFetch.length > 0) {
            fetchEmbeddedPostsByIds(idsToFetch).then(() => {
                if (editorRef.current === editor && !editor.destroyed) {
                    syncEditorTilePortals(editor);
                }
            });
        }
    }, []);

    useEffect(() => {
        if (disabled) {
            setIsTilePickerOpen(false);
        }
    }, [disabled]);

    const handleCloseTilePicker = useCallback(() => {
        setIsTilePickerOpen(false);
        editorRef.current?.focus();
    }, []);

    const handleSelectWorkTile = useCallback((post) => {
        setIsTilePickerOpen(false);
        const editor = editorRef.current;
        if (!editor || !post) return;

        editor.focus();
        if (bookmarkRef.current) {
            try {
                editor.selection.moveToBookmark(bookmarkRef.current);
            } catch {
                // Bookmark target no longer exists; insert at current caret
            }
            bookmarkRef.current = null;
        }

        const tileHtml = buildEditorTileHtml(post);
        editor.insertContent(tileHtml);
        syncEditorTilePortals(editor);
    }, [syncEditorTilePortals]);

    // Add useEffect to watch for quotedMessage changes
    useEffect(() => 
    {

      if (quotedMessage && editorRef.current) 
      {
          const editor = editorRef.current;

          const safeContent = quotedMessage.content || "";
          const username = quotedMessage.sender?.username || null;
          
          let quoteHtml = username ? `<sub><em>${quotedMessage.sender.username} wrote:</em></sub>` : "";
          quoteHtml += `
              <blockquote >
                  ${safeContent}
              </blockquote>
              <p>&nbsp;</p>
          `;


          // Focus the editor so we can interact with its selection
          editor.focus();
          
          // Move cursor to the very beginning of the editor
          editor.selection.select(editor.getBody(), true);
          editor.selection.collapse(true);
          
          // Insert the quote, which naturally leaves the caret at the end of the inserted HTML
          editor.execCommand('mceInsertContent', false, quoteHtml);
          
          onQuoteApplied();
      }
    }, [quotedMessage, onQuoteApplied]);

  return (
    <div className="rte-editor-shell">
      {isTilePickerOpen && !disabled && (
        <WorkTilePicker
          onSelect={handleSelectWorkTile}
          onClose={handleCloseTilePicker}
        />
      )}
    <Editor
     // 1. Point to the local file in your public folder
      tinymceScriptSrc={localScriptSrc}
      onEditorChange={onChange}
      disabled={disabled}
      // 2. Tell it you're using the open-source license
      licenseKey='gpl' 
      value={typeof value === 'string' ? value : ""}
      editorRef={editorRef}
      onInit={(evt, editor) => {
        editorRef.current = editor;
        if (autoFocus) {
          editor.focus();
        }
      }}
      init={{
        height: 500,
        min_height: 300,
        forced_root_block: 'p',
        newline_behavior: 'default',
        convert_urls: false,
        menubar: false,
        contextmenu: false,
        link_assume_external_targets: 'http',
        link_default_protocol: 'http',
        target_list: [
          { title: 'Current window', value: '' },
          { title: 'New window', value: '_blank' }
        ],
        default_link_target: '_blank',
        plugins: 'lists image link media',
        toolbar: disabled ? false : 
            ['styles fontsize | bold italic underline strikethrough | forecolor backcolor | alignleft aligncenter alignright alignjustify | bullist numlist blockquote | image media workTile link']
        ,
        font_size_formats: '8pt 10pt 12pt 14pt 16pt 18pt 24pt 36pt 48pt',
        extended_valid_elements: 'blockquote[class|data-instgrm-permalink|data-instgrm-version|data-instgrm-captioned|data-instgrm-payload-id|data-video-id|cite|data-theme|data-dnt|data-media-max-width],iframe[src|title|width|height|frameborder|allowfullscreen|scrolling|allow|style],span[class|style|data-post-id|data-tile-href|data-tile-title|contenteditable],div[class|style|data-post-id|data-tile-href|data-tile-title|contenteditable]',
        toolbar_mode: 'wrap',
        mobile: {
            toolbar_mode: 'wrap'
        },
        placeholder: placeholder,       
        // image_title: true,
        // automatic_uploads: true,
        sandbox_iframes: false,
        file_picker_types: 'image',
        setup: (editor) => {
          // Ensure TinyMCE platform detection accurately matches actual browser OS across SPA transitions and SSR hydration
          if (typeof window !== 'undefined' && window.tinymce?.Env?.os) {
              const isMac = /Macintosh|Mac OS X|iPod|iPhone|iPad/i.test(navigator.userAgent || '');
              if (!isMac) {
                  window.tinymce.Env.os.isMacOS = () => false;
                  window.tinymce.Env.os.isiOS = () => false;
                  window.tinymce.Env.os.isWindows = () => true;
                  if ('mac' in window.tinymce.Env) {
                      window.tinymce.Env.mac = false;
                  }
              }
          }

          editor.ui.registry.addIcon(
            'work-tile',
            '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" clip-rule="evenodd" d="M3 5C3 4.44772 3.44772 4 4 4H20C20.5523 4 21 4.44772 21 5V19C21 19.5523 20.5523 20 20 20H4C3.44772 20 3 19.5523 3 19V5ZM5 6V14H19V6H5ZM5 16V18H14V16H5Z"/></svg>'
          );

          editor.ui.registry.addButton('workTile', {
            icon: 'work-tile',
            tooltip: 'Insert work tile',
            onAction: () => {
              bookmarkRef.current = editor.selection.getBookmark(2, true);
              setIsTilePickerOpen((prev) => !prev);
            },
          });

          editor.on('mousedown', () => {
            setIsTilePickerOpen(false);
          });

          // Dehydrate tiles on the cloned DOM BEFORE TinyMCE's HTML5 serializer runs
          // (otherwise HTML5 parsing would eject block <article>/<div> children out of inline <span> tiles)
          editor.on('PreProcess', (e) => {
            if (e.node) {
              dehydrateEmbeddedTilesInNode(e.node);
            }
          });

          // Strip portaled <article class="work-tile"> markup from UndoManager snapshots & pasted HTML too
          editor.on('BeforeAddUndo', (e) => {
            if (!e.level) return;
            if (typeof e.level.content === 'string' && e.level.content.includes('embedded-work-tile')) {
              e.level.content = stripPortaledTileMarkup(e.level.content);
            }
            if (Array.isArray(e.level.fragments)) {
              e.level.fragments = e.level.fragments.map((frag) =>
                typeof frag === 'string' && frag.includes('embedded-work-tile')
                  ? stripPortaledTileMarkup(frag)
                  : frag
              );
            }
          });

          editor.on('PastePreProcess', (e) => {
            if (typeof e.content === 'string' && e.content.includes('embedded-work-tile')) {
              e.content = stripPortaledTileMarkup(e.content);
            }
          });

          editor.on('GetContent', (e) => {
            if (e.format === 'html' && e.content && e.content.includes('embedded-work-tile')) {
              e.content = dehydrateEmbeddedTilesHtml(e.content);
            }
          });

          const triggerPortalSync = () => syncEditorTilePortals(editor);
          editor.on('SetContent', triggerPortalSync);
          editor.on('Undo', triggerPortalSync);
          editor.on('Redo', triggerPortalSync);
          editor.on('NodeChange', triggerPortalSync);

          editor.on('BeforeSetContent', (e) => {
            if (!e.content) return;

            // Convert raw pasted Twitter/X embed blockquotes into static iframes instantly
            if (e.content.includes('twitter-tweet')) {
              e.content = e.content.replace(/<blockquote class="[^"]*twitter-tweet[^"]*"[^>]*>[\s\S]*?href="https:\/\/(?:twitter|x)\.com\/[^\/]+\/status\/(\d+)[^"]*"[\s\S]*?<\/blockquote>(?:\s*<script[^>]*>[\s\S]*?<\/script>)?/ig, (match, tweetId) => {
                  return `<iframe src="https://platform.twitter.com/embed/Tweet.html?id=${tweetId}" width="550" height="600" frameborder="0" scrolling="no" style="max-width: 100%; overflow: hidden;"></iframe>`;
              });
            }

            // Convert raw pasted Instagram embed blockquotes into static iframes instantly
            if (e.content.includes('instagram-media')) {
              e.content = e.content.replace(/<blockquote class="[^"]*instagram-media[^"]*"[^>]*data-instgrm-permalink="https:\/\/(?:www\.)?instagram\.com\/(?:[^\/]+\/)?(?:p|reel|tv)\/([a-zA-Z0-9_-]+)[^"]*"[\s\S]*?<\/blockquote>(?:\s*<script[^>]*>[\s\S]*?<\/script>)?/ig, (match, igId) => {
                  return `<iframe src="https://www.instagram.com/p/${igId}/embed/captioned" width="540" height="700" frameborder="0" scrolling="no" style="max-width: 100%; overflow: hidden;"></iframe>`;
              });
            }

            // Convert raw pasted TikTok embed blockquotes into static iframes instantly
            if (e.content.includes('tiktok-embed')) {
              e.content = e.content.replace(/<blockquote class="[^"]*tiktok-embed[^"]*"[^>]*cite="https:\/\/(?:www\.)?tiktok\.com\/[^\/]+\/video\/(\d+)[^"]*"[\s\S]*?<\/blockquote>(?:\s*<script[^>]*>[\s\S]*?<\/script>)?/ig, (match, videoId) => {
                  return `<iframe src="https://www.tiktok.com/embed/v2/${videoId}" width="325" height="740" frameborder="0" scrolling="no" allow="fullscreen" style="max-width: 100%; overflow: hidden;"></iframe>`;
              });
            }

            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = stripPortaledTileMarkup(e.content);

            // Prepare embedded work tile blocks as inline non-editable portal hosts
            tempDiv.querySelectorAll('.embedded-work-tile[data-post-id]').forEach((tileEl) => {
                const postId = tileEl.getAttribute('data-post-id');
                const fallbackLink = tileEl.querySelector('a:not(.tile-image-link)');
                const fallbackHref = tileEl.getAttribute('data-tile-href') || fallbackLink?.getAttribute('href') || '';
                const fallbackTitle = tileEl.getAttribute('data-tile-title') || fallbackLink?.textContent || '';

                // Upgrade legacy <div class="embedded-work-tile"> to <span> so tiles can sit inline with text & lists
                let targetEl = tileEl;
                if (tileEl.tagName !== 'SPAN') {
                    const span = document.createElement('span');
                    span.className = tileEl.className;
                    span.setAttribute('data-post-id', postId);
                    tileEl.parentNode?.replaceChild(span, tileEl);
                    targetEl = span;
                }

                targetEl.setAttribute('contenteditable', 'false');
                if (fallbackHref) targetEl.setAttribute('data-tile-href', fallbackHref);
                if (fallbackTitle) targetEl.setAttribute('data-tile-title', fallbackTitle);
                targetEl.innerHTML = '&nbsp;';
            });

            // Normalize any pasted or loaded <div> blocks into standard <p> paragraphs
            const isEmbedOrSpecial = (el) => {
                if (!el || el.nodeType !== 1) return false;
                if (el.classList.contains('iframe-container') || 
                    el.classList.contains('iframe-container-container') || 
                    el.classList.contains('mce-preview-object') ||
                    el.classList.contains('mce-object') ||
                    el.classList.contains('embedded-work-tile') ||
                    el.closest('.embedded-work-tile')) {
                    return true;
                }
                if (el.querySelector('iframe, video, table, .embedded-work-tile')) {
                    return true;
                }
                return false;
            };

            const divs = Array.from(tempDiv.querySelectorAll('div')).reverse();
            divs.forEach(div => {
                if (isEmbedOrSpecial(div)) return;

                const hasBlockChildren = Array.from(div.children).some(child => 
                    /^(DIV|P|BLOCKQUOTE|UL|OL|H[1-6]|TABLE|PRE|FIGURE)$/i.test(child.tagName)
                );

                if (hasBlockChildren) {
                    while (div.firstChild) {
                        div.parentNode.insertBefore(div.firstChild, div);
                    }
                    div.parentNode.removeChild(div);
                } else {
                    const p = document.createElement('p');
                    // Preserve inline styling (e.g. text-align, color), but NEVER copy container classes
                    if (div.getAttribute('style')) {
                        p.setAttribute('style', div.getAttribute('style'));
                    }
                    while (div.firstChild) {
                        p.appendChild(div.firstChild);
                    }
                    div.parentNode.replaceChild(p, div);
                }
            });

            // Strip classes from all paragraphs to prevent class pollution and Enter-key replication
            tempDiv.querySelectorAll('p[class]').forEach(p => {
                p.removeAttribute('class');
            });

            e.content = tempDiv.innerHTML;
          });

          // Prevent TinyMCE from replicating any block classes when pressing Enter
          const cleanNewBlockClass = (e) => {
              if (e.key === 'Enter' || (e.type === 'input' && e.inputType === 'insertParagraph')) {
                  const block = editor.dom.getParent(editor.selection.getStart(), editor.dom.isBlock);
                  if (block && block.nodeName === 'P' && block.hasAttribute('class')) {
                      block.removeAttribute('class');
                  }
              }
          };
          editor.on('keyup', cleanNewBlockClass);
          editor.on('input', cleanNewBlockClass);

          editor.on('init', () => {
            const editorWin = editor.getWin();
            const editorDoc = editor.getDoc();
            if (!editorWin || !editorDoc) return;
            
            editorWin.addEventListener('message', (event) => {
                let data;
                try {
                    data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
                } catch (e) {
                    return;
                }

                if (data && data['twttr.embed'] && data['twttr.embed'].method === 'twttr.private.resize') {
                    const height = data['twttr.embed'].params[0].height;
                    const iframes = editorDoc.querySelectorAll('iframe[src*="platform.twitter.com/embed/Tweet.html"]');
                    for (let i = 0; i < iframes.length; i++) {
                        if (iframes[i].contentWindow === event.source) {
                            iframes[i].style.height = `${height + 4}px`;
                            break;
                        }
                    }
                }

                if (data && data.type === 'MEASURE' && data.details && data.details.height) {
                    const height = data.details.height;
                    const iframes = editorDoc.querySelectorAll('iframe[src*="instagram.com"]');
                    for (let i = 0; i < iframes.length; i++) {
                        if (iframes[i].contentWindow === event.source) {
                            iframes[i].style.height = `${height + 4}px`;
                            break;
                        }
                    }
                }
            });
          });
          // Smart bottom-tap focus handler for desktop and mobile devices
          const handleBottomTap = (e) => {
              if (e.target.nodeName === 'BODY' || e.target.nodeName === 'HTML') {
                  const body = editor.getBody();
                  if (!body || !body.lastElementChild) return;
                  
                  const rect = body.lastElementChild.getBoundingClientRect();
                  const clientY = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientY : e.clientY;

                  // Check if click/tap was visually below the last content block
                  if (clientY > rect.bottom - 10) {
                      let lastEl = body.lastElementChild;
                      
                      // If the last element is an iframe/image/tile wrapper, append a safe new line
                      if (lastEl.querySelector('.mce-preview-object, .embedded-work-tile, iframe, img') || lastEl.classList?.contains('embedded-work-tile') || ['IFRAME', 'IMG', 'VIDEO'].includes(lastEl.nodeName)) {
                          const newP = editor.getDoc().createElement('p');
                          newP.innerHTML = '<br data-mce-bogus="1">';
                          body.appendChild(newP);
                          lastEl = newP;
                      }
                      
                      // Explicitly place the caret inside the final element
                      editor.selection.setCursorLocation(lastEl, 0);
                      editor.focus();
                  }
              }
          };

          editor.on('click', handleBottomTap);
          editor.on('touchend', handleBottomTap);

          // Mobile Backspace Fix: Delete embeds natively instead of selecting them (which closes virtual keyboards)
          const handleBackspace = (e) => {
              const isBackspace = e.type === 'keydown' && (e.key === 'Backspace' || e.keyCode === 8);
              const isDeleteBackward = e.type === 'beforeinput' && e.inputType === 'deleteContentBackward';
              
              if (isBackspace || isDeleteBackward) {


                  
                  const sel = editor.selection;
                  const rng = sel.getRng();
                  let currentNode = rng.startContainer;
                  let offset = rng.startOffset;

                  const isEmbedNode = (node) => node && (['IFRAME', 'IMG', 'VIDEO', 'FIGURE'].includes(node.nodeName) || (node.classList && (node.classList.contains('mce-preview-object') || node.classList.contains('embedded-work-tile'))));

                  let embedToDelete = null;
                  let wrapperToClean = null;

                  if (!sel.isCollapsed()) {
                      const selectedNode = sel.getNode();

                      if (isEmbedNode(selectedNode)) {
                          embedToDelete = selectedNode;
                      }
                  }

                  // Evaluate previous sibling if in a block node
                  if (!embedToDelete && currentNode.nodeType === 1 && offset > 0) {
                      const prevNode = currentNode.childNodes[offset - 1];

                      if (isEmbedNode(prevNode)) {
                          embedToDelete = prevNode;
                      } else if (prevNode && prevNode.nodeType === 1 && isEmbedNode(prevNode.lastChild)) {
                          embedToDelete = prevNode.lastChild;
                          wrapperToClean = prevNode;
                      }
                  }

                  // Evaluate previous sibling if in a text node
                  if (!embedToDelete && currentNode.nodeType === 3 && offset === 0) {

                      if (currentNode.previousSibling && isEmbedNode(currentNode.previousSibling)) {
                          embedToDelete = currentNode.previousSibling;
                      } else if (currentNode.previousSibling && currentNode.previousSibling.nodeType === 1 && isEmbedNode(currentNode.previousSibling.lastChild)) {
                          embedToDelete = currentNode.previousSibling.lastChild;
                          wrapperToClean = currentNode.previousSibling;
                      }
                  }

                  // Case 2: Caret is at the absolute beginning of a text node or block, look at the preceding block
                  if (!embedToDelete && offset === 0) {
                      let currentBlock = currentNode.nodeType === 3 ? currentNode.parentNode : currentNode;

                      
                      while (currentBlock && !editor.dom.isBlock(currentBlock) && currentBlock.nodeName !== 'BODY') {
                          currentBlock = currentBlock.parentNode;
                      }

                      if (currentBlock && currentBlock.previousSibling) {
                          const prevBlock = currentBlock.previousSibling;

                          
                          if (isEmbedNode(prevBlock)) {
                              embedToDelete = prevBlock;
                          } else if (prevBlock.lastChild && isEmbedNode(prevBlock.lastChild)) {
                              embedToDelete = prevBlock.lastChild;
                              wrapperToClean = prevBlock;
                          } else if (prevBlock.querySelector) {
                              const embeds = prevBlock.querySelectorAll('iframe, img, video, figure, .mce-preview-object, .embedded-work-tile');
                              if (embeds.length > 0) {
                                  embedToDelete = embeds[embeds.length - 1];
                                  wrapperToClean = prevBlock;
                              }
                          }
                      }
                  }



                  if (embedToDelete) {

                      e.preventDefault();
                      e.stopPropagation(); // Stop TinyMCE from ever seeing this event!
                      
                      // Try to keep the keyboard open by moving caret to the end of the previous block BEFORE deletion
                      let targetBlock = wrapperToClean ? wrapperToClean.previousSibling : embedToDelete.previousSibling;
                      if (targetBlock) {
                          editor.selection.select(targetBlock, true);
                          editor.selection.collapse(false);
                      }

                      editor.dom.remove(embedToDelete);
                      
                      if (wrapperToClean && wrapperToClean !== embedToDelete && !wrapperToClean.textContent.trim() && !wrapperToClean.querySelector('img, iframe, video, .embedded-work-tile')) {

                          editor.dom.remove(wrapperToClean);
                      }
                      editor.undoManager.add();
                      editor.nodeChanged();
                      syncEditorTilePortals(editor);
                  }
              }
          };

          // Bind to the capture phase of the document so we execute BEFORE TinyMCE's internal handlers!
          editor.on('init', () => {
              const doc = editor.getDoc();
              doc.addEventListener('keydown', handleBackspace, true);
              doc.addEventListener('beforeinput', handleBackspace, true);

              // Inject Tile + UserLink styles and FontAwesome stylesheets into the TinyMCE iframe so real Tile.jsx renders natively
              if (doc.head && !doc.head.querySelector('style[data-rte-tile-styles]')) {
                  const styleEl = doc.createElement('style');
                  styleEl.setAttribute('data-rte-tile-styles', 'true');
                  styleEl.textContent = `${tileCss}\n${userLinkCss}`;
                  doc.head.appendChild(styleEl);
              }

              const syncedFaNodes = new WeakSet();
              const syncFontAwesomeIntoIframe = () => {
                  const currentDoc = editor.getDoc();
                  if (!currentDoc?.head || typeof document === 'undefined') return;
                  Array.from(document.head.children).forEach((node) => {
                      if (syncedFaNodes.has(node) || !isFontAwesomeHeadNode(node)) return;
                      syncedFaNodes.add(node);
                      currentDoc.head.appendChild(node.cloneNode(true));
                  });
              };
              syncFontAwesomeIntoIframe();

              let headObserver = null;
              if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.head) {
                  headObserver = new MutationObserver(syncFontAwesomeIntoIframe);
                  headObserver.observe(document.head, { childList: true });
              }

              editor.on('remove', () => {
                  if (headObserver) {
                      headObserver.disconnect();
                      headObserver = null;
                  }
                  setEditorTileMounts([]);
              });

              // Extend TinyMCE's built-in alignment formats so left/center/right work on embedded work tiles
              const alignMap = {
                  alignleft: 'align-left',
                  aligncenter: 'align-center',
                  alignright: 'align-right',
              };
              Object.entries(alignMap).forEach(([formatName, className]) => {
                  const existing = editor.formatter.get(formatName) || [];
                  editor.formatter.register(formatName, [
                      {
                          selector: '.embedded-work-tile',
                          classes: className,
                          ceFalseOverride: true,
                      },
                      ...existing,
                  ]);
              });

              syncEditorTilePortals(editor);
          });
        },
        
        media_url_resolver: (data) => {
          return new Promise((resolve) => {
            // 1. YouTube (including Shorts/Live), Vimeo, and Dailymotion Converter
            const videoEmbedUrl = getVideoEmbedUrl(data.url);
            if (videoEmbedUrl) {
              const safeSrc = videoEmbedUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
              const title = videoEmbedUrl.includes('youtube.com')
                ? 'YouTube video player'
                : videoEmbedUrl.includes('vimeo.com')
                  ? 'Vimeo video player'
                  : 'Dailymotion video player';
              const embedHtml = `<iframe width="560" height="315" src="${safeSrc}" title="${title}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowfullscreen></iframe>`;
              resolve({ html: embedHtml });
              return;
            }
            
            // 2. Instagram Post/Reel Converter
            if (data.url && (data.url.includes('instagram.com/') && (data.url.includes('/p/') || data.url.includes('/reel/')))) {
              const match = data.url.match(/instagram\.com\/(?:[^\/]+\/)?(p|reel)\/([a-zA-Z0-9_-]+)/);
              if (match && match[2]) {
                const embedHtml = `<iframe src="https://www.instagram.com/p/${match[2]}/embed/captioned" width="540" height="700" frameborder="0" scrolling="no" style="max-width: 100%; overflow: hidden;"></iframe>`;
                resolve({ html: embedHtml });
                return;
              }
            }

            // 3. TikTok Video Converter (Safe static iframe)
            if (data.url && data.url.includes('tiktok.com/')) {
              const match = data.url.match(/tiktok\.com\/.*\/video\/(\d+)/);
              if (match && match[1]) {
                const embedHtml = `<iframe src="https://www.tiktok.com/embed/v2/${match[1]}" width="325" height="740" frameborder="0" scrolling="no" allow="fullscreen" style="max-width: 100%; overflow: hidden;"></iframe>`;
                resolve({ html: embedHtml });
                return;
              }
            }

            // 4. Twitter / X Converter
            if (data.url && (data.url.includes('twitter.com/') || data.url.includes('x.com/'))) {
              const match = data.url.match(/(twitter\.com|x\.com)\/([^/]+)\/status\/(\d+)/);
              if (match && match[3]) {
                const embedHtml = `<iframe src="https://platform.twitter.com/embed/Tweet.html?id=${match[3]}" width="550" height="600" frameborder="0" scrolling="no" style="max-width: 100%; overflow: hidden;"></iframe>`;
                resolve({ html: embedHtml });
                return;
              }
            }
            
            // 5. If none match, return empty so TinyMCE uses default fallback
            resolve({ html: '' });
          });
        },

        file_picker_callback: (cb, value, meta) => 
        {
            // Use the editor instance provided by the callback context
            // or use the global window.tinymce
            const editor = window.tinymce.activeEditor; 
            
            const input = document.createElement('input');
            input.setAttribute('type', 'file');
            input.setAttribute('accept', 'image/*');

            input.addEventListener('change', (e) => 
            {
                const file = e.target.files[0];
                const reader = new FileReader();
                reader.onload = () => {
                const id = 'blobid' + (new Date()).getTime();
                
                // Use the 'editor' instance to get the blobCache
                const blobCache = editor.editorUpload.blobCache;
                
                const base64 = reader.result.split(',')[1];
                const blobInfo = blobCache.create(id, file, base64);
                blobCache.add(blobInfo);

                cb(blobInfo.blobUri(), { title: file.name });
                };
                reader.readAsDataURL(file);
            });

            input.click();
        },

        object_resizing: 'img,iframe,video,figure',
        content_css: localCssPath + '?v=' + new Date().getTime(),

      }}
    />
      {editorTileMounts.map((mount) =>
        createPortal(
          mount.post ? (
            <Tile post={mount.post} size="small" />
          ) : mount.post === null ? (
            <div className="embedded-tile-status unavailable">post unavailable</div>
          ) : (
            <div className="embedded-tile-status loading">{mount.fallbackTitle || 'loading work tile...'}</div>
          ),
          mount.el,
          mount.key
        )
      )}
    </div>
  );
}

export default RichTextEditor;
