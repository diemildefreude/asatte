<?php

namespace App\Http\Controllers;

use App\Enums\FetchOrder;
use App\Enums\MemberType;
use App\Enums\NotificationType;
use App\Enums\PageTheme;
use App\Enums\PostType;
use App\Models\Conversation;
use App\Models\Notification;
use App\Models\Post;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class PostController extends Controller
{
    private const DEFAULT_GALLERY_IMAGE_LIMIT = 6;
    private const PRIVILEGED_GALLERY_IMAGE_LIMIT = 15;

    private function getGalleryImageLimit(User $user): int
    {
        return in_array($user->member_type, [MemberType::Webmaster, MemberType::Admin], true)
            ? self::PRIVILEGED_GALLERY_IMAGE_LIMIT
            : self::DEFAULT_GALLERY_IMAGE_LIMIT;
    }

    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
       //ADD CHECK FOR 'category'

        $request->validate([
            'amount' => ['integer', 'required'],
            'category' => ['string', 'required'],
            'user_id' => ['integer', 'nullable'],
            'start_id' => ['integer', 'nullable'], //<--422
            'username' => ['string', 'nullable'],
            'fetch_order' => ['string', 'nullable']
        ]);
        
        $limit = $request->query('amount');
        $startId = $request->query('start_id');
        $postTypeString = $request->query('category');
        $postType = PostType::tryFrom($postTypeString);
        $isNews = $postType == PostType::News;
        


        $userId = $request->query('user_id');
        $username = $request->query('username');        
        $fetchOrderString = $request->query('fetch_order');
        $fetchOrderEnum = FetchOrder::tryFrom($fetchOrderString);
        $fetchOrder = $fetchOrderEnum ?? FetchOrder::Ascending;
        $user = (!isset($userId) && isset($username) ? 
            User::where('username', $username)
            : User::where('id', $userId))
            ->first();
        $userId = $user ? $user->id : null;

                    
        if((isset($userId) || isset($username)) && !$user)
        {//user was given, but not found
            return response() ->json([
                'status' => 'user_not_found',
                'message' => 'No such user.'
            ], 404);
        }
        $query = Post::with(relations: 'user:id,username,avatar,member_type')
            ->where('is_news', $isNews)
            ->where('is_private', false)
            ->where('is_draft', false);
        
        $query = $userId ? $query->where('user_id', $userId) : $query;

        $requestingUser = $request->user();
        
        $isAdminRequest = false;
        if($requestingUser)
        {
            $isAdminRequest = $requestingUser->member_type == MemberType::Webmaster 
                || $requestingUser->member_type == MemberType::Admin;
        }
        if(!$userId || !$isAdminRequest) //only show admin-hidden posts to admins on the user's profile
        {
            $query = $query->where('is_hidden_by_admin', false);
        }

        $posts = [];

        switch($fetchOrder)
        {
            case FetchOrder::Ascending:
                $query = $startId ? $query->where('id', '>=', $startId) : $query;
                $posts = $query
                ->limit($limit)
                ->get();
                break;
            case FetchOrder::Descending:
                $query = $startId ? $query->where('id', '<=', $startId) : $query;
                $posts = $query
                ->limit($limit)
                ->latest()
                ->get();
                break;
            case FetchOrder::Random:
                $excludes = collect(explode(',', $request->excludes ?? ''))
                    ->filter(fn ($id) => is_numeric($id)) // only keep valid numbers
                    ->values()
                    ->toArray();

                if (!empty($excludes)) 
                {
                    $query->whereNotIn('id', $excludes);
                }

                $posts = $query
                    ->inRandomOrder()
                    ->limit($limit)
                    ->get();
                break;
        }        

        if(sizeof($posts) == 0)
        {
            return response() ->json([
            'status' => 'no_more_posts',
            'message' => 'No more posts available with the given parameters.'
        ], 200);
        }
        //Multiply posts for testing
        // $i = 0;
        // $nextId = $rawPosts[sizeof($rawPosts) - 1]->id + 1;
        // while(sizeof($posts) < 100)
        // {
        //     $duplicate = clone $rawPosts[$i];
        //     $duplicate->id = $nextId;
        //     array_push($posts, $duplicate);
        //     $i = ($i + 1) % sizeof($rawPosts);
        //     $nextId++;
        // }
        // $posts = array_filter($posts, function ($post) use ($startId) {
        //     return $post['id'] >= $startId;
        // });
        // $posts = array_slice($posts, 0, $limit);
        //remove the above part once testing is done
        return response()->json($posts->values());
    }

    public function myPosts(Request $request)
    {
        $userId = $request->user()->id;

        $request->validate([
            'amount' => ['integer', 'required'],
            'category' => ['string', 'required'],
            'user_id' => ['integer', 'nullable'],
            'start_id' => ['integer', 'nullable'], 
            //'fetch_order' => ['string', 'nullable']
        ]);

        $limit = $request->query('amount');
        $startId = $request->query('start_id');
        $postTypeString = $request->query('category');
        $postType = PostType::tryFrom($postTypeString);
        $isNews = $postType == PostType::News;


        $query = Post::with(relations: 'user:id,username')
            ->where('user_id', '=', $userId)
            ->where('is_news', $isNews);
        $rawPosts = ($startId ? $query->where('id', '<=', $startId) ://uncomment this for real implementation
            $query)
            ->latest()
            ->limit($limit)
            ->get();
            
        $posts = $rawPosts;
        // $posts = $rawPosts->filter(function ($post) use ($startId) 
        // {
        //     return $post['id'] >= $startId;
        // });
        // $requestData = [
        //     'url' => $request->fullUrl(),
        //     'method' => $request->method(),
        //     'headers' => $request->headers->all(),
        //     'body' => $request->all(), // This includes both query string and POST data
        //     'files' => $request->files->all(),
        //     'ip' => $request->ip(),
        //     'user_agent' => $request->header('User-Agent'),
        // ];
        if(sizeof($posts) == 0)
        {
            return response() ->json([
                'status' => 'no_more_posts',
                'message' => 'No more posts available with the given parameters.'
            ], 200);
        }
        //remove the above part once testing is done
        return response()->json($posts);
    }

    public function myLikedPosts(Request $request)
    {
        $userId = $request->user()->id;
        $amount = 12;
        $page = 1;
        if ($request->header('X-Inertia-Partial-Data')) {
            $amount = intval($request->query('amount', 12));
            $page = intval($request->query('page', 1));
        }

        $query = Post::select('posts.*', 'post_user.id as pivot_id', 'post_user.created_at as liked_at')
            ->join('post_user', 'posts.id', '=', 'post_user.post_id')
            ->where('post_user.user_id', $userId)
            ->with('user:id,username,avatar');

        $posts = $query
            ->orderBy('post_user.created_at', 'desc')
            ->paginate($amount, ['*'], 'page', $page);

        return \Inertia\Inertia::render('dashboard/LikedPosts', [
            'likedPosts' => $posts,
        ]);
    }
    /**
     * Show the form for creating a new resource.
     */
    public function create()
    {
        
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        $user = $request->user();
        if(!$user->email_verified_at)
        {
            return back()->withInput()->withErrors([
                'general' => 'Please verify your e-mail to begin posting.'
            ]);
        }

        $basicFields = $request->validate
        ([
            'title' => ['string', 'required', 'max:255'],
            'subtitle' => ['string', 'required', 'max:255'],
            'main_video' => ['max:255', 'url', 'nullable'],
            'premiere_date' => ['nullable', 'date'],
            'theme' => ['nullable', 'string', Rule::enum(PageTheme::class)],
        ]); 
        $isPrivate = $request->boolean('is_private');        
        $isNews = $request->boolean('is_news');    
        $isDraft = $request->boolean('is_draft');
        $postIframeEnabled = $request->boolean('post_iframe_enabled', true);
        $popoutIframeEnabled = $request->boolean('popout_iframe_enabled', false);

        if($isNews && $user->member_type != MemberType::Webmaster)
        {
            return back()->withInput()->withErrors([
                'general' => 'Only webmasters can make news posts.'
            ]);
        }
        
        $validatedSlugArray = $request->validate //should be unique among this user's posts
        ([            
            'slug' => ['alpha_dash:ascii', 'max:255',
            Rule::unique('posts')->where(function ($query) use ($request)
            {
                return $query->where('user_id', $request->user()->id);
            })]
        ]);
        $slug = $validatedSlugArray['slug'];

        $maxGalleryImages = $this->getGalleryImageLimit($user);

        $request->validate
        ([            
            'statement' => ['required', 'string'],//'json'],
            'gallery_images' => ['array', 'max:' . $maxGalleryImages], // must be an array
            'gallery_images.*.alt' => ['nullable', 'string', 'max:255'],
            'gallery_images.*.file' => ['nullable', 'file', 'image', 'mimes:png,jpeg,jpg,webp,bmp', 'max:2048'], // 2MB limit
            'gallery_images.*.url' => ['nullable', 'string'],
            'website' => ['string', 'max:255', 'nullable'],
            'source_code' => ['string', 'max:255', 'nullable'],
        ],
            [
            'gallery_images.max' => "Max amount of gallery images is {$maxGalleryImages}.",
            'gallery_images.*.file.image' => 'Each uploaded file must be an image.',
        ]);       
        
        $userName = $user->username; 
        $galleryImageFolder = "users/$userName/posts/$slug/gallery";
        $galleryArray = [];
        $galleryAltArray = [];
        $galleryImagesInput = $request->input('gallery_images', []);
        $uploadedFiles = $request->file('gallery_images', []);
        
        foreach ($galleryImagesInput as $index => $item) 
        {
            if(array_key_exists($index, $uploadedFiles) 
                && $uploadedFiles[$index]['file'] instanceOf UploadedFile)
            {
                $url = storeImageFile($uploadedFiles[$index]['file'], $galleryImageFolder);
                array_push($galleryArray, $url);
            } 
            else if (isset($item['url']) && $item['url']) 
            {
                array_push($galleryArray, $item['url']);
            } 
            else 
            {
                Log::warning("Skipped invalid item: " . json_encode($item));
                continue; 
            }
            $alt = $item['alt'] ?? null;
            array_push($galleryAltArray, $alt);
        }
        
        $editorImageArray = [];
        $statementImageFolder = "users/$userName/posts/$slug/statement";
        $statement = saveEditorImages($request->input('statement'), $editorImageArray, $statementImageFolder);
        $statement = sanitizeRichHtml($statement);

        $website = $request->input('website') ? addHttpProtocol($request->input('website', '')) : null;
        $sourceCode = $request->input('source_code') ? addHttpProtocol($request->input('source_code', '')) : null;
        $alt = $galleryAltArray[0] ?? null;
        $imageUrls = $galleryArray;
        
        foreach($galleryArray as $i => $url)
        {
            array_push($galleryAltArray, $alt);
        }
        
        $postFields = 
        [
            'slug' => $slug,
            ...$basicFields,
            'website' => $website,
            'post_iframe_enabled' => $postIframeEnabled,
            'popout_iframe_enabled' => $popoutIframeEnabled,
            'source_code' => $sourceCode,
            'is_private' => $isPrivate,
            'is_draft' => $isDraft,
            'gallery_image_urls' => $galleryArray,
            'gallery_alts' => $galleryAltArray,
            'statement' => $statement,
            'statement_image_urls' => $editorImageArray
        ];

        $post = new Post($postFields);
        $post->user_id = $request->user()->id;
        $post->is_news = $isNews;
        $post->is_hidden_by_admin = false;
        $post->save();

        if ($isNews && !$isDraft) {
            $excerpt = strip_tags($statement);
            $excerptWords = explode(' ', $excerpt);
            $preview = implode(' ', array_slice($excerptWords, 0, 50));
            $link = url("/{$request->user()->username}/{$post->slug}");

            \App\Models\User::where('email_news', true)->chunk(50, function ($users) use ($post, $preview, $link) {
                foreach ($users as $u) {
                    \Illuminate\Support\Facades\Mail::to($u->email)->send(new \App\Mail\NewsNotice($post->title, $preview, $link));
                }
            });
        }
        $response = [
            'status' => 'post_created',
            'message' => 'Your post has been successfully created.'
        ];

        $request->session()->flash('success', $response['message']);
        $redirectRoute = $isNews ? 'dashboard.news' : 'dashboard.posts';
        return redirect()->route($redirectRoute);
    }
    /**
     * Provide needed data for an iframe popup.
     */
    public function popout(Request $request, string $username, string $slug)
    {
        $user = User::where('username', $username)->first();
        if (!$user) 
        {
            abort(404, 'No user by that name found.');
        }

        $query = Post::with('user:id,username')
            ->where('slug', $slug)
            ->where('user_id', $user->id)
            ->where('is_private', false)
            ->where('is_draft', false)
            ->where('is_hidden_by_admin', false);

        $post = $query->first();

        if(!$post)
        {
            abort(404, 'No such post found.');
        }

        return \Inertia\Inertia::render('Popout', [
            'post' => $post,
        ]);
    }
    /**
     * Display the specified resource.
     */
    public function show(Request $request, string $username, string $slug)
    {
        $user = User::where('username', $username)->first();
        if (!$user) 
        {
            abort(404, 'No user by that name found.');
        }

        $query = Post::with([
            'user:id,username,avatar,member_type',
            'comments' => function ($query) 
            {
                // ...and for each comment, eager load its user, selecting specific fields
                $query->with('user:id,username,avatar')->oldest();
            }])
            ->withCount('usersWhoLiked')
            ->where('slug', $slug)
            ->where('user_id', $user->id);

        // The auth() helper works whether the route is protected or not.
        $authenticatedUser = $request->user();

        if ($authenticatedUser) 
        {            
            $userId = $authenticatedUser->id;
            $query->withExists([
                'usersWhoLiked as have_liked' => function ($query) use ($userId) 
                {
                    $query->where('user_id', $userId);
                }
            ]);

        }
        $post = $query->first();

        if (!$post) 
        {
            abort(404, 'No such post found.');
        }

        $isPostCreator = $authenticatedUser && $authenticatedUser->id == $post->user_id;

        if (($post->is_private || $post->is_draft) && !$isPostCreator)
        {
            abort(404, 'No such post found.');
        }

        $isHidden = $post->is_hidden_by_admin;
        $isAdminRequest = $authenticatedUser && 
            ($authenticatedUser->member_type == MemberType::Webmaster 
            || $authenticatedUser->member_type == MemberType::Admin);
            
        $isPostCreatorRequest = $authenticatedUser && 
            ($authenticatedUser->id == $post->user_id);

        if($isHidden && !$isAdminRequest && !$isPostCreatorRequest)
        {
            abort(404, 'No such post found.');
        }

        if($post->user->profile_hidden_at !== null && !$isAdminRequest && !$isPostCreatorRequest)
        {
            abort(404, 'No such post found.');
        }
        
        $post->load(['comments' => function ($query) {
            $query->with('user:id,username,avatar')->oldest();
        }]);

        if ($isPostCreator) 
        {
            $post->load(['usersWhoLiked' => function ($query) {
                $query->select('users.id', 'users.username', 'users.avatar')
                    ->orderByPivot('created_at', 'desc')
                    ->limit(5);
            }]);
        }

        $carouselPostsQuery = Post::with('user:id,username,avatar,member_type')
            ->where('is_private', false)
            ->where('is_draft', false)
            ->where('is_hidden_by_admin', false)
            ->where('id', '!=', $post->id)
            ->latest()
            ->limit(6);

        if ($post->is_news) 
        {
            $carouselPostsQuery->where('is_news', true);
        } 
        else {
            $carouselPostsQuery->where('user_id', $user->id)->where('is_news', false);
        }

        $carouselPosts = $carouselPostsQuery->get();

        return \Inertia\Inertia::render('Post', [
            'post' => $post,
            'carouselPosts' => $carouselPosts,
            'allLikers' => \Inertia\Inertia::optional(fn () => $isPostCreator
                ? $post->usersWhoLiked()
                    ->select('users.id', 'users.username', 'users.avatar')
                    ->orderByPivot('created_at', 'desc')
                    ->get()
                : []
            ),
        ]);
    }

    /**
     * Display a news post.
     */
    public function showNews(Request $request, string $date, string $slug)
    {
        if (strlen($date) !== 8) {
            abort(404, 'Invalid date format.');
        }
        $formattedDate = substr($date, 0, 4) . '-' . substr($date, 4, 2) . '-' . substr($date, 6, 2);

        $query = Post::with([
            'user:id,username,avatar,member_type',
            'comments' => function ($query) 
            {
                // ...and for each comment, eager load its user, selecting specific fields
                $query->with('user:id,username,avatar')->oldest();
            }])
            ->withCount('usersWhoLiked')
            ->where('is_news', true)
            ->where('slug', $slug)
            ->whereDate('created_at', $formattedDate);

        // The auth() helper works whether the route is protected or not.
        $authenticatedUser = $request->user();
        if ($authenticatedUser) 
        {            
            $userId = $authenticatedUser->id;
            $query->withExists([
                'usersWhoLiked as have_liked' => function ($query) use ($userId) 
                {
                    $query->where('user_id', $userId);
                }
            ]);
        }
        

        
        $post = $query->first();

        if (!$post) 
        {

            abort(404, 'No such news post found.');
        }

        $isPostCreator = $authenticatedUser && $authenticatedUser->id == $post->user_id;

        if (($post->is_private || $post->is_draft) && !$isPostCreator)
        {

            abort(404, 'No such news post found.');
        }

        $isHidden = $post->is_hidden_by_admin;
        $isAdminRequest = $authenticatedUser && 
            ($authenticatedUser->member_type == MemberType::Webmaster 
            || $authenticatedUser->member_type == MemberType::Admin);
            
        $isPostCreatorRequest = $authenticatedUser && 
            ($authenticatedUser->id == $post->user_id);

        if($isHidden && !$isAdminRequest && !$isPostCreatorRequest)
        {

            abort(404, 'No such news post found.');
        }        
        
        $post->load(['comments' => function ($query) {
            $query->with('user:id,username,avatar')->oldest();
        }]);

        if ($isPostCreator) {
            $post->load(['usersWhoLiked' => function ($query) {
                $query->select('users.id', 'users.username', 'users.avatar')
                    ->orderByPivot('created_at', 'desc')
                    ->limit(5);
            }]);
        }

        $carouselPosts = Post::with('user:id,username,avatar,member_type')
            ->where('is_private', false)
            ->where('is_draft', false)
            ->where('is_hidden_by_admin', false)
            ->where('is_news', true)
            ->where('id', '!=', $post->id)
            ->latest()
            ->limit(6)
            ->get();

        return \Inertia\Inertia::render('Post', [
            'post' => $post,
            'carouselPosts' => $carouselPosts,
            'allLikers' => \Inertia\Inertia::optional(fn () => $isPostCreator
                ? $post->usersWhoLiked()
                    ->select('users.id', 'users.username', 'users.avatar')
                    ->orderByPivot('created_at', 'desc')
                    ->get()
                : []
            ),
        ]);
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(Request $request, string $username, string $slug)
    {
        $authUser = $request->user();
        $postCreator = User::where('username', $username)->first();

        if (!$authUser || $authUser->id != $postCreator->id)
        {
            abort(404);
        }

        if (!$postCreator) 
        {
            abort(404, 'No user by that name found.');
        }

        $query = Post::with([
            'user:id,username,avatar,member_type',
            'comments' => function ($query) 
            {
                // ...and for each comment, eager load its user, selecting specific fields
                $query->with('user:id,username,avatar')->oldest();
            }])
            ->withCount('usersWhoLiked')
            ->where('slug', $slug)
            ->where('user_id', $postCreator->id);


        $post = $query->first();

        if (!$post) 
        {
            abort(404, 'No such post found.');
        }
        
        return \Inertia\Inertia::render('Post', ['post' => $post]);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, string $id)
    {        
        $user = $request->user();
        if(!$user->email_verified_at)
        {
            return back()->withInput()->withErrors([
                'general' => 'Please verify your e-mail to begin posting.'
            ]);
        }

        $requestData = [
            'url' => $request->fullUrl(),
            'method' => $request->method(),
            'headers' => $request->headers->all(),
            'body' => $request->all(), // This includes both query string and POST data
            'files' => $request->files->all(),
            'ip' => $request->ip(),
            'user_agent' => $request->header('User-Agent'),
        ];

        
        $basicFields = $request->validate
        ([
            'slug' => 
            [
                'required',
                'alpha_dash:ascii',
                'max:255',
                // Rule to check for uniqueness, but ignore the current post's URL.
                Rule::unique('posts')->ignore($id)->where(function ($query) use ($request) {
                    return $query->where('user_id', $request->user()->id);
                })
            ],
            'title' => ['string', 'required', 'max:255'],
            'subtitle' => ['string', 'required', 'max:255'],
            'main_video' => ['max:255', 'url', 'nullable'],
            'premiere_date' => ['nullable', 'date'],
            'theme' => ['nullable', 'string', Rule::enum(PageTheme::class)],
        ]); 
        $isPrivate = $request->input('is_private') ? true : false; 
        $isDraft = $request->boolean('is_draft');
        $postIframeEnabled = $request->boolean('post_iframe_enabled', true);
        $popoutIframeEnabled = $request->boolean('popout_iframe_enabled', false);
        
        $isNews = false;
        if($user->member_type == MemberType::Webmaster)
        {
            $isNews = $request->input('is_news') ? true : false;
        }


        $post = Post::findOrFail($id);

        if($request->user()->id != $post->user_id)
        {
            return back()->withInput()->withErrors([
                'general' => 'This is not your post to edit.'
            ]);
        }

        $postUrl = $post->slug;        
        $maxGalleryImages = $this->getGalleryImageLimit($user);

        $request->validate([
            'statement' => ['required', 'string'],
            'gallery_images' => ['array', 'max:' . $maxGalleryImages], // must be an array
            'gallery_images.*.alt' => ['nullable', 'string', 'max:255'],
            'gallery_images.*.file' => ['nullable', 'file', 'image', 'mimes:png,jpeg,jpg,webp,bmp', 'max:2048'], // 2MB limit
            'gallery_images.*.url' => ['nullable', 'string'],
            'website' => ['string', 'max:255', 'nullable'],
            'source_code' => ['string', 'max:255', 'nullable'],
        ],
            [
            'gallery_images.max' => "Max amount of gallery images is {$maxGalleryImages}.",
            'gallery_images.*.file.image' => 'Each uploaded file must be an image.',
        ]);       
        
        $userName = $user->username;    
        $postImageRoot = "images/uploaded/users/$userName/posts";     
        $originalUrl = $postUrl;

        if ($basicFields['slug'] != $postUrl) 
        {
            $newUrl = $basicFields['slug'];
            $oldDir = "{$postImageRoot}/{$postUrl}";
            $newDir = "{$postImageRoot}/{$newUrl}";
            
            $disk = Storage::disk('public');

            // 1. Sanity Check: Does the source folder actually exist?
            if (!$disk->exists($oldDir)) 
            {
                Log::warning("Folder rename skipped: Source directory does not exist.", [
                    'attempted_old_dir' => $oldDir
                ]);
                // Handle this gracefully—maybe the user hasn't uploaded images yet
                $postUrl = $newUrl; 
            } 
            // 2. Conflict Check: Does the target folder name already exist?
            elseif ($disk->exists($newDir)) 
            {
                Log::warning("Folder rename failed: Target directory already exists.", [
                    'old_dir' => $oldDir,
                    'conflicting_new_dir' => $newDir
                ]);
            } 
            // 3. Both checks pass, proceed with defensive execution
            else 
            {
                try {
                    // Attempt the clean, native framework move
                    $success = $disk->move($oldDir, $newDir);
                    
                    if (!$success) {
                        throw new \Exception("Storage::move returned false without throwing an exception.");
                    }
                    

                    $postUrl = $newUrl;

                } catch (\Throwable $e) {
                    Log::warning("Native Storage::move failed. Attempting robust copy/delete fallback for Windows environment.", [
                        'error' => $e->getMessage()
                    ]);

                    // FALLBACK WORKAROUND FOR WINDOWS FILE LOCKS: 
                    // Manually copy files over one-by-one, then clear out the old directory.
                    try {
                        $allFiles = $disk->allFiles($oldDir);
                        
                        foreach ($allFiles as $file) {
                            // Calculate the relative new path for each nested file asset
                            $relativePath = str_replace($oldDir, '', $file);
                            $destinationPath = $newDir . $relativePath;
                            
                            $disk->copy($file, $destinationPath);
                        }
                        
                        // Once everything is safely copied over, wipe the old directory
                        $disk->deleteDirectory($oldDir);
                        

                        $postUrl = $newUrl;

                    } 
                    catch (\Throwable $fallbackError) 
                    {
                        Log::error("Critical: Both native move and fallback copy operations failed.", [
                            'move_error' => $e->getMessage(),
                            'fallback_error' => $fallbackError->getMessage(),
                            'old_dir' => $oldDir,
                            'new_dir' => $newDir
                        ]);

                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'slug' => ['The system was unable to reorganize the asset folders due to a local file lock. Please close open previews and try again.']
                        ]);
                    }
                }
            }
        }
        
        $galleryImageFolder = "users/$userName/posts/$postUrl/gallery";
        
        $allowedExistingUrls = $post->gallery_image_urls ?? [];
        $galleryImagesInput = $request->input('gallery_images', []);
        $uploadedFiles = $request->file('gallery_images', []);

        $updatedGalleryUrls = [];
        $updatedGalleryAlts = [];

        // Iterate through the input data array, which holds the correct order.
        foreach ($galleryImagesInput as $index => $item) 
        {

            $imageSet = false;
            if(array_key_exists($index, $uploadedFiles) 
                && $uploadedFiles[$index]['file'] instanceOf UploadedFile)
            {

                $url = storeImageFile($uploadedFiles[$index]['file'], $galleryImageFolder);
                array_push($updatedGalleryUrls, $url);
                $imageSet = true;
            } 
            // Otherwise, assume it's a string URL from an existing image.
            else if (isset($item['url']) && $item['url']) 
            {
                if (in_array($item['url'], $allowedExistingUrls)) 
                {
                    $url = $item['url'];

                    array_push($updatedGalleryUrls, $url);
                    $imageSet = true;
                } 
                else 
                {
                    Log::warning("Unauthorized or invalid URL rejected: " . $item['url']);
                }
            } 
            else 
            {

            }
            if($imageSet)
            {
                $alt = $item['alt'] ?? null;
                array_push($updatedGalleryAlts, $alt);
            }
        }

        $oldGalleryUrls = $post->gallery_image_urls;


        if (is_array($oldGalleryUrls)) 
        {
            foreach ($oldGalleryUrls as $index => $oldUrl) 
            {

                if (!in_array($oldUrl, $updatedGalleryUrls)) 
                {
                    deleteGalleryImages($oldUrl, $galleryImageFolder);
                }
            }
        }
        $editorImageArray = $post->statement_image_urls;

        $statementImageFolder = "users/$userName/posts/$postUrl/statement";
        $rawStatement = $request->input('statement');
        
        if ($originalUrl !== $postUrl) {
            $oldStatementPath = "images/uploaded/users/$userName/posts/$originalUrl/statement";
            $newStatementPath = "images/uploaded/users/$userName/posts/$postUrl/statement";
            $rawStatement = str_replace($oldStatementPath, $newStatementPath, $rawStatement);
        }

        $statement = saveEditorImages($rawStatement,
            $editorImageArray, $statementImageFolder);
        $statement = sanitizeRichHtml($statement);
                

        $website = $request->input('website') ? addHttpProtocol($request->input('website', '')) : null;
        $sourceCode = $request->input('source_code') ? addHttpProtocol($request->input('source_code', '')) : null;
        $postFields = 
        [
            ...$basicFields,
            'slug' => $postUrl,
            'website' => $website,
            'post_iframe_enabled' => $postIframeEnabled,
            'popout_iframe_enabled' => $popoutIframeEnabled,
            'source_code' => $sourceCode,
            'is_private' => $isPrivate,
            'is_draft' => $isDraft,
            'gallery_image_urls' => $updatedGalleryUrls,//$galleryJson,
            'gallery_alts' => $updatedGalleryAlts,//$galleryAltsJson,
            'statement' => $statement,//$statementJson,
            'statement_image_urls' => $editorImageArray//$statementImagesJson
        ];

        $wasDraft = $post->is_draft;
        if ($post->is_draft && !$isDraft) {
            $post->created_at = now();
        }
        $post->fill($postFields);
        if($user->member_type == MemberType::Webmaster)
        {
            $post->is_news = $isNews;
        }
        $post->save();

        if ($post->is_news && $wasDraft && !$isDraft) {
            $excerpt = strip_tags($statement);
            $excerptWords = explode(' ', $excerpt);
            $preview = implode(' ', array_slice($excerptWords, 0, 50));
            $link = url("/{$request->user()->username}/{$post->slug}");

            \App\Models\User::where('email_news', true)->chunk(50, function ($users) use ($post, $preview, $link) {
                foreach ($users as $u) {
                    \Illuminate\Support\Facades\Mail::to($u->email)->send(new \App\Mail\NewsNotice($post->title, $preview, $link));
                }
            });
        }
        $response = [
            'status' => 'post_updated',
            'message' => 'Your post has been successfully updated.'
        ];

        $request->session()->flash('success', $response['message']);
        $redirectRoute = $isNews ? 'dashboard.news' : 'dashboard.posts';
        return redirect()->route($redirectRoute);
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Request $request, string $id)
    {
        $post = Post::findOrFail($id);
        $requestingUser = $request->user();
        $isAdminRequest = $requestingUser->member_type == MemberType::Webmaster 
                || $requestingUser->member_type == MemberType::Admin;
        if($requestingUser->id != $post->user_id && !$isAdminRequest)
        {
            return back()->withErrors([
                'general' => 'This is not your post to delete.'
            ]);
        }
        $userName = $requestingUser->username;
        $postUrl = $post->slug;
        $postFolder = "images/uploaded/users/$userName/posts/$postUrl";
        Storage::disk('public')->deleteDirectory($postFolder);

        $post->delete();
        $response = [
            'status' => 'post_deleted',
            'message' => 'Post successfully deleted.'
        ];

        $request->session()->flash('success', $response['message']);
        $redirectRoute = $post->is_news ? 'dashboard.news' : 'dashboard.posts';
        return redirect()->route($redirectRoute);
    }

    
    public function toggleAdminHide(Request $request, Post $post)
    {        
        $request->merge([
            'is_hidden_by_admin' => $request->boolean('is_hidden_by_admin'),
        ]);

        $request->validate([
            "is_hidden_by_admin" => "nullable|boolean",
            "reason" => "required_if:is_hidden_by_admin,true|nullable|string"
        ]);
        
        $user = $request->user();
        if($user->member_type != MemberType::Webmaster
         && $user->member_type != MemberType::Admin)
        {
            return back()->withErrors([
                "error" => "Only the webmaster and admins can hide posts."
            ]);
        }
        if($user->member_type == MemberType::Admin)
        {
            if($post->user->member_type == MemberType::Webmaster || $post->user->member_type == MemberType::Admin)
            {
                return back()->withErrors([
                    "error" => "An admin cannot hide the posts of the webmaster or other admins."
                ]);
            }
        }
        
        $hideIt = $request->boolean('is_hidden_by_admin');
        $reason = $request->input("reason");
        
        if($hideIt && $reason)
        {
            $post->admin_hidden_at = now();
            // Build post URL
            $appUrl = config('app.url');
            if ($post->is_news) {
                $date = \Carbon\Carbon::parse($post->created_at);
                $postUrlPath = '/news/' . $date->format('Ymd') . '/' . $post->slug;
            } else {
                $postUrlPath = '/' . $post->user->username . '/' . $post->slug;
            }
            $postUrl = $appUrl . $postUrlPath;

            $messageToUser = "<p>your post, <a href=\"{$postUrl}\"><em>{$post->title}</em></a> has been hidden.</p>
            <p> reason: {$reason}</p>    
            <p> If you wish to dispute this decision, please reply to this message.</p>
            <p> If no action is taken, the post will be deleted in 30 days.</p>";

            //send a DM
            $postTitle = $post->title;
            $name = "Your post, <em>$postTitle</em>, has been hidden";
            $conversation = Conversation::create([
                'is_group' => false,
                'name' => $name
            ]);
            $conversation->users()->attach([
                $user->id => ['last_read_at' => now()],
                $post->user->id => ['last_read_at' => null]
            ]);
                
            $conversation->messages()->create([
                'sender_id' => $user->id,
                'content' => $messageToUser
            ]);

            \Illuminate\Support\Facades\Mail::to($post->user->email)->send(new \App\Mail\PostHiddenNotice($post->title, $reason, $post->user->username));
        }
        else if(!$hideIt)
        {
            $post->admin_hidden_at = null;
            Notification::create([
                'user_id' => $post->user->id,
                'type' => NotificationType::Unhidden,
                'data' => ['post_id' => $post->id]
            ]);
            \Illuminate\Support\Facades\Mail::to($post->user->email)->send(new \App\Mail\PostUnhiddenNotice($post->title, $post->user->username, $post->slug));
        }
        
        $post->is_hidden_by_admin = $hideIt;
        $post->save();

        return back();
    }
}
