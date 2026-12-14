import { useCallback, useEffect, useRef, useState } from "react";
import { Link, router, usePage, useForm } from '@inertiajs/react';
import FormField from '../../Components/common/FormField';
import CheckboxField from '../../Components/common/CheckboxField';
import RichTextEditor from '../../Components/common/RichTextEditor';
import VideoIframe from '../../Components/common/VideoIframe';
import ImageField from "./ImageField";
import { addImageDragListeners, Category, dehydrateEditorImagePaths, formatSlug, getErrorMessage, getImageFilesFromInput, 
    getImageUrlFromFile, getVideoEmbedUrl, hydrateEditorImagePaths, isAlphaDash, isUrl, 
    MemberType, PageTheme, processEditorImages, resizeImage, setIsReorderingFields } from '../../utils/helpers';

const DEFAULT_GALLERY_IMAGE_LIMIT = 6;
const PRIVILEGED_GALLERY_IMAGE_LIMIT = 15;

const createInitialImageFields = (post=null, user, postUrl, appUrl) => 
{
    if(post) 
    {
        const images = post.gallery_image_urls;
        if(!images)
        {
            return null;
        }
        const alts = post.gallery_alts;
        return images.map((image, i) => ({
            index: i,
            image: `${appUrl}/storage/images/uploaded/users/${post?.user?.username || user.username}/posts/${postUrl}/gallery/thumb/${image}`,
            alt: (!alts || alts[i] == "null") ? "" : alts[i],
            value: image,
            type: 'old'
        }));
    } 
    else 
    {
        return [];
    }
};

function hasImages(fields)
{
    let hasImg = false;
    for(let i = 0; i < fields.length; ++i)
    {
        if(fields[i].image) 
        {
            hasImg = true;
            break;
        }
    }
    return hasImg;
}

function PostForm({isCreateForm=true, post=null, user, category=Category.Archive})
{
    const { props } = usePage();
    const appUrl = props.app_url;
    const activeUser = user ?? props?.auth?.user;
    const galleryImageLimit =
        activeUser?.member_type === MemberType.Webmaster || activeUser?.member_type === MemberType.Admin
            ? PRIVILEGED_GALLERY_IMAGE_LIMIT
            : DEFAULT_GALLERY_IMAGE_LIMIT;
    const hydratedStatement = post?.statement ? hydrateEditorImagePaths(post.statement, appUrl) : null;
    
    const { data, setData, errors, setError, clearErrors } = useForm({
        slug: post?.slug || "",
        title: post?.title || "",
        subtitle: post?.subtitle || "",
        website: post?.website || "",
        source_code: post?.source_code || "",
        main_video: post?.main_video || "",
        main_video_raw: post?.main_video || "",
        premiere_date: post?.premiere_date || "",
        is_private: post ? !!post.is_private : false,
        is_draft: post ? !!post.is_draft : true,
        is_news: post ? !!post.is_news : (category == Category.News),
        post_iframe_enabled: post ? Boolean(post.post_iframe_enabled ?? true) : true,
        popout_iframe_enabled: post ? Boolean(post.popout_iframe_enabled ?? false) : false,
        theme: post?.theme || PageTheme.Default,
        statement: hydratedStatement
    });

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [success, setSuccess] = useState("");
    const [hasChanged, setHasChanged] = useState(false);
    const [initialStatement, setInitialStatement] = useState(hydratedStatement);    

    const [isTitleValid, setIsTitleValid] = useState(!!post);
    const [isSlugValid, setIsSlugValid] = useState(!!post);
    const [isSubtitleValid, setIsSubtitleValid] = useState(!!post);
    const [isWebsiteValid, setIsWebsiteValid] = useState(true);
    const [isSourceCodeValid, setIsSourceCodeValid] = useState(true);
    const [isMainVideoValid, setIsMainVideoValid] = useState(!!post?.main_video);

    const galleryContainerRef = useRef(null);    
    const [imageFields, setImageFields] = useState(createInitialImageFields(post, user, post?.slug || "", appUrl));
    const dragCounterRef = useRef(0);
    const [draggedIndex, setDraggedIndex] = useState(null);
    const [dragOverIndex, setDragOverIndex] = useState(null);
    const isDraggingRef = useRef(false);
    const draggedIndexRef = useRef(null);
    const autoScrollFrameRef = useRef(null);
    const mouseYRef = useRef(null);

    useEffect(() => {
        if (draggedIndex === null) {
            if (autoScrollFrameRef.current) {
                cancelAnimationFrame(autoScrollFrameRef.current);
                autoScrollFrameRef.current = null;
            }
            mouseYRef.current = null;
            return;
        }

        const threshold = 120;
        const maxSpeed = 20;

        const updateScroll = () => {
            if (mouseYRef.current !== null) {
                const y = mouseYRef.current;
                const viewHeight = window.innerHeight;

                if (y < threshold) {
                    const ratio = Math.min(1, (threshold - y) / threshold);
                    const speed = -Math.max(4, ratio * maxSpeed);
                    window.scrollBy(0, speed);
                } else if (y > viewHeight - threshold) {
                    const ratio = Math.min(1, (y - (viewHeight - threshold)) / threshold);
                    const speed = Math.max(4, ratio * maxSpeed);
                    window.scrollBy(0, speed);
                }
            }
            autoScrollFrameRef.current = requestAnimationFrame(updateScroll);
        };

        const handleWindowDragOver = (e) => {
            mouseYRef.current = e.clientY;
        };

        window.addEventListener('dragover', handleWindowDragOver);
        autoScrollFrameRef.current = requestAnimationFrame(updateScroll);

        return () => {
            window.removeEventListener('dragover', handleWindowDragOver);
            if (autoScrollFrameRef.current) {
                cancelAnimationFrame(autoScrollFrameRef.current);
                autoScrollFrameRef.current = null;
            }
            mouseYRef.current = null;
        };
    }, [draggedIndex]);

    const clearDragState = useCallback(() => {
        isDraggingRef.current = false;
        draggedIndexRef.current = null;
        setIsReorderingFields(false);
        setDraggedIndex(null);
        setDragOverIndex(null);
    }, []);

    const handleFieldDragStart = useCallback((e, index) => {
        if (e.target && e.target.closest && e.target.closest('input, textarea, button, label')) {
            e.preventDefault();
            return;
        }
        isDraggingRef.current = true;
        draggedIndexRef.current = index;
        setIsReorderingFields(true);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", index.toString());
        
        // Defer setting drag indices so browser captures clean tile snapshot for drag ghost
        setTimeout(() => {
            setDraggedIndex(index);
            setDragOverIndex(index);
        }, 0);
    }, []);

    const handleFieldDragOver = useCallback((e, index) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (dragOverIndex !== index) {
            setDragOverIndex(index);
        }
    }, [dragOverIndex]);

    const handleFieldDragEnter = useCallback((e, index) => {
        e.preventDefault();
        if (dragOverIndex !== index) {
            setDragOverIndex(index);
        }
    }, [dragOverIndex]);

    const handleFieldDragLeave = useCallback((e) => {
        e.preventDefault();
    }, []);

    const handleFieldDragEnd = useCallback(() => {
        clearDragState();
    }, [clearDragState]);

    useEffect(() => {
        const handleWindowDragEnd = () => {
            clearDragState();
        };
        window.addEventListener('dragend', handleWindowDragEnd);
        return () => {
            window.removeEventListener('dragend', handleWindowDragEnd);
        };
    }, [clearDragState]);

    const handleFieldDrop = useCallback((e, dropIndex) => {
        e.preventDefault();
        e.stopPropagation();

        if (!isDraggingRef.current) {
            clearDragState();
            return;
        }

        const fromIndex = draggedIndexRef.current !== null 
            ? draggedIndexRef.current 
            : (draggedIndex !== null 
                ? draggedIndex 
                : parseInt(e.dataTransfer.getData("text/plain"), 10));

        // Immediately disarm dragging so no other drop or bubbling handler can trigger
        isDraggingRef.current = false;
        draggedIndexRef.current = null;

        if (isNaN(fromIndex) || fromIndex === null || fromIndex === dropIndex) {
            clearDragState();
            return;
        }

        setImageFields(prev => {
            const updated = [...prev];
            const [movedItem] = updated.splice(fromIndex, 1);
            updated.splice(dropIndex, 0, movedItem);
            return updated.map((field, idx) => ({ ...field, index: idx }));
        });
        setHasChanged(true);
        clearDragState();
    }, [draggedIndex, clearDragState]);

    const canSubmit = data.title && isTitleValid && data.slug && isSlugValid
        && data.subtitle && isSubtitleValid && ((data.website && isWebsiteValid) || !data.website)
        && ((data.source_code && isSourceCodeValid) || !data.source_code)
        && ((data.main_video_raw && isMainVideoValid) || !data.main_video_raw)
        && imageFields.length > 0 && hasImages(imageFields) && (hasChanged || post?.is_draft);    

    const buttonText = (!post || post.is_draft) ? "publish" : "update";
    const loadingText = "loading form...";
    const isFormReady = isCreateForm || post;

    useEffect(() =>
    {
        if(!post) return;
        const hydr = hydrateEditorImagePaths(post.statement, appUrl);
        setData({
            slug: post.slug || "",
            title: post.title || "",
            subtitle: post.subtitle || "",
            website: post.website || "",
            source_code: post.source_code || "",
            main_video: post.main_video || "",
            main_video_raw: post.main_video || "",
            premiere_date: post.premiere_date || "",
            is_private: !!post.is_private,
            is_draft: !!post.is_draft,
            is_news: !!post.is_news,
            post_iframe_enabled: Boolean(post.post_iframe_enabled ?? true),
            popout_iframe_enabled: Boolean(post.popout_iframe_enabled ?? false),
            theme: post.theme || PageTheme.Default,
            statement: hydr
        });
        setIsTitleValid(true);
        setIsSlugValid(true);
        setIsSubtitleValid(true);
        setIsWebsiteValid(true);
        setIsSourceCodeValid(true);
        setIsMainVideoValid(!!post.main_video);
        setInitialStatement(hydr);
        setImageFields(createInitialImageFields(post, user, post.slug, appUrl));
        setHasChanged(false);   
    },[post, user, setData]);

    const onSubmit = useCallback(async (e, asDraft = false) =>
    {
        e.preventDefault();
        setIsSubmitting(true);
        setSuccess('');
        clearErrors();

        const resizedGalleryImages = [];
        for(let i = 0; i < imageFields.length; ++i)
        {               
            const file = imageFields[i].value;
            if(!file || imageFields[i].type === 'old')
            {
                resizedGalleryImages.push(imageFields[i]);
                continue;
            }
            const resizedBlob = await resizeImage(file, true);
            let fileName = file.name;
            if (resizedBlob.type === 'image/jpeg' && !fileName.match(/\.jpe?g$/i)) {
                fileName = fileName.replace(/\.[^/.]+$/, "") + ".jpg";
            } else if (resizedBlob.type === 'image/webp' && !fileName.match(/\.webp$/i)) {
                fileName = fileName.replace(/\.[^/.]+$/, "") + ".webp";
            }
            const resizedImageFile = new File([resizedBlob], fileName, { type: resizedBlob.type });
            const newField = {...imageFields[i], value: resizedImageFile};
            resizedGalleryImages.push(newField);
        };
        
        const dehydratedStatement = dehydrateEditorImagePaths(data.statement, appUrl);
        const statementWithResizedImages = await processEditorImages(dehydratedStatement);

        try
        {
            const message = isCreateForm ? 'Post successfully created.' : 'Post successfully updated.';
            const formData = new FormData();
            formData.append('slug', data.slug);
            formData.append('title', data.title);
            formData.append('subtitle', data.subtitle);
            formData.append('website', data.website || '');
            formData.append('source_code', data.source_code || '');
            formData.append('main_video', data.main_video || '');
            formData.append('premiere_date', data.premiere_date || '');
            formData.append('is_private', data.is_private ? '1' : '0');
            formData.append('is_draft', asDraft ? '1' : '0');
            formData.append('is_news', data.is_news ? '1' : '0');
            formData.append('post_iframe_enabled', data.post_iframe_enabled ? '1' : '0');
            formData.append('popout_iframe_enabled', data.popout_iframe_enabled ? '1' : '0');
            formData.append('theme', data.theme || 'default');
            formData.append('statement', statementWithResizedImages || '');

            resizedGalleryImages.forEach((field, idx) =>
            {
                if(field.type === 'new' && field.value) {
                    formData.append(`gallery_images[${idx}][file]`, field.value);
                } else if(field.type === 'old') {
                    formData.append(`gallery_images[${idx}][url]`, field.value);
                }
                formData.append(`gallery_images[${idx}][alt]`, field.alt || '');
            });

            if(isCreateForm)
            {
                router.post('/posts', formData, {
                    preserveState: true,
                    preserveScroll: true,
                    onError: (errs) => {
                        for (const key in errs) {
                            setError(key, errs[key]);
                        }
                        setIsSubmitting(false);
                    }
                });
            }
            else
            {
                formData.append('_method', 'PUT');
                router.post(`/posts/${post.id}`, formData, {
                    preserveState: true,
                    preserveScroll: true,
                    onError: (errs) => {
                        for (const key in errs) {
                            setError(key, errs[key]);
                        }
                        setIsSubmitting(false);
                    }
                });
            }

        }
        catch(err)
        {
            if (err && typeof err === 'object' && !err.response && !err.message) {
                for (const key in err) {
                    setError(key, err[key]);
                }
            } else {
                const msg = getErrorMessage(err);
                setError('general', msg);
            }
            setIsSubmitting(false);
        }
    },[isCreateForm, post, data, imageFields, clearErrors, setError]);

    const handleDelete = useCallback(async () =>
    {
        clearErrors();
        setSuccess('');
        if(!window.confirm("Delete post?")) return;
        
        setIsSubmitting(true);
        try
        {
            await new Promise((resolve, reject) => {
                router.delete(`/posts/${post.id}`, {}, {
                    preserveState: false,
                    preserveScroll: true,
                    onSuccess: () => resolve(),
                    onError: (errs) => reject(errs),
                    onFinish: () => setIsSubmitting(false)
                });
            });
            // Backend redirects to posts/news-posts on success
        }
        catch(err)
        {
            if (err && typeof err === 'object' && !err.response && !err.message) {
                for (const key in err) {
                    setError(key, err[key]);
                }
            } else {
                const msg = getErrorMessage(err);
                setError('general', msg);
            }
        }
        finally
        {
            setIsSubmitting(false);
        }
    },[post, setError, clearErrors]);

    const handleMainVideoValidation = useCallback((proposedUrl, setFieldLocalError) =>
    {
        setFieldLocalError('');
        if (!proposedUrl || !proposedUrl.trim()) {
            setIsMainVideoValid(false);
            setData('main_video', '');
            return;
        }
        const embedUrl = getVideoEmbedUrl(proposedUrl);
        setIsMainVideoValid(!!embedUrl);
        if(embedUrl) {
            setData('main_video', embedUrl);
        } else {
            setData('main_video', '');
            setFieldLocalError('Must be a valid link from YouTube, DailyMotion, or Vimeo.');
        }
    }, [setData]);

    const handleSlugValidation = useCallback((proposedUrl, setFieldLocalError = () => {}) =>
    {
        if(!proposedUrl || proposedUrl.length < 1) {
            setFieldLocalError("URL required.");
            setIsSlugValid(false);
            return;
        }
        const isValid = isAlphaDash(proposedUrl);
        setIsSlugValid(isValid);
        if(!isValid) {
            setFieldLocalError("URL may only contain letters, numbers, _ and -");
            return;
        }
        setFieldLocalError("");
    }, []);

    const handleWebsiteValidation = useCallback((proposedUrl, setFieldLocalError) =>
    {
        const isValid = isUrl(proposedUrl);
        setIsWebsiteValid(isValid);
        if(proposedUrl && !isValid) {
            setFieldLocalError("Not a valid URL.");
            return;
        }        
        setFieldLocalError("");
    }, []);

    const handleSourceCodeValidation = useCallback((proposedUrl, setFieldLocalError) =>
    {
        const isValid = isUrl(proposedUrl);
        setIsSourceCodeValid(isValid);
        if(proposedUrl && !isValid) {
            setFieldLocalError("Not a valid URL.");
            return;
        }        
        setFieldLocalError("");
    }, []);

    const handleSubtitleValidation = useCallback((proposedSubtitle, setFieldLocalError) =>
    {
        if(!proposedSubtitle) {
            setFieldLocalError("Subtitle required.");
            setIsSubtitleValid(false);
            return;
        }
        if(proposedSubtitle.length > 255) {
            setFieldLocalError("Must be less than 255 characters.");
            setIsSubtitleValid(false);
            return;
        }
        setFieldLocalError("");
        setIsSubtitleValid(true);
    }, []);

    const handleTitleValidation = useCallback((proposedTitle, setFieldLocalError) =>
    {
        if(!proposedTitle) {
            setFieldLocalError("Title required.");
            setIsTitleValid(false);
            return;
        }
        if(proposedTitle.length > 255) {
            setFieldLocalError("Must be less than 255 characters.");
            setIsTitleValid(false);
            return;
        }
        setFieldLocalError("");
        setIsTitleValid(true);
    }, []);

    const handleAddImage = useCallback(() =>
    {
        clearErrors('general');
        if(imageFields.length >= galleryImageLimit) {
            setError('general', `Max amount of gallery images is ${galleryImageLimit}. Input truncated.`);
            return;
        }        
        setImageFields(prev => [...prev, { index: prev.length, image: null, alt: "", value: null, type: 'new' }]);
        setHasChanged(true);
    },[imageFields.length, galleryImageLimit, setError, clearErrors]);

    const onImageChange = useCallback((index, file, imageUrl) =>
    {
        setHasChanged(true); 
        setImageFields(prev => prev.map(field => field.index === index ? {...field, value: file, image:imageUrl, type: 'new'} : field));
    }, []);

    const onAltChange = useCallback((index, altText) =>
    {
        setHasChanged(true); 
        setImageFields(prev => prev.map(field => field.index === index ? {...field, alt:altText} : field));
    }, []);

    const handleDroppedImages = useCallback(async (e) =>
    {
        e.preventDefault();
        e.stopPropagation();
        dragCounterRef.current = 0;
        if(galleryContainerRef.current) galleryContainerRef.current.classList.toggle('dragged-over', false);
        
        clearErrors('general');
        let localErr = '';
        const input = getImageFilesFromInput(e);
        if(input.error) localErr = input.error;

        const imagesToProcess = input.images || [];
        let newFields = [];
        for (const file of imagesToProcess) 
        {
            const url = await getImageUrlFromFile(file);
            newFields.push({ index: -1, image: url, alt: "", value: file, type: 'new' });
        }

        setImageFields((prev) =>
        {
            let combined = [...prev, ...newFields];
            let reindexed = combined.map((f, i) => ({ ...f, index: i}));
            if(reindexed.length > galleryImageLimit)
            {
                localErr = (localErr ? localErr + ' ' : '') + `Max amount of gallery images is ${galleryImageLimit}.`;
                reindexed = reindexed.slice(0, galleryImageLimit);
            }
            if(localErr) setError('general', localErr);
            return reindexed;
        });      
        setHasChanged(true);  
    },[clearErrors, setError, galleryImageLimit]);

    useEffect(() =>
    {
        const galCont = galleryContainerRef.current;
        if(!galCont) return;
        return addImageDragListeners(galCont, dragCounterRef, handleDroppedImages);
    },[handleDroppedImages]);

    return (
    <div className="main-info-delete-container">
    {     
        isFormReady ?
        (
        <>
            <div className="main-info-box transparent-background stretch">
                <form onSubmit={(e) => onSubmit(e, false)}>
                    <div className="text-fields-container">
                        {Object.keys(errors).length > 0 && (
                            <div className="error-container">
                                {Object.keys(errors).map(key => (
                                    <div key={key} className="error">
                                        {key === 'general' ? errors[key] : `${key}: ${errors[key]}`}
                                    </div>
                                ))}
                            </div>
                        )}
                        {success && (
                        <div className="notice">
                            {success}
                        </div>
                        )}
                        <div className="horizontal-buttons-container">
                            {(!post || post.is_draft) && (
                                <button type="button" onClick={(e) => onSubmit(e, true)} disabled={isSubmitting || !canSubmit}>
                                    save draft
                                </button>
                            )}
                            <button type="submit" disabled={isSubmitting || !canSubmit}>
                                {buttonText}
                            </button>      
                        </div>                        
                        <div className="footnote">
                            Fields with an * are required.
                        </div>
                        <FormField
                            id="title"
                            label="title*"
                            placeholder="work title"
                            value={data.title}
                            onChange={(e) => {
                                const titleVal = e.target.value;
                                const autoSlug = formatSlug(titleVal);
                                setHasChanged(true); 
                                setData(prev => ({
                                    ...prev,
                                    title: titleVal,
                                    slug: autoSlug
                                }));
                                handleSlugValidation(autoSlug, (msg) => msg ? setError('slug', msg) : clearErrors('slug'));
                            }}
                            onValidate={handleTitleValidation}
                            disabled={isSubmitting}
                            type="text"
                            isInline={true}
                            classes="inline-form-field"
                            error={errors.title}
                            onErrorUpdate={(id, msg) => msg ? setError(id, msg) : clearErrors(id)}
                        />
                        <FormField
                            id="slug"
                            label="slug*"
                            placeholder="url ending"
                            value={data.slug}
                            onChange={(e) => {setHasChanged(true); setData('slug', e.target.value)}}
                            onValidate={handleSlugValidation}
                            sideText={`/${user.username}/`}
                            disabled={isSubmitting}
                            type="text"
                            isInline={true}
                            classes="inline-form-field"
                            error={errors.slug}
                            onErrorUpdate={(id, msg) => msg ? setError(id, msg) : clearErrors(id)}
                        />
                        <FormField
                            id="subtitle"
                            label="subtitle*"
                            placeholder="short description"
                            value={data.subtitle}
                            onChange={(e) => {setHasChanged(true); setData('subtitle', e.target.value)}}
                            onValidate={handleSubtitleValidation}
                            disabled={isSubmitting}
                            type="text"
                            isInline={true}
                            classes="inline-form-field"
                            error={errors.subtitle}
                            onErrorUpdate={(id, msg) => msg ? setError(id, msg) : clearErrors(id)}
                        />
                        <FormField
                            id="premiere_date"
                            label="premiere date"
                            labelTitle="performance or publishing date"
                            placeholder="e.g. YYYY-MM-DD"
                            value={data.premiere_date}
                            onChange={(e) => {setHasChanged(true); setData('premiere_date', e.target.value)}}
                            disabled={isSubmitting}
                            type="date"
                            isInline={true}
                            classes="inline-form-field"
                            error={errors.premiere_date}
                            onErrorUpdate={(id, msg) => msg ? setError(id, msg) : clearErrors(id)}
                        />
                        <FormField 
                            id="website"
                            label="web art url"
                            placeholder="url of the work"
                            value={data.website}
                            onChange={(e) => {setHasChanged(true); setData('website', e.target.value)}}
                            onValidate={handleWebsiteValidation}
                            disabled={isSubmitting}
                            type="text"
                            isInline={true}
                            classes="inline-form-field"
                            error={errors.website}
                            labelTitle="You can use this for any URL related to the work. If you do not want it viewable within the post, uncheck 'enable post embed' below."
                            onErrorUpdate={(id, msg) => msg ? setError(id, msg) : clearErrors(id)}
                        />
                        <CheckboxField
                                name="post_iframe"
                                label="enable post embed"
                                value={data.post_iframe_enabled}
                                onChange={(e) => {setHasChanged(true); setData('post_iframe_enabled', e.target.checked)}}
                                disabled={isSubmitting}
                                labelTitle="Allows your website to be viewed inside the post."
                            />
                        <details>
                            <summary className="main-label">web art: advanced settings</summary>
                            <div className="details-list">                                
                                <CheckboxField
                                    name="popout_iframe"
                                    label="enable popout embed"
                                    value={data.popout_iframe_enabled}
                                    onChange={(e) => {setHasChanged(true); setData('popout_iframe_enabled', e.target.checked)}}
                                    disabled={isSubmitting}
                                    labelTitle="When opened via the 'popout' link, your site is loaded within an iframe and given an 'Enter' button. Try enabling this if you have issues with Autoplay."
                                />
                                <FormField 
                                    id="source_code"
                                    label="source code"
                                    placeholder="eg. Github repo"
                                    value={data.source_code}
                                    onChange={(e) => {setHasChanged(true); setData('source_code', e.target.value)}}
                                    onValidate={handleSourceCodeValidation}
                                    disabled={isSubmitting}
                                    type="text"
                                    isInline={true}
                                    classes="inline-form-field"
                                    error={errors.source_code}
                                    onErrorUpdate={(id, msg) => msg ? setError(id, msg) : clearErrors(id)}
                                />
                            </div>
                        </details>                        
                        <FormField
                            id="main_video_raw"
                            label="main video"
                            placeholder="YouTube, DailyMotion, or Vimeo"
                            value={data.main_video_raw}
                            onChange={(e) => {setHasChanged(true); setData('main_video_raw', e.target.value)}}
                            onValidate={handleMainVideoValidation}
                            disabled={isSubmitting}
                            type="text"
                            isInline={true}
                            classes="inline-form-field"
                            error={errors.main_video}
                            onErrorUpdate={(id, msg) => msg ? setError('main_video', msg) : clearErrors('main_video')}
                        />
                        {
                            isMainVideoValid && data.main_video && (
                                <VideoIframe url={data.main_video}/>
                            )
                        }
                        <div className="horizontal-buttons-container">
                            <CheckboxField name="is-private"
                                label="is private"
                                onChange={(e) => {setHasChanged(true); setData('is_private', e.target.checked)}}
                                disabled={isSubmitting}
                                value={data.is_private}
                            />   
                            {
                                (user.member_type == MemberType.Webmaster) && (
                                <CheckboxField name="is-news"
                                    label="is news"
                                    onChange={(e) => {setHasChanged(true); setData('is_news', e.target.checked)}}
                                    disabled={isSubmitting}
                                    value={data.is_news}
                                />   )
                            }
                        </div>
                        <div className="theme-selector-details">
                            <summary className="main-label">theme</summary>
                            <div className="theme-options-grid">
                                {Object.entries(PageTheme).map(([key, value]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        className={`theme-option-square ${value} ${data.theme === value ? 'active' : ''}`}
                                        title={key.toLowerCase()}
                                        onClick={() => {
                                            setHasChanged(true);
                                            setData('theme', value);
                                        }}
                                    >
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="rte-container">
                            <div className="centered-content">
                                <h3>artist statement</h3>
                            </div>
                            <RichTextEditor placeholder="description of the work"
                                disabled={isSubmitting}
                                onChange={(val) => {setData('statement', val); setHasChanged(val !== initialStatement);}}
                                value={data.statement}
                            />
                        </div>
                    </div>            
                    <div className="multi-field-container" ref={galleryContainerRef}>                                                    
                        <div className={`field-button-image-fields-container ${draggedIndex !== null ? 'is-dragging-active' : ''}`}
                            onDragOver={(e) => {
                                if (draggedIndex !== null) {
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = 'move';
                                }
                            }}
                            onDrop={(e) => {
                                if (draggedIndex !== null && isDraggingRef.current) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleFieldDrop(e, dragOverIndex !== null ? dragOverIndex : draggedIndex);
                                }
                            }}
                        >
                            <div className="field-button-container top-align">
                                <div className="main-label-container">
                                    <label className="main-label">gallery images*</label>
                                    <span className="button-container">
                                        <button className="small-but" type="button" onClick={handleAddImage}
                                            disabled={isSubmitting || imageFields.length >= galleryImageLimit}
                                        >
                                            +
                                        </button>
                                    </span>   
                                    <p>drag & drop</p>
                                </div>                     
                            </div>
                            {
                                imageFields.map((field) =>
                                {
                                    const isDragging = draggedIndex === field.index;
                                    const isDisplacedAbove = draggedIndex !== null && draggedIndex > field.index && dragOverIndex <= field.index;
                                    const isDisplacedBelow = draggedIndex !== null && draggedIndex < field.index && dragOverIndex >= field.index;

                                    return (
                                        <ImageField key={field.index}
                                            index={field.index}
                                            image={field.image}
                                            file={field.type === 'new' ? field.value : null}
                                            alt={field.alt}
                                            setArray={setImageFields}
                                            onImageChange={onImageChange}
                                            onAltChange={onAltChange}
                                            onRemove={() => setHasChanged(true)}
                                            disabled={isSubmitting}
                                            draggable={!isSubmitting}
                                            isDragging={isDragging}
                                            isDisplacedAbove={isDisplacedAbove}
                                            isDisplacedBelow={isDisplacedBelow}
                                            onFieldDragStart={handleFieldDragStart}
                                            onFieldDragOver={handleFieldDragOver}
                                            onFieldDragEnter={handleFieldDragEnter}
                                            onFieldDragLeave={handleFieldDragLeave}
                                            onFieldDragEnd={handleFieldDragEnd}
                                            onFieldDrop={handleFieldDrop}
                                        />
                                    );
                                })
                            }
                        </div>                         
                        <div className="horizontal-buttons-container reverse-row">         
                            {(!post || post.is_draft) && (
                                <button type="button" onClick={(e) => onSubmit(e, true)} disabled={isSubmitting || !canSubmit}>
                                    save draft
                                </button>
                            )}
                            <button type="submit" disabled={isSubmitting || !canSubmit }>
                                {buttonText}
                            </button>                                     
                        </div> 
                    </div>  
                </form>              
            </div>        
            {
                !isCreateForm &&
                (
                    <button 
                        type="button" 
                        className="red-button"
                        onClick={handleDelete}
                        disabled={isSubmitting}
                    >
                        delete
                    </button>
                )
            }
        </>
        ):
        (
            <p className='loading'>{loadingText}</p>
        )
    }  
    </div>
    );
}

export default PostForm;