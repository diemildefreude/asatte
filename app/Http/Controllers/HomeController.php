<?php

namespace App\Http\Controllers;

use App\Models\Post;
use Illuminate\Http\Request;
use Inertia\Inertia;

class HomeController extends Controller
{
    private const HERO_MAX_COUNT = 11;

    public function index(Request $request)
    {
        $amount = intval($request->query('amount', 12));
        $fetchOrder = $request->query('fetch_order', 'random');
        $excludes = $request->query('excludes', null);
        $isPartial = $request->header('X-Inertia-Partial-Data') !== null;

        $baseArchiveQuery = fn () => Post::select(Post::TILE_COLUMNS)
            ->with(['user:id,username,avatar,member_type'])
            ->whereHas('user', fn($q) => $q->whereNull('profile_hidden_at'))
            ->where('is_news', false)
            ->where('is_private', false)
            ->where('is_hidden_by_admin', false)
            ->where('is_draft', false);

        // Unified archive posts array shared by the hero and explore sections.
        // On initial random load, the first HERO_MAX_COUNT items prioritize unique user IDs,
        // followed by additional random items so narrow viewports never drop hero overflow posts
        // and autoload excludes cover both hero and explore without repetitions.
        if ($fetchOrder === 'random') {
            $excludeIds = $excludes
                ? array_values(array_filter(array_map('intval', explode(',', $excludes))))
                : [];

            if (!$isPartial && empty($excludeIds)) {
                $leadPosts = $baseArchiveQuery()
                    ->orderByRaw('ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY RAND()) ASC, RAND()')
                    ->limit(self::HERO_MAX_COUNT)
                    ->get();

                $leadIds = $leadPosts->pluck('id')->all();

                $morePosts = $amount > 0
                    ? $baseArchiveQuery()
                        ->when(!empty($leadIds), fn($q) => $q->whereNotIn('id', $leadIds))
                        ->inRandomOrder()
                        ->limit($amount)
                        ->get()
                    : collect();

                $archivePosts = $leadPosts->concat($morePosts)->values();
            } else {
                $archivePosts = $baseArchiveQuery()
                    ->when(!empty($excludeIds), fn($q) => $q->whereNotIn('id', $excludeIds))
                    ->inRandomOrder()
                    ->limit($amount)
                    ->get();
            }
        } else {
            // Use standard Laravel pagination for deterministic ordering
            $order = $fetchOrder === 'desc' ? 'desc' : 'asc';
            $archivePosts = $baseArchiveQuery()
                ->orderBy('id', $order)
                ->paginate($amount)
                ->withQueryString();
        }

        return Inertia::render('Home', [
            'archivePosts' => $archivePosts,
            'carouselArchive' => fn () => $baseArchiveQuery()
                ->latest()
                ->limit(6)
                ->get(),
            'carouselNews' => fn () => Post::select(Post::TILE_COLUMNS)
                ->with(['user:id,username,avatar,member_type'])
                ->whereHas('user', fn($q) => $q->whereNull('profile_hidden_at'))
                ->where('is_news', true)
                ->where('is_private', false)
                ->where('is_hidden_by_admin', false)
                ->where('is_draft', false)
                ->latest()
                ->limit(6)
                ->get(),
            'carouselFollowing' => function () use ($request, $baseArchiveQuery) {
                $user = $request->user();
                if (!$user) {
                    return [];
                }
                $followingIds = $user->following()->pluck('users.id');
                if ($followingIds->isEmpty()) {
                    return [];
                }
                return $baseArchiveQuery()
                    ->whereIn('user_id', $followingIds)
                    ->latest()
                    ->limit(6)
                    ->get();
            },
        ]);
    }
}
